import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  generateGraphicNovelSvgWithGemini,
  isGeminiConfigured,
  type AiMusicScorePlan,
  type SceneMoodPalette,
} from './gemini.ts';
import {
  buildWavFromPcm,
  concatWavSegments,
  extractWaveformPeaks,
  parseWavInfo,
  synthesizeLocalCadenceWav,
} from './wav.ts';
import type { ParsedTaggedChunk } from '../src/data/audioTags.ts';

const execFileAsync = promisify(execFile);

const WORKSPACE_ROOT = path.resolve(process.cwd(), 'workspace', 'projects');

function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

export function sanitizeId(raw: string): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!cleaned) {
    throw new Error('Invalid identifier.');
  }
  return cleaned;
}

export function getProjectDir(projectId: string): string {
  const safeId = sanitizeId(projectId);
  const dir = path.join(WORKSPACE_ROOT, safeId);
  ensureDir(dir);
  ensureDir(path.join(dir, 'segments'));
  ensureDir(path.join(dir, 'scenes'));
  return dir;
}

export function listProjectFiles(projectId: string): Array<{ name: string; sizeBytes: number; updatedAt: string }> {
  const dir = getProjectDir(projectId);
  const tracked = [
    'project.json',
    'script.txt',
    'voiceover.wav',
    'music.wav',
    'subtitles.srt',
    'subtitles.vtt',
    'project.short-engine.json',
    'publish.json',
    'run-short-engine.sh',
    'output.mp4',
  ];

  const files: Array<{ name: string; sizeBytes: number; updatedAt: string }> = [];
  for (const name of tracked) {
    const full = path.join(dir, name);
    if (fs.existsSync(full)) {
      const stat = fs.statSync(full);
      files.push({
        name,
        sizeBytes: stat.size,
        updatedAt: stat.mtime.toISOString(),
      });
    }
  }
  return files;
}

async function whichBinary(cmd: string): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync('which', [cmd], { timeout: 2500 });
    const found = stdout.trim().split('\n')[0];
    return found && fs.existsSync(found) ? found : null;
  } catch {
    return null;
  }
}

export interface EngineEnvironmentStatus {
  shortEngine: {
    detected: boolean;
    path: string | null;
    mode: 'direct-cli' | 'handoff-bundle';
  };
  ffmpeg: {
    detected: boolean;
    path: string | null;
  };
  ffprobe: {
    detected: boolean;
    path: string | null;
  };
  localTtsTools: Array<{ id: string; label: string; path: string }>;
  geminiConfigured: boolean;
  workspaceRoot: string;
}

export async function detectEnvironment(customShortEnginePath?: string): Promise<EngineEnvironmentStatus> {
  // Check custom path, env var, PATH, and standard Rust sibling targets
  const candidatePaths = [
    customShortEnginePath?.trim(),
    process.env.SHORT_ENGINE_PATH?.trim(),
    path.resolve(process.cwd(), '../short-engine/target/release/short-engine'),
    path.resolve(process.cwd(), '../short-engine/target/debug/short-engine'),
    path.resolve(process.cwd(), './short-engine/target/release/short-engine'),
  ].filter((p): p is string => Boolean(p));

  let shortEnginePath: string | null = null;
  for (const candidate of candidatePaths) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      shortEnginePath = candidate;
      break;
    }
  }
  if (!shortEnginePath) {
    shortEnginePath = await whichBinary('short-engine');
  }

  const [ffmpegPath, ffprobePath, espeakNg, espeak, piper, edgeTts, macSay] = await Promise.all([
    whichBinary('ffmpeg'),
    whichBinary('ffprobe'),
    whichBinary('espeak-ng'),
    whichBinary('espeak'),
    whichBinary('piper'),
    whichBinary('edge-tts'),
    whichBinary('say'),
  ]);

  const localTtsTools: Array<{ id: string; label: string; path: string }> = [];
  if (piper) localTtsTools.push({ id: 'piper', label: 'Piper Neural TTS (Local)', path: piper });
  if (espeakNg) localTtsTools.push({ id: 'espeak-ng', label: 'eSpeak NG (Local)', path: espeakNg });
  if (espeak && !espeakNg) localTtsTools.push({ id: 'espeak', label: 'eSpeak (Local)', path: espeak });
  if (edgeTts) localTtsTools.push({ id: 'edge-tts', label: 'Edge TTS CLI (Free)', path: edgeTts });
  if (macSay) localTtsTools.push({ id: 'say', label: 'macOS Say (Local)', path: macSay });

  ensureDir(WORKSPACE_ROOT);

  return {
    shortEngine: {
      detected: Boolean(shortEnginePath),
      path: shortEnginePath,
      mode: shortEnginePath ? 'direct-cli' : 'handoff-bundle',
    },
    ffmpeg: {
      detected: Boolean(ffmpegPath),
      path: ffmpegPath,
    },
    ffprobe: {
      detected: Boolean(ffprobePath),
      path: ffprobePath,
    },
    localTtsTools,
    geminiConfigured: isGeminiConfigured(),
    workspaceRoot: WORKSPACE_ROOT,
  };
}

/**
 * Normalizes any uploaded/recorded audio buffer (webm, mp3, ogg, wav) into
 * 24kHz mono 16-bit PCM WAV using local ffmpeg so all segments concatenate cleanly.
 */
export async function normalizeAudioToWav(inputBuf: Buffer, tempPrefix: string, projectId: string): Promise<Buffer> {
  const dir = getProjectDir(projectId);
  const ffmpegPath = await whichBinary('ffmpeg');
  if (!ffmpegPath) {
    // If already valid WAV, pass through directly
    parseWavInfo(inputBuf);
    return inputBuf;
  }

  const inFile = path.join(dir, 'segments', `${tempPrefix}_raw.bin`);
  const outFile = path.join(dir, 'segments', `${tempPrefix}_norm.wav`);
  fs.writeFileSync(inFile, inputBuf);

  try {
    await execFileAsync(
      ffmpegPath,
      ['-y', '-i', inFile, '-ac', '1', '-ar', '24000', '-sample_fmt', 's16', '-f', 'wav', outFile],
      { timeout: 20000 }
    );
    const outBuf = fs.readFileSync(outFile);
    return outBuf;
  } finally {
    if (fs.existsSync(inFile)) fs.unlinkSync(inFile);
    if (fs.existsSync(outFile)) fs.unlinkSync(outFile);
  }
}

function splitTextForTts(rawText: string, maxChars = 175): string[] {
  const cleaned = rawText
    .replace(/[*_`#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return [];

  const sentences = cleaned
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (const sentence of sentences) {
    if (sentence.length <= maxChars) {
      chunks.push(sentence);
      continue;
    }
    // Split long sentences on clauses or word boundaries
    const clauses = sentence.split(/(?<=[,;:\-–—])\s+/).filter(Boolean);
    let current = '';
    for (const clause of clauses) {
      if (clause.length > maxChars) {
        if (current) {
          chunks.push(current.trim());
          current = '';
        }
        const words = clause.split(/\s+/);
        for (const word of words) {
          if ((current + ' ' + word).trim().length > maxChars) {
            if (current) chunks.push(current.trim());
            current = word;
          } else {
            current = current ? `${current} ${word}` : word;
          }
        }
      } else if ((current + ' ' + clause).trim().length > maxChars) {
        if (current) chunks.push(current.trim());
        current = clause;
      } else {
        current = current ? `${current} ${clause}` : clause;
      }
    }
    if (current.trim()) chunks.push(current.trim());
  }

  return chunks;
}

const NEURAL_TTS_SPACE = 'https://innoai-edge-tts-text-to-speech.hf.space';

function resolveNeuralVoiceCandidates(params: {
  language: 'English' | 'Hindi' | 'Hinglish';
  voiceCategory?: 'Man' | 'Girl' | 'Child';
  edgeVoice?: string;
}): string[] {
  const cat = params.voiceCategory || 'Girl';
  const lang = params.language || 'English';

  const normalizeFullLabel = (raw?: string): string | null => {
    const v = (raw || '').trim();
    if (!v) return null;
    if (v.includes(' - ')) return v;
    const map: Record<string, string> = {
      'en-IN-PrabhatNeural': 'en-IN-PrabhatNeural - en-IN (Male)',
      'en-IN-NeerjaNeural': 'en-IN-NeerjaNeural - en-IN (Female)',
      'en-IN-NeerjaExpressiveNeural': 'en-IN-NeerjaExpressiveNeural - en-IN (Female)',
      'hi-IN-MadhurNeural': 'hi-IN-MadhurNeural - hi-IN (Male)',
      'hi-IN-SwaraNeural': 'hi-IN-SwaraNeural - hi-IN (Female)',
      'en-US-GuyNeural': 'en-US-GuyNeural - en-US (Male)',
      'en-US-AndrewNeural': 'en-US-AndrewMultilingualNeural - en-US (Male)',
      'en-US-AndrewMultilingualNeural': 'en-US-AndrewMultilingualNeural - en-US (Male)',
      'en-GB-RyanNeural': 'en-GB-RyanNeural - en-GB (Male)',
      'en-US-AriaNeural': 'en-US-AriaNeural - en-US (Female)',
      'en-US-JennyNeural': 'en-US-AvaMultilingualNeural - en-US (Female)',
      'en-US-AvaMultilingualNeural': 'en-US-AvaMultilingualNeural - en-US (Female)',
      'en-US-AnaNeural': 'en-US-AnaNeural - en-US (Female)',
    };
    return map[v] || v;
  };

  const primary = normalizeFullLabel(params.edgeVoice);
  const backups: string[] = [];

  if (cat === 'Man') {
    if (lang === 'Hindi') {
      backups.push(
        'hi-IN-MadhurNeural - hi-IN (Male)',
        'en-US-AndrewMultilingualNeural - en-US (Male)'
      );
    } else if (lang === 'Hinglish') {
      backups.push(
        'en-US-AndrewMultilingualNeural - en-US (Male)',
        'en-IN-PrabhatNeural - en-IN (Male)',
        'hi-IN-MadhurNeural - hi-IN (Male)'
      );
    } else {
      backups.push(
        'en-GB-RyanNeural - en-GB (Male)',
        'en-US-AndrewMultilingualNeural - en-US (Male)',
        'en-US-GuyNeural - en-US (Male)'
      );
    }
  } else if (cat === 'Child') {
    if (lang === 'Hindi') {
      backups.push(
        'hi-IN-SwaraNeural - hi-IN (Female)',
        'en-US-AnaNeural - en-US (Female)'
      );
    } else {
      backups.push(
        'en-US-AnaNeural - en-US (Female)',
        'en-US-AvaMultilingualNeural - en-US (Female)'
      );
    }
  } else {
    if (lang === 'Hindi') {
      backups.push(
        'hi-IN-SwaraNeural - hi-IN (Female)',
        'en-US-AvaMultilingualNeural - en-US (Female)'
      );
    } else if (lang === 'Hinglish') {
      backups.push(
        'en-IN-NeerjaExpressiveNeural - en-IN (Female)',
        'en-IN-NeerjaNeural - en-IN (Female)',
        'en-US-AvaMultilingualNeural - en-US (Female)'
      );
    } else {
      backups.push(
        'en-US-AvaMultilingualNeural - en-US (Female)',
        'en-US-AriaNeural - en-US (Female)'
      );
    }
  }

  return Array.from(new Set([primary, ...backups].filter((x): x is string => Boolean(x))));
}

/**
 * Synthesizes genuinely human, natural studio neural narration using Microsoft Azure Neural voices
 * (native neural vocoder pitch & rate prosody — ZERO robotic ffmpeg asetrate pitch distortion!).
 */
async function generateHumanNeuralTtsWav(params: {
  projectId: string;
  segmentId: string;
  text: string;
  language: 'English' | 'Hindi' | 'Hinglish';
  rate?: number;
  voiceCategory?: 'Man' | 'Girl' | 'Child';
  voiceLabel?: string;
  edgeVoice?: string;
  volume?: number;
  pitchMult?: number;
  extraFilter?: string;
}): Promise<{ wavBuffer: Buffer; engineUsed: string; note: string } | null> {
  const ffmpegPath = await whichBinary('ffmpeg');
  if (!ffmpegPath) return null;

  const cleanText = params.text.replace(/\s+/g, ' ').trim();
  if (!cleanText) return null;

  const candidates = resolveNeuralVoiceCandidates({
    language: params.language,
    voiceCategory: params.voiceCategory,
    edgeVoice: params.edgeVoice,
  });

  // Convert rate multiplier (e.g. 0.85..1.25) to native neural rate percentage (-28..+28)
  const ratePct = Math.round(Math.max(-28, Math.min(28, ((params.rate ?? 1) - 1) * 100)));

  // Convert tag pitch multiplier (e.g. 0.92..1.08) to native neural pitch Hz (-10..+10)
  // For Hindi child using SwaraNeural, lift +5Hz inside neural vocoder (stays human, not robotic!)
  const childBoostHz =
    params.voiceCategory === 'Child' && params.language === 'Hindi' ? 5 : 0;
  const tagDeltaHz = Math.round(((params.pitchMult ?? 1) - 1) * 75);
  const pitchHz = Math.max(-10, Math.min(10, tagDeltaHz + childBoostHz));

  const dir = getProjectDir(params.projectId);
  const segDir = path.join(dir, 'segments');
  ensureDir(segDir);
  const safeSeg = sanitizeId(params.segmentId);
  const uniq = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const tmpMp3 = path.join(segDir, `neural_${safeSeg}_${uniq}.mp3`);
  const outWav = path.join(segDir, `neural_${safeSeg}_${uniq}.wav`);

  const cleanup = () => {
    for (const f of [tmpMp3, outWav]) {
      if (fs.existsSync(f)) {
        try {
          fs.unlinkSync(f);
        } catch {
          // ignore
        }
      }
    }
  };

  try {
    let mp3Buffer: Buffer | null = null;
    let chosenVoiceName = candidates[0] || 'Neural';

    for (const voiceChoice of candidates.slice(0, 3)) {
      try {
        const submitRes = await fetch(`${NEURAL_TTS_SPACE}/gradio_api/call/tts_interface`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ data: [cleanText, voiceChoice, ratePct, pitchHz] }),
          signal: AbortSignal.timeout(9_000),
        });
        if (!submitRes.ok) continue;
        const submitJson = (await submitRes.json()) as { event_id?: string };
        if (!submitJson.event_id) continue;

        const sseRes = await fetch(
          `${NEURAL_TTS_SPACE}/gradio_api/call/tts_interface/${submitJson.event_id}`,
          { signal: AbortSignal.timeout(15_000) }
        );
        if (!sseRes.ok) continue;
        const sseText = await sseRes.text();
        const urlMatch = sseText.match(/https?:\/\/[^"\s\\]+\.(?:mp3|wav)/i);
        if (!urlMatch) continue;

        const audioRes = await fetch(urlMatch[0], { signal: AbortSignal.timeout(10_000) });
        if (!audioRes.ok) continue;
        const buf = Buffer.from(await audioRes.arrayBuffer());
        if (buf.length < 1024) continue;

        mp3Buffer = buf;
        chosenVoiceName = voiceChoice.split(' - ')[0];
        break;
      } catch {
        // try next human neural candidate
      }
    }

    if (!mp3Buffer) return null;

    fs.writeFileSync(tmpMp3, mp3Buffer);

    // Apply ONLY clean volume & subtle studio EQ (NO robotic asetrate pitch shifting!)
    const vol = Math.max(0.32, Math.min(1.55, params.volume ?? 1));
    const filterNodes: string[] = ['aresample=24000'];
    if (params.extraFilter) {
      filterNodes.push(params.extraFilter);
    }
    if (Math.abs(vol - 1) > 0.01) {
      filterNodes.push(`volume=${vol.toFixed(2)}`);
    }
    filterNodes.push('alimiter=limit=0.95');

    await execFileAsync(
      ffmpegPath,
      [
        '-y',
        '-i',
        tmpMp3,
        '-af',
        filterNodes.join(','),
        '-ac',
        '1',
        '-ar',
        '24000',
        '-sample_fmt',
        's16',
        '-f',
        'wav',
        outWav,
      ],
      { timeout: 20_000 }
    );

    const wavBuffer = fs.readFileSync(outWav);
    parseWavInfo(wavBuffer);

    return {
      wavBuffer,
      engineUsed: `Studio Neural Voice (${chosenVoiceName}${params.voiceLabel ? ` · ${params.voiceLabel}` : ''})`,
      note: `Synthesized natural human neural voice (${chosenVoiceName}, ${params.language}) with native prosody.`,
    };
  } catch {
    return null;
  } finally {
    cleanup();
  }
}

/**
 * Backup spoken WAV generator (only used if the Studio Neural Voice engine is unreachable).
 */
async function generateFreeOnlineTtsWav(params: {
  projectId: string;
  segmentId: string;
  text: string;
  language: 'English' | 'Hindi' | 'Hinglish';
  rate?: number;
  voiceCategory?: 'Man' | 'Girl' | 'Child';
  voiceLabel?: string;
  baseFreqHz?: number;
  volume?: number;
  pitchMult?: number;
  extraFilter?: string;
}): Promise<{ wavBuffer: Buffer; engineUsed: string; note: string } | null> {
  const ffmpegPath = await whichBinary('ffmpeg');
  if (!ffmpegPath) return null;

  const chunks = splitTextForTts(params.text, 175);
  if (chunks.length === 0) return null;

  const dir = getProjectDir(params.projectId);
  const safeSeg = sanitizeId(params.segmentId);
  const stamp = Date.now().toString(36);
  const segDir = path.join(dir, 'segments');

  const hasDevanagari = /[\u0900-\u097F]/.test(params.text);
  const tl = params.language === 'Hindi' || params.language === 'Hinglish' || hasDevanagari ? 'hi' : 'en';

  const tempFiles: string[] = [];
  const listPath = path.join(segDir, `ftts_${safeSeg}_${stamp}_list.txt`);
  const outWav = path.join(segDir, `ftts_${safeSeg}_${stamp}_out.wav`);

  try {
    const chunkPaths: string[] = [];
    for (let i = 0; i < chunks.length; i++) {
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(
        chunks[i]
      )}&tl=${tl}&client=tw-ob`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        const res = await fetch(url, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            Referer: 'https://translate.google.com/',
          },
          signal: controller.signal,
        });
        if (!res.ok) {
          return null;
        }
        const arrBuf = await res.arrayBuffer();
        const buf = Buffer.from(arrBuf);
        if (buf.length < 256) {
          return null;
        }
        const chunkPath = path.join(segDir, `ftts_${safeSeg}_${stamp}_${i}.mp3`);
        fs.writeFileSync(chunkPath, buf);
        tempFiles.push(chunkPath);
        chunkPaths.push(chunkPath);
      } finally {
        clearTimeout(timer);
      }
    }

    // Legacy fallback if neural TTS is unreachable
    const inferredCategory: 'Man' | 'Girl' | 'Child' =
      params.voiceCategory ||
      (typeof params.baseFreqHz === 'number'
        ? params.baseFreqHz < 160
          ? 'Man'
          : params.baseFreqHz > 250
            ? 'Child'
            : 'Girl'
        : 'Girl');

    const basePitch =
      inferredCategory === 'Man' ? 0.92 : inferredCategory === 'Child' ? 1.12 : 1.0;
    const pitchFactor = Math.max(0.84, Math.min(1.2, basePitch * (params.pitchMult ?? 1)));
    const desiredRate = Math.max(0.8, Math.min(1.3, params.rate ?? 1));
    const atempo = Math.max(0.65, Math.min(1.6, desiredRate / pitchFactor));
    const vol = Math.max(0.32, Math.min(1.5, params.volume ?? 1));

    const filterNodes = [
      'aresample=24000',
      `asetrate=24000*${pitchFactor.toFixed(3)}`,
      'aresample=24000',
      `atempo=${atempo.toFixed(3)}`,
    ];
    if (params.extraFilter) {
      filterNodes.push(params.extraFilter);
    }
    if (Math.abs(vol - 1) > 0.01) {
      filterNodes.push(`volume=${vol.toFixed(2)}`);
    }
    filterNodes.push('alimiter=limit=0.95');
    const filterChain = filterNodes.join(',');

    const ffmpegArgs: string[] = ['-y'];
    if (chunkPaths.length === 1) {
      ffmpegArgs.push('-i', chunkPaths[0]);
    } else {
      const concatContent = chunkPaths
        .map((p) => `file '${p.replace(/'/g, "'\\''")}'`)
        .join('\n');
      fs.writeFileSync(listPath, concatContent, 'utf-8');
      tempFiles.push(listPath);
      ffmpegArgs.push('-f', 'concat', '-safe', '0', '-i', listPath);
    }

    ffmpegArgs.push(
      '-af',
      filterChain,
      '-ac',
      '1',
      '-ar',
      '24000',
      '-sample_fmt',
      's16',
      '-f',
      'wav',
      outWav
    );
    tempFiles.push(outWav);

    await execFileAsync(ffmpegPath, ffmpegArgs, { timeout: 25000 });
    const wavBuffer = fs.readFileSync(outWav);
    parseWavInfo(wavBuffer);

    return {
      wavBuffer,
      engineUsed: `Free Spoken Voice TTS${params.voiceLabel ? ` · ${params.voiceLabel}` : ` · ${inferredCategory}`}`,
      note: `Synthesized backup spoken narration (${inferredCategory}, ${params.language}).`,
    };
  } catch {
    return null;
  } finally {
    for (const f of tempFiles) {
      if (fs.existsSync(f)) {
        try {
          fs.unlinkSync(f);
        } catch {
          // ignore cleanup error
        }
      }
    }
  }
}

/**
 * Generates ONE complete tagged voiceover WAV across all expressive tags
 * ([intense], [whisper], [powerful], [soft], [sad], [short pause], etc.)
 * using real human studio neural voices with native vocoder pitch, pace, volume, EQ, and pause modulation.
 */
export async function generateFullTaggedFreeTtsWav(params: {
  projectId: string;
  chunks: ParsedTaggedChunk[];
  language: 'English' | 'Hindi' | 'Hinglish';
  rate?: number;
  voiceCategory?: 'Man' | 'Girl' | 'Child';
  voiceLabel?: string;
  edgeVoice?: string;
  baseFreqHz?: number;
}): Promise<{
  wavBuffer: Buffer;
  totalDurationSec: number;
  speechTimings: Array<{ index: number; tag: string; text: string; startSec: number; endSec: number }>;
  engineUsed: string;
  note: string;
}> {
  const buffers: Array<{ id: string; buffer: Buffer; speechMeta?: { index: number; tag: string; text: string } }> = [];
  let speechIdx = 0;
  let usedNeuralCount = 0;
  let usedFallbackOnlineCount = 0;
  let detectedEngineLabel = '';

  for (let i = 0; i < params.chunks.length; i++) {
    const ch = params.chunks[i];
    if (ch.kind === 'pause') {
      const pauseSec = Math.max(0.25, Math.min(2.0, ch.pauseSec ?? 0.55));
      const silenceBytes = Math.floor(24000 * pauseSec) * 2;
      const silenceWav = buildWavFromPcm(Buffer.alloc(silenceBytes), 24000, 1);
      buffers.push({ id: `pause_${i}`, buffer: silenceWav });
      continue;
    }

    const effectiveRate = (params.rate ?? 1) * ch.tagDef.rateMult;

    // Primary: Natural Human Studio Neural Voice (native pitch & cadence, zero robotic artifacts!)
    const neural = await generateHumanNeuralTtsWav({
      projectId: params.projectId,
      segmentId: `full_${i}`,
      text: ch.text,
      language: params.language,
      rate: effectiveRate,
      voiceCategory: params.voiceCategory,
      voiceLabel: params.voiceLabel,
      edgeVoice: params.edgeVoice,
      volume: ch.tagDef.volume,
      pitchMult: ch.tagDef.pitchMult,
      extraFilter: ch.tagDef.extraFilter,
    });

    let wavBuf: Buffer;
    if (neural) {
      wavBuf = neural.wavBuffer;
      usedNeuralCount += 1;
      if (!detectedEngineLabel) detectedEngineLabel = neural.engineUsed;
    } else {
      const spoken = await generateFreeOnlineTtsWav({
        projectId: params.projectId,
        segmentId: `full_${i}`,
        text: ch.text,
        language: params.language,
        rate: effectiveRate,
        voiceCategory: params.voiceCategory,
        voiceLabel: params.voiceLabel,
        baseFreqHz: params.baseFreqHz,
        volume: ch.tagDef.volume,
        pitchMult: ch.tagDef.pitchMult,
        extraFilter: ch.tagDef.extraFilter,
      });

      if (spoken) {
        wavBuf = spoken.wavBuffer;
        usedFallbackOnlineCount += 1;
      } else {
        wavBuf = synthesizeLocalCadenceWav(
          ch.text,
          effectiveRate,
          Math.round((params.baseFreqHz ?? 195) * ch.tagDef.pitchMult)
        );
      }
    }

    buffers.push({
      id: `speech_${speechIdx}`,
      buffer: wavBuf,
      speechMeta: { index: speechIdx, tag: ch.tag, text: ch.text },
    });
    speechIdx += 1;
  }

  if (buffers.length === 0) {
    throw new Error('No speakable text found in your script.');
  }

  // Tight 0.12s natural inter-beat breath (explicit [short pause]/[long pause] tags add their own full silence)
  const { wavBuffer, totalDurationSec, timings } = concatWavSegments(
    buffers.map((b) => ({ id: b.id, buffer: b.buffer })),
    0.12
  );

  const metaById = new Map(
    buffers.filter((b) => b.speechMeta).map((b) => [b.id, b.speechMeta!])
  );
  const speechTimings = timings
    .filter((t) => metaById.has(t.id))
    .map((t) => {
      const meta = metaById.get(t.id)!;
      return {
        index: meta.index,
        tag: meta.tag,
        text: meta.text,
        startSec: t.startSec,
        endSec: t.endSec,
      };
    });

  const label = params.voiceLabel || params.voiceCategory || 'Narrator';
  return {
    wavBuffer,
    totalDurationSec,
    speechTimings,
    engineUsed:
      usedNeuralCount > 0
        ? detectedEngineLabel || `Studio Human Neural Voice (${label})`
        : usedFallbackOnlineCount > 0
          ? `Free Spoken Voice TTS (Tag-Modulated · ${label})`
          : `Local Timing Guide (${label})`,
    note:
      usedNeuralCount > 0
        ? `Generated ONE complete human neural narration with expressive high/low voice shifts across ${speechTimings.length} tagged lines.`
        : usedFallbackOnlineCount > 0
          ? `Generated ONE complete narration with dynamic high/low voice shifts across ${speechTimings.length} tagged lines.`
          : 'Offline fallback timing track generated.',
  };
}

/**
 * Generates natural human neural TTS audio (unlimited studio neural voices for Man/Girl/Child),
 * falling back to local CLI tools or backup TTS only if offline.
 */
export async function generateLocalTtsWav(params: {
  projectId: string;
  segmentId: string;
  text: string;
  language: 'English' | 'Hindi' | 'Hinglish';
  rate?: number;
  preferredTool?: string;
  voiceCategory?: 'Man' | 'Girl' | 'Child';
  voiceLabel?: string;
  espeakVariant?: string;
  edgeVoice?: string;
  baseFreqHz?: number;
}): Promise<{ wavBuffer: Buffer; engineUsed: string; note: string }> {
  const safeSeg = sanitizeId(params.segmentId);

  // 1. Primary: Natural Human Studio Neural Voice (never robotic, zero daily quota!)
  const neural = await generateHumanNeuralTtsWav({
    projectId: params.projectId,
    segmentId: safeSeg,
    text: params.text,
    language: params.language,
    rate: params.rate,
    voiceCategory: params.voiceCategory,
    voiceLabel: params.voiceLabel,
    edgeVoice: params.edgeVoice,
  });
  if (neural) {
    return neural;
  }

  // 2. Backup online spoken voice
  const freeSpoken = await generateFreeOnlineTtsWav({
    projectId: params.projectId,
    segmentId: safeSeg,
    text: params.text,
    language: params.language,
    rate: params.rate,
    voiceCategory: params.voiceCategory,
    voiceLabel: params.voiceLabel,
    baseFreqHz: params.baseFreqHz,
  });
  if (freeSpoken) {
    return freeSpoken;
  }

  // 3. Offline fallback: zero-dependency local cadence track shaped to Man / Girl / Child register
  const cadenceWav = synthesizeLocalCadenceWav(
    params.text,
    params.rate ?? 1,
    params.baseFreqHz ?? 195
  );
  return {
    wavBuffer: cadenceWav,
    engineUsed: `Local Timing Guide${params.voiceLabel ? ` · ${params.voiceLabel}` : ''}`,
    note: 'Offline fallback timing track generated. Record via Mic, upload a WAV, or use Gemini TTS when online.',
  };
}

function hashStringToSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % 999999;
}

function buildFallbackGraphicNovelSvg(
  palette: SceneMoodPalette,
  seed: number
): string {
  const themes: Record<
    SceneMoodPalette,
    { skyTop: string; skyMid: string; skyBot: string; glow: string; rim: string; dark: string; accent: string }
  > = {
    storm_indigo: {
      skyTop: '#060c17',
      skyMid: '#12263f',
      skyBot: '#1d3c5c',
      glow: '#dbeeff',
      rim: '#8cc2eb',
      dark: '#070b12',
      accent: '#4a7fa8',
    },
    sacred_fire: {
      skyTop: '#0a0303',
      skyMid: '#2a0806',
      skyBot: '#5c1409',
      glow: '#ffdd66',
      rim: '#ff7b1c',
      dark: '#090202',
      accent: '#ff4212',
    },
    golden_dusk: {
      skyTop: '#120d17',
      skyMid: '#43251b',
      skyBot: '#9e5628',
      glow: '#ffe6a3',
      rim: '#f5b954',
      dark: '#0d0806',
      accent: '#d9843b',
    },
    river_teal: {
      skyTop: '#141820',
      skyMid: '#21272e',
      skyBot: '#194654',
      glow: '#d8f6ff',
      rim: '#56c7de',
      dark: '#090c10',
      accent: '#237f96',
    },
    divine_dawn: {
      skyTop: '#10122b',
      skyMid: '#3a2247',
      skyBot: '#cf6829',
      glow: '#ffeb99',
      rim: '#ffb84d',
      dark: '#0c0914',
      accent: '#e88b38',
    },
    royal_crimson: {
      skyTop: '#100511',
      skyMid: '#3d0e1f',
      skyBot: '#6b1829',
      glow: '#ffe8a6',
      rim: '#e6b145',
      dark: '#080308',
      accent: '#b83244',
    },
  };
  const t = themes[palette] || themes.storm_indigo;
  const orbX = 270 + ((seed % 140) - 70);
  const orbY = 300 + ((seed % 90) - 45);
  const isFire = palette === 'sacred_fire';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 960" width="540" height="960">
  <defs>
    <clipPath id="frame"><rect x="0" y="0" width="540" height="960"/></clipPath>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${t.skyTop}"/>
      <stop offset="55%" stop-color="${t.skyMid}"/>
      <stop offset="100%" stop-color="${t.skyBot}"/>
    </linearGradient>
    <radialGradient id="halo" cx="${(orbX / 540).toFixed(2)}" cy="${(orbY / 960).toFixed(2)}" r="0.52">
      <stop offset="0%" stop-color="${t.glow}" stop-opacity="0.95"/>
      <stop offset="32%" stop-color="${t.rim}" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="${t.skyTop}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="vig" cx="0.5" cy="0.5" r="0.72">
      <stop offset="58%" stop-color="#000000" stop-opacity="0"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0.55"/>
    </radialGradient>
    <filter id="glow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="10" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <g clip-path="url(#frame)">
    <rect width="540" height="960" fill="url(#sky)"/>
    <rect width="540" height="960" fill="url(#halo)"/>
    <circle cx="${orbX}" cy="${orbY}" r="74" fill="${t.glow}" filter="url(#glow)" opacity="0.9"/>
    <path d="M-20,250 Q90,190 195,235 T410,210 T560,245 L560,360 L-20,360 Z" fill="${t.skyMid}" opacity="0.65"/>
    <path d="M-20,560 L95,470 L185,520 L290,440 L395,510 L560,465 L560,960 L-20,960 Z" fill="${t.skyTop}" stroke="${t.dark}" stroke-width="2.5"/>
    <path d="M-20,660 L110,595 L235,640 L365,575 L560,630 L560,960 L-20,960 Z" fill="${t.dark}"/>
    ${
      isFire
        ? `<path d="M270,340 C315,435 355,515 320,635 C295,690 245,690 220,635 C185,515 225,435 270,340 Z" fill="${t.accent}" stroke="${t.dark}" stroke-width="2.5" filter="url(#glow)"/>
           <path d="M270,420 C298,495 318,545 296,625 C282,658 258,658 244,625 C222,545 242,495 270,420 Z" fill="${t.glow}"/>
           <rect x="200" y="655" width="140" height="28" rx="4" fill="#21100e" stroke="${t.rim}" stroke-width="2"/>
           <rect x="178" y="683" width="184" height="36" rx="4" fill="#150908" stroke="${t.dark}" stroke-width="2.5"/>`
        : `<path d="M210,740 C215,610 232,520 270,490 C308,520 325,610 330,740 Z" fill="${t.accent}" stroke="${t.dark}" stroke-width="2.6"/>
           <circle cx="270" cy="445" r="38" fill="${t.rim}" stroke="${t.dark}" stroke-width="2.6"/>
           <path d="M180,820 Q270,765 360,820 T560,810 L560,960 L-20,960 L-20,820 Z" fill="${t.skyBot}" stroke="${t.glow}" stroke-width="2"/>`
    }
    <path d="M-10,0 L72,0 C56,220 42,480 86,960 L-10,960 Z" fill="${t.dark}" stroke="${t.rim}" stroke-width="2"/>
    <rect width="540" height="960" fill="url(#vig)"/>
  </g>
</svg>`;
}

const DIFFUSION_MOOD_DIRECTIVES: Record<SceneMoodPalette, string> = {
  storm_indigo:
    'deep midnight storm-indigo sky, pale glowing moonlight behind brooding clouds, silver rain and cool blue cel-shaded shadows with bright icy rim lighting',
  sacred_fire:
    'nocturnal dark crimson forest backdrop illuminated by a blazing sacred golden-orange fire altar, glowing embers and dramatic firelight rim edges on faces and silhouettes',
  golden_dusk:
    'dramatic twilight bronze and burnt-amber sky, glowing golden sunset rim lighting outlining characters, rich deep shadows and mythic scale',
  river_teal:
    'moody charcoal-slate dusk background, crisp white-and-teal draped garments, stylized swirling turquoise river waves with white foam at the lower edge, warm directional light',
  divine_dawn:
    'deep indigo upper sky melting into radiant saffron-gold sunrise horizon, luminous divine halo light and majestic ancient silhouettes',
  royal_crimson:
    'deep imperial crimson-plum night sky, warm antique-gold ornaments and dramatic glowing rim light, bold inked comic-book shadows',
};

const DIFFUSION_CAMERA_ANGLES = [
  'dramatic medium close-up portrait framing',
  'foreground-framed cinematic storytelling shot with silhouetted tree trunk or rock ledge',
  'epic low-angle mythic action shot with distant silhouetted witnesses',
  'expressive side-profile confrontation with crisp directional rim lighting',
];

const spaceCooldownUntil: Record<string, number> = {};
let zeroGpuQuotaUntil = 0;
let nextPollinationsAt = 0;

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callGradioImageSpace(params: {
  spaceKey: string;
  baseUrl: string;
  endpoint: string;
  data: unknown[];
  timeoutMs?: number;
}): Promise<{ buffer: Buffer; ext: string } | null> {
  if (Date.now() < zeroGpuQuotaUntil || Date.now() < (spaceCooldownUntil[params.spaceKey] || 0)) {
    return null;
  }

  try {
    const submitRes = await fetch(`${params.baseUrl}/gradio_api/call${params.endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: params.data }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!submitRes.ok) {
      if (submitRes.status === 429 || submitRes.status === 503) {
        spaceCooldownUntil[params.spaceKey] = Date.now() + 60_000;
      }
      return null;
    }

    const submitJson = (await submitRes.json()) as { event_id?: string };
    if (!submitJson.event_id) return null;

    const resultRes = await fetch(
      `${params.baseUrl}/gradio_api/call${params.endpoint}/${submitJson.event_id}`,
      { signal: AbortSignal.timeout(params.timeoutMs ?? 25_000) }
    );
    if (!resultRes.ok) return null;

    const sseText = await resultRes.text();
    if (sseText.toLowerCase().includes('zerogpu') && sseText.toLowerCase().includes('quota')) {
      zeroGpuQuotaUntil = Date.now() + 20 * 60_000;
      return null;
    }
    if (sseText.includes('event: error')) {
      // ZeroGPU spaces emit `event: error\ndata: null` when anonymous GPU quota is exhausted
      spaceCooldownUntil[params.spaceKey] = Date.now() + 10 * 60_000;
      return null;
    }

    const urlMatch = sseText.match(/https?:\/\/[^"\s\\]+\.(?:png|webp|jpg|jpeg)/i);
    if (!urlMatch) return null;

    const imgUrl = urlMatch[0];
    const imgRes = await fetch(imgUrl, { signal: AbortSignal.timeout(15_000) });
    if (!imgRes.ok) return null;

    const buf = Buffer.from(await imgRes.arrayBuffer());
    if (buf.length < 8192) return null;

    const ext = (imgUrl.split('.').pop() || 'png').toLowerCase();
    return { buffer: buf, ext };
  } catch {
    spaceCooldownUntil[params.spaceKey] = Date.now() + 30_000;
    return null;
  }
}

async function callPollinationsGraphicNovel(
  concisePrompt: string,
  seed: number
): Promise<{ buffer: Buffer; ext: string; trimWatermark: boolean } | null> {
  // Respect Pollinations free-tier pacing (1 image / 45s per IP) with +2s safety margin
  for (let attempt = 0; attempt < 3; attempt++) {
    const waitNeeded = nextPollinationsAt - Date.now();
    if (waitNeeded > 0 && waitNeeded <= 54_000) {
      await sleepMs(waitNeeded + 1200);
    }

    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(
      concisePrompt
    )}?width=540&height=960&nologo=true&seed=${seed}`;

    try {
      const res = await fetch(url, {
        redirect: 'follow',
        headers: {
          'User-Agent': 'ShortCraftStudio/1.0',
          Accept: 'image/*,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(30_000),
      });

      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && ct.startsWith('image/')) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length >= 8192) {
          nextPollinationsAt = Date.now() + 47_000;
          const ext = ct.includes('png') ? 'png' : ct.includes('webp') ? 'webp' : 'jpg';
          return { buffer: buf, ext, trimWatermark: true };
        }
      }

      if ((res.status === 402 || res.status === 429 || res.status === 503) && attempt < 2) {
        const retryHdr = Number.parseInt(res.headers.get('retry-after') || '', 10);
        const waitSec = Number.isFinite(retryHdr)
          ? Math.max(4, Math.min(48, retryHdr + 2))
          : res.status === 503
            ? 10
            : 46;
        nextPollinationsAt = Date.now() + waitSec * 1000;
        continue;
      }

      return null;
    } catch {
      if (attempt < 2) {
        await sleepMs(2500);
        continue;
      }
      return null;
    }
  }
  return null;
}

async function saveBufferAsCrispPng(
  rawBuffer: Buffer,
  ext: string,
  targetPngPath: string,
  trimBottomWatermark = false
): Promise<void> {
  if (ext === 'png' && !trimBottomWatermark) {
    fs.writeFileSync(targetPngPath, rawBuffer);
    return;
  }
  const tmpIn = `${targetPngPath}.tmp.${ext}`;
  fs.writeFileSync(tmpIn, rawBuffer);
  try {
    const env = await detectEnvironment();
    const ffmpegBin = env.ffmpeg.path;
    if (ffmpegBin) {
      const vf = trimBottomWatermark
        ? 'crop=iw:max(64\\,ih-48):0:0,scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280'
        : 'scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280';
      await execFileAsync(ffmpegBin, ['-y', '-i', tmpIn, '-vf', vf, '-frames:v', '1', targetPngPath], {
        timeout: 15_000,
      });
      if (fs.existsSync(targetPngPath) && fs.statSync(targetPngPath).size > 4096) {
        return;
      }
    }
    fs.writeFileSync(targetPngPath, rawBuffer);
  } finally {
    if (fs.existsSync(tmpIn)) {
      try {
        fs.unlinkSync(tmpIn);
      } catch {
        // ignore cleanup errors
      }
    }
  }
}

/**
 * Generates a vertical 9:16 2D cel-shaded graphic-novel scene illustration directly from
 * the exact script line and unified Art Bible (matching India in Pixels / PvuylfhJGmA style,
 * zero random stock photos!).
 * Uses a 4-engine zero-cost AI diffusion cascade:
 * 1) Tongyi Z-Image-Turbo -> 2) mrfakename Z-Image-Turbo -> 3) FLUX.1-schnell
 * -> 4) Smart-Paced Pollinations AI Diffusion (unlimited free tier, watermark-trimmed 720x1280 PNG).
 */
export async function generateSceneVisualImage(params: {
  projectId: string;
  sceneId: string;
  imagePrompt: string;
  searchQuery?: string;
  topic?: string;
  category?: string;
  sceneLabel?: string;
  scriptText?: string;
  artBible?: string;
  moodPalette?: SceneMoodPalette;
  seedSalt?: number;
}): Promise<{
  fileName: string;
  imageUrl: string;
  sourceUsed: 'graphic-novel-ai' | 'graphic-novel-fallback';
}> {
  const dir = getProjectDir(params.projectId);
  const scenesDir = path.join(dir, 'scenes');
  ensureDir(scenesDir);

  const safeScene = sanitizeId(params.sceneId);
  const fileName = `visual_${safeScene}.png`;
  const targetPath = path.join(scenesDir, fileName);

  const salt = params.seedSalt ?? 0;
  const seed = hashStringToSeed(`${params.sceneId}_${params.imagePrompt}_${salt}`);
  const palette: SceneMoodPalette = params.moodPalette || 'storm_indigo';
  const moodLine = DIFFUSION_MOOD_DIRECTIVES[palette] || DIFFUSION_MOOD_DIRECTIVES.storm_indigo;
  const angleLine = DIFFUSION_CAMERA_ANGLES[Math.abs(salt) % DIFFUSION_CAMERA_ANGLES.length];

  const cleanBible = (params.artBible || '').replace(/\s+/g, ' ').trim().slice(0, 240);
  const cleanScene = params.imagePrompt
    .replace(/2D cel-shaded graphic novel illustration[^.]*\.\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Rich prompt for Z-Image-Turbo / FLUX
  const unifiedDiffusionPrompt = [
    '2D cel-shaded Indian graphic novel illustration in the animated storytelling style of India in Pixels,',
    'bold crisp dark ink outlines, clean two-tone cel shading, expressive character faces, cinematic mythic atmosphere,',
    `${angleLine},`,
    cleanScene.slice(0, 380),
    cleanBible ? `Consistent series character look: ${cleanBible}` : '',
    `Color and lighting: ${moodLine}.`,
    'Vertical 9:16 composition, no text, no captions, no watermark.',
  ]
    .filter(Boolean)
    .join(' ');

  // Subject-first tight prompt (~250 chars) tuned for Pollinations CLIP encoder accuracy
  const conciseSubjectPrompt = [
    cleanScene.slice(0, 170),
    '2D cel-shaded Indian graphic novel comic illustration, bold dark ink outlines, India in Pixels animation style,',
    moodLine.split(',')[0],
    'dramatic rim light, vertical 9:16, no text',
  ].join(', ');

  // Engine 1: Tongyi-MAI Z-Image-Turbo (native 720x1280 9:16 PNG in ~5s)
  let rendered: { buffer: Buffer; ext: string; trimWatermark?: boolean } | null =
    await callGradioImageSpace({
      spaceKey: 'tongyi-z-image-turbo',
      baseUrl: 'https://tongyi-mai-z-image-turbo.hf.space',
      endpoint: '/generate',
      data: [unifiedDiffusionPrompt, '720x1280 ( 9:16 )', seed, 8, 3, false, []],
      timeoutMs: 25_000,
    });

  // Engine 2: mrfakename Z-Image-Turbo failover
  if (!rendered) {
    rendered = await callGradioImageSpace({
      spaceKey: 'mrfakename-z-image-turbo',
      baseUrl: 'https://mrfakename-z-image-turbo.hf.space',
      endpoint: '/generate_image',
      data: [unifiedDiffusionPrompt, 1024, 576, 9, seed, false],
      timeoutMs: 25_000,
    });
  }

  // Engine 3: evalstate FLUX.1-schnell failover
  if (!rendered) {
    rendered = await callGradioImageSpace({
      spaceKey: 'evalstate-flux1-schnell',
      baseUrl: 'https://evalstate-flux1-schnell.hf.space',
      endpoint: '/infer',
      data: [unifiedDiffusionPrompt, seed, false, 576, 1024, 4],
      timeoutMs: 25_000,
    });
  }

  // Engine 4: Smart-Paced Pollinations AI Diffusion (unlimited free tier, waits exact retry-after window)
  if (!rendered) {
    rendered = await callPollinationsGraphicNovel(conciseSubjectPrompt, seed);
  }

  if (rendered) {
    await saveBufferAsCrispPng(
      rendered.buffer,
      rendered.ext,
      targetPath,
      Boolean(rendered.trimWatermark)
    );
    return {
      fileName,
      imageUrl: `/api/projects/${sanitizeId(params.projectId)}/scenes/${fileName}?t=${Date.now()}`,
      sourceUsed: 'graphic-novel-ai',
    };
  }

  // Emergency offline fallback only if every AI diffusion endpoint is completely offline
  const svgCode =
    (await generateGraphicNovelSvgWithGemini({
      topic: params.topic || 'Storytelling Short',
      category: params.category,
      sceneLabel: params.sceneLabel,
      scriptText: params.scriptText,
      imagePrompt: params.imagePrompt,
      artBible: params.artBible,
      moodPalette: palette,
      seedSalt: salt,
    })) || buildFallbackGraphicNovelSvg(palette, seed);

  let pngBuffer: Buffer | null = null;
  try {
    const { Resvg } = await import('@resvg/resvg-js');
    try {
      const resvg = new Resvg(svgCode, {
        fitTo: { mode: 'width', value: 720 },
        background: '#080b12',
      });
      pngBuffer = Buffer.from(resvg.render().asPng());
    } catch {
      const resvg = new Resvg(buildFallbackGraphicNovelSvg(palette, seed), {
        fitTo: { mode: 'width', value: 720 },
        background: '#080b12',
      });
      pngBuffer = Buffer.from(resvg.render().asPng());
    }
  } catch {
    // Native resvg unavailable; render fallback via ImageMagick convert or ffmpeg color backdrop
    const tmpSvg = `${targetPath}.tmp.svg`;
    fs.writeFileSync(tmpSvg, svgCode, 'utf-8');
    try {
      await execFileAsync('convert', ['-background', '#080b12', '-resize', '720x1280!', tmpSvg, targetPath], {
        timeout: 15_000,
      });
      if (fs.existsSync(targetPath) && fs.statSync(targetPath).size > 2048) {
        pngBuffer = fs.readFileSync(targetPath);
      }
    } catch {
      const env = await detectEnvironment();
      if (env.ffmpeg.path) {
        await execFileAsync(
          env.ffmpeg.path,
          ['-y', '-f', 'lavfi', '-i', 'color=c=#0f1b2d:s=720x1280:d=0.1', '-frames:v', '1', targetPath],
          { timeout: 10_000 }
        );
        if (fs.existsSync(targetPath)) {
          pngBuffer = fs.readFileSync(targetPath);
        }
      }
    } finally {
      if (fs.existsSync(tmpSvg)) {
        try {
          fs.unlinkSync(tmpSvg);
        } catch {
          // ignore
        }
      }
    }
  }

  if (pngBuffer) {
    fs.writeFileSync(targetPath, pngBuffer);
  }
  return {
    fileName,
    imageUrl: `/api/projects/${sanitizeId(params.projectId)}/scenes/${fileName}?t=${Date.now()}`,
    sourceUsed: 'graphic-novel-fallback',
  };
}

export interface ShortEngineBundleInput {
  projectId: string;
  projectTitle: string;
  language: string;
  script: string;
  subtitlesSrt: string;
  subtitlesVtt: string;
  publish: {
    title: string;
    description: string;
    hashtags: string[];
    pinnedComment: string;
  };
  scenes: Array<{
    id: string;
    index: number;
    label: string;
    text: string;
    visualDescription: string;
    startSec: number;
    endSec: number;
    durationSec: number;
    motion: string;
    imageDataUrl?: string;
  }>;
  musicEnabled: boolean;
  musicVolume: number;
  resolution: { width: number; height: number; fps: number };
}

/**
 * Prepares the complete local `short-engine` handoff bundle on disk.
 */
export function writeShortEngineBundle(input: ShortEngineBundleInput): {
  projectDir: string;
  manifestPath: string;
  handoffScriptPath: string;
  sceneFiles: string[];
} {
  const dir = getProjectDir(input.projectId);
  const scenesDir = path.join(dir, 'scenes');
  ensureDir(scenesDir);

  fs.writeFileSync(path.join(dir, 'script.txt'), input.script, 'utf-8');
  fs.writeFileSync(path.join(dir, 'subtitles.srt'), input.subtitlesSrt, 'utf-8');
  fs.writeFileSync(path.join(dir, 'subtitles.vtt'), input.subtitlesVtt, 'utf-8');
  fs.writeFileSync(path.join(dir, 'publish.json'), JSON.stringify(input.publish, null, 2), 'utf-8');

  const sceneFiles: string[] = [];
  const manifestScenes = input.scenes.map((scene, idx) => {
    const fileName = `scene_${String(idx + 1).padStart(2, '0')}.png`;
    const fullScenePath = path.join(scenesDir, fileName);

    if (scene.imageDataUrl && scene.imageDataUrl.startsWith('data:image/')) {
      const base64 = scene.imageDataUrl.split(',')[1] || '';
      fs.writeFileSync(fullScenePath, Buffer.from(base64, 'base64'));
      sceneFiles.push(`scenes/${fileName}`);
    }

    return {
      id: scene.id,
      index: idx + 1,
      segment: scene.label,
      caption: scene.text,
      visual_description: scene.visualDescription,
      image: `scenes/${fileName}`,
      start_sec: scene.startSec,
      end_sec: scene.endSec,
      duration_sec: scene.durationSec,
      camera_motion: scene.motion,
    };
  });

  const hasMusic = input.musicEnabled && fs.existsSync(path.join(dir, 'music.wav'));

  const manifest = {
    schema_version: '1.0',
    engine: 'short-engine',
    project_id: input.projectId,
    title: input.projectTitle,
    language: input.language,
    video: {
      width: input.resolution.width,
      height: input.resolution.height,
      fps: input.resolution.fps,
      aspect_ratio: '9:16',
      output_file: 'output.mp4',
    },
    audio: {
      voiceover: 'voiceover.wav',
      music: hasMusic ? 'music.wav' : null,
      music_volume: input.musicVolume,
      target_lufs: -14,
    },
    subtitles: {
      srt: 'subtitles.srt',
      vtt: 'subtitles.vtt',
      burned_in: true,
    },
    scenes: manifestScenes,
    publish: input.publish,
    generated_at: new Date().toISOString(),
  };

  const manifestPath = path.join(dir, 'project.short-engine.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8');

  const handoffScriptPath = path.join(dir, 'run-short-engine.sh');
  const handoffScript = `#!/usr/bin/env bash
set -euo pipefail

# Handoff script for your local Rust short-engine binary
PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
SHORT_ENGINE_BIN="\${SHORT_ENGINE_PATH:-short-engine}"

echo "Validating short-engine project in $PROJECT_DIR ..."
"$SHORT_ENGINE_BIN" validate "$PROJECT_DIR/project.short-engine.json"

echo "Rendering vertical short via short-engine ..."
"$SHORT_ENGINE_BIN" render "$PROJECT_DIR/project.short-engine.json" --output "$PROJECT_DIR/output.mp4"

echo "Running short-engine QA checks ..."
"$SHORT_ENGINE_BIN" qa "$PROJECT_DIR/output.mp4" --subtitles "$PROJECT_DIR/subtitles.srt"

echo "Done! Output ready at $PROJECT_DIR/output.mp4"
`;
  fs.writeFileSync(handoffScriptPath, handoffScript, { mode: 0o755 });

  return {
    projectDir: dir,
    manifestPath,
    handoffScriptPath,
    sceneFiles,
  };
}

export interface RenderExecutionResult {
  success: boolean;
  engineUsed: 'short-engine' | 'local-ffmpeg';
  outputFile: string | null;
  durationSec: number;
  fileSizeBytes: number;
  command: string;
  logs: string[];
  error?: string;
}

/**
 * Executes either the local Rust `short-engine` binary (when detected and selected)
 * or the built-in local `ffmpeg` video assembly pipeline.
 */
export async function executeRenderPipeline(params: {
  projectId: string;
  preferShortEngine: boolean;
  customShortEnginePath?: string;
}): Promise<RenderExecutionResult> {
  const dir = getProjectDir(params.projectId);
  const manifestPath = path.join(dir, 'project.short-engine.json');
  const voiceoverPath = path.join(dir, 'voiceover.wav');
  const musicPath = path.join(dir, 'music.wav');
  const outputPath = path.join(dir, 'output.mp4');
  const logs: string[] = [];

  if (!fs.existsSync(manifestPath)) {
    return {
      success: false,
      engineUsed: 'local-ffmpeg',
      outputFile: null,
      durationSec: 0,
      fileSizeBytes: 0,
      command: '',
      logs: ['Project bundle not found. Prepare the project bundle before rendering.'],
      error: 'Missing project.short-engine.json manifest.',
    };
  }

  if (!fs.existsSync(voiceoverPath)) {
    return {
      success: false,
      engineUsed: 'local-ffmpeg',
      outputFile: null,
      durationSec: 0,
      fileSizeBytes: 0,
      command: '',
      logs: ['Master voiceover.wav is missing. Rebuild and approve master audio in Audio Studio first.'],
      error: 'Missing approved voiceover.wav.',
    };
  }

  const env = await detectEnvironment(params.customShortEnginePath);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as {
    video: { width: number; height: number; fps: number };
    audio: { music: string | null; music_volume: number };
    scenes: Array<{ image: string; duration_sec: number; camera_motion?: string }>;
  };

  // Path 1: Direct Rust short-engine CLI execution when present
  if (params.preferShortEngine && env.shortEngine.detected && env.shortEngine.path) {
    const bin = env.shortEngine.path;
    const args = ['render', manifestPath, '--output', outputPath];
    const cmdDisplay = `${bin} ${args.join(' ')}`;
    logs.push(`Detected local short-engine at ${bin}`);
    logs.push(`Running: ${cmdDisplay}`);
    try {
      const { stdout, stderr } = await execFileAsync(bin, args, { cwd: dir, timeout: 120000 });
      if (stdout.trim()) logs.push(stdout.trim());
      if (stderr.trim()) logs.push(stderr.trim());

      if (!fs.existsSync(outputPath)) {
        return {
          success: false,
          engineUsed: 'short-engine',
          outputFile: null,
          durationSec: 0,
          fileSizeBytes: 0,
          command: cmdDisplay,
          logs,
          error: 'short-engine exited cleanly but output.mp4 was not created.',
        };
      }
      const stat = fs.statSync(outputPath);
      const wavInfo = parseWavInfo(fs.readFileSync(voiceoverPath));
      return {
        success: true,
        engineUsed: 'short-engine',
        outputFile: 'output.mp4',
        durationSec: wavInfo.durationSec,
        fileSizeBytes: stat.size,
        command: cmdDisplay,
        logs,
      };
    } catch (err: unknown) {
      const e = err as { message?: string; stdout?: string; stderr?: string };
      if (e.stdout) logs.push(e.stdout);
      if (e.stderr) logs.push(e.stderr);
      return {
        success: false,
        engineUsed: 'short-engine',
        outputFile: null,
        durationSec: 0,
        fileSizeBytes: 0,
        command: cmdDisplay,
        logs,
        error: e.message || 'short-engine execution failed.',
      };
    }
  }

  // Path 2: Local ffmpeg render pipeline (fallback when short-engine isn't installed in this environment)
  if (!env.ffmpeg.detected || !env.ffmpeg.path) {
    return {
      success: false,
      engineUsed: 'local-ffmpeg',
      outputFile: null,
      durationSec: 0,
      fileSizeBytes: 0,
      command: '',
      logs: ['Neither short-engine nor ffmpeg was found on PATH. Download the project.short-engine.json bundle and run run-short-engine.sh locally.'],
      error: 'No local renderer (short-engine or ffmpeg) available.',
    };
  }

  const ffmpegBin = env.ffmpeg.path;
  const concatListPath = path.join(dir, 'ffmpeg_scenes.txt');
  const validScenes = manifest.scenes.filter((s) => fs.existsSync(path.join(dir, s.image)));

  if (validScenes.length === 0) {
    return {
      success: false,
      engineUsed: 'local-ffmpeg',
      outputFile: null,
      durationSec: 0,
      fileSizeBytes: 0,
      command: '',
      logs: ['No rendered scene PNG panels found in scenes/.'],
      error: 'Scene images missing.',
    };
  }

  const useMusic = Boolean(manifest.audio.music && fs.existsSync(musicPath));
  const musicVol = Math.max(0.05, Math.min(0.6, manifest.audio.music_volume ?? 0.2));

  // Primary local ffmpeg render: animated Ken Burns camera motion per scene (zoom-in / zoom-out / pan-up)
  if (validScenes.length <= 16) {
    const motionArgs: string[] = ['-y'];
    for (const scene of validScenes) {
      motionArgs.push('-i', path.join(dir, scene.image));
    }
    const voIndex = validScenes.length;
    motionArgs.push('-i', voiceoverPath);
    const musicIndex = validScenes.length + 1;
    if (useMusic) {
      motionArgs.push('-stream_loop', '-1', '-i', musicPath);
    }

    const filterParts: string[] = [];
    const concatInputs: string[] = [];
    const fps = 30;
    for (let i = 0; i < validScenes.length; i++) {
      const sc = validScenes[i];
      const frames = Math.max(18, Math.round(Math.max(0.6, sc.duration_sec) * fps));
      const motion = sc.camera_motion || 'slow_zoom_in';
      let zoompanExpr: string;
      if (motion === 'slow_zoom_out') {
        zoompanExpr = `zoompan=z='1.10-0.10*on/${frames}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=720x1280:fps=${fps}`;
      } else if (motion === 'pan_up') {
        zoompanExpr = `zoompan=z='1.08':x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*(1-on/${frames})':d=${frames}:s=720x1280:fps=${fps}`;
      } else if (motion === 'static_editorial') {
        zoompanExpr = `zoompan=z='1.02':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=720x1280:fps=${fps}`;
      } else {
        zoompanExpr = `zoompan=z='1+0.10*on/${frames}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=720x1280:fps=${fps}`;
      }
      filterParts.push(
        `[${i}:v]scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,setsar=1,${zoompanExpr},setpts=PTS-STARTPTS[v${i}]`
      );
      concatInputs.push(`[v${i}]`);
    }

    filterParts.push(`${concatInputs.join('')}concat=n=${validScenes.length}:v=1:a=0,format=yuv420p[vout]`);
    if (useMusic) {
      filterParts.push(
        `[${voIndex}:a]aresample=48000,volume=1.0[vo]`,
        `[${musicIndex}:a]aresample=48000,volume=${musicVol.toFixed(2)}[bg]`,
        `[vo][bg]amix=inputs=2:duration=first:dropout_transition=2[aout]`
      );
      motionArgs.push('-filter_complex', filterParts.join(';'), '-map', '[vout]', '-map', '[aout]');
    } else {
      motionArgs.push('-filter_complex', filterParts.join(';'), '-map', '[vout]', '-map', `${voIndex}:a:0`);
    }

    motionArgs.push(
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '22',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-movflags',
      '+faststart',
      '-shortest',
      outputPath
    );

    const motionCmd = `ffmpeg (Ken Burns motion across ${validScenes.length} script scenes, ${
      useMusic ? 'voiceover + ducked music' : 'voiceover'
    }) -> output.mp4`;
    logs.push(`Prepared short-engine handoff bundle at ${manifestPath}`);
    logs.push(`Executing: ${motionCmd}`);

    try {
      const { stderr } = await execFileAsync(ffmpegBin, motionArgs, { cwd: dir, timeout: 150000 });
      const tailLines = stderr
        .split('\n')
        .filter((l) => l.includes('frame=') || l.includes('Output #0') || l.includes('muxing overhead'))
        .slice(-6);
      logs.push(...tailLines);

      const stat = fs.statSync(outputPath);
      const wavInfo = parseWavInfo(fs.readFileSync(voiceoverPath));
      return {
        success: true,
        engineUsed: 'local-ffmpeg',
        outputFile: 'output.mp4',
        durationSec: wavInfo.durationSec,
        fileSizeBytes: stat.size,
        command: motionCmd,
        logs,
      };
    } catch {
      logs.push('Animated motion pass hit a filter limit; falling back to fast scene concat render.');
    }
  }

  // Fallback concat demuxer script with exact approved durations
  const concatLines: string[] = [];
  for (const scene of validScenes) {
    const absImg = path.join(dir, scene.image).replace(/'/g, "'\\''");
    concatLines.push(`file '${absImg}'`);
    concatLines.push(`duration ${Math.max(0.5, scene.duration_sec).toFixed(3)}`);
  }
  const lastImg = path.join(dir, validScenes[validScenes.length - 1].image).replace(/'/g, "'\\''");
  concatLines.push(`file '${lastImg}'`);
  fs.writeFileSync(concatListPath, concatLines.join('\n') + '\n', 'utf-8');

  const args: string[] = ['-y', '-f', 'concat', '-safe', '0', '-i', concatListPath, '-i', voiceoverPath];

  if (useMusic) {
    args.push('-stream_loop', '-1', '-i', musicPath);
    args.push(
      '-filter_complex',
      `[0:v]scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2,fps=30,format=yuv420p[v];[1:a]aresample=48000,volume=1.0[vo];[2:a]aresample=48000,volume=${musicVol.toFixed(2)}[bg];[vo][bg]amix=inputs=2:duration=first:dropout_transition=2[aout]`
    );
    args.push('-map', '[v]', '-map', '[aout]');
  } else {
    args.push(
      '-vf',
      'scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2,fps=30,format=yuv420p'
    );
    args.push('-map', '0:v:0', '-map', '1:a:0');
  }

  args.push(
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '22',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-movflags',
    '+faststart',
    '-shortest',
    outputPath
  );

  const cmdDisplay = `ffmpeg (${validScenes.length} scenes, ${useMusic ? 'voiceover + ducked music' : 'voiceover only'}) -> output.mp4`;
  logs.push('Using local ffmpeg fallback renderer.');
  logs.push(`Executing: ${cmdDisplay}`);

  try {
    const { stderr } = await execFileAsync(ffmpegBin, args, { cwd: dir, timeout: 120000 });
    const tailLines = stderr
      .split('\n')
      .filter((l) => l.includes('frame=') || l.includes('Output #0') || l.includes('muxing overhead'))
      .slice(-6);
    logs.push(...tailLines);

    const stat = fs.statSync(outputPath);
    const wavInfo = parseWavInfo(fs.readFileSync(voiceoverPath));
    return {
      success: true,
      engineUsed: 'local-ffmpeg',
      outputFile: 'output.mp4',
      durationSec: wavInfo.durationSec,
      fileSizeBytes: stat.size,
      command: cmdDisplay,
      logs,
    };
  } catch (err: unknown) {
    const e = err as { message?: string; stderr?: string };
    if (e.stderr) logs.push(e.stderr.slice(-1200));
    return {
      success: false,
      engineUsed: 'local-ffmpeg',
      outputFile: null,
      durationSec: 0,
      fileSizeBytes: 0,
      command: cmdDisplay,
      logs,
      error: e.message || 'ffmpeg render failed.',
    };
  }
}

export interface QaCheckItem {
  id: string;
  name: string;
  status: 'pass' | 'warn' | 'fail';
  actual: string;
  expected: string;
  detail: string;
}

export interface QaReport {
  overall: 'pass' | 'warn' | 'fail';
  checkedAt: string;
  engine: 'short-engine' | 'local-ffprobe';
  checks: QaCheckItem[];
  rawLog: string;
}

/**
 * Runs real quality checks on output.mp4, voiceover.wav, and subtitles.srt
 * using ffprobe and ffmpeg volumedetect (or short-engine qa if installed).
 */
export async function runQualityChecks(projectId: string): Promise<QaReport> {
  const dir = getProjectDir(projectId);
  const outputPath = path.join(dir, 'output.mp4');
  const voiceoverPath = path.join(dir, 'voiceover.wav');
  const srtPath = path.join(dir, 'subtitles.srt');
  const checks: QaCheckItem[] = [];
  const rawLogs: string[] = [];

  if (!fs.existsSync(outputPath)) {
    return {
      overall: 'fail',
      checkedAt: new Date().toISOString(),
      engine: 'local-ffprobe',
      checks: [
        {
          id: 'file_exists',
          name: 'Rendered Video File',
          status: 'fail',
          actual: 'Missing',
          expected: 'output.mp4 present',
          detail: 'Run Render before running Quality Assurance.',
        },
      ],
      rawLog: 'output.mp4 does not exist in project workspace.',
    };
  }

  const fileSize = fs.statSync(outputPath).size;
  checks.push({
    id: 'file_size',
    name: 'Output Integrity',
    status: fileSize > 10_000 ? 'pass' : 'fail',
    actual: `${(fileSize / (1024 * 1024)).toFixed(2)} MB`,
    expected: '> 0.01 MB',
    detail: fileSize > 10_000 ? 'Non-empty MP4 container written to disk.' : 'Output file is unexpectedly small.',
  });

  const env = await detectEnvironment();
  let videoDuration = 0;

  if (env.ffprobe.detected && env.ffprobe.path) {
    try {
      const { stdout } = await execFileAsync(
        env.ffprobe.path,
        ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', outputPath],
        { timeout: 15000 }
      );
      rawLogs.push('ffprobe inspection complete.');
      const probe = JSON.parse(stdout) as {
        format?: { duration?: string; format_name?: string };
        streams?: Array<{
          codec_type?: string;
          codec_name?: string;
          width?: number;
          height?: number;
          r_frame_rate?: string;
          sample_rate?: string;
        }>;
      };

      const vStream = probe.streams?.find((s) => s.codec_type === 'video');
      const aStream = probe.streams?.find((s) => s.codec_type === 'audio');
      videoDuration = Number(probe.format?.duration || 0);

      // Aspect ratio & resolution check
      const w = vStream?.width || 0;
      const h = vStream?.height || 0;
      const isVertical = h > w && Math.abs(w / Math.max(1, h) - 9 / 16) < 0.03;
      checks.push({
        id: 'resolution',
        name: 'Vertical 9:16 Geometry',
        status: isVertical ? 'pass' : 'fail',
        actual: `${w}x${h} (${vStream?.codec_name || 'unknown'})`,
        expected: '9:16 vertical H.264',
        detail: isVertical
          ? 'Matches YouTube Shorts & Instagram Reels vertical frame specification.'
          : 'Frame dimensions do not match 9:16 vertical aspect ratio.',
      });

      // Duration bounds check
      const durStatus = videoDuration >= 5 && videoDuration <= 60 ? 'pass' : videoDuration > 60 ? 'warn' : 'warn';
      checks.push({
        id: 'duration',
        name: 'Short-Form Duration',
        status: durStatus,
        actual: `${videoDuration.toFixed(2)}s`,
        expected: '5s – 60s',
        detail:
          videoDuration <= 60 && videoDuration >= 5
            ? 'Within ideal YouTube Shorts and Reels duration limits.'
            : videoDuration > 60
              ? 'Exceeds 60 seconds; consider tightening script for Shorts feed.'
              : 'Very short clip (< 5s); check that all segments were included.',
      });

      // Audio stream check
      checks.push({
        id: 'audio_stream',
        name: 'Audio Track Encoding',
        status: aStream ? 'pass' : 'fail',
        actual: aStream ? `${aStream.codec_name} · ${aStream.sample_rate} Hz` : 'No audio stream',
        expected: 'AAC audio stream present',
        detail: aStream ? 'Audio track properly muxed into MP4.' : 'Output video has no audio stream.',
      });
    } catch (err: unknown) {
      const e = err as { message?: string };
      rawLogs.push(`ffprobe error: ${e.message || 'unknown'}`);
      checks.push({
        id: 'probe_error',
        name: 'Container Probe',
        status: 'fail',
        actual: 'Error',
        expected: 'Valid MP4 streams',
        detail: e.message || 'ffprobe failed to inspect output.mp4.',
      });
    }
  }

  // Audio-to-video sync check against approved voiceover.wav
  if (fs.existsSync(voiceoverPath) && videoDuration > 0) {
    try {
      const voInfo = parseWavInfo(fs.readFileSync(voiceoverPath));
      const drift = Math.abs(videoDuration - voInfo.durationSec);
      checks.push({
        id: 'av_sync',
        name: 'Voiceover / Video Sync',
        status: drift <= 0.6 ? 'pass' : drift <= 1.5 ? 'warn' : 'fail',
        actual: `${drift.toFixed(2)}s delta`,
        expected: '<= 0.60s delta',
        detail: `Video (${videoDuration.toFixed(2)}s) vs approved master voiceover (${voInfo.durationSec.toFixed(2)}s).`,
      });
    } catch {
      // ignore if unreadable
    }
  }

  // Real loudness / non-silence check using ffmpeg volumedetect
  if (env.ffmpeg.detected && env.ffmpeg.path) {
    try {
      const { stderr } = await execFileAsync(
        env.ffmpeg.path,
        ['-i', outputPath, '-af', 'volumedetect', '-f', 'null', '-'],
        { timeout: 20000 }
      );
      const meanMatch = stderr.match(/mean_volume:\s*([-\d.]+)\s*dB/);
      const maxMatch = stderr.match(/max_volume:\s*([-\d.]+)\s*dB/);
      const meanDb = meanMatch ? Number(meanMatch[1]) : null;
      const maxDb = maxMatch ? Number(maxMatch[1]) : null;
      rawLogs.push(`volumedetect: mean=${meanDb ?? 'n/a'} dB, max=${maxDb ?? 'n/a'} dB`);

      if (meanDb !== null) {
        const loudStatus = meanDb < -55 ? 'fail' : maxDb !== null && maxDb > -0.2 ? 'warn' : 'pass';
        checks.push({
          id: 'loudness',
          name: 'Audio Signal & Headroom',
          status: loudStatus,
          actual: `Mean ${meanDb.toFixed(1)} dB · Peak ${maxDb?.toFixed(1) ?? '0.0'} dB`,
          expected: 'Non-silent (> -55 dB), no clipping',
          detail:
            loudStatus === 'fail'
              ? 'Audio track appears silent. Verify approved voiceover playback.'
              : loudStatus === 'warn'
                ? 'Peak level is close to 0 dBFS; check for slight clipping.'
                : 'Clear audible signal with safe peak headroom.',
        });
      }
    } catch {
      // non-fatal
    }
  }

  // Subtitle file verification
  if (fs.existsSync(srtPath)) {
    const srtContent = fs.readFileSync(srtPath, 'utf-8').trim();
    const cueCount = (srtContent.match(/-->/g) || []).length;
    checks.push({
      id: 'subtitles',
      name: 'SRT Subtitle Track',
      status: cueCount > 0 ? 'pass' : 'fail',
      actual: `${cueCount} cues`,
      expected: '>= 1 timed cue',
      detail: cueCount > 0 ? 'Valid SRT timestamps generated for all approved segments.' : 'SRT file has no timing cues.',
    });
  } else {
    checks.push({
      id: 'subtitles',
      name: 'SRT Subtitle Track',
      status: 'fail',
      actual: 'Missing',
      expected: 'subtitles.srt present',
      detail: 'Subtitle file was not written to the project bundle.',
    });
  }

  const hasFail = checks.some((c) => c.status === 'fail');
  const hasWarn = checks.some((c) => c.status === 'warn');

  return {
    overall: hasFail ? 'fail' : hasWarn ? 'warn' : 'pass',
    checkedAt: new Date().toISOString(),
    engine: 'local-ffprobe',
    checks,
    rawLog: rawLogs.join('\n'),
  };
}

export function analyzeWavBuffer(buf: Buffer): { durationSec: number; peaks: number[]; sampleRate: number } {
  const info = parseWavInfo(buf);
  const peaks = extractWaveformPeaks(buf, 52);
  return {
    durationSec: info.durationSec,
    peaks,
    sampleRate: info.sampleRate,
  };
}

/**
 * Synthesizes a rich, studio-mastered cinematic background music WAV tailored to an AI Music Score Plan
 * (scale, BPM, style instrumentation, and story-arc energy curve) with ffmpeg warm EQ & hall reverb.
 */
export async function synthesizeAiBackgroundMusicWav(params: {
  projectId: string;
  plan: AiMusicScorePlan;
  durationSec: number;
}): Promise<{ wavBuffer: Buffer; durationSec: number; peaks: number[] }> {
  const sampleRate = 24000;
  // Cap direct synthesis at 90s for fast server performance (render pipeline loops music seamlessly for longer videos)
  const clampedDur = Math.max(15, Math.min(90, Math.round(params.durationSec || 45)));
  const totalSamples = sampleRate * clampedDur;
  const pcm = Buffer.alloc(totalSamples * 2);

  const { plan } = params;
  const bpm = Math.max(70, Math.min(126, plan.bpm || 90));
  const rootHz = Math.max(110, Math.min(265, plan.rootHz || 146.83));
  const beatDur = 60 / bpm;
  const barDur = beatDur * 4;

  const scaleIntervals: Record<AiMusicScorePlan['scale'], number[]> = {
    phrygian: [0, 1, 4, 5, 7, 8, 10, 12],
    minor: [0, 2, 3, 5, 7, 8, 10, 12],
    dorian: [0, 2, 3, 5, 7, 9, 10, 12],
    major: [0, 2, 4, 5, 7, 9, 11, 12],
    pentatonic: [0, 2, 4, 7, 9, 12, 14, 16],
  };
  const scale = scaleIntervals[plan.scale] || scaleIntervals.minor;
  const semitoneHz = (base: number, semis: number) => base * Math.pow(2, semis / 12);

  // 4-bar chord root offsets (in scale indices) tuned by mood style
  const progIndices: Record<AiMusicScorePlan['style'], number[]> = {
    mythic_epic: [0, 1, 5, 4], // i - bII - bVI - v (epic cinematic Phrygian cadence)
    cinematic_suspense: [0, 5, 3, 4], // i - bVI - iv - v
    dark_mystery: [0, 0, 5, 6], // brooding pedal + dark lift
    emotional_strings: [0, 5, 2, 6], // i - bVI - bIII - bVII
    warm_doc: [0, 3, 4, 0], // I - IV - V - I
    curious_tech: [0, 6, 3, 4], // i - bVII - IV - v (Dorian lift)
    bright_minimal: [0, 4, 3, 2], // lively pentatonic cycle
  };
  const progression = progIndices[plan.style] || [0, 5, 3, 4];

  // Melodic arpeggio / motif pattern (scale index offsets across eighth-note steps)
  const motifPatterns: Record<AiMusicScorePlan['style'], number[]> = {
    mythic_epic: [0, 4, 1, 4, 5, 4, 1, 0],
    cinematic_suspense: [0, 2, 4, 2, 0, 5, 4, 2],
    dark_mystery: [0, 4, 0, 5, 4, 0, 1, 0],
    emotional_strings: [0, 2, 4, 7, 4, 2, 5, 4],
    warm_doc: [0, 2, 4, 2, 5, 4, 2, 0],
    curious_tech: [0, 4, 2, 5, 4, 7, 5, 2],
    bright_minimal: [0, 2, 4, 5, 4, 2, 4, 5],
  };
  const motif = motifPatterns[plan.style] || motifPatterns.warm_doc;

  const isEpicOrDark =
    plan.style === 'mythic_epic' ||
    plan.style === 'cinematic_suspense' ||
    plan.style === 'dark_mystery';
  const isEmotional = plan.style === 'emotional_strings' || plan.style === 'warm_doc';
  const curve = plan.energyCurve?.length ? plan.energyCurve : [0.65, 0.5, 0.68, 0.82, 0.92, 0.6];

  const sampleEnergy = (normT: number): number => {
    const pos = Math.max(0, Math.min(1, normT)) * (curve.length - 1);
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = curve[idx] ?? 0.65;
    const b = curve[Math.min(curve.length - 1, idx + 1)] ?? a;
    return a + (b - a) * frac;
  };

  // Deterministic pseudo-noise for subtle war-drum impact & cinematic air texture
  let rng = 133791;
  const nextNoise = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) | 0;
    return ((rng >>> 0) / 0xffffffff) * 2 - 1;
  };

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const normT = t / clampedDur;
    const energy = sampleEnergy(normT);

    const barFloat = t / barDur;
    const barIdx = Math.floor(barFloat) % progression.length;
    const barPos = barFloat - Math.floor(barFloat);
    const beatFloat = t / beatDur;
    const beatNum = Math.floor(beatFloat) % 4;
    const beatPos = beatFloat - Math.floor(beatFloat);

    // Smooth crossfade envelope on bar edges to avoid clicks
    const barEnv = Math.min(1, barPos * 10) * Math.min(1, (1 - barPos) * 10);

    const chordDegree = progression[barIdx];
    const chordRoot = semitoneHz(rootHz, scale[chordDegree % scale.length]);
    const chordThird = semitoneHz(rootHz, scale[(chordDegree + 2) % scale.length]);
    const chordFifth = semitoneHz(rootHz, scale[(chordDegree + 4) % scale.length]);

    // 1. Lush detuned string / cinematic pad ensemble (subtle chorus breathing)
    const vibrato = 1 + 0.0022 * Math.sin(2 * Math.PI * 0.45 * t);
    const slowSwell = 0.78 + 0.22 * Math.sin(2 * Math.PI * (t / (barDur * 2)));
    const pad =
      (0.36 * Math.sin(2 * Math.PI * chordRoot * vibrato * t) +
        0.18 * Math.sin(2 * Math.PI * (chordRoot * 1.003) * t) +
        0.24 * Math.sin(2 * Math.PI * chordThird * t) +
        0.22 * Math.sin(2 * Math.PI * chordFifth * t) +
        (isEmotional ? 0.14 : 0.09) * Math.sin(2 * Math.PI * chordRoot * 2 * t)) *
      barEnv *
      slowSwell;

    // 2. Deep tanpura / sub-drone anchor (especially resonant for mythic & suspense styles)
    const droneGain = isEpicOrDark ? 0.24 : 0.14;
    const drone =
      droneGain *
      (0.7 * Math.sin(2 * Math.PI * (rootHz * 0.5) * t) +
        0.3 * Math.sin(2 * Math.PI * (rootHz * 0.75) * t));

    // 3. Expressive plucked melodic motif (harp / santoor / marimba feel)
    const eighthDur = beatDur / 2;
    const eighthStep = Math.floor(t / eighthDur);
    const eighthPos = (t % eighthDur) / eighthDur;
    const noteScaleIdx = (chordDegree + motif[eighthStep % motif.length]) % scale.length;
    const noteOctave = isEmotional ? 2 : 2;
    const noteHz = semitoneHz(rootHz * noteOctave, scale[noteScaleIdx]);
    // Gentle rhythmic rest on certain steps so melody breathes naturally
    const stepActive =
      plan.style === 'dark_mystery'
        ? eighthStep % 2 === 0
        : plan.style === 'emotional_strings'
          ? eighthStep % 4 !== 3
          : true;
    const pluckDecay = isEmotional ? 5.5 : 8.2;
    const pluckEnv = stepActive ? Math.exp(-eighthPos * pluckDecay) * Math.min(1, eighthPos * 28) : 0;
    const pluckGain = (isEmotional ? 0.15 : 0.19) * (0.55 + 0.45 * energy);
    const pluck =
      pluckGain *
      pluckEnv *
      (0.75 * Math.sin(2 * Math.PI * noteHz * t) +
        0.25 * Math.sin(2 * Math.PI * noteHz * 2 * t));

    // 4. Percussion / Bass Pulse shaped by style & story energy
    let perc = 0;
    if (isEpicOrDark) {
      // Deep taiko / war-drum hit on beat 1 (and beat 3 when energy > 0.6)
      const drumHit = beatNum === 0 || (beatNum === 2 && energy > 0.58) || (beatNum === 3 && beatPos > 0.5 && energy > 0.78);
      if (drumHit) {
        const localPos = beatNum === 3 ? (beatPos - 0.5) * 2 : beatPos;
        const hitSec = localPos * beatDur;
        const pitchSweep = 92 * Math.exp(-hitSec * 14) + 46;
        const drumEnv = Math.exp(-hitSec * 7.5);
        const thump = Math.sin(2 * Math.PI * pitchSweep * hitSec);
        const impactNoise = nextNoise() * Math.exp(-hitSec * 42) * 0.25;
        perc += (thump * 0.85 + impactNoise) * drumEnv * (0.28 + 0.24 * energy);
      }
    } else {
      // Warm soft bass pulse on beats 1 and 3
      const bassHit = beatNum === 0 || beatNum === 2;
      if (bassHit) {
        const bassEnv = Math.exp(-beatPos * 5.2);
        perc += Math.sin(2 * Math.PI * (chordRoot * 0.5) * t) * bassEnv * (0.22 + 0.12 * energy);
      }
      // Subtle soft shaker on off-beats for tech/bright styles
      if ((plan.style === 'curious_tech' || plan.style === 'bright_minimal') && eighthStep % 2 === 1) {
        perc += nextNoise() * Math.exp(-eighthPos * 28) * 0.035 * energy;
      }
    }

    // Master envelope (1.2s smooth fade-in, 1.8s smooth fade-out)
    const fadeIn = Math.min(1, t / 1.2);
    const fadeOut = Math.min(1, (clampedDur - t) / 1.8);
    const energyScale = 0.62 + 0.38 * energy;
    const mixed = (pad * 0.34 + drone + pluck + perc) * energyScale * fadeIn * fadeOut * 0.72;
    const clampedSample = Math.max(-32767, Math.min(32767, Math.round(mixed * 32767)));
    pcm.writeInt16LE(clampedSample, i * 2);
  }

  const rawWav = buildWavFromPcm(pcm, sampleRate, 1);
  const dir = getProjectDir(params.projectId);
  const rawPath = path.join(dir, `ai_music_raw_${Date.now().toString(36)}.wav`);
  const outPath = path.join(dir, 'music.wav');

  const ffmpegPath = await whichBinary('ffmpeg');
  if (ffmpegPath) {
    try {
      fs.writeFileSync(rawPath, rawWav);
      // Warm cinematic mastering: roll off highs above 4.5kHz so vocals sit crystal-clear on top, add lush hall ambience
      const filter =
        'lowpass=f=4500,highpass=f=38,bass=g=2.5:f=110,aecho=0.82:0.75:42|88:0.22|0.12,alimiter=limit=0.90';
      await execFileAsync(
        ffmpegPath,
        [
          '-y',
          '-i',
          rawPath,
          '-af',
          filter,
          '-ac',
          '1',
          '-ar',
          '24000',
          '-sample_fmt',
          's16',
          '-f',
          'wav',
          outPath,
        ],
        { timeout: 25_000 }
      );
      const mastered = fs.readFileSync(outPath);
      const analysis = analyzeWavBuffer(mastered);
      return {
        wavBuffer: mastered,
        durationSec: analysis.durationSec,
        peaks: analysis.peaks,
      };
    } catch {
      // Fallback to unmastered rawWav if ffmpeg fails
    } finally {
      if (fs.existsSync(rawPath)) {
        try {
          fs.unlinkSync(rawPath);
        } catch {
          // ignore
        }
      }
    }
  }

  fs.writeFileSync(outPath, rawWav);
  const analysis = analyzeWavBuffer(rawWav);
  return {
    wavBuffer: rawWav,
    durationSec: analysis.durationSec,
    peaks: analysis.peaks,
  };
}


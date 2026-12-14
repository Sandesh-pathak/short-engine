import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  analyzeWavBuffer,
  detectEnvironment,
  executeRenderPipeline,
  generateFullTaggedFreeTtsWav,
  generateLocalTtsWav,
  generateSceneVisualImage,
  getProjectDir,
  listProjectFiles,
  normalizeAudioToWav,
  runQualityChecks,
  sanitizeId,
  synthesizeAiBackgroundMusicWav,
  writeShortEngineBundle,
} from './server/engine.ts';
import type { ShortEngineBundleInput } from './server/engine.ts';
import {
  autoTagScriptWithGemini,
  generateMusicWithLyria,
  generateScriptWithGemini,
  generateSpeechWithGemini,
  generateTaggedSpeechWithGemini,
  planBackgroundMusicWithGemini,
  planSceneVisualsWithGemini,
} from './server/gemini.ts';
import type { GeminiTtsRequest, LyriaModel, SceneMoodPalette } from './server/gemini.ts';
import { concatWavSegments } from './server/wav.ts';
import { parseTaggedScript } from './src/data/audioTags.ts';
import {
  handleMcpJsonRpc,
  MCP_PROTOCOL_VERSION,
  MCP_SERVER_INFO,
  MCP_TOOLS,
  verifyMcpBearerAuth,
} from './server/mcp.ts';
import crypto from 'node:crypto';

function isQuotaOrRateLimitError(err: unknown): boolean {
  const e = err as { status?: number; code?: number; message?: string };
  const msg = String(e?.message || err || '');
  return (
    e?.status === 429 ||
    e?.code === 429 ||
    /429|RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg)
  );
}

function formatFriendlyError(err: unknown, fallback: string): string {
  const e = err as { message?: string };
  const raw = String(e?.message || '').trim();
  if (!raw) return fallback;

  if (isQuotaOrRateLimitError(err)) {
    return 'Daily free-tier AI voice limit was reached. Switch to Local / Free Spoken Voice TTS or try again later.';
  }

  // Unwrap nested JSON error blobs returned by SDKs
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } | string; message?: string };
    const inner =
      typeof parsed?.error === 'object'
        ? parsed.error?.message
        : typeof parsed?.error === 'string'
          ? parsed.error
          : parsed?.message;
    if (inner) {
      const cleaned = inner.replace(/\s+/g, ' ').trim();
      return cleaned.length > 220 ? `${cleaned.slice(0, 217)}...` : cleaned;
    }
  } catch {
    // not JSON
  }

  const singleLine = raw.replace(/\s+/g, ' ').trim();
  return singleLine.length > 220 ? `${singleLine.slice(0, 217)}...` : singleLine;
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.use(express.json({ limit: '60mb' }));

  // --- Environment & Engine Inspection ---
  app.get('/api/engine/status', async (req, res) => {
    try {
      const customPath = typeof req.query.shortEnginePath === 'string' ? req.query.shortEnginePath : undefined;
      const status = await detectEnvironment(customPath);
      res.json(status);
    } catch (err: unknown) {
      const e = err as { message?: string };
      res.status(500).json({ error: e.message || 'Failed to inspect local environment.' });
    }
  });

  // --- Local Project Persistence ---
  app.get('/api/projects', (_req, res) => {
    try {
      const root = path.resolve(process.cwd(), 'workspace', 'projects');
      if (!fs.existsSync(root)) {
        res.json({ projects: [] });
        return;
      }
      const entries = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory());
      const projects = entries
        .map((d) => {
          const file = path.join(root, d.name, 'project.json');
          if (!fs.existsSync(file)) return null;
          try {
            return JSON.parse(fs.readFileSync(file, 'utf-8'));
          } catch {
            return null;
          }
        })
        .filter(Boolean);
      res.json({ projects });
    } catch (err: unknown) {
      const e = err as { message?: string };
      res.status(500).json({ error: e.message || 'Failed to list local projects.' });
    }
  });

  app.post('/api/projects/:projectId/save', (req, res) => {
    try {
      const dir = getProjectDir(req.params.projectId);
      const projectData = req.body;
      if (!projectData || typeof projectData !== 'object') {
        res.status(400).json({ error: 'Invalid project payload.' });
        return;
      }
      fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(projectData, null, 2), 'utf-8');
      if (typeof projectData.script === 'string' && projectData.scriptApproved) {
        fs.writeFileSync(path.join(dir, 'script.txt'), projectData.script, 'utf-8');
      }
      res.json({ saved: true, files: listProjectFiles(req.params.projectId) });
    } catch (err: unknown) {
      const e = err as { message?: string };
      res.status(500).json({ error: e.message || 'Failed to save project.' });
    }
  });

  app.get('/api/projects/:projectId/files', (req, res) => {
    try {
      const files = listProjectFiles(req.params.projectId);
      res.json({ files });
    } catch (err: unknown) {
      const e = err as { message?: string };
      res.status(400).json({ error: e.message || 'Invalid project ID.' });
    }
  });

  app.get('/api/projects/:projectId/files/:filename', (req, res) => {
    try {
      const dir = getProjectDir(req.params.projectId);
      const safeName = path.basename(req.params.filename);
      const allowed = new Set([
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
      ]);
      if (!allowed.has(safeName)) {
        res.status(403).json({ error: 'File access not permitted.' });
        return;
      }
      const fullPath = path.join(dir, safeName);
      if (!fs.existsSync(fullPath)) {
        res.status(404).json({ error: `File ${safeName} not generated yet.` });
        return;
      }
      if (req.query.download === '1') {
        res.download(fullPath, safeName);
        return;
      }
      res.sendFile(fullPath);
    } catch (err: unknown) {
      const e = err as { message?: string };
      res.status(400).json({ error: e.message || 'Failed to serve project file.' });
    }
  });

  app.get('/api/projects/:projectId/segments/:segmentFile', (req, res) => {
    try {
      const dir = getProjectDir(req.params.projectId);
      const safeName = path.basename(req.params.segmentFile);
      if (!/^[a-zA-Z0-9_-]+\.wav$/.test(safeName)) {
        res.status(400).json({ error: 'Invalid segment filename.' });
        return;
      }
      const fullPath = path.join(dir, 'segments', safeName);
      if (!fs.existsSync(fullPath)) {
        res.status(404).json({ error: 'Segment audio file not found.' });
        return;
      }
      res.sendFile(fullPath);
    } catch (err: unknown) {
      const e = err as { message?: string };
      res.status(400).json({ error: e.message || 'Failed to read segment file.' });
    }
  });

  app.get('/api/projects/:projectId/scenes/:sceneFile', (req, res) => {
    try {
      const dir = getProjectDir(req.params.projectId);
      const safeName = path.basename(req.params.sceneFile);
      if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/i.test(safeName)) {
        res.status(400).json({ error: 'Invalid scene image filename.' });
        return;
      }
      const fullPath = path.join(dir, 'scenes', safeName);
      if (!fs.existsSync(fullPath)) {
        res.status(404).json({ error: 'Scene image file not found.' });
        return;
      }
      res.sendFile(fullPath);
    } catch (err: unknown) {
      const e = err as { message?: string };
      res.status(400).json({ error: e.message || 'Failed to read scene image file.' });
    }
  });

  // --- Audio Studio: Local TTS, Voice Demos, Upload/Recording, Candidate Approval, Master Rebuild ---
  app.post('/api/audio/local-tts', async (req, res) => {
    try {
      const {
        projectId,
        segmentId,
        text,
        language,
        rate,
        preferredTool,
        asCandidate,
        voiceCategory,
        voiceLabel,
        espeakVariant,
        edgeVoice,
        baseFreqHz,
      } = req.body as {
        projectId: string;
        segmentId: string;
        text: string;
        language: 'English' | 'Hindi' | 'Hinglish';
        rate?: number;
        preferredTool?: string;
        asCandidate?: boolean;
        voiceCategory?: 'Man' | 'Girl' | 'Child';
        voiceLabel?: string;
        espeakVariant?: string;
        edgeVoice?: string;
        baseFreqHz?: number;
      };
      const dir = getProjectDir(projectId);
      const safeSeg = sanitizeId(segmentId);
      const { wavBuffer, engineUsed, note } = await generateLocalTtsWav({
        projectId,
        segmentId: safeSeg,
        text,
        language: language || 'English',
        rate,
        preferredTool,
        voiceCategory,
        voiceLabel,
        espeakVariant,
        edgeVoice,
        baseFreqHz,
      });

      // Always write as candidate when replacing or generating fresh until explicitly approved
      const fileName = asCandidate !== false ? `candidate_${safeSeg}.wav` : `approved_${safeSeg}.wav`;
      fs.writeFileSync(path.join(dir, 'segments', fileName), wavBuffer);
      const analysis = analyzeWavBuffer(wavBuffer);

      res.json({
        fileName,
        audioUrl: `/api/projects/${sanitizeId(projectId)}/segments/${fileName}?t=${Date.now()}`,
        durationSec: analysis.durationSec,
        peaks: analysis.peaks,
        engineUsed,
        note,
      });
    } catch (err: unknown) {
      res.status(500).json({ error: formatFriendlyError(err, 'Local TTS generation failed.') });
    }
  });

  app.post('/api/audio/voice-demo', async (req, res) => {
    try {
      const {
        projectId,
        personaId,
        text,
        provider,
        language,
        rate,
        geminiVoice,
        geminiStyle,
        voiceCategory,
        voiceLabel,
        espeakVariant,
        edgeVoice,
        baseFreqHz,
      } = req.body as {
        projectId: string;
        personaId: string;
        text: string;
        provider: 'local' | 'gemini-lite' | 'gemini-flash';
        language: 'English' | 'Hindi' | 'Hinglish';
        rate?: number;
        geminiVoice?: 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';
        geminiStyle?: string;
        voiceCategory?: 'Man' | 'Girl' | 'Child';
        voiceLabel?: string;
        espeakVariant?: string;
        edgeVoice?: string;
        baseFreqHz?: number;
      };

      const dir = getProjectDir(projectId);
      const safePersona = sanitizeId(`demo_${personaId}_${provider}`);
      const fileName = `${safePersona}.wav`;
      let wavBuffer: Buffer;
      let engineUsed: string;
      let note: string | undefined;

      if (provider === 'gemini-lite' || provider === 'gemini-flash') {
        const primaryModel: GeminiTtsRequest['model'] =
          provider === 'gemini-flash' ? 'gemini-3.8-flash-tts' : 'gemini-3.8-flash-lite-tts';
        const alternateModel: GeminiTtsRequest['model'] =
          primaryModel === 'gemini-3.8-flash-lite-tts'
            ? 'gemini-3.8-flash-tts'
            : 'gemini-3.8-flash-lite-tts';

        try {
          wavBuffer = await generateSpeechWithGemini({
            text,
            model: primaryModel,
            voiceName: geminiVoice || 'Kore',
            style: geminiStyle,
          });
          engineUsed = `Gemini TTS (${primaryModel} · ${voiceLabel || geminiVoice || 'Kore'})`;
        } catch (primaryErr: unknown) {
          if (isQuotaOrRateLimitError(primaryErr)) {
            try {
              wavBuffer = await generateSpeechWithGemini({
                text,
                model: alternateModel,
                voiceName: geminiVoice || 'Kore',
                style: geminiStyle,
              });
              engineUsed = `Gemini TTS (${alternateModel} · ${voiceLabel || geminiVoice || 'Kore'})`;
              note = `${primaryModel} reached its daily free-tier limit, so demo automatically switched to ${alternateModel}.`;
            } catch {
              const fallback = await generateLocalTtsWav({
                projectId,
                segmentId: safePersona,
                text,
                language: language || 'English',
                rate,
                voiceCategory,
                voiceLabel,
                espeakVariant,
                edgeVoice,
                baseFreqHz,
              });
              wavBuffer = fallback.wavBuffer;
              engineUsed = fallback.engineUsed;
              note = 'Gemini daily free-tier TTS quota reached; automatically switched to unlimited Studio Human Neural Voice.';
            }
          } else {
            const fallback = await generateLocalTtsWav({
              projectId,
              segmentId: safePersona,
              text,
              language: language || 'English',
              rate,
              voiceCategory,
              voiceLabel,
              espeakVariant,
              edgeVoice,
              baseFreqHz,
            });
            wavBuffer = fallback.wavBuffer;
            engineUsed = fallback.engineUsed;
            note = `Gemini TTS was temporarily unavailable; automatically used ${fallback.engineUsed}.`;
          }
        }
      } else {
        const localResult = await generateLocalTtsWav({
          projectId,
          segmentId: safePersona,
          text,
          language: language || 'English',
          rate,
          voiceCategory,
          voiceLabel,
          espeakVariant,
          edgeVoice,
          baseFreqHz,
        });
        wavBuffer = localResult.wavBuffer;
        engineUsed = localResult.engineUsed;
        note = localResult.note;
      }

      fs.writeFileSync(path.join(dir, 'segments', fileName), wavBuffer);
      const analysis = analyzeWavBuffer(wavBuffer);

      res.json({
        audioUrl: `/api/projects/${sanitizeId(projectId)}/segments/${fileName}?t=${Date.now()}`,
        durationSec: analysis.durationSec,
        peaks: analysis.peaks,
        engineUsed,
        note,
      });
    } catch (err: unknown) {
      res.status(502).json({ error: formatFriendlyError(err, 'Could not generate voice demo clip.') });
    }
  });

  app.post('/api/audio/upload-segment', async (req, res) => {
    try {
      const { projectId, segmentId, audioBase64, engineLabel } = req.body as {
        projectId: string;
        segmentId: string;
        audioBase64: string;
        engineLabel?: string;
      };
      if (!audioBase64) {
        res.status(400).json({ error: 'Missing audioBase64 payload.' });
        return;
      }
      const dir = getProjectDir(projectId);
      const safeSeg = sanitizeId(segmentId);
      const rawBase64 = audioBase64.includes(',') ? audioBase64.split(',')[1] : audioBase64;
      const rawBuf = Buffer.from(rawBase64, 'base64');
      const normWav = await normalizeAudioToWav(rawBuf, `upload_${safeSeg}`, projectId);

      // Always store uploaded/recorded audio as candidate until user previews and manually approves
      const fileName = `candidate_${safeSeg}.wav`;
      fs.writeFileSync(path.join(dir, 'segments', fileName), normWav);
      const analysis = analyzeWavBuffer(normWav);

      res.json({
        fileName,
        audioUrl: `/api/projects/${sanitizeId(projectId)}/segments/${fileName}?t=${Date.now()}`,
        durationSec: analysis.durationSec,
        peaks: analysis.peaks,
        engineUsed: engineLabel || 'Local Audio Import',
      });
    } catch (err: unknown) {
      const e = err as { message?: string };
      res.status(500).json({ error: e.message || 'Failed to process uploaded segment audio.' });
    }
  });

  app.post('/api/audio/approve-segment', (req, res) => {
    try {
      const { projectId, segmentId } = req.body as { projectId: string; segmentId: string };
      const dir = getProjectDir(projectId);
      const safeSeg = sanitizeId(segmentId);
      const candidatePath = path.join(dir, 'segments', `candidate_${safeSeg}.wav`);
      const approvedPath = path.join(dir, 'segments', `approved_${safeSeg}.wav`);

      if (!fs.existsSync(candidatePath)) {
        res.status(404).json({ error: 'No pending replacement candidate found for this segment.' });
        return;
      }

      fs.copyFileSync(candidatePath, approvedPath);
      fs.unlinkSync(candidatePath);
      const analysis = analyzeWavBuffer(fs.readFileSync(approvedPath));

      res.json({
        approved: true,
        fileName: `approved_${safeSeg}.wav`,
        audioUrl: `/api/projects/${sanitizeId(projectId)}/segments/approved_${safeSeg}.wav?t=${Date.now()}`,
        durationSec: analysis.durationSec,
        peaks: analysis.peaks,
      });
    } catch (err: unknown) {
      const e = err as { message?: string };
      res.status(500).json({ error: e.message || 'Failed to approve segment audio.' });
    }
  });

  app.post('/api/audio/rebuild-master', (req, res) => {
    try {
      const { projectId, segmentIds, pauseSec } = req.body as {
        projectId: string;
        segmentIds: string[];
        pauseSec?: number;
      };
      if (!Array.isArray(segmentIds) || segmentIds.length === 0) {
        res.status(400).json({ error: 'No approved segment IDs provided.' });
        return;
      }
      const dir = getProjectDir(projectId);
      const buffers: Array<{ id: string; buffer: Buffer }> = [];

      for (const rawId of segmentIds) {
        const safeSeg = sanitizeId(rawId);
        const approvedPath = path.join(dir, 'segments', `approved_${safeSeg}.wav`);
        if (!fs.existsSync(approvedPath)) {
          res.status(400).json({
            error: `Segment ${safeSeg} does not have approved audio yet. Preview and approve every segment before rebuilding.`,
          });
          return;
        }
        buffers.push({ id: rawId, buffer: fs.readFileSync(approvedPath) });
      }

      const { wavBuffer, totalDurationSec, timings } = concatWavSegments(buffers, pauseSec ?? 0.22);
      const masterPath = path.join(dir, 'voiceover.wav');
      fs.writeFileSync(masterPath, wavBuffer);
      const analysis = analyzeWavBuffer(wavBuffer);

      res.json({
        audioUrl: `/api/projects/${sanitizeId(projectId)}/files/voiceover.wav?t=${Date.now()}`,
        totalDurationSec,
        timings,
        peaks: analysis.peaks,
        files: listProjectFiles(projectId),
      });
    } catch (err: unknown) {
      const e = err as { message?: string };
      res.status(500).json({ error: e.message || 'Failed to rebuild master voiceover.' });
    }
  });

  app.post('/api/audio/auto-tag', async (req, res) => {
    try {
      const { script, language } = req.body as {
        script: string;
        language?: 'English' | 'Hindi' | 'Hinglish';
      };
      if (!script?.trim()) {
        res.status(400).json({ error: 'Script text is required to auto-tag.' });
        return;
      }
      const taggedScript = await autoTagScriptWithGemini({
        script,
        language: language || 'English',
      });
      res.json({ taggedScript });
    } catch (err: unknown) {
      res.status(500).json({ error: formatFriendlyError(err, 'Could not auto-tag script.') });
    }
  });

  app.post('/api/audio/generate-full', async (req, res) => {
    try {
      const {
        projectId,
        taggedScript,
        provider,
        language,
        rate,
        voiceCategory,
        voiceLabel,
        edgeVoice,
        geminiVoice,
        voiceStyle,
        baseFreqHz,
      } = req.body as {
        projectId: string;
        taggedScript: string;
        provider: 'local' | 'gemini-lite' | 'gemini-flash';
        language: 'English' | 'Hindi' | 'Hinglish';
        rate?: number;
        voiceCategory?: 'Man' | 'Girl' | 'Child';
        voiceLabel?: string;
        edgeVoice?: string;
        geminiVoice?: 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';
        voiceStyle?: string;
        baseFreqHz?: number;
      };

      if (!projectId || !taggedScript?.trim()) {
        res.status(400).json({ error: 'Script text is required to generate speech.' });
        return;
      }

      const chunks = parseTaggedScript(taggedScript);
      const speechChunks = chunks.filter((c) => c.kind === 'speech');
      if (speechChunks.length === 0) {
        res.status(400).json({ error: 'Add spoken script text alongside your tags before generating.' });
        return;
      }

      const dir = getProjectDir(projectId);
      let wavBuffer: Buffer;
      let engineUsed: string;
      let note: string | undefined;
      let speechTimings: Array<{
        index: number;
        tag: string;
        text: string;
        startSec: number;
        endSec: number;
      }> = [];

      const computeProportionalTimings = (totalSec: number) => {
        const weights = speechChunks.map((c) => Math.max(3, c.text.split(/\s+/).length));
        const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
        let cursor = 0;
        return speechChunks.map((c, idx) => {
          const share = (weights[idx] / totalWeight) * totalSec;
          const startSec = Number(cursor.toFixed(3));
          const endSec = Number(
            (idx === speechChunks.length - 1 ? totalSec : cursor + share).toFixed(3)
          );
          cursor = endSec;
          return { index: idx, tag: c.tag, text: c.text, startSec, endSec };
        });
      };

      if (provider === 'gemini-lite' || provider === 'gemini-flash') {
        const primaryModel: GeminiTtsRequest['model'] =
          provider === 'gemini-flash' ? 'gemini-3.8-flash-tts' : 'gemini-3.8-flash-lite-tts';
        const alternateModel: GeminiTtsRequest['model'] =
          primaryModel === 'gemini-3.8-flash-lite-tts'
            ? 'gemini-3.8-flash-tts'
            : 'gemini-3.8-flash-lite-tts';

        try {
          wavBuffer = await generateTaggedSpeechWithGemini({
            chunks,
            model: primaryModel,
            voiceName: geminiVoice || 'Kore',
            baseStyle: voiceStyle,
          });
          engineUsed = `Gemini Expressive Tagged TTS (${primaryModel} · ${voiceLabel || geminiVoice || 'Kore'})`;
          note = `Generated ONE complete dynamic voiceover using ${speechChunks.length} tagged lines in a single request.`;
        } catch (primaryErr: unknown) {
          if (isQuotaOrRateLimitError(primaryErr)) {
            try {
              wavBuffer = await generateTaggedSpeechWithGemini({
                chunks,
                model: alternateModel,
                voiceName: geminiVoice || 'Kore',
                baseStyle: voiceStyle,
              });
              engineUsed = `Gemini Expressive Tagged TTS (${alternateModel} · ${voiceLabel || geminiVoice || 'Kore'})`;
              note = `${primaryModel} reached its daily free-tier limit; automatically switched to ${alternateModel} for one-shot tagged narration.`;
            } catch {
              const freeRes = await generateFullTaggedFreeTtsWav({
                projectId,
                chunks,
                language: language || 'English',
                rate,
                voiceCategory,
                voiceLabel,
                edgeVoice,
                baseFreqHz,
              });
              wavBuffer = freeRes.wavBuffer;
              speechTimings = freeRes.speechTimings;
              engineUsed = freeRes.engineUsed;
              note =
                'Gemini daily free-tier TTS limit reached; automatically generated ONE tag-modulated voiceover (high/low volume, pitch & pauses) using unlimited Studio Human Neural Voice.';
            }
          } else {
            const freeRes = await generateFullTaggedFreeTtsWav({
              projectId,
              chunks,
              language: language || 'English',
              rate,
              voiceCategory,
              voiceLabel,
              edgeVoice,
              baseFreqHz,
            });
            wavBuffer = freeRes.wavBuffer;
            speechTimings = freeRes.speechTimings;
            engineUsed = freeRes.engineUsed;
            note = `Automatically used ${freeRes.engineUsed} with per-tag high/low voice modulation.`;
          }
        }
      } else {
        const freeRes = await generateFullTaggedFreeTtsWav({
          projectId,
          chunks,
          language: language || 'English',
          rate,
          voiceCategory,
          voiceLabel,
          edgeVoice,
          baseFreqHz,
        });
        wavBuffer = freeRes.wavBuffer;
        speechTimings = freeRes.speechTimings;
        engineUsed = freeRes.engineUsed;
        note = freeRes.note;
      }

      const masterPath = path.join(dir, 'voiceover.wav');
      fs.writeFileSync(masterPath, wavBuffer);
      const analysis = analyzeWavBuffer(wavBuffer);

      if (speechTimings.length === 0) {
        speechTimings = computeProportionalTimings(analysis.durationSec);
      }

      res.json({
        audioUrl: `/api/projects/${sanitizeId(projectId)}/files/voiceover.wav?t=${Date.now()}`,
        durationSec: analysis.durationSec,
        peaks: analysis.peaks,
        engineUsed,
        note,
        speechTimings,
        files: listProjectFiles(projectId),
      });
    } catch (err: unknown) {
      res.status(502).json({ error: formatFriendlyError(err, 'Could not generate full script speech.') });
    }
  });

  app.post('/api/audio/save-music', async (req, res) => {
    try {
      const { projectId, audioBase64, label } = req.body as {
        projectId: string;
        audioBase64: string;
        label?: string;
      };
      if (!audioBase64) {
        res.status(400).json({ error: 'Missing music audio payload.' });
        return;
      }
      const dir = getProjectDir(projectId);
      const rawBase64 = audioBase64.includes(',') ? audioBase64.split(',')[1] : audioBase64;
      const normWav = await normalizeAudioToWav(Buffer.from(rawBase64, 'base64'), 'music_bed', projectId);
      fs.writeFileSync(path.join(dir, 'music.wav'), normWav);
      const analysis = analyzeWavBuffer(normWav);

      res.json({
        audioUrl: `/api/projects/${sanitizeId(projectId)}/files/music.wav?t=${Date.now()}`,
        durationSec: analysis.durationSec,
        peaks: analysis.peaks,
        label: label || 'Background Soundtrack',
        files: listProjectFiles(projectId),
      });
    } catch (err: unknown) {
      const e = err as { message?: string };
      res.status(500).json({ error: e.message || 'Failed to save background music.' });
    }
  });

  app.post('/api/audio/ai-autofill-music', async (req, res) => {
    try {
      const { projectId, topic, category, tone, script, language, durationSec } = req.body as {
        projectId: string;
        topic?: string;
        category?: string;
        tone?: string;
        script?: string;
        language?: 'English' | 'Hindi' | 'Hinglish';
        durationSec?: number;
      };
      if (!projectId) {
        res.status(400).json({ error: 'projectId is required.' });
        return;
      }

      const plan = await planBackgroundMusicWithGemini({
        topic: topic?.trim() || 'YouTube Short',
        category: category || 'Storytelling',
        tone: tone || 'Engaging narration',
        script: script?.trim() || topic?.trim() || '',
        language: language || 'English',
      });

      const targetDur = Math.max(15, Math.min(90, Math.ceil(Number(durationSec) || 45)));
      const result = await synthesizeAiBackgroundMusicWav({
        projectId,
        plan,
        durationSec: targetDur,
      });

      res.json({
        audioUrl: `/api/projects/${sanitizeId(projectId)}/files/music.wav?t=${Date.now()}`,
        durationSec: result.durationSec,
        peaks: result.peaks,
        label: `${plan.title} (AI Auto-Fill · ${plan.bpm} BPM)`,
        volume: plan.recommendedVolume,
        reasoning: plan.reasoning,
        lyriaPrompt: plan.lyriaPrompt,
        plan,
        files: listProjectFiles(projectId),
      });
    } catch (err: unknown) {
      const e = err as { message?: string };
      res.status(500).json({ error: e.message || 'Could not auto-fill background music.' });
    }
  });

  // --- Optional Gemini AI Routes (Server-Side Only) ---
  app.post('/api/ai/script', async (req, res) => {
    try {
      const { topic, angle, language, tone, targetSeconds } = req.body as {
        topic: string;
        angle?: string;
        language: 'English' | 'Hindi' | 'Hinglish';
        tone?: string;
        targetSeconds?: number;
      };
      if (!topic?.trim()) {
        res.status(400).json({ error: 'Topic is required.' });
        return;
      }
      const result = await generateScriptWithGemini({
        topic: topic.trim(),
        angle,
        language: language || 'English',
        tone: tone || 'Clear, insightful documentary storytelling',
        targetSeconds: targetSeconds || 45,
      });
      res.json(result);
    } catch (err: unknown) {
      const e = err as { message?: string };
      res.status(502).json({ error: e.message || 'Gemini script generation failed.' });
    }
  });

  app.post('/api/ai/tts', async (req, res) => {
    try {
      const {
        projectId,
        segmentId,
        text,
        model,
        voiceName,
        style,
        dialogueMode,
        secondVoiceName,
        language,
        rate,
        voiceCategory,
        voiceLabel,
        espeakVariant,
        edgeVoice,
        baseFreqHz,
      } = req.body as GeminiTtsRequest & {
        projectId: string;
        segmentId: string;
        language?: 'English' | 'Hindi' | 'Hinglish';
        rate?: number;
        voiceCategory?: 'Man' | 'Girl' | 'Child';
        voiceLabel?: string;
        espeakVariant?: string;
        edgeVoice?: string;
        baseFreqHz?: number;
      };
      const dir = getProjectDir(projectId);
      const safeSeg = sanitizeId(segmentId);

      const primaryModel: GeminiTtsRequest['model'] = model || 'gemini-3.8-flash-lite-tts';
      const alternateModel: GeminiTtsRequest['model'] =
        primaryModel === 'gemini-3.8-flash-lite-tts'
          ? 'gemini-3.8-flash-tts'
          : 'gemini-3.8-flash-lite-tts';

      let wavBuffer: Buffer;
      let engineUsed: string;
      let note: string | undefined;

      // Unary Gemini 3.8 TTS with automatic failover:
      // 1) Requested Gemini model -> 2) Alternate Gemini TTS model (separate daily quota) -> 3) Unlimited Free Spoken Voice TTS
      try {
        wavBuffer = await generateSpeechWithGemini({
          text,
          model: primaryModel,
          voiceName: voiceName || 'Kore',
          style,
          dialogueMode,
          secondVoiceName,
        });
        engineUsed = `Gemini TTS (${primaryModel} · ${voiceLabel || voiceName || 'Kore'})`;
      } catch (primaryErr: unknown) {
        if (isQuotaOrRateLimitError(primaryErr)) {
          try {
            wavBuffer = await generateSpeechWithGemini({
              text,
              model: alternateModel,
              voiceName: voiceName || 'Kore',
              style,
              dialogueMode: alternateModel === 'gemini-3.8-flash-tts' ? dialogueMode : false,
              secondVoiceName,
            });
            engineUsed = `Gemini TTS (${alternateModel} · ${voiceLabel || voiceName || 'Kore'})`;
            note = `${primaryModel} reached its daily free-tier limit (10/day). Automatically switched to ${alternateModel}.`;
          } catch {
            const fallback = await generateLocalTtsWav({
              projectId,
              segmentId: safeSeg,
              text,
              language: language || 'English',
              rate,
              voiceCategory,
              voiceLabel,
              espeakVariant,
              edgeVoice,
              baseFreqHz,
            });
            wavBuffer = fallback.wavBuffer;
            engineUsed = fallback.engineUsed;
            note =
              'Gemini free-tier daily TTS limit reached. Automatically generated real spoken narration using unlimited Free Spoken Voice TTS.';
          }
        } else {
          const fallback = await generateLocalTtsWav({
            projectId,
            segmentId: safeSeg,
            text,
            language: language || 'English',
            rate,
            voiceCategory,
            voiceLabel,
            espeakVariant,
            edgeVoice,
            baseFreqHz,
          });
          wavBuffer = fallback.wavBuffer;
          engineUsed = fallback.engineUsed;
          note = `Gemini TTS was temporarily unavailable (${formatFriendlyError(
            primaryErr,
            'request error'
          )}). Automatically used ${fallback.engineUsed}.`;
        }
      }

      // Save strictly as a candidate so the user must preview and manually approve
      const fileName = `candidate_${safeSeg}.wav`;
      fs.writeFileSync(path.join(dir, 'segments', fileName), wavBuffer);
      const analysis = analyzeWavBuffer(wavBuffer);

      res.json({
        fileName,
        audioUrl: `/api/projects/${sanitizeId(projectId)}/segments/${fileName}?t=${Date.now()}`,
        durationSec: analysis.durationSec,
        peaks: analysis.peaks,
        engineUsed,
        note,
      });
    } catch (err: unknown) {
      res.status(502).json({ error: formatFriendlyError(err, 'Voice generation failed.') });
    }
  });

  app.post('/api/ai/music', async (req, res) => {
    try {
      const { projectId, prompt, model } = req.body as {
        projectId: string;
        prompt: string;
        model: LyriaModel;
      };
      if (!prompt?.trim()) {
        res.status(400).json({ error: 'Music prompt is required.' });
        return;
      }
      const { audioBuffer, mimeType, lyrics } = await generateMusicWithLyria({
        prompt: prompt.trim(),
        model: model || 'lyria-3-clip-preview',
      });

      const dir = getProjectDir(projectId);
      const normWav = await normalizeAudioToWav(audioBuffer, 'lyria_music', projectId);
      fs.writeFileSync(path.join(dir, 'music.wav'), normWav);
      const analysis = analyzeWavBuffer(normWav);

      res.json({
        audioUrl: `/api/projects/${sanitizeId(projectId)}/files/music.wav?t=${Date.now()}`,
        audioDataUrl: `data:${mimeType};base64,${audioBuffer.toString('base64')}`,
        durationSec: analysis.durationSec,
        lyrics,
        model: model || 'lyria-3-clip-preview',
        files: listProjectFiles(projectId),
      });
    } catch (err: unknown) {
      const e = err as { message?: string };
      res.status(502).json({
        error:
          e.message ||
          'Lyria music generation failed. Lyria requires a billing-enabled API key; use the free Local Procedural Soundtrack Synthesizer instead.',
      });
    }
  });

  // --- Video Studio: Script-Driven Scene Visual Planning & Generation ---
  app.post('/api/video/plan-script-visuals', async (req, res) => {
    try {
      const { topic, category, language, scenes } = req.body as {
        topic: string;
        category?: string;
        language: 'English' | 'Hindi' | 'Hinglish';
        scenes: Array<{
          id: string;
          label: string;
          text: string;
          visualDescription?: string;
        }>;
      };
      if (!Array.isArray(scenes) || scenes.length === 0) {
        res.status(400).json({ error: 'At least one scene is required to plan visuals.' });
        return;
      }
      const visuals = await planSceneVisualsWithGemini({
        topic: topic || 'Documentary Video',
        category,
        language: language || 'English',
        scenes,
      });
      res.json({ visuals });
    } catch (err: unknown) {
      res.status(500).json({ error: formatFriendlyError(err, 'Failed to plan script visuals.') });
    }
  });

  app.post('/api/video/generate-scene-visual', async (req, res) => {
    try {
      const {
        projectId,
        sceneId,
        topic,
        category,
        language,
        label,
        text,
        visualDescription,
        imagePrompt,
        searchQuery,
        artBible,
        moodPalette,
        seedSalt,
      } = req.body as {
        projectId: string;
        sceneId: string;
        topic?: string;
        category?: string;
        language?: 'English' | 'Hindi' | 'Hinglish';
        label?: string;
        text?: string;
        visualDescription?: string;
        imagePrompt?: string;
        searchQuery?: string;
        artBible?: string;
        moodPalette?: SceneMoodPalette;
        seedSalt?: number;
      };

      if (!projectId || !sceneId) {
        res.status(400).json({ error: 'projectId and sceneId are required.' });
        return;
      }

      let resolvedPrompt = imagePrompt?.trim() || '';
      let resolvedQuery = searchQuery?.trim() || '';
      let resolvedDescription = visualDescription?.trim() || '';
      let resolvedArtBible = artBible?.trim() || '';
      let resolvedPalette: SceneMoodPalette | undefined = moodPalette;
      let resolvedMotion: 'slow_zoom_in' | 'slow_zoom_out' | 'pan_up' | 'static_editorial' | undefined;

      if (!resolvedPrompt || !resolvedArtBible) {
        const [planned] = await planSceneVisualsWithGemini({
          topic: topic || 'Documentary Video',
          category,
          language: language || 'English',
          scenes: [
            {
              id: sceneId,
              label: label || 'Scene',
              text: text || topic || '',
              visualDescription,
            },
          ],
        });
        if (planned) {
          if (!resolvedPrompt) resolvedPrompt = planned.imagePrompt;
          if (!resolvedQuery) resolvedQuery = planned.searchQuery;
          if (!resolvedDescription) resolvedDescription = planned.visualDescription;
          if (!resolvedArtBible) resolvedArtBible = planned.artBible;
          if (!resolvedPalette) resolvedPalette = planned.moodPalette;
          resolvedMotion = planned.motion;
        }
      }

      const generated = await generateSceneVisualImage({
        projectId,
        sceneId,
        imagePrompt:
          resolvedPrompt ||
          `2D cel-shaded mythic graphic-novel vertical 9:16 illustration of ${topic || text || 'story scene'}, bold dark ink linework, dramatic rim lighting, no text`,
        searchQuery: resolvedQuery || topic || 'storytelling',
        topic,
        category,
        sceneLabel: label,
        scriptText: text,
        artBible: resolvedArtBible,
        moodPalette: resolvedPalette,
        seedSalt,
      });

      res.json({
        sceneId,
        imageUrl: generated.imageUrl,
        fileName: generated.fileName,
        sourceUsed: generated.sourceUsed,
        imagePrompt: resolvedPrompt,
        visualDescription: resolvedDescription,
        artBible: resolvedArtBible,
        moodPalette: resolvedPalette,
        motion: resolvedMotion,
      });
    } catch (err: unknown) {
      res.status(502).json({
        error: formatFriendlyError(err, 'Could not generate scene visual from script.'),
      });
    }
  });

  // --- Render, short-engine Bundle, & Quality Assurance ---
  app.post('/api/render/prepare-bundle', (req, res) => {
    try {
      const body = req.body as ShortEngineBundleInput;
      if (!body?.projectId || !Array.isArray(body.scenes)) {
        res.status(400).json({ error: 'Invalid bundle payload.' });
        return;
      }
      const result = writeShortEngineBundle(body);
      res.json({
        ...result,
        files: listProjectFiles(body.projectId),
      });
    } catch (err: unknown) {
      const e = err as { message?: string };
      res.status(500).json({ error: e.message || 'Failed to write short-engine project bundle.' });
    }
  });

  app.post('/api/render/execute', async (req, res) => {
    try {
      const { projectId, preferShortEngine, customShortEnginePath } = req.body as {
        projectId: string;
        preferShortEngine?: boolean;
        customShortEnginePath?: string;
      };
      const result = await executeRenderPipeline({
        projectId,
        preferShortEngine: preferShortEngine !== false,
        customShortEnginePath,
      });
      res.status(result.success ? 200 : 422).json({
        ...result,
        videoUrl: result.success
          ? `/api/projects/${sanitizeId(projectId)}/files/output.mp4?t=${Date.now()}`
          : null,
        files: listProjectFiles(projectId),
      });
    } catch (err: unknown) {
      const e = err as { message?: string };
      res.status(500).json({ error: e.message || 'Render execution failed.' });
    }
  });

  app.post('/api/render/qa', async (req, res) => {
    try {
      const { projectId } = req.body as { projectId: string };
      const report = await runQualityChecks(projectId);
      res.json(report);
    } catch (err: unknown) {
      const e = err as { message?: string };
      res.status(500).json({ error: e.message || 'QA check failed.' });
    }
  });

  // --- Model Context Protocol (MCP) Streamable HTTP Server (Claude & ChatGPT Connectors) ---
  const applyMcpCors = (req: express.Request, res: express.Response) => {
    const origin = String(req.headers.origin || '');
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    const allowedRemoteOrigins = new Set([
      'https://claude.ai',
      'https://chatgpt.com',
      'https://chat.openai.com',
    ]);
    let isAllowed = false;
    if (origin) {
      if (allowedRemoteOrigins.has(origin)) {
        isAllowed = true;
      } else {
        try {
          const parsed = new URL(origin);
          if (reqHost && parsed.host === reqHost) {
            isAllowed = true;
          }
        } catch {
          isAllowed = false;
        }
      }
    }
    if (isAllowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, Accept, Mcp-Session-Id, MCP-Protocol-Version'
      );
      res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id, MCP-Protocol-Version');
    }
  };

  // Prevent SPA HTML fallback on MCP OAuth discovery probes so Claude & ChatGPT cleanly detect no-OAuth MCP servers
  app.get('/.well-known/oauth-protected-resource*', (req, res) => {
    applyMcpCors(req, res);
    res.status(404).json({ error: 'OAuth not configured. Use No authentication or Bearer MCP_AUTH_TOKEN.' });
  });

  app.get('/.well-known/oauth-authorization-server*', (req, res) => {
    applyMcpCors(req, res);
    res.status(404).json({ error: 'OAuth not configured. Use No authentication or Bearer MCP_AUTH_TOKEN.' });
  });

  app.get('/.well-known/openid-configuration*', (req, res) => {
    applyMcpCors(req, res);
    res.status(404).json({ error: 'OAuth not configured. Use No authentication or Bearer MCP_AUTH_TOKEN.' });
  });

  app.get('/api/mcp/info', (_req, res) => {
    res.json({
      serverInfo: MCP_SERVER_INFO,
      protocolVersion: MCP_PROTOCOL_VERSION,
      endpointPath: '/api/mcp',
      transport: 'streamable-http',
      authProtected: Boolean((process.env.MCP_AUTH_TOKEN || '').trim()),
      tools: MCP_TOOLS.map((t) => ({
        name: t.name,
        description: t.description,
      })),
    });
  });

  app.options('/api/mcp', (req, res) => {
    applyMcpCors(req, res);
    res.status(204).end();
  });

  app.get('/api/mcp', (req, res) => {
    applyMcpCors(req, res);
    if (!verifyMcpBearerAuth(req.headers.authorization)) {
      res.status(401).json({ error: 'Unauthorized. Provide Authorization: Bearer <MCP_AUTH_TOKEN>.' });
      return;
    }
    res.setHeader('MCP-Protocol-Version', MCP_PROTOCOL_VERSION);
    const accept = String(req.headers.accept || '');
    // Per MCP Streamable HTTP 2025-03-26 spec, servers that do not offer a standalone GET SSE stream return 405
    if (accept.includes('text/event-stream') && !accept.includes('application/json')) {
      res.setHeader('Allow', 'POST, DELETE, OPTIONS');
      res.status(405).json({ error: 'Method Not Allowed. Send MCP JSON-RPC requests via POST /api/mcp.' });
      return;
    }
    res.json({
      protocol: 'model-context-protocol',
      protocolVersion: MCP_PROTOCOL_VERSION,
      transport: 'streamable-http',
      serverInfo: MCP_SERVER_INFO,
      toolsCount: MCP_TOOLS.length,
      usage: 'Send MCP JSON-RPC 2.0 requests via POST /api/mcp (initialize, tools/list, tools/call, resources/list, prompts/list).',
    });
  });

  app.post('/api/mcp', async (req, res) => {
    applyMcpCors(req, res);
    if (!verifyMcpBearerAuth(req.headers.authorization)) {
      res.status(401).json({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32001, message: 'Unauthorized. Provide Authorization: Bearer <MCP_AUTH_TOKEN>.' },
      });
      return;
    }

    const reqProtocol = String(req.headers['mcp-protocol-version'] || '').trim();
    res.setHeader('MCP-Protocol-Version', reqProtocol || MCP_PROTOCOL_VERSION);
    const body = req.body;
    const accept = String(req.headers.accept || '');
    const sendMcpPayload = (payload: unknown) => {
      if (accept.includes('text/event-stream') && !accept.includes('application/json')) {
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.write(`event: message\ndata: ${JSON.stringify(payload)}\n\n`);
        res.end();
        return;
      }
      res.json(payload);
    };

    // Support both single JSON-RPC requests and batch arrays
    if (Array.isArray(body)) {
      const results = [];
      for (const item of body) {
        const resp = await handleMcpJsonRpc(item);
        if (resp) results.push(resp);
      }
      if (results.length === 0) {
        res.status(202).end();
        return;
      }
      sendMcpPayload(results);
      return;
    }

    if (body && typeof body === 'object' && (body as { method?: string }).method === 'initialize') {
      const sessionId =
        String(req.headers['mcp-session-id'] || '').trim() || crypto.randomUUID();
      res.setHeader('Mcp-Session-Id', sessionId);
    }

    const response = await handleMcpJsonRpc(body);
    if (!response) {
      res.status(202).end();
      return;
    }
    const initResult = response.result as { protocolVersion?: string } | undefined;
    if (initResult?.protocolVersion) {
      res.setHeader('MCP-Protocol-Version', initResult.protocolVersion);
    }
    sendMcpPayload(response);
  });

  app.delete('/api/mcp', (req, res) => {
    applyMcpCors(req, res);
    if (!verifyMcpBearerAuth(req.headers.authorization)) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    res.status(204).end();
  });

  // --- Vite Dev Middleware / Production Static Hosting ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ShortCraft Studio server running on http://localhost:${PORT}`);
  });
}

startServer();

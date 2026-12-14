import type { ScriptLanguage } from '../types/studio';

export interface ProceduralMusicPreset {
  id: string;
  name: string;
  mood: string;
  bpm: number;
  chordRoots: number[]; // Hz
  padBrightness: number;
  pulseGain: number;
}

export const PROCEDURAL_MUSIC_PRESETS: ProceduralMusicPreset[] = [
  {
    id: 'warm_doc',
    name: 'Warm Editorial Documentary',
    mood: 'Calm, thoughtful Rhodes-like pad with gentle pulse',
    bpm: 92,
    chordRoots: [220, 174.61, 196, 164.81], // Am - F - G - Em
    padBrightness: 0.35,
    pulseGain: 0.14,
  },
  {
    id: 'curious_tech',
    name: 'Curious Tech Pulse',
    mood: 'Clean rhythmic marimba plucks over crisp low bass',
    bpm: 108,
    chordRoots: [261.63, 220, 174.61, 196], // C - Am - F - G
    padBrightness: 0.55,
    pulseGain: 0.22,
  },
  {
    id: 'dramatic_turn',
    name: 'Subtle Tension & Reveal',
    mood: 'Deep cinematic drone with slow harmonic lift',
    bpm: 84,
    chordRoots: [146.83, 130.81, 116.54, 130.81], // Dm - C - Bb - C
    padBrightness: 0.25,
    pulseGain: 0.1,
  },
  {
    id: 'bright_minimal',
    name: 'Bright Minimal Acoustic',
    mood: 'Light uplifting arpeggio for hacks & explainers',
    bpm: 112,
    chordRoots: [293.66, 220, 246.94, 196], // D - A - Bm - G
    padBrightness: 0.6,
    pulseGain: 0.18,
  },
];

/**
 * Pure local, zero-cost procedural background soundtrack synthesizer.
 * Renders a pleasant, non-intrusive 16-bit mono 24kHz WAV directly in browser memory.
 */
export function synthesizeProceduralMusicWavBase64(
  presetId: string,
  durationSec = 24
): { base64Wav: string; dataUrl: string; durationSec: number; label: string } {
  const preset =
    PROCEDURAL_MUSIC_PRESETS.find((p) => p.id === presetId) || PROCEDURAL_MUSIC_PRESETS[0];

  const sampleRate = 24000;
  const clampedDur = Math.max(8, Math.min(45, Math.round(durationSec)));
  const totalSamples = sampleRate * clampedDur;
  const pcm = new Int16Array(totalSamples);

  const beatDur = 60 / preset.bpm;
  const barDur = beatDur * 4;

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const barIndex = Math.floor(t / barDur) % preset.chordRoots.length;
    const root = preset.chordRoots[barIndex];
    const barPos = (t % barDur) / barDur;
    const beatPos = (t % beatDur) / beatDur;

    // Smooth bar envelope to prevent clicks between chords
    const barEnv = Math.min(1, barPos * 14) * Math.min(1, (1 - barPos) * 14);

    // Warm triad pad (root, minor/major 3rd approximation, 5th)
    const pad =
      0.42 * Math.sin(2 * Math.PI * root * t) +
      0.26 * Math.sin(2 * Math.PI * (root * 1.25) * t) +
      0.24 * Math.sin(2 * Math.PI * (root * 1.5) * t) +
      preset.padBrightness * 0.12 * Math.sin(2 * Math.PI * (root * 2) * t);

    // Gentle muted arpeggio pulse on eighth-note subdivisions
    const eighthPos = (t % (beatDur / 2)) / (beatDur / 2);
    const stepIdx = Math.floor(t / (beatDur / 2)) % 4;
    const arpMult = [1, 1.5, 2, 1.5][stepIdx];
    const pluckEnv = Math.exp(-eighthPos * 8.5);
    const pluck = preset.pulseGain * pluckEnv * Math.sin(2 * Math.PI * root * arpMult * t);

    // Soft sub bass heartbeat on beat 1 and 3
    const beatNum = Math.floor(t / beatDur) % 4;
    const bassHit = beatNum === 0 || beatNum === 2 ? Math.exp(-beatPos * 6) * 0.22 : 0;
    const bass = bassHit * Math.sin(2 * Math.PI * (root / 2) * t);

    // Fade in first 1.2s and fade out last 1.5s cleanly
    const fadeIn = Math.min(1, t / 1.2);
    const fadeOut = Math.min(1, (clampedDur - t) / 1.5);
    const mixed = (pad * 0.36 * barEnv + pluck + bass) * fadeIn * fadeOut * 0.55;

    pcm[i] = Math.max(-32767, Math.min(32767, Math.round(mixed * 32767)));
  }

  const wavBytes = encodePcm16ToWavBytes(pcm, sampleRate);
  const base64Wav = uint8ToBase64(wavBytes);

  return {
    base64Wav,
    dataUrl: `data:audio/wav;base64,${base64Wav}`,
    durationSec: clampedDur,
    label: `${preset.name} (Local Synth)`,
  };
}

function encodePcm16ToWavBytes(samples: Int16Array, sampleRate: number): Uint8Array {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    view.setInt16(offset, samples[i], true);
  }
  return new Uint8Array(buffer);
}

function writeAscii(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/**
 * Instant zero-cost browser Web Speech API preview supporting English, Hindi, and Hinglish
 * with Man, Girl, and Child voice selection & pitch shaping.
 */
export function speakInBrowser(
  text: string,
  language: ScriptLanguage,
  rate = 1.0,
  options?: {
    voiceCategory?: 'Man' | 'Girl' | 'Child';
    pitch?: number;
    onEnd?: () => void;
  }
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return false;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang =
    language === 'Hindi' ? 'hi-IN' : language === 'Hinglish' ? 'en-IN' : 'en-US';
  utterance.rate = Math.max(0.7, Math.min(1.35, rate));
  utterance.pitch = Math.max(0.5, Math.min(2.0, options?.pitch ?? 1.0));

  const voices = window.speechSynthesis.getVoices();
  const langPrefix = utterance.lang.slice(0, 2).toLowerCase();
  const langMatches = voices.filter((v) =>
    v.lang.toLowerCase().startsWith(langPrefix)
  );
  const rawPool = langMatches.length > 0 ? langMatches : voices;

  // Prefer natural/neural/Google/Enhanced voices over flat robotic OS voices
  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    let score = 0;
    if (/(natural|neural|online|google|enhanced|premium|siri)/i.test(v.name)) score += 10;
    if (v.lang.toLowerCase() === utterance.lang.toLowerCase()) score += 4;
    if (/(espeak|festival|compact|robot)/i.test(v.name)) score -= 10;
    return score;
  };
  const pool = [...rawPool].sort((a, b) => scoreVoice(b) - scoreVoice(a));

  const cat = options?.voiceCategory;
  let picked: SpeechSynthesisVoice | undefined;

  if (cat === 'Man') {
    picked = pool.find((v) =>
      /(male|man|guy|daniel|alex|david|mark|rishi|prabhat|madhur|aaron|andrew|brian|christopher|james|google uk english male)/i.test(
        v.name
      )
    );
  } else if (cat === 'Girl' || cat === 'Child') {
    picked = pool.find((v) =>
      /(female|woman|girl|aria|samantha|victoria|karen|zira|swara|neerja|lekha|tessa|ana|jenny|ava|emma|google us english|google uk english female)/i.test(
        v.name
      )
    );
  }

  utterance.voice = picked || pool[0] || null;
  if (options?.onEnd) {
    utterance.onend = options.onEnd;
    utterance.onerror = options.onEnd;
  }

  window.speechSynthesis.speak(utterance);
  return true;
}

export function stopBrowserSpeech(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

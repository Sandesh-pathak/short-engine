export interface VoiceTagDefinition {
  id: string;
  tag: string;
  label: string;
  category: 'high' | 'low' | 'mid' | 'pause';
  /** Short hint shown in tooltip / dropdown */
  effectHint: string;
  /** Gemini expressive TTS style prompt */
  geminiStyle: string;
  /** Acoustic modulation for Free Spoken Voice TTS (ffmpeg) */
  volume: number;
  pitchMult: number;
  rateMult: number;
  /** Extra ffmpeg filter chain (e.g., breathy whisper EQ) */
  extraFilter?: string;
  /** Duration in seconds for pure pause tags */
  pauseSec?: number;
}

export const VOICE_TAGS: VoiceTagDefinition[] = [
  {
    id: 'intense',
    tag: '[intense]',
    label: 'intense',
    category: 'high',
    effectHint: 'Higher energy, louder & urgent',
    geminiStyle: 'Intense, urgent, dramatic high-energy narration with raised projection',
    volume: 1.32,
    pitchMult: 1.06,
    rateMult: 1.08,
    extraFilter: 'treble=g=2.5',
  },
  {
    id: 'powerful',
    tag: '[powerful]',
    label: 'powerful',
    category: 'high',
    effectHint: 'Bold, loud & commanding voice',
    geminiStyle: 'Powerful, bold, loud commanding voice with strong resonant projection',
    volume: 1.42,
    pitchMult: 0.94,
    rateMult: 1.03,
    extraFilter: 'bass=g=3.5,treble=g=1.5',
  },
  {
    id: 'inspiring',
    tag: '[inspiring]',
    label: 'inspiring',
    category: 'high',
    effectHint: 'Bright, uplifting & higher tone',
    geminiStyle: 'Inspiring, uplifting, warm bright energy with elevated momentum',
    volume: 1.24,
    pitchMult: 1.07,
    rateMult: 1.04,
  },
  {
    id: 'excited',
    tag: '[excited]',
    label: 'excited',
    category: 'high',
    effectHint: 'High pitch, fast & enthusiastic',
    geminiStyle: 'Excited, enthusiastic, bright higher pitch with lively upbeat pacing',
    volume: 1.32,
    pitchMult: 1.11,
    rateMult: 1.11,
  },
  {
    id: 'determined',
    tag: '[determined]',
    label: 'determined',
    category: 'high',
    effectHint: 'Firm, confident & steady push',
    geminiStyle: 'Determined, confident, firm voice with resolute emphasis',
    volume: 1.16,
    pitchMult: 1.01,
    rateMult: 1.02,
  },
  {
    id: 'dramatic',
    tag: '[dramatic]',
    label: 'dramatic',
    category: 'mid',
    effectHint: 'Suspenseful, slow & theatrical',
    geminiStyle: 'Dramatic, theatrical suspenseful storytelling with deliberate pacing',
    volume: 1.18,
    pitchMult: 0.95,
    rateMult: 0.90,
    extraFilter: 'bass=g=2',
  },
  {
    id: 'serious',
    tag: '[serious]',
    label: 'serious',
    category: 'mid',
    effectHint: 'Lower pitch, grounded & grave',
    geminiStyle: 'Serious, grave, grounded lower-pitched documentary voice',
    volume: 0.98,
    pitchMult: 0.93,
    rateMult: 0.97,
  },
  {
    id: 'calm',
    tag: '[calm]',
    label: 'calm',
    category: 'mid',
    effectHint: 'Balanced, relaxed & clear',
    geminiStyle: 'Calm, poised, steady clear narration',
    volume: 0.90,
    pitchMult: 0.99,
    rateMult: 0.96,
  },
  {
    id: 'emotional',
    tag: '[emotional]',
    label: 'emotional',
    category: 'low',
    effectHint: 'Warm, tender & heartfelt',
    geminiStyle: 'Emotional, heartfelt, vulnerable voice with gentle warmth',
    volume: 0.84,
    pitchMult: 0.97,
    rateMult: 0.92,
  },
  {
    id: 'sad',
    tag: '[sad]',
    label: 'sad',
    category: 'low',
    effectHint: 'Lower volume, slow & sorrowful',
    geminiStyle: 'Sad, quiet, somber slow delivery with gentle softened tone',
    volume: 0.72,
    pitchMult: 0.94,
    rateMult: 0.89,
    extraFilter: 'lowpass=f=4800',
  },
  {
    id: 'soft',
    tag: '[soft]',
    label: 'soft',
    category: 'low',
    effectHint: 'Gentle, low & warm voice',
    geminiStyle: 'Soft, gentle, low-volume soothing narration',
    volume: 0.62,
    pitchMult: 0.98,
    rateMult: 0.93,
    extraFilter: 'lowpass=f=4500',
  },
  {
    id: 'whisper',
    tag: '[whisper]',
    label: 'whisper',
    category: 'low',
    effectHint: 'Very low, hushed & intimate',
    geminiStyle: 'Soft hushed whisper, very quiet intimate conspiratorial voice',
    volume: 0.42,
    pitchMult: 0.97,
    rateMult: 0.91,
    extraFilter: 'highpass=f=240,lowpass=f=3400',
  },
  {
    id: 'short pause',
    tag: '[short pause]',
    label: 'short pause',
    category: 'pause',
    effectHint: '0.55s dramatic beat pause',
    geminiStyle: 'Brief dramatic pause before continuing',
    volume: 1,
    pitchMult: 1,
    rateMult: 1,
    pauseSec: 0.55,
  },
  {
    id: 'long pause',
    tag: '[long pause]',
    label: 'long pause',
    category: 'pause',
    effectHint: '1.1s dramatic silence pause',
    geminiStyle: 'Longer dramatic silence pause before continuing',
    volume: 1,
    pitchMult: 1,
    rateMult: 1,
    pauseSec: 1.1,
  },
];

const TAG_LOOKUP = new Map<string, VoiceTagDefinition>(
  VOICE_TAGS.map((t) => [t.label.toLowerCase(), t])
);

export function getVoiceTagDef(rawTagName: string): VoiceTagDefinition | null {
  const key = rawTagName.replace(/^\[|\]$/g, '').trim().toLowerCase();
  return TAG_LOOKUP.get(key) || null;
}

export interface ParsedTaggedChunk {
  kind: 'speech' | 'pause';
  tag: string;
  tagDef: VoiceTagDefinition;
  text: string;
  pauseSec?: number;
}

const DEFAULT_TAG_DEF = TAG_LOOKUP.get('calm') || VOICE_TAGS[0];

/**
 * Parses unified tagged script text (e.g. "[intense] Ek boodhe pakshi... [short pause] aur apni jaan... [whisper] Lekin aakhir kyun?")
 * into ordered speech & pause blocks with exact voice modulation profiles.
 */
export function parseTaggedScript(rawScript: string): ParsedTaggedChunk[] {
  const chunks: ParsedTaggedChunk[] = [];
  const tokenRegex = /\[([^\]]+)\]/g;
  let lastIndex = 0;
  let activeTagDef: VoiceTagDefinition = DEFAULT_TAG_DEF;

  const pushSpeech = (rawText: string, def: VoiceTagDefinition) => {
    const cleaned = rawText.replace(/\s+/g, ' ').trim();
    if (!cleaned) return;
    chunks.push({
      kind: 'speech',
      tag: def.tag,
      tagDef: def,
      text: cleaned,
    });
  };

  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(rawScript)) !== null) {
    const before = rawScript.slice(lastIndex, match.index);
    if (before.trim()) {
      pushSpeech(before, activeTagDef);
    }

    const found = getVoiceTagDef(match[1]);
    if (found) {
      if (found.category === 'pause') {
        chunks.push({
          kind: 'pause',
          tag: found.tag,
          tagDef: found,
          text: '',
          pauseSec: found.pauseSec ?? 0.55,
        });
      } else {
        activeTagDef = found;
      }
    }
    lastIndex = tokenRegex.lastIndex;
  }

  const tail = rawScript.slice(lastIndex);
  if (tail.trim()) {
    pushSpeech(tail, activeTagDef);
  }

  return chunks;
}

/**
 * Removes all [tag] markers to produce clean display text for captions and subtitles.
 */
export function stripVoiceTags(text: string): string {
  return text
    .replace(/\[[^\]]+\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deterministic instant auto-tagger for scripts (works offline and as fallback).
 * Assigns natural high/low/dramatic tags across lines/sentences based on narrative position & punctuation.
 */
export function autoTagScriptLocally(rawScript: string): string {
  const cleanLines = rawScript
    .split(/\n+/)
    .map((l) => stripVoiceTags(l))
    .filter(Boolean);

  if (cleanLines.length === 0) return rawScript;

  // Break long paragraphs into crisp lines if there are fewer than 4 lines
  const lines: string[] = [];
  if (cleanLines.length <= 3) {
    for (const para of cleanLines) {
      const sents = para
        .split(/(?<=[.!?।])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
      lines.push(...sents);
    }
  } else {
    lines.push(...cleanLines);
  }

  const total = lines.length;
  return lines
    .map((line, i) => {
      const lower = line.toLowerCase();
      if (i === 0) return `[intense] ${line}`;
      if (line.includes('?') && i <= 2) return `[whisper] ${line}`;
      if (/\b(source|subscribe|share|like|comment|follow)\b|सब्सक्राइब|शेयर|कमेंट/i.test(lower)) {
        return i === total - 1 ? `[calm] ${line}` : `[inspiring] ${line}`;
      }
      if (/\b(sad|lost|died|fell|tears|pain|jaan|gir|aakhri|dard|dukh)\b|दुख|आखिरी|गिर|दर्द/i.test(lower)) {
        return `[sad] ${line}`;
      }
      if (/\b(secret|hidden|quiet|silent|raaz|chup|lekin|magar|but)\b|राज|चुप|लेकिन/i.test(lower)) {
        return i % 2 === 0 ? `[dramatic] ${line}` : `[whisper] ${line}`;
      }
      if (/\b(war|battle|fight|power|strong|yuddh|shakti|veer|roka|raasta|talwar)\b|युद्ध|शक्ति|वीर/i.test(lower)) {
        return i % 2 === 0 ? `[powerful] ${line}` : `[intense] ${line}`;
      }
      if (/\b(love|heart|respect|honor|sammaan|pita|maa|dil|bhagwan)\b|सम्मान|दिल/i.test(lower)) {
        return `[emotional] ${line}`;
      }
      if (i === total - 1) return `[inspiring] ${line}`;

      const arc = ['[serious]', '[determined]', '[dramatic]', '[powerful]', '[soft]', '[inspiring]'];
      return `${arc[(i - 1) % arc.length]} ${line}`;
    })
    .join('\n');
}

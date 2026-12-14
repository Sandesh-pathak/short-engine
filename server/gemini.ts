import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { autoTagScriptLocally } from '../src/data/audioTags.ts';
import type { ParsedTaggedChunk } from '../src/data/audioTags.ts';

function getApiKey(): string {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured on the server. Use local tools or add a Gemini key in Settings > Secrets.');
  }
  return key;
}

let cachedAi: GoogleGenAI | null = null;
let cachedTtsAi: GoogleGenAI | null = null;
let cachedKey = '';

function getClients(): { ai: GoogleGenAI; ttsAi: GoogleGenAI } {
  const apiKey = getApiKey();
  if (!cachedAi || !cachedTtsAi || cachedKey !== apiKey) {
    cachedKey = apiKey;
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    // speechMetadata and speechConfig require v1beta (SDK 3.0+ defaults to v1).
    cachedTtsAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return { ai: cachedAi, ttsAi: cachedTtsAi };
}

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

export interface GeneratedScriptResult {
  script: string;
  cta: string;
  localizedTopic: string;
  localizedAngle: string;
  segments: Array<{
    label: 'Hook' | 'Setup' | 'Development' | 'Turn' | 'Payoff' | 'Callback' | 'CTA';
    text: string;
    visualCue: string;
  }>;
  publish: {
    title: string;
    description: string;
    hashtags: string[];
    pinnedComment: string;
  };
}

/**
 * Optional Gemini-powered short-form script writer using gemini-4-hydrogen.
 */
export async function generateScriptWithGemini(params: {
  topic: string;
  angle?: string;
  language: 'English' | 'Hindi' | 'Hinglish';
  tone: string;
  targetSeconds: number;
}): Promise<GeneratedScriptResult> {
  const { ai } = getClients();

  const langGuidance =
    params.language === 'Hindi'
      ? 'Write natural, spoken conversational Hindi in Devanagari script (not stiff textbook translation). Also translate/adapt the topic title, angle, publish title, description, and pinned comment into natural Devanagari Hindi—never paste full English sentences inside Hindi lines.'
      : params.language === 'Hinglish'
        ? 'Write natural conversational Hinglish (everyday spoken Hindi in Roman/Latin script blended smoothly with common words, like top Indian Shorts creators). Also adapt the topic title, angle, publish title, description, and pinned comment into natural Hinglish—never paste a long raw English headline verbatim inside a Hinglish sentence.'
        : 'Write crisp, conversational spoken English optimized for vertical short-form retention.';

  const isLongVideo = params.targetSeconds >= 120;
  const formatLabel = isLongVideo
    ? `long-form YouTube video (${Math.round(params.targetSeconds / 60)} minutes)`
    : `short-form vertical video (YouTube Shorts / Instagram Reels, ${params.targetSeconds} seconds)`;
  const targetWordCount = Math.round(params.targetSeconds * (isLongVideo ? 2.3 : 2.5));

  const prompt = `Create a ${formatLabel} script about:
Topic: ${params.topic}
${params.angle ? `Angle: ${params.angle}` : ''}
Language: ${params.language} — ${langGuidance}
Tone: ${params.tone}
Target duration: ~${params.targetSeconds} seconds (~${targetWordCount} words total).
${isLongVideo ? 'Write rich, well-paced multi-sentence paragraphs for each beat with concrete examples and clear transitions suitable for a 2–10 minute explainer video.' : 'Keep every beat crisp, punchy, and tightly paced for a 45–90 second short.'}

CRITICAL LANGUAGE CONSISTENCY RULE:
- Everything (localizedTopic, localizedAngle, all 7 script segments, publish.title, publish.description, and publish.pinnedComment) MUST match ${params.language} seamlessly.
- Never drop a raw English sentence or raw English topic title verbatim into quotes inside a Hindi or Hinglish line.

Structure the script cleanly into these exact segments:
1. Hook (pattern-interrupt opening line)
2. Setup (fast context)
3. Development (core surprising fact or story escalation)
4. Turn (unexpected shift or contrast)
5. Payoff (memorable takeaway or reveal)
6. Callback (ties back to the opening hook)
7. CTA (natural ending call-to-action encouraging viewers to like, subscribe, share, and comment a specific question)

Also include basic YouTube publishing metadata (title, description, 5-7 hashtags without spaces, and a pinned comment question).`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          localizedTopic: {
            type: Type.STRING,
            description: 'The video topic title naturally written in the requested language.',
          },
          localizedAngle: {
            type: Type.STRING,
            description: 'A crisp 1-sentence angle summary written in the requested language.',
          },
          segments: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: {
                  type: Type.STRING,
                  description: 'One of Hook, Setup, Development, Turn, Payoff, Callback, CTA',
                },
                text: { type: Type.STRING },
                visualCue: { type: Type.STRING },
              },
              required: ['label', 'text', 'visualCue'],
            },
          },
          publish: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              hashtags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              pinnedComment: { type: Type.STRING },
            },
            required: ['title', 'description', 'hashtags', 'pinnedComment'],
          },
        },
        required: ['localizedTopic', 'localizedAngle', 'segments', 'publish'],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty script response.');
  }

  const parsed = JSON.parse(rawText) as {
    localizedTopic?: string;
    localizedAngle?: string;
    segments: Array<{ label: string; text: string; visualCue: string }>;
    publish: {
      title: string;
      description: string;
      hashtags: string[];
      pinnedComment: string;
    };
  };

  const allowedLabels = new Set(['Hook', 'Setup', 'Development', 'Turn', 'Payoff', 'Callback', 'CTA']);
  const normalizedSegments = (parsed.segments || []).map((s, idx) => {
    const fallbackOrder: Array<'Hook' | 'Setup' | 'Development' | 'Turn' | 'Payoff' | 'Callback' | 'CTA'> = [
      'Hook',
      'Setup',
      'Development',
      'Turn',
      'Payoff',
      'Callback',
      'CTA',
    ];
    const label = allowedLabels.has(s.label)
      ? (s.label as GeneratedScriptResult['segments'][number]['label'])
      : fallbackOrder[Math.min(idx, fallbackOrder.length - 1)];
    return {
      label,
      text: s.text.trim(),
      visualCue: (s.visualCue || '').trim(),
    };
  });

  const ctaSeg = normalizedSegments.find((s) => s.label === 'CTA');
  const fullScript = normalizedSegments.map((s) => s.text).join('\n\n');
  const localizedTopic = parsed.localizedTopic?.trim() || parsed.publish?.title?.trim() || params.topic;
  const localizedAngle = parsed.localizedAngle?.trim() || params.angle || '';

  return {
    script: fullScript,
    cta: ctaSeg?.text ?? '',
    localizedTopic,
    localizedAngle,
    segments: normalizedSegments,
    publish: {
      title: parsed.publish?.title || localizedTopic,
      description: parsed.publish?.description || localizedTopic,
      hashtags: (parsed.publish?.hashtags || []).map((h) => (h.startsWith('#') ? h : `#${h}`)),
      pinnedComment: parsed.publish?.pinnedComment || 'What part surprised you most? Drop a comment below!',
    },
  };
}

export type SceneMoodPalette =
  | 'storm_indigo'
  | 'sacred_fire'
  | 'golden_dusk'
  | 'river_teal'
  | 'divine_dawn'
  | 'royal_crimson';

export interface PlannedSceneVisual {
  sceneId: string;
  imagePrompt: string;
  searchQuery: string;
  visualDescription: string;
  motion: 'slow_zoom_in' | 'slow_zoom_out' | 'pan_up' | 'static_editorial';
  moodPalette: SceneMoodPalette;
  artBible: string;
}

const MOOD_PALETTES: SceneMoodPalette[] = [
  'storm_indigo',
  'river_teal',
  'sacred_fire',
  'golden_dusk',
  'royal_crimson',
  'divine_dawn',
];

/**
 * Turns script scenes (English, Hindi, or Hinglish) into a cohesive 2D graphic-novel
 * storytelling Art Bible + per-scene illustration briefs (inspired by mythic cel-shaded
 * vertical YouTube Shorts) using free-tier gemini-4-hydrogen.
 */
export async function planSceneVisualsWithGemini(params: {
  topic: string;
  category?: string;
  language: 'English' | 'Hindi' | 'Hinglish';
  scenes: Array<{
    id: string;
    label: string;
    text: string;
    visualDescription?: string;
  }>;
}): Promise<PlannedSceneVisual[]> {
  const defaultArtBible =
    `2D cel-shaded mythic graphic-novel storytelling style for "${params.topic}": bold crisp dark ink outlines (#080c12), dramatic two-tone cel shadows and glowing rim highlights, deep atmospheric backgrounds (stormy moonlit skies, blazing ritual fires, river waves, ancient silhouettes), expressive characters, zero text inside artwork.`;

  const fallbackPlan = (): PlannedSceneVisual[] => {
    const motions: Array<PlannedSceneVisual['motion']> = [
      'slow_zoom_in',
      'slow_zoom_out',
      'pan_up',
      'slow_zoom_in',
    ];
    return params.scenes.map((sc, idx) => {
      const baseContext = `${params.topic} ${params.category || ''}`.trim();
      const cue = (sc.visualDescription || '').trim();
      const rawFocus = cue && !cue.toLowerCase().startsWith('visual panel illustrating') ? cue : sc.text;
      const cleanFocus = rawFocus.replace(/[^\p{L}\p{N}\s,.-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
      return {
        sceneId: sc.id,
        imagePrompt: `2D cel-shaded graphic-novel vertical 9:16 illustration about ${baseContext}, depicting: ${cleanFocus}, bold dark ink linework, dramatic rim lighting, deep atmospheric depth, no text`,
        searchQuery: `${params.topic} ${params.category || ''}`.trim().slice(0, 64),
        visualDescription: cue || `2D graphic-novel panel illustrating ${sc.label}: ${cleanFocus}`,
        motion: motions[idx % motions.length],
        moodPalette: MOOD_PALETTES[idx % MOOD_PALETTES.length],
        artBible: defaultArtBible,
      };
    });
  };

  if (!isGeminiConfigured() || params.scenes.length === 0) {
    return fallbackPlan();
  }

  try {
    const { ai } = getClients();
    const sceneLines = params.scenes
      .map(
        (s, i) =>
          `${i + 1}. [id=${s.id}] (${s.label}) Script: "${s.text}"${s.visualDescription ? ` | Current cue: "${s.visualDescription}"` : ''}`
      )
      .join('\n');

    const prompt = `You are the lead art director for a viral 2D cel-shaded mythic/documentary YouTube Shorts series (similar to "India in Pixels" animated graphic-novel storytelling).
Topic: ${params.topic}
Category: ${params.category || 'General'}
Script Language: ${params.language}

First create ONE unified "artBible" (2-3 sentences) defining consistent character appearances, costumes, symbolic motifs, and graphic-novel ink-and-cel-shading direction so EVERY scene looks like it belongs to the same episode.

Then for EACH scene below, plan a concrete, unmistakable visual frame depicting the EXACT moment being narrated in that line:
1. imagePrompt: Specific English 2D graphic-novel illustration brief naming exact foreground framing, hero character/creature/object pose & expression, midground action, background sky/architecture, and light source direction (moonlight, sacred firelight, storm lightning, sunset rim light). Zero text/letters in the art.
2. moodPalette: Pick the best dramatic lighting palette from: storm_indigo, sacred_fire, golden_dusk, river_teal, divine_dawn, royal_crimson. Vary palettes across beats for visual drama!
3. searchQuery: 2 to 4 concise English keywords summarizing the subject.
4. visualDescription: Crisp 1-sentence shot direction for the creator.
5. motion: Best camera movement from: slow_zoom_in, slow_zoom_out, pan_up, static_editorial.

Scenes:
${sceneLines}`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            artBible: { type: Type.STRING },
            visuals: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  sceneId: { type: Type.STRING },
                  imagePrompt: { type: Type.STRING },
                  moodPalette: { type: Type.STRING },
                  searchQuery: { type: Type.STRING },
                  visualDescription: { type: Type.STRING },
                  motion: { type: Type.STRING },
                },
                required: ['sceneId', 'imagePrompt', 'moodPalette', 'searchQuery', 'visualDescription', 'motion'],
              },
            },
          },
          required: ['artBible', 'visuals'],
        },
      },
    });

    const raw = (response.text ?? '').trim();
    if (!raw) return fallbackPlan();
    const parsed = JSON.parse(raw) as {
      artBible?: string;
      visuals?: Array<Partial<PlannedSceneVisual>>;
    };
    const allowedMotions = new Set(['slow_zoom_in', 'slow_zoom_out', 'pan_up', 'static_editorial']);
    const allowedPalettes = new Set<string>(MOOD_PALETTES);
    const resolvedBible = (parsed.artBible || defaultArtBible).trim();
    const fallback = fallbackPlan();

    return params.scenes.map((sc, idx) => {
      const match =
        parsed.visuals?.find((v) => v.sceneId === sc.id) || parsed.visuals?.[idx] || null;
      if (!match) return { ...fallback[idx], artBible: resolvedBible };
      const motion =
        match.motion && allowedMotions.has(match.motion)
          ? (match.motion as PlannedSceneVisual['motion'])
          : fallback[idx].motion;
      const moodPalette =
        match.moodPalette && allowedPalettes.has(match.moodPalette)
          ? (match.moodPalette as SceneMoodPalette)
          : fallback[idx].moodPalette;
      return {
        sceneId: sc.id,
        imagePrompt: (match.imagePrompt || fallback[idx].imagePrompt).trim(),
        searchQuery: (match.searchQuery || fallback[idx].searchQuery).trim(),
        visualDescription: (match.visualDescription || fallback[idx].visualDescription).trim(),
        motion,
        moodPalette,
        artBible: resolvedBible,
      };
    });
  } catch {
    return fallbackPlan();
  }
}

const PALETTE_SWATCHES: Record<SceneMoodPalette, string> = {
  storm_indigo:
    'Midnight storm blue-black sky (#070d18 -> #162a45), pale moonlight glow (#e8f0ff / #b9d4f2), cool slate-blue skin/drape tones (#4c789c, #8ab6d6, #d9e7f5), crisp ink outlines (#06090f), silver lightning/rain highlights.',
  sacred_fire:
    'Nocturnal crimson-charcoal backdrop (#0b0303 -> #2d0907), blazing golden-orange sacred firelight (#ff2e00, #ff7b00, #ffe066), deep burgundy shadows (#1a0505), warm fire-lit rim edges (#ff9c3b), crisp dark ink outlines (#080202).',
  golden_dusk:
    'Rich twilight bronze & burnt amber sky (#120d16 -> #3d241c -> #a65c2e), warm sunlit ochre highlights (#f7c96e, #ffe7a8), deep espresso silhouettes (#160e0b), bold dark ink outlines (#0a0706).',
  river_teal:
    'Deep slate dusk background (#1a1d24 -> #2a2824), ivory/cream draped garments (#ece9e2) with cel-shaded shadows (#9aa4ab), stylized swirling turquoise-and-foam river waves (#186e82, #4bc0d9, #e8fbff), warm skin/bronze tones (#c68b67, #7c4d36), crisp ink outlines (#090b0f).',
  divine_dawn:
    'Deep indigo-violet upper sky (#11142e) melting into radiant saffron-gold sunrise horizon (#d96b27 -> #ffd97d), luminous golden aura halo, regal temple/mountain silhouettes (#1c1221), crisp ink outlines (#090a12).',
  royal_crimson:
    'Deep imperial plum-crimson night (#120612 -> #4a1021), antique gold ornaments & rim light (#e6b34a, #fff0b3), dramatic dramatic shadows (#1a0810), crisp dark ink outlines (#070308).',
};

const FRAMING_VARIATIONS = [
  'Dramatic medium close-up hero composition (subject filling 60% of the vertical frame, expressive eyes/gesture, atmospheric background depth)',
  'Foreground-framed storytelling composition (dark tree trunk, archway, rock ledge, or swirling waves framing one edge while revealing the hero action in midground)',
  'Epic low-angle cinematic action shot (hero or mythic event towering diagonally across the 9:16 frame with dramatic backlit aura and tiny silhouetted witnesses below)',
  'Dynamic dramatic profile confrontation (expressive side-profile character interacting with creature, flame, weapon, or celestial phenomenon with crisp rim light)',
];

function sanitizeGraphicNovelSvg(raw: string): string | null {
  const cleaned = raw
    .replace(/```(?:svg|xml|html)?/gi, '')
    .replace(/```/g, '')
    .trim();

  const match = cleaned.match(/<svg\b[\s\S]*?<\/svg>/i);
  if (!match) return null;

  let svg = match[0];

  // Strip unsafe tags and any embedded text so captions never collide with art
  svg = svg
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<image\b[^>]*\/?>(?:<\/image>)?/gi, '')
    .replace(/<text\b[\s\S]*?<\/text>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
    .replace(/xlink:href\s*=\s*"https?:[^"]*"/gi, '')
    .replace(/href\s*=\s*"https?:[^"]*"/gi, '');

  // Ensure proper root svg attributes
  svg = svg.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
    let nextAttrs = attrs;
    if (!/xmlns=/.test(nextAttrs)) {
      nextAttrs += ' xmlns="http://www.w3.org/2000/svg"';
    }
    if (!/viewBox=/i.test(nextAttrs)) {
      nextAttrs += ' viewBox="0 0 540 960"';
    } else {
      nextAttrs = nextAttrs.replace(/viewBox\s*=\s*["'][^"']*["']/i, 'viewBox="0 0 540 960"');
    }
    nextAttrs = nextAttrs
      .replace(/\bwidth\s*=\s*["'][^"']*["']/gi, '')
      .replace(/\bheight\s*=\s*["'][^"']*["']/gi, '');
    return `<svg${nextAttrs} width="540" height="960">`;
  });

  // Ensure meaningful illustration richness (at least 8 drawable primitives)
  const shapeCount = (svg.match(/<(path|polygon|polyline|circle|ellipse|rect)\b/gi) || []).length;
  if (shapeCount < 8) return null;

  return svg;
}

/**
 * Generates a bespoke, topic-exact 9:16 2D cel-shaded graphic-novel SVG illustration
 * matching the India-in-Pixels storytelling aesthetic using free-tier gemini-4-hydrogen.
 */
export async function generateGraphicNovelSvgWithGemini(params: {
  topic: string;
  category?: string;
  sceneLabel?: string;
  scriptText?: string;
  imagePrompt: string;
  artBible?: string;
  moodPalette?: SceneMoodPalette;
  seedSalt?: number;
}): Promise<string | null> {
  if (!isGeminiConfigured()) return null;

  const paletteKey: SceneMoodPalette = params.moodPalette || 'storm_indigo';
  const paletteDesc = PALETTE_SWATCHES[paletteKey];
  const framing = FRAMING_VARIATIONS[Math.abs(params.seedSalt ?? 0) % FRAMING_VARIATIONS.length];

  const prompt = `You are a master 2D graphic-novel vector illustrator creating ONE vertical 9:16 story frame (exactly in the cel-shaded Indian graphic-novel style of "India in Pixels" YouTube Shorts).

TOPIC: ${params.topic}
CATEGORY: ${params.category || 'Storytelling'}
SCENE BEAT: ${params.sceneLabel || 'Scene'}
EXACT NARRATION LINE TO ILLUSTRATE: "${params.scriptText || params.imagePrompt}"
SCENE BRIEF: ${params.imagePrompt}
SERIES ART BIBLE: ${params.artBible || 'Cohesive 2D Indian graphic-novel cel-shaded art with bold crisp dark ink outlines, expressive character anatomy, dramatic rim lighting, and atmospheric depth.'}
COLOR PALETTE (${paletteKey}): ${paletteDesc}
CAMERA FRAMING: ${framing}

OUTPUT REQUIREMENTS (CRITICAL):
- Output ONLY a single valid standalone <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 960" width="540" height="960">...</svg> with NO markdown explanation before or after.
- Depict the EXACT characters, creatures, weapons, vehicles, gods, landmarks, or objects named in the narration line and scene brief — NEVER draw generic abstract blobs or unrelated shapes!
- Build 5 rich visual layers inside <g clip-path="url(#frame)">:
  1. <defs>: Multi-stop atmospheric sky linearGradient, glowing radialGradient light source (moon/sun/fire/aura), soft feGaussianBlur glow filter for flames/eyes/aura/lightning, and clipPath id="frame" (0,0,540,960).
  2. BACKGROUND ATMOSPHERE: Full-bleed sky gradient, dramatic glowing moon/sun/fire halo, layered stylized storm clouds or rising smoke plumes, subtle rain streaks or glowing particles.
  3. DISTANT MYTHIC/STORY ENVIRONMENT: Jagged dark cliffs, ancient temple spires, forest ridges, ocean horizon, or tiny dark silhouetted witnesses/figures for cinematic scale.
  4. HERO SUBJECT (large, unmistakable, center-stage 50-70% of frame): Detailed cel-shaded illustration using smooth Bezier <path> curves! Draw expressive faces/eyes/brows, flowing hair or feathered wings, draped Indian garments/armor/crowns, animals, chariots, sacred fires, or props with:
     - Crisp dark ink outlines: stroke="#070a10" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"
     - Two-tone cel shading: base fill shape + sharp darker shadow polygon/path + bright glowing rim-light highlight stroke/path facing the light source!
  5. FOREGROUND FRAMING & CINEMATIC VIGNETTE: Foreground dark tree trunk with rim glow, swirling stylized river waves, flying feathers/sparks/embers, or energy ripples + subtle dark radial vignette at corners.
- Aim for 25 to 45 bold, crisp, well-crafted SVG paths/shapes (clean graphic-novel cel shading, not tiny noisy clutter) so it renders sharply and swiftly.
- Keep SVG concise and clean (no unnecessary decimal precision — use integer coordinates like 270,420).
- ABSOLUTELY NO <text>, <tspan>, letters, numbers, captions, logos, <image>, or <script> tags inside the SVG.`;

  try {
    const { ai } = getClients();
    const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 35_000));
    const genPromise = ai.models
      .generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      })
      .then((response) => sanitizeGraphicNovelSvg((response.text ?? '').trim()));

    return await Promise.race([genPromise, timeoutPromise]);
  } catch {
    return null;
  }
}

export type GeminiTtsModel = 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';

export interface GeminiTtsRequest {
  text: string;
  model: GeminiTtsModel;
  voiceName: 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';
  style?: string;
  dialogueMode?: boolean;
  secondVoiceName?: 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';
}

/**
 * Generates unary WAV speech using Gemini 3.8 TTS models via dedicated v1beta ttsAi client.
 * Unary output is a complete WAV file (24kHz, mono, 16-bit) — no header wrapping needed.
 */
export async function generateSpeechWithGemini(req: GeminiTtsRequest): Promise<Buffer> {
  const { ttsAi } = getClients();

  const text = req.text.trim();
  if (!text) {
    throw new Error('Cannot synthesize empty text.');
  }

  // Dual-speaker dialogue mode uses gemini-3.8-flash-tts with multiSpeakerVoiceConfig
  if (req.dialogueMode && req.model === 'gemini-3.8-flash-tts') {
    const lines = text
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);

    const parts = lines.map((line, i) => {
      const speaker = i % 2 === 0 ? 'Host' : 'CoHost';
      const cleaned = line.replace(/^(Host|CoHost|Speaker\s*[12])\s*:\s*/i, '');
      return {
        text: `${speaker}: ${cleaned}`,
        speechMetadata: {
          speaker,
          style: req.style?.trim() || (i % 2 === 0 ? 'Crisp, engaging short-form narrator' : 'Curious, responsive co-host'),
        },
      };
    });

    const response = await ttsAi.models.generateContent({
      model: 'gemini-3.8-flash-tts',
      contents: [{ role: 'user', parts }],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          multiSpeakerVoiceConfig: {
            speakerVoiceConfigs: [
              {
                speaker: 'Host',
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: req.voiceName },
                },
              },
              {
                speaker: 'CoHost',
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: req.secondVoiceName || 'Puck' },
                },
              },
            ],
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      throw new Error('Gemini TTS returned no audio data.');
    }
    return Buffer.from(base64Audio, 'base64');
  }

  // Single-speaker narration (gemini-3.8-flash-lite-tts or gemini-3.8-flash-tts for expressive/voice design)
  const response = await ttsAi.models.generateContent({
    model: req.model,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text,
            speechMetadata: {
              style: req.style?.trim() || 'Clear, engaging short-form video narrator with natural pacing',
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: req.voiceName },
        },
      },
    },
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error('Gemini TTS returned no audio data.');
  }

  return Buffer.from(base64Audio, 'base64');
}

/**
 * Generates ONE complete WAV narration for the entire tagged script in a single Gemini TTS request,
 * applying per-line expressive speechMetadata styles (whisper, soft, sad, intense, powerful, etc.).
 */
export async function generateTaggedSpeechWithGemini(req: {
  chunks: ParsedTaggedChunk[];
  model: GeminiTtsModel;
  voiceName: 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';
  baseStyle?: string;
}): Promise<Buffer> {
  const { ttsAi } = getClients();

  const speechParts: Array<{ text: string; speechMetadata: { style: string } }> = [];
  let pendingPauseText = '';

  for (const chunk of req.chunks) {
    if (chunk.kind === 'pause') {
      pendingPauseText = chunk.pauseSec && chunk.pauseSec >= 0.9 ? '... ' : '... ';
      continue;
    }
    const lineText = `${pendingPauseText}${chunk.text}`.trim();
    pendingPauseText = '';
    if (!lineText) continue;

    const styleParts = [chunk.tagDef.geminiStyle];
    if (req.baseStyle?.trim()) {
      styleParts.push(req.baseStyle.trim());
    }
    speechParts.push({
      text: lineText,
      speechMetadata: {
        style: styleParts.join('. '),
      },
    });
  }

  if (speechParts.length === 0) {
    throw new Error('Cannot synthesize empty script.');
  }

  const response = await ttsAi.models.generateContent({
    model: req.model,
    contents: [
      {
        role: 'user',
        parts: speechParts,
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: req.voiceName },
        },
      },
    },
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error('Gemini TTS returned no audio data.');
  }

  return Buffer.from(base64Audio, 'base64');
}

/**
 * Automatically inserts expressive voice tags ([intense], [whisper], [powerful], [soft], [short pause], etc.)
 * across a script while preserving the exact script words.
 */
export async function autoTagScriptWithGemini(params: {
  script: string;
  language: 'English' | 'Hindi' | 'Hinglish';
}): Promise<string> {
  const trimmed = params.script.trim();
  if (!trimmed) return '';
  if (!isGeminiConfigured()) {
    return autoTagScriptLocally(trimmed);
  }

  try {
    const { ai } = getClients();
    const prompt = `Add expressive voice direction tags to this ${params.language} narration script so the voice rises and drops naturally in volume, pitch, and emotion.

Allowed tags ONLY (use square brackets exactly as written):
[intense], [powerful], [inspiring], [excited], [determined], [dramatic], [serious], [calm], [emotional], [sad], [soft], [whisper], [short pause], [long pause]

Rules:
- Keep EVERY spoken word of the original script intact in ${params.language}. Do NOT translate or rewrite the user's words.
- Place tags at the start of natural beats/lines (and use [short pause] sparingly for dramatic effect), just like:
[intense] Opening hook line...
[short pause] punchline continuation!
[whisper] Curious question?
[serious] Context line...
- Output ONLY the tagged script plain text (no markdown fences, no commentary).

Script:
${trimmed}`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const out = (response.text ?? '')
      .replace(/^```[a-z]*\n?/i, '')
      .replace(/\n?```$/i, '')
      .trim();
    if (!out || !/\[[a-z\s]+\]/i.test(out)) {
      return autoTagScriptLocally(trimmed);
    }
    return out;
  } catch {
    return autoTagScriptLocally(trimmed);
  }
}

export type LyriaModel = 'lyria-3-clip-preview' | 'lyria-3-pro-preview';

/**
 * Optional Lyria AI music generation (requires billing-enabled API key).
 * Returns standard MP3 audio buffer + optional lyrics/metadata.
 */
export async function generateMusicWithLyria(params: {
  prompt: string;
  model: LyriaModel;
}): Promise<{ audioBuffer: Buffer; mimeType: string; lyrics: string }> {
  const { ai } = getClients();

  const response = await ai.models.generateContentStream({
    model: params.model,
    contents: params.prompt,
  });

  const audioChunks: Buffer[] = [];
  let lyrics = '';
  let mimeType = 'audio/mpeg';

  for await (const chunk of response) {
    const parts = chunk.candidates?.[0]?.content?.parts;
    if (!parts) continue;
    for (const part of parts) {
      if (part.inlineData?.data) {
        if (audioChunks.length === 0 && part.inlineData.mimeType) {
          mimeType = part.inlineData.mimeType;
        }
        audioChunks.push(Buffer.from(part.inlineData.data, 'base64'));
      }
      if (part.text) {
        lyrics += part.text;
      }
    }
  }

  if (audioChunks.length === 0) {
    throw new Error('Lyria returned no audio stream. Note: Lyria models require a billing-enabled Gemini API key.');
  }

  return {
    audioBuffer: Buffer.concat(audioChunks),
    mimeType,
    lyrics: lyrics.trim(),
  };
}

export type AiMusicStyle =
  | 'mythic_epic'
  | 'cinematic_suspense'
  | 'emotional_strings'
  | 'warm_doc'
  | 'curious_tech'
  | 'bright_minimal'
  | 'dark_mystery';

export type AiMusicScale = 'phrygian' | 'minor' | 'dorian' | 'major' | 'pentatonic';

export interface AiMusicScorePlan {
  title: string;
  style: AiMusicStyle;
  bpm: number;
  rootHz: number;
  scale: AiMusicScale;
  recommendedVolume: number;
  energyCurve: number[];
  reasoning: string;
  lyriaPrompt: string;
}

function buildFallbackMusicScorePlan(params: {
  topic: string;
  category?: string;
  tone?: string;
  script: string;
}): AiMusicScorePlan {
  const blob = `${params.topic} ${params.category || ''} ${params.tone || ''} ${params.script}`.toLowerCase();

  if (
    /(mahabharat|ramayan|ramayana|myth|war|battle|yuddh|warrior|chakra|shiva|krishna|ravan|jatayu|ancient|empire|king|hero|veerta|dharm)/i.test(
      blob
    )
  ) {
    return {
      title: 'Mythic Epic Battle & Heritage Score',
      style: 'mythic_epic',
      bpm: 88,
      rootHz: 146.83, // D3
      scale: 'phrygian',
      recommendedVolume: 0.19,
      energyCurve: [0.75, 0.5, 0.65, 0.85, 1.0, 0.72],
      reasoning:
        'Matched your mythic storytelling arc with a D-Phrygian cinematic drone, deep war-drum pulses, and rising harmonic swells.',
      lyriaPrompt:
        'Instrumental cinematic Indian mythic war soundtrack, deep resonant strings, subtle tanpura drone, dramatic taiko war drums, 88 BPM, no vocals',
    };
  }

  if (/(mystery|secret|hidden|dark|crime|scary|horror|conspiracy|trap|lethal|shocking|whisper)/i.test(blob)) {
    return {
      title: 'Deep Suspense & Hidden Reveal',
      style: 'dark_mystery',
      bpm: 82,
      rootHz: 130.81, // C3
      scale: 'minor',
      recommendedVolume: 0.17,
      energyCurve: [0.65, 0.42, 0.58, 0.88, 0.92, 0.55],
      reasoning:
        'Built suspenseful low-end tension in C minor that dips smoothly under narration and swells on the reveal.',
      lyriaPrompt:
        'Instrumental dark cinematic mystery underscore, deep cello pulses, atmospheric tension pads, subtle ticking percussion, 82 BPM, no vocals',
    };
  }

  if (/(sad|emotional|heart|sacrifice|mother|father|life|inspire|inspiring|cry|love|tribute)/i.test(blob)) {
    return {
      title: 'Warm Emotional Strings Underscore',
      style: 'emotional_strings',
      bpm: 76,
      rootHz: 220.0, // A3
      scale: 'minor',
      recommendedVolume: 0.18,
      energyCurve: [0.45, 0.5, 0.62, 0.78, 0.9, 0.55],
      reasoning:
        'Selected warm, slow-breathing strings in A minor to carry emotional weight without competing with vocal clarity.',
      lyriaPrompt:
        'Instrumental warm cinematic piano and emotional string quartet underscore, gentle heartfelt swell, 76 BPM, no vocals',
    };
  }

  if (/(ai|tech|space|science|quantum|future|robot|code|nasa|physics|brain|startup|phone)/i.test(blob)) {
    return {
      title: 'Modern Curious Tech Pulse',
      style: 'curious_tech',
      bpm: 108,
      rootHz: 196.0, // G3
      scale: 'dorian',
      recommendedVolume: 0.17,
      energyCurve: [0.7, 0.52, 0.68, 0.82, 0.88, 0.65],
      reasoning:
        'Paired your explainer with a crisp Dorian rhythmic synth pulse at 108 BPM to keep pacing sharp and modern.',
      lyriaPrompt:
        'Instrumental modern science and tech documentary beat, clean marimba plucks, warm analog bass pulse, subtle crisp percussion, 108 BPM, no vocals',
    };
  }

  if (/(hack|tip|money|finance|productivity|fast|smart|trick|daily|business)/i.test(blob)) {
    return {
      title: 'Uplifting Smart Explainer Groove',
      style: 'bright_minimal',
      bpm: 112,
      rootHz: 246.94, // B3
      scale: 'pentatonic',
      recommendedVolume: 0.16,
      energyCurve: [0.72, 0.55, 0.68, 0.78, 0.85, 0.75],
      reasoning:
        'Chose an upbeat pentatonic groove at 112 BPM for clean energy that stays light underneath spoken tips.',
      lyriaPrompt:
        'Instrumental upbeat minimal acoustic and Rhodes groove for YouTube Shorts explainer, crisp rhythmic plucks, warm bass, 112 BPM, no vocals',
    };
  }

  return {
    title: 'Warm Cinematic Documentary Bed',
    style: 'warm_doc',
    bpm: 92,
    rootHz: 174.61, // F3
    scale: 'major',
    recommendedVolume: 0.17,
    energyCurve: [0.58, 0.48, 0.62, 0.75, 0.82, 0.6],
    reasoning:
      'Composed a warm documentary underscore in F major with gentle movement that supports clear voiceover delivery.',
    lyriaPrompt:
      'Instrumental warm editorial documentary background music, soft Rhodes chords, gentle cello undertone, light organic pulse, 92 BPM, no vocals',
  };
}

/**
 * Analyzes the user's topic, script, and expressive voice tags using free-tier gemini-4-hydrogen
 * to compose a custom AI Background Music Score Plan tailored to the story's pacing and mood.
 */
export async function planBackgroundMusicWithGemini(params: {
  topic: string;
  category?: string;
  tone?: string;
  script: string;
  language: 'English' | 'Hindi' | 'Hinglish';
}): Promise<AiMusicScorePlan> {
  const fallback = buildFallbackMusicScorePlan(params);
  if (!isGeminiConfigured()) {
    return fallback;
  }

  try {
    const { ai } = getClients();
    const prompt = `You are a film & YouTube Shorts music supervisor. Analyze this narration script and design the ideal instrumental background music underscore that enhances emotion without overpowering speech.

Topic: ${params.topic}
Category: ${params.category || 'Storytelling'}
Tone: ${params.tone || 'Engaging narration'}
Language: ${params.language}

Script:
${params.script.slice(0, 2400)}

Choose:
- title: short evocative soundtrack name (3-5 words)
- style: one of mythic_epic, cinematic_suspense, emotional_strings, warm_doc, curious_tech, bright_minimal, dark_mystery
- bpm: tempo between 72 and 122
- rootHz: musical root frequency between 110 and 262 Hz (e.g. 130.81 C3, 146.83 D3, 164.81 E3, 174.61 F3, 196.0 G3, 220.0 A3)
- scale: one of phrygian, minor, dorian, major, pentatonic (use phrygian for Indian mythic/epic, minor for suspense/sad, dorian for modern/tech, major/pentatonic for bright/uplifting)
- recommendedVolume: ideal mix volume under voiceover between 0.14 and 0.22
- energyCurve: array of exactly 6 numbers between 0.35 and 1.0 representing musical intensity from Hook -> Setup -> Development -> Turn -> Payoff -> Outro
- reasoning: 1 concise plain-English sentence explaining how the score matches the script
- lyriaPrompt: detailed instrumental-only prompt (no vocals) for AI music models`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            style: { type: Type.STRING },
            bpm: { type: Type.INTEGER },
            rootHz: { type: Type.NUMBER },
            scale: { type: Type.STRING },
            recommendedVolume: { type: Type.NUMBER },
            energyCurve: {
              type: Type.ARRAY,
              items: { type: Type.NUMBER },
            },
            reasoning: { type: Type.STRING },
            lyriaPrompt: { type: Type.STRING },
          },
          required: [
            'title',
            'style',
            'bpm',
            'rootHz',
            'scale',
            'recommendedVolume',
            'energyCurve',
            'reasoning',
            'lyriaPrompt',
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<AiMusicScorePlan>;
    const validStyles = new Set<AiMusicStyle>([
      'mythic_epic',
      'cinematic_suspense',
      'emotional_strings',
      'warm_doc',
      'curious_tech',
      'bright_minimal',
      'dark_mystery',
    ]);
    const validScales = new Set<AiMusicScale>(['phrygian', 'minor', 'dorian', 'major', 'pentatonic']);

    const style: AiMusicStyle = validStyles.has(parsed.style as AiMusicStyle)
      ? (parsed.style as AiMusicStyle)
      : fallback.style;
    const scale: AiMusicScale = validScales.has(parsed.scale as AiMusicScale)
      ? (parsed.scale as AiMusicScale)
      : fallback.scale;
    const bpm = Math.max(70, Math.min(126, Math.round(Number(parsed.bpm) || fallback.bpm)));
    const rootHz = Math.max(110, Math.min(265, Number(parsed.rootHz) || fallback.rootHz));
    const recommendedVolume = Number(
      Math.max(0.14, Math.min(0.24, Number(parsed.recommendedVolume) || fallback.recommendedVolume)).toFixed(2)
    );
    const rawCurve = Array.isArray(parsed.energyCurve) && parsed.energyCurve.length >= 4
      ? parsed.energyCurve.slice(0, 6).map((v) => Math.max(0.3, Math.min(1, Number(v) || 0.65)))
      : fallback.energyCurve;

    return {
      title: (parsed.title || fallback.title).trim().slice(0, 64),
      style,
      bpm,
      rootHz,
      scale,
      recommendedVolume,
      energyCurve: rawCurve,
      reasoning: (parsed.reasoning || fallback.reasoning).trim(),
      lyriaPrompt: (parsed.lyriaPrompt || fallback.lyriaPrompt).trim(),
    };
  } catch {
    return fallback;
  }
}


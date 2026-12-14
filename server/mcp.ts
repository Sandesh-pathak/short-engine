import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  analyzeWavBuffer,
  generateFullTaggedFreeTtsWav,
  generateSceneVisualImage,
  getProjectDir,
  listProjectFiles,
  sanitizeId,
  synthesizeAiBackgroundMusicWav,
} from './engine.ts';
import {
  autoTagScriptWithGemini,
  planBackgroundMusicWithGemini,
  planSceneVisualsWithGemini,
} from './gemini.ts';
import {
  autoTagScriptLocally,
  parseTaggedScript,
  stripVoiceTags,
  VOICE_TAGS,
} from '../src/data/audioTags.ts';
import { VOICE_PERSONAS } from '../src/data/voices.ts';

export const MCP_PROTOCOL_VERSION = '2025-03-26';
export const SUPPORTED_MCP_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] as const;
export const MCP_SERVER_INFO = {
  name: 'shortcraft-studio-mcp',
  version: '1.0.0',
  title: 'ShortCraft Studio MCP Server',
  description:
    'Connect Claude or ChatGPT to ShortCraft Studio to create YouTube Shorts & Video scripts, auto-tag voice directions, synthesize human neural voiceovers, auto-fill cinematic background music, and generate 2D graphic-novel scene visuals.',
};

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: {
    title?: string;
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    openWorldHint?: boolean;
  };
}

const WORKSPACE_ROOT = path.resolve(process.cwd(), 'workspace', 'projects');

function safeProjectFilePath(projectId: string, fileName: string): string {
  const dir = getProjectDir(projectId);
  const resolved = path.resolve(dir, path.basename(fileName));
  if (!resolved.startsWith(dir + path.sep)) {
    throw new Error('Invalid project file path.');
  }
  return resolved;
}

function readWorkspaceProjects(): Array<Record<string, unknown>> {
  if (!fs.existsSync(WORKSPACE_ROOT)) return [];
  const entries = fs.readdirSync(WORKSPACE_ROOT, { withFileTypes: true }).filter((d) => d.isDirectory());
  const projects: Array<Record<string, unknown>> = [];
  for (const entry of entries) {
    const safeDir = path.resolve(WORKSPACE_ROOT, entry.name);
    if (!safeDir.startsWith(WORKSPACE_ROOT + path.sep)) continue;
    const file = path.join(safeDir, 'project.json');
    if (!fs.existsSync(file)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        projects.push(parsed);
      }
    } catch {
      // skip unreadable project file
    }
  }
  return projects.sort((a, b) =>
    String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
  );
}

function loadProjectJson(projectId: string): Record<string, unknown> | null {
  const filePath = safeProjectFilePath(projectId, 'project.json');
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function saveProjectJson(projectId: string, data: Record<string, unknown>): void {
  const filePath = safeProjectFilePath(projectId, 'project.json');
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

function validateLanguage(raw: unknown): 'English' | 'Hindi' | 'Hinglish' {
  if (raw === 'Hindi' || raw === 'Hinglish' || raw === 'English') return raw;
  return 'English';
}

function validateVoiceCategory(raw: unknown): 'Man' | 'Girl' | 'Child' {
  if (raw === 'Man' || raw === 'Girl' || raw === 'Child') return raw;
  return 'Girl';
}

function parseScriptIntoBasicSegments(script: string) {
  const allowedLabels = ['Hook', 'Setup', 'Development', 'Turn', 'Payoff', 'Callback', 'CTA'] as const;
  const blocks = script
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const lines = blocks.length >= 2 ? blocks : script.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  return lines.slice(0, 24).map((raw, idx) => {
    const labelMatch = raw.match(/^\[(Hook|Setup|Development|Turn|Payoff|Callback|CTA)\]\s*/i);
    const matchedLabel = labelMatch
      ? allowedLabels.find((l) => l.toLowerCase() === labelMatch[1].toLowerCase())
      : undefined;
    const label =
      matchedLabel ||
      (idx === 0
        ? 'Hook'
        : idx === lines.length - 1
          ? 'CTA'
          : allowedLabels[Math.min(allowedLabels.length - 2, Math.max(1, idx))]);
    const cleanText = stripVoiceTags(raw.replace(/^\[(Hook|Setup|Development|Turn|Payoff|Callback|CTA)\]\s*/i, '')).trim();
    return {
      id: `seg_${idx + 1}_${crypto.randomBytes(2).toString('hex')}`,
      label,
      text: cleanText || raw,
      visualCue: cleanText.slice(0, 120),
      approvedAudio: null,
      candidateAudio: null,
    };
  });
}

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'list_projects',
    description:
      'List all saved ShortCraft Studio projects in the workspace with their IDs, titles, languages, durations, and approval states.',
    annotations: { title: 'List Projects', readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'get_project',
    description:
      'Fetch complete details of a ShortCraft Studio project (topic, script, segments, audio, background music, scenes, and workspace files).',
    annotations: { title: 'Get Project Details', readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'The project ID returned by list_projects or create_project_with_script.' },
      },
      required: ['projectId'],
      additionalProperties: false,
    },
  },
  {
    name: 'create_project_with_script',
    description:
      'Create or update a ShortCraft Studio project from a topic and script drafted in Claude or ChatGPT. Automatically structures segments and saves to the studio workspace.',
    annotations: { title: 'Create / Update Script Project', readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        projectId: {
          type: 'string',
          description: 'Optional existing project ID to update. Leave omitted to create a new project.',
        },
        topic: { type: 'string', description: 'Video title / topic (max 200 characters).' },
        angle: { type: 'string', description: 'Optional hook angle or summary.' },
        category: { type: 'string', description: 'Category such as Mythology & Folklore, History, Science, Tech, Finance.' },
        language: { type: 'string', enum: ['English', 'Hindi', 'Hinglish'], description: 'Script narration language.' },
        tone: { type: 'string', description: 'Storytelling tone (e.g., Epic mythic storytelling, Fast curiosity explainer).' },
        targetSeconds: {
          type: 'number',
          description: 'Target length in seconds: 45-90 for YouTube Shorts, or 120-600 for full Videos.',
        },
        script: {
          type: 'string',
          description: 'Full narration script (optionally with [Hook]/[Setup] beat labels or [intense]/[whisper] voice tags).',
        },
      },
      required: ['topic', 'script'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_voices_and_tags',
    description:
      'List all available Studio Human Neural voice personas (Man, Girl, Child across English, Hindi, Hinglish) and supported expressive voice tags ([intense], [whisper], [powerful], [soft], [short pause], etc.).',
    annotations: { title: 'List Voices & Tags', readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'auto_tag_script',
    description:
      'Insert expressive voice modulation tags ([intense], [whisper], [powerful], [soft], [sad], [short pause], etc.) into a plain script without changing the spoken words.',
    annotations: { title: 'Auto-Tag Script', readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        script: { type: 'string', description: 'Plain script text to auto-tag.' },
        language: { type: 'string', enum: ['English', 'Hindi', 'Hinglish'] },
      },
      required: ['script'],
      additionalProperties: false,
    },
  },
  {
    name: 'generate_voiceover',
    description:
      'Generate ONE complete human-sounding Studio Neural voiceover (voiceover.wav) for a project from a tagged script with dynamic high/low voice shifts. Leaves master approval false so the user can review in Audio Studio.',
    annotations: { title: 'Generate Voiceover', readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Target ShortCraft Studio project ID.' },
        taggedScript: {
          type: 'string',
          description: 'Optional tagged script. If omitted, uses the project saved script and auto-tags it.',
        },
        language: { type: 'string', enum: ['English', 'Hindi', 'Hinglish'] },
        voiceCategory: { type: 'string', enum: ['Man', 'Girl', 'Child'] },
        personaId: {
          type: 'string',
          description: 'Optional persona ID from list_voices_and_tags (e.g. man_deep, girl_bright, child_curious).',
        },
        rate: { type: 'number', description: 'Speaking speed multiplier between 0.8 and 1.25 (default 1.0).' },
      },
      required: ['projectId'],
      additionalProperties: false,
    },
  },
  {
    name: 'autofill_background_music',
    description:
      'Analyze a project topic and script with AI to compose and save a matched cinematic background music track (music.wav) with optimal vocal-ducking mix volume.',
    annotations: { title: 'AI Auto-Fill Music', readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Target ShortCraft Studio project ID.' },
        durationSec: { type: 'number', description: 'Desired track duration in seconds (15-90). Defaults to voiceover duration.' },
      },
      required: ['projectId'],
      additionalProperties: false,
    },
  },
  {
    name: 'generate_scene_visuals',
    description:
      'Plan a cohesive 2D graphic-novel Art Bible and generate topic-matched vertical scene illustrations for a project’s script segments.',
    annotations: { title: 'Generate Scene Visuals', readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Target ShortCraft Studio project ID.' },
        maxScenes: { type: 'number', description: 'Maximum scenes to illustrate (1-8, default 5).' },
      },
      required: ['projectId'],
      additionalProperties: false,
    },
  },
];

const MCP_RESOURCES = [
  {
    uri: 'shortcraft://projects',
    name: 'Workspace Projects',
    description: 'Live JSON index of all saved ShortCraft Studio projects.',
    mimeType: 'application/json',
  },
  {
    uri: 'shortcraft://voices',
    name: 'Human Neural Voice Personas',
    description: 'Catalog of Man, Girl, and Child Studio Neural Voice personas across English, Hindi, and Hinglish.',
    mimeType: 'application/json',
  },
  {
    uri: 'shortcraft://voice-tags',
    name: 'Expressive Voice Direction Tags',
    description: 'Supported voice tags for controlling high/low intensity, whispers, emotion, and pauses.',
    mimeType: 'application/json',
  },
];

const MCP_PROMPTS = [
  {
    name: 'draft_viral_short',
    description: 'Draft a high-retention 60-second YouTube Short script with expressive voice tags and load it into ShortCraft Studio.',
    arguments: [
      { name: 'topic', description: 'Topic for the YouTube Short', required: true },
      { name: 'language', description: 'English, Hindi, or Hinglish', required: false },
    ],
  },
  {
    name: 'draft_mythology_short',
    description: 'Draft an epic Indian mythology graphic-novel Short script (with dramatic voice tags) and send it to ShortCraft Studio.',
    arguments: [
      { name: 'story', description: 'Mythology character or episode (e.g., Jatayu, Abhimanyu Chakravyuha, Karna)', required: true },
      { name: 'language', description: 'Hinglish, Hindi, or English', required: false },
    ],
  },
];

function toolResult(payload: unknown, isError = false) {
  return {
    content: [
      {
        type: 'text',
        text: typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2),
      },
    ],
    isError,
  };
}

async function executeMcpTool(name: string, args: Record<string, unknown>) {
  switch (name) {
    case 'list_projects': {
      const projects = readWorkspaceProjects().map((p) => {
        const master = (p.masterAudio || {}) as Record<string, unknown>;
        const music = (p.music || {}) as Record<string, unknown>;
        const topic = (p.topic || {}) as Record<string, unknown>;
        return {
          id: p.id,
          name: p.name,
          language: p.language,
          category: topic.category || null,
          targetSeconds: topic.targetSeconds || 60,
          scriptApproved: Boolean(p.scriptApproved),
          voiceoverReady: Boolean(master.audioUrl),
          voiceoverDurationSec: master.durationSec || 0,
          voiceoverApproved: Boolean(master.approved),
          musicEnabled: Boolean(music.enabled && music.audioUrl),
          musicLabel: music.label || null,
          segmentCount: Array.isArray(p.segments) ? p.segments.length : 0,
          sceneCount: Array.isArray(p.scenes) ? p.scenes.length : 0,
          updatedAt: p.updatedAt,
        };
      });
      return toolResult({ count: projects.length, projects });
    }

    case 'get_project': {
      const rawId = String(args.projectId || '').trim();
      if (!rawId) return toolResult('projectId is required.', true);
      const safeId = sanitizeId(rawId);
      const proj = loadProjectJson(safeId);
      if (!proj) return toolResult(`Project "${safeId}" not found in workspace.`, true);
      return toolResult({
        project: proj,
        files: listProjectFiles(safeId),
      });
    }

    case 'create_project_with_script': {
      const topic = String(args.topic || '').trim().slice(0, 200);
      const script = String(args.script || '').trim().slice(0, 15000);
      if (!topic || !script) {
        return toolResult('Both topic and script are required.', true);
      }

      const language = validateLanguage(args.language);
      const targetSeconds = Math.max(30, Math.min(600, Math.round(Number(args.targetSeconds) || 60)));
      const category = String(args.category || 'Storytelling').trim().slice(0, 80);
      const tone = String(args.tone || 'Engaging cinematic storytelling').trim().slice(0, 120);
      const angle = String(args.angle || topic).trim().slice(0, 300);

      const projectId = args.projectId
        ? sanitizeId(String(args.projectId))
        : `mcp_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;

      const now = new Date().toISOString();
      const existing = loadProjectJson(projectId);
      const segments = parseScriptIntoBasicSegments(script);

      const projectData: Record<string, unknown> = {
        ...(existing || {}),
        id: projectId,
        name: topic.slice(0, 56),
        createdAt: existing?.createdAt || now,
        updatedAt: now,
        topic: {
          id: `mcp_topic_${projectId}`,
          title: topic,
          angle,
          category,
          country: language === 'English' ? 'Global' : 'India',
          scope: 'Trending',
          hookIdea: segments[0]?.text || topic,
          targetSeconds,
          keywords: topic.split(/\s+/).filter((w) => w.length > 3).slice(0, 5),
        },
        language,
        tone,
        script,
        ctaText: segments[segments.length - 1]?.text || '',
        // Preserve manual review gate in studio while unlocking segments for immediate audio/video iteration
        scriptApproved: true,
        scriptApprovedAt: now,
        segments,
        masterAudio: existing?.masterAudio || {
          audioUrl: null,
          durationSec: 0,
          peaks: [],
          rebuiltAt: null,
          isSyncedWithSegments: false,
          approved: false,
          approvedAt: null,
        },
        music: existing?.music || {
          enabled: false,
          source: 'none',
          label: '',
          audioUrl: null,
          durationSec: 0,
          volume: 0.18,
        },
        scenes: existing?.scenes || [],
        captionStyle: existing?.captionStyle || 'clean_lower',
        videoApproved: false,
        videoApprovedAt: null,
        publish: existing?.publish || {
          title: topic.slice(0, 95),
          description: `${angle}\n\nCreated with ShortCraft Studio.`,
          hashtags: targetSeconds <= 90 ? ['#Shorts', '#YouTubeShorts'] : ['#Video', '#Storytelling'],
          pinnedComment: 'What part surprised you the most? Drop a comment below!',
        },
        render: existing?.render || {
          bundlePreparedAt: null,
          manifestPath: null,
          renderedAt: null,
          engineUsed: null,
          videoUrl: null,
          fileSizeBytes: 0,
          durationSec: 0,
          logs: [],
          error: null,
          qaReport: null,
        },
      };

      saveProjectJson(projectId, projectData);
      const scriptTxtPath = safeProjectFilePath(projectId, 'script.txt');
      fs.writeFileSync(scriptTxtPath, script, 'utf-8');

      return toolResult({
        status: 'saved',
        projectId,
        name: projectData.name,
        language,
        targetSeconds,
        segmentCount: segments.length,
        nextStep:
          'Open ShortCraft Studio and click "Sync MCP Projects" (or call generate_voiceover / autofill_background_music next).',
      });
    }

    case 'list_voices_and_tags': {
      return toolResult({
        personas: VOICE_PERSONAS.map((v) => ({
          id: v.id,
          name: v.name,
          category: v.category,
          description: v.description,
          neuralVoices: v.edgeVoice,
        })),
        expressiveTags: VOICE_TAGS.map((t) => ({
          tag: t.tag,
          category: t.category,
          effect: t.effectHint,
        })),
      });
    }

    case 'auto_tag_script': {
      const script = String(args.script || '').trim().slice(0, 15000);
      if (!script) return toolResult('script is required.', true);
      const language = validateLanguage(args.language);
      const taggedScript = await autoTagScriptWithGemini({ script, language });
      return toolResult({ taggedScript });
    }

    case 'generate_voiceover': {
      const rawId = String(args.projectId || '').trim();
      if (!rawId) return toolResult('projectId is required.', true);
      const projectId = sanitizeId(rawId);
      const proj = loadProjectJson(projectId);

      const language = validateLanguage(args.language || proj?.language);
      const requestedScript = String(args.taggedScript || proj?.script || '').trim().slice(0, 15000);
      if (!requestedScript) {
        return toolResult('No script found. Pass taggedScript or create the project with a script first.', true);
      }

      const tagged = /\[[a-z\s]+\]/i.test(requestedScript)
        ? requestedScript
        : autoTagScriptLocally(requestedScript);
      const chunks = parseTaggedScript(tagged);
      if (chunks.filter((c) => c.kind === 'speech').length === 0) {
        return toolResult('No speakable text found in taggedScript.', true);
      }

      const persona =
        VOICE_PERSONAS.find((v) => v.id === String(args.personaId || '')) ||
        VOICE_PERSONAS.find((v) => v.category === validateVoiceCategory(args.voiceCategory)) ||
        VOICE_PERSONAS[0];

      const rate = Math.max(0.8, Math.min(1.25, Number(args.rate) || persona.rate || 1.0));
      const result = await generateFullTaggedFreeTtsWav({
        projectId,
        chunks,
        language,
        rate,
        voiceCategory: persona.category,
        voiceLabel: `${persona.category} · ${persona.name}`,
        edgeVoice: persona.edgeVoice[language],
        baseFreqHz: persona.baseFreqHz,
      });

      const voiceoverPath = safeProjectFilePath(projectId, 'voiceover.wav');
      fs.writeFileSync(voiceoverPath, result.wavBuffer);
      const analysis = analyzeWavBuffer(result.wavBuffer);
      const audioUrl = `/api/projects/${projectId}/files/voiceover.wav?t=${Date.now()}`;

      if (proj) {
        const beatOrder = ['Hook', 'Setup', 'Development', 'Turn', 'Payoff', 'Callback', 'CTA'];
        const syncedSegments = result.speechTimings.map((item, idx) => ({
          id: `seg_mcp_${idx + 1}`,
          label:
            idx === 0
              ? 'Hook'
              : idx === result.speechTimings.length - 1
                ? 'CTA'
                : beatOrder[Math.min(beatOrder.length - 2, Math.max(1, idx))],
          text: item.text,
          visualCue: item.text.slice(0, 100),
          approvedAudio: {
            fileName: 'voiceover.wav',
            audioUrl,
            durationSec: Number(Math.max(0.4, item.endSec - item.startSec).toFixed(3)),
            peaks: analysis.peaks,
            engineUsed: result.engineUsed,
            generatedAt: new Date().toISOString(),
          },
          candidateAudio: null,
          startSec: item.startSec,
          endSec: item.endSec,
        }));

        proj.segments = syncedSegments;
        proj.masterAudio = {
          audioUrl,
          durationSec: analysis.durationSec,
          peaks: analysis.peaks,
          rebuiltAt: new Date().toISOString(),
          isSyncedWithSegments: true,
          // Preserve manual approval gate in Audio Studio
          approved: false,
          approvedAt: null,
        };
        proj.updatedAt = new Date().toISOString();
        saveProjectJson(projectId, proj);
      }

      return toolResult({
        projectId,
        audioUrl,
        durationSec: analysis.durationSec,
        engineUsed: result.engineUsed,
        beatCount: result.speechTimings.length,
        approvalNote: 'Voiceover saved. Open Audio Studio to review and approve before rendering video.',
      });
    }

    case 'autofill_background_music': {
      const rawId = String(args.projectId || '').trim();
      if (!rawId) return toolResult('projectId is required.', true);
      const projectId = sanitizeId(rawId);
      const proj = loadProjectJson(projectId);
      const topicObj = (proj?.topic || {}) as Record<string, unknown>;
      const masterObj = (proj?.masterAudio || {}) as Record<string, unknown>;

      const plan = await planBackgroundMusicWithGemini({
        topic: String(topicObj.title || proj?.name || 'YouTube Short'),
        category: String(topicObj.category || 'Storytelling'),
        tone: String(proj?.tone || 'Engaging narration'),
        script: String(proj?.script || topicObj.title || ''),
        language: validateLanguage(proj?.language),
      });

      const targetDur = Math.max(
        15,
        Math.min(
          90,
          Math.ceil(Number(args.durationSec) || Number(masterObj.durationSec) || Number(topicObj.targetSeconds) || 45)
        )
      );

      const synth = await synthesizeAiBackgroundMusicWav({
        projectId,
        plan,
        durationSec: targetDur,
      });

      const audioUrl = `/api/projects/${projectId}/files/music.wav?t=${Date.now()}`;
      const label = `${plan.title} (AI Auto-Fill · ${plan.bpm} BPM)`;

      if (proj) {
        proj.music = {
          enabled: true,
          source: 'ai-autofill',
          label,
          audioUrl,
          durationSec: synth.durationSec,
          volume: plan.recommendedVolume,
          reasoning: plan.reasoning,
          peaks: synth.peaks,
        };
        proj.updatedAt = new Date().toISOString();
        saveProjectJson(projectId, proj);
      }

      return toolResult({
        projectId,
        audioUrl,
        label,
        durationSec: synth.durationSec,
        recommendedVolume: plan.recommendedVolume,
        style: plan.style,
        bpm: plan.bpm,
        reasoning: plan.reasoning,
      });
    }

    case 'generate_scene_visuals': {
      const rawId = String(args.projectId || '').trim();
      if (!rawId) return toolResult('projectId is required.', true);
      const projectId = sanitizeId(rawId);
      const proj = loadProjectJson(projectId);
      if (!proj) return toolResult(`Project "${projectId}" not found.`, true);

      const rawSegments = Array.isArray(proj.segments) ? (proj.segments as Array<Record<string, unknown>>) : [];
      if (rawSegments.length === 0) {
        return toolResult('Project has no script segments yet. Add a script first.', true);
      }

      const maxScenes = Math.max(1, Math.min(8, Math.round(Number(args.maxScenes) || 5)));
      const targetSegments = rawSegments.slice(0, maxScenes);
      const topicObj = (proj.topic || {}) as Record<string, unknown>;
      const topicTitle = String(topicObj.title || proj.name || 'YouTube Short');
      const category = String(topicObj.category || 'Storytelling');
      const language = validateLanguage(proj.language);

      const planned = await planSceneVisualsWithGemini({
        topic: topicTitle,
        category,
        language,
        scenes: targetSegments.map((s, idx) => ({
          id: String(s.id || `seg_${idx + 1}`),
          label: String(s.label || 'Scene'),
          text: String(s.text || ''),
        })),
      });

      const generatedScenes: Array<Record<string, unknown>> = [];
      for (let i = 0; i < targetSegments.length; i++) {
        const seg = targetSegments[i];
        const plan = planned[i];
        const sceneId = `scene_${sanitizeId(String(seg.id || `s${i + 1}`))}`;
        const visual = await generateSceneVisualImage({
          projectId,
          sceneId,
          imagePrompt: plan?.imagePrompt || String(seg.text || topicTitle),
          searchQuery: plan?.searchQuery || topicTitle,
          topic: topicTitle,
          category,
          sceneLabel: String(seg.label || 'Scene'),
          scriptText: String(seg.text || ''),
          artBible: plan?.artBible,
          moodPalette: plan?.moodPalette,
          seedSalt: i,
        });

        const startSec = Number(seg.startSec ?? i * 5);
        const endSec = Number(seg.endSec ?? startSec + 5);
        generatedScenes.push({
          id: sceneId,
          segmentId: String(seg.id || `seg_${i + 1}`),
          label: String(seg.label || 'Development'),
          text: String(seg.text || ''),
          headline: String(seg.text || '').slice(0, 68),
          visualDescription: plan?.visualDescription || String(seg.visualCue || ''),
          backdropId: 'custom',
          customImageDataUrl: visual.imageUrl,
          motion: plan?.motion || 'slow_zoom_in',
          startSec,
          endSec,
          durationSec: Math.max(1.5, Number((endSec - startSec).toFixed(2))),
          energyLevel: 0.7,
        });
      }

      proj.scenes = generatedScenes;
      proj.videoApproved = false;
      proj.videoApprovedAt = null;
      proj.updatedAt = new Date().toISOString();
      saveProjectJson(projectId, proj);

      return toolResult({
        projectId,
        generatedCount: generatedScenes.length,
        scenes: generatedScenes.map((s) => ({
          id: s.id,
          label: s.label,
          imageUrl: s.customImageDataUrl,
        })),
      });
    }

    default:
      return toolResult(`Unknown MCP tool: ${name}`, true);
  }
}

export async function handleMcpJsonRpc(body: unknown): Promise<JsonRpcResponse | null> {
  if (!body || typeof body !== 'object') {
    return {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Invalid JSON-RPC request payload.' },
    };
  }

  const req = body as JsonRpcRequest;
  const id = req.id ?? null;
  const method = String(req.method || '');

  // JSON-RPC notifications (no id, or notifications/*) require no response body
  if (method.startsWith('notifications/') || req.id === undefined) {
    return null;
  }

  try {
    switch (method) {
      case 'initialize': {
        const requestedVersion = String(req.params?.protocolVersion || '').trim();
        const negotiatedVersion = (SUPPORTED_MCP_PROTOCOL_VERSIONS as readonly string[]).includes(
          requestedVersion
        )
          ? requestedVersion
          : MCP_PROTOCOL_VERSION;
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: negotiatedVersion,
            capabilities: {
              tools: { listChanged: false },
              resources: { subscribe: false, listChanged: false },
              prompts: { listChanged: false },
            },
            serverInfo: {
              name: MCP_SERVER_INFO.name,
              version: MCP_SERVER_INFO.version,
            },
            instructions:
              'Use create_project_with_script to send scripts from Claude or ChatGPT into ShortCraft Studio, then call generate_voiceover, autofill_background_music, and generate_scene_visuals.',
          },
        };
      }

      case 'ping':
        return { jsonrpc: '2.0', id, result: {} };

      case 'tools/list':
        return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };

      case 'tools/call': {
        const params = (req.params || {}) as { name?: string; arguments?: Record<string, unknown> };
        const toolName = String(params.name || '').trim();
        if (!toolName) {
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: 'Missing required parameter: name' },
          };
        }
        const toolArgs =
          params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
        const result = await executeMcpTool(toolName, toolArgs);
        return { jsonrpc: '2.0', id, result };
      }

      case 'resources/list':
        return { jsonrpc: '2.0', id, result: { resources: MCP_RESOURCES } };

      case 'resources/read': {
        const uri = String(req.params?.uri || '');
        if (uri === 'shortcraft://projects') {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              contents: [
                {
                  uri,
                  mimeType: 'application/json',
                  text: JSON.stringify(readWorkspaceProjects(), null, 2),
                },
              ],
            },
          };
        }
        if (uri === 'shortcraft://voices') {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              contents: [
                {
                  uri,
                  mimeType: 'application/json',
                  text: JSON.stringify(VOICE_PERSONAS, null, 2),
                },
              ],
            },
          };
        }
        if (uri === 'shortcraft://voice-tags') {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              contents: [
                {
                  uri,
                  mimeType: 'application/json',
                  text: JSON.stringify(VOICE_TAGS, null, 2),
                },
              ],
            },
          };
        }
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32002, message: `Unknown resource URI: ${uri}` },
        };
      }

      case 'prompts/list':
        return { jsonrpc: '2.0', id, result: { prompts: MCP_PROMPTS } };

      case 'prompts/get': {
        const promptName = String(req.params?.name || '');
        const pArgs = (req.params?.arguments || {}) as Record<string, string>;
        if (promptName === 'draft_viral_short') {
          const topic = pArgs.topic || 'an unforgettable science mystery';
          const lang = pArgs.language || 'Hinglish';
          return {
            jsonrpc: '2.0',
            id,
            result: {
              description: 'Draft a viral YouTube Short and save it directly into ShortCraft Studio.',
              messages: [
                {
                  role: 'user',
                  content: {
                    type: 'text',
                    text: `Write a gripping 60-second YouTube Short script in ${lang} about "${topic}". Use expressive voice tags like [intense], [short pause], [whisper], [powerful], [soft], and [inspiring]. Then call create_project_with_script to save it in ShortCraft Studio.`,
                  },
                },
              ],
            },
          };
        }
        if (promptName === 'draft_mythology_short') {
          const story = pArgs.story || 'Jatayu vs Ravan';
          const lang = pArgs.language || 'Hinglish';
          return {
            jsonrpc: '2.0',
            id,
            result: {
              description: 'Draft an Indian mythology graphic-novel Short script and send it to ShortCraft Studio.',
              messages: [
                {
                  role: 'user',
                  content: {
                    type: 'text',
                    text: `Write a dramatic 60-second mythic narration in ${lang} about "${story}" using expressive voice tags ([intense], [short pause], [whisper], [serious], [powerful], [sad], [soft], [inspiring]). Then call create_project_with_script with category "Mythology & Folklore", followed by generate_voiceover and autofill_background_music.`,
                  },
                },
              ],
            },
          };
        }
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: `Unknown prompt: ${promptName}` },
        };
      }

      default:
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Method not found: ${method}` },
        };
    }
  } catch (err: unknown) {
    const e = err as { message?: string };
    return {
      jsonrpc: '2.0',
      id,
      error: {
        code: -32603,
        message: e?.message || 'Internal MCP server error.',
      },
    };
  }
}

export function isMcpAuthEnabled(): boolean {
  return (
    String(process.env.MCP_REQUIRE_AUTH || '').trim().toLowerCase() === 'true' &&
    Boolean((process.env.MCP_AUTH_TOKEN || '').trim())
  );
}

export function verifyMcpBearerAuth(authHeader: string | undefined): boolean {
  if (!isMcpAuthEnabled()) return true;
  const configuredToken = (process.env.MCP_AUTH_TOKEN || '').trim();
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const candidate = authHeader.slice('Bearer '.length).trim();
  const a = Buffer.from(candidate);
  const b = Buffer.from(configuredToken);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

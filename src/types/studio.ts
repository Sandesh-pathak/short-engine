export type WorkflowStage = 'topic' | 'script' | 'audio' | 'video' | 'render';

export type ScriptLanguage = 'English' | 'Hindi' | 'Hinglish';

export type SegmentLabel =
  | 'Hook'
  | 'Setup'
  | 'Development'
  | 'Turn'
  | 'Payoff'
  | 'Callback'
  | 'CTA';

export interface TopicItem {
  id: string;
  title: string;
  angle: string;
  category: string;
  country: string;
  scope: 'Trending' | 'Niche';
  hookIdea: string;
  targetSeconds: number;
  keywords: string[];
}

export interface AudioTake {
  fileName: string;
  audioUrl: string;
  durationSec: number;
  peaks: number[];
  engineUsed: string;
  generatedAt: string;
  note?: string;
}

export interface ScriptSegment {
  id: string;
  label: SegmentLabel;
  text: string;
  visualCue: string;
  /** Manually approved segment audio (never auto-approved) */
  approvedAudio: AudioTake | null;
  /** Pending replacement or newly generated candidate awaiting manual user approval */
  candidateAudio: AudioTake | null;
  /** Exact timestamps populated after master voiceover rebuild */
  startSec?: number;
  endSec?: number;
}

export interface MasterAudioState {
  audioUrl: string | null;
  durationSec: number;
  peaks: number[];
  rebuiltAt: string | null;
  /** True only when master has been rebuilt AFTER all current segment approvals */
  isSyncedWithSegments: boolean;
  /** Explicitly approved by user after listening to the rebuilt master */
  approved: boolean;
  approvedAt: string | null;
}

export interface BackgroundMusicState {
  enabled: boolean;
  source: 'ai-autofill' | 'procedural' | 'upload' | 'lyria' | 'none';
  label: string;
  audioUrl: string | null;
  durationSec: number;
  volume: number;
  lyrics?: string;
  reasoning?: string;
  peaks?: number[];
}

export type SceneBackdropId =
  | 'editorial_studio'
  | 'science_optics'
  | 'urban_dusk'
  | 'archive_study'
  | 'slate_minimal'
  | 'deep_cobalt'
  | 'warm_charcoal'
  | 'custom';

export type CameraMotionPreset = 'slow_zoom_in' | 'slow_zoom_out' | 'pan_up' | 'static_editorial';

export type CaptionStylePreset = 'clean_lower' | 'bold_center' | 'editorial_card';

export interface VideoScene {
  id: string;
  segmentId: string;
  label: SegmentLabel;
  text: string;
  headline: string;
  visualDescription: string;
  backdropId: SceneBackdropId;
  customImageDataUrl?: string;
  motion: CameraMotionPreset;
  startSec: number;
  endSec: number;
  durationSec: number;
  energyLevel: number;
}

export interface PublishMetadata {
  title: string;
  description: string;
  hashtags: string[];
  pinnedComment: string;
}

export interface ProjectFileEntry {
  name: string;
  sizeBytes: number;
  updatedAt: string;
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

export interface RenderState {
  bundlePreparedAt: string | null;
  manifestPath: string | null;
  renderedAt: string | null;
  engineUsed: 'short-engine' | 'local-ffmpeg' | null;
  videoUrl: string | null;
  fileSizeBytes: number;
  durationSec: number;
  logs: string[];
  error: string | null;
  qaReport: QaReport | null;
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

export interface StudioProject {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;

  // Stage 1: Topic
  topic: {
    id?: string;
    title: string;
    angle: string;
    hookIdea?: string;
    category: string;
    country?: string;
    scope: 'Trending' | 'Niche' | 'Custom';
    targetSeconds: number;
  } | null;

  // Stage 2: Script
  language: ScriptLanguage;
  tone: string;
  script: string;
  ctaText: string;
  scriptApproved: boolean;
  scriptApprovedAt: string | null;

  // Stage 3: Audio
  segments: ScriptSegment[];
  masterAudio: MasterAudioState;
  music: BackgroundMusicState;

  // Stage 4: Video
  scenes: VideoScene[];
  captionStyle: CaptionStylePreset;
  videoApproved: boolean;
  videoApprovedAt: string | null;

  // Stage 5: Render, QA & Publish
  publish: PublishMetadata;
  render: RenderState;
}

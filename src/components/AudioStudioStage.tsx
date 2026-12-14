import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Combine,
  Disc,
  Lock,
  Mic,
  Music,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import type {
  AudioTake,
  BackgroundMusicState,
  EngineEnvironmentStatus,
  MasterAudioState,
  ScriptSegment,
  SegmentLabel,
  StudioProject,
} from '../types/studio';
import {
  autoTagScriptLocally,
  getVoiceTagDef,
  parseTaggedScript,
  stripVoiceTags,
  VOICE_TAGS,
} from '../data/audioTags';
import {
  getVoicePersonaById,
  VOICE_CATEGORIES,
  VOICE_DEMO_LINES,
  VOICE_PERSONAS,
} from '../data/voices';
import type { VoiceCategory, VoicePersona } from '../data/voices';
import { parseScriptIntoSegments } from '../utils/scriptEngine';
import {
  PROCEDURAL_MUSIC_PRESETS,
  stopBrowserSpeech,
  synthesizeProceduralMusicWavBase64,
} from '../utils/soundSynth';
import { WaveformBars } from './WaveformBars';

interface AudioStudioStageProps {
  project: StudioProject;
  engineStatus: EngineEnvironmentStatus | null;
  onUpdateSegments: (segments: ScriptSegment[], markMasterOutOfSync?: boolean) => void;
  onUpdateMasterAudio: (master: MasterAudioState) => void;
  onUpdateMusic: (music: BackgroundMusicState) => void;
  onRefreshFiles: () => Promise<void>;
  onGoToScript: () => void;
  onContinueToVideo: () => void;
}

const SEGMENT_LABELS: SegmentLabel[] = [
  'Hook',
  'Setup',
  'Development',
  'Turn',
  'Payoff',
  'Callback',
  'CTA',
];

const GEMINI_VOICES = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'] as const;

type VoiceProvider = 'local' | 'gemini-lite' | 'gemini-flash';

export const AudioStudioStage: React.FC<AudioStudioStageProps> = ({
  project,
  engineStatus,
  onUpdateSegments,
  onUpdateMasterAudio,
  onUpdateMusic,
  onRefreshFiles,
  onGoToScript,
  onContinueToVideo,
}) => {
  const [provider, setProvider] = useState<VoiceProvider>('local');

  const handleChooseProvider = (next: VoiceProvider) => {
    stopAllDemoAudio();
    setProvider(next);
  };

  const [voiceCategoryFilter, setVoiceCategoryFilter] = useState<'All' | VoiceCategory>('All');
  const [selectedPersonaId, setSelectedPersonaId] = useState<string>('man_deep');
  const selectedPersona = getVoicePersonaById(selectedPersonaId);

  const [geminiVoice, setGeminiVoice] = useState<(typeof GEMINI_VOICES)[number]>(
    selectedPersona.geminiVoice
  );
  const [secondVoice, setSecondVoice] = useState<(typeof GEMINI_VOICES)[number]>('Puck');
  const [voiceStyle, setVoiceStyle] = useState(selectedPersona.geminiStyle);
  const [dialogueMode, setDialogueMode] = useState(false);
  const [speakingRate, setSpeakingRate] = useState(selectedPersona.rate);
  const [selectedLocalTool, setSelectedLocalTool] = useState<string>('');

  // Demo audio state (cached studio neural WAV demos with live progress)
  const [activeDemoId, setActiveDemoId] = useState<string | null>(null);
  const [demoBusyId, setDemoBusyId] = useState<string | null>(null);
  const [demoProgress, setDemoProgress] = useState(0);
  const [demoCurrentSec, setDemoCurrentSec] = useState(0);
  const [cachedDemos, setCachedDemos] = useState<
    Record<string, { audioUrl: string; durationSec: number; peaks: number[]; engineUsed: string }>
  >({});
  const demoAudioRef = useRef<HTMLAudioElement | null>(null);

  const [busySegId, setBusySegId] = useState<string | null>(null);
  const [recordingSegId, setRecordingSegId] = useState<string | null>(null);
  const [rebuilding, setRebuilding] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [segmentErrors, setSegmentErrors] = useState<Record<string, string>>({});

  // Unified single-box expressive tagged script state
  const buildInitialTaggedScript = (proj: StudioProject): string => {
    const baseText =
      proj.script?.trim() ||
      proj.segments
        .map((s) => s.text.trim())
        .filter(Boolean)
        .join('\n');
    if (!baseText) return '';
    return /\[[a-z\s]+\]/i.test(baseText) ? baseText : autoTagScriptLocally(baseText);
  };

  const [unifiedTaggedScript, setUnifiedTaggedScript] = useState<string>(() =>
    buildInitialTaggedScript(project)
  );
  const [autoTagging, setAutoTagging] = useState(false);
  const [generatingFull, setGeneratingFull] = useState(false);
  const [showSegmentOverrides, setShowSegmentOverrides] = useState(false);
  const unifiedTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const unifiedBackdropRef = useRef<HTMLDivElement | null>(null);
  const lastSyncedProjectKeyRef = useRef<string>(`${project.id}::${project.script}`);

  useEffect(() => {
    const nextKey = `${project.id}::${project.script}`;
    if (nextKey !== lastSyncedProjectKeyRef.current) {
      lastSyncedProjectKeyRef.current = nextKey;
      setUnifiedTaggedScript(buildInitialTaggedScript(project));
    }
  }, [project]);

  // Master player state
  const masterAudioRef = useRef<HTMLAudioElement | null>(null);
  const [masterPlaying, setMasterPlaying] = useState(false);
  const [masterProgress, setMasterProgress] = useState(0);
  const [masterCurrentSec, setMasterCurrentSec] = useState(0);

  // Mic recorder ref
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  // Music panel state
  const [musicPreset, setMusicPreset] = useState(PROCEDURAL_MUSIC_PRESETS[0].id);
  const [musicBusy, setMusicBusy] = useState(false);
  const [aiMusicBusy, setAiMusicBusy] = useState(false);
  const [autoFillMusicOnGenerate, setAutoFillMusicOnGenerate] = useState(true);
  const musicAudioRef = useRef<HTMLAudioElement | null>(null);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [musicProgress, setMusicProgress] = useState(0);
  const [musicCurrentSec, setMusicCurrentSec] = useState(0);
  const [lyriaPrompt, setLyriaPrompt] = useState(
    'Subtle modern documentary underscore, warm Rhodes piano and soft rhythmic pulse, 100 BPM, instrumental only'
  );
  const [lyriaModel, setLyriaModel] = useState<'lyria-3-clip-preview' | 'lyria-3-pro-preview'>(
    'lyria-3-clip-preview'
  );

  // Cleanup browser speech, demo player, and music preview on unmount
  useEffect(() => {
    return () => {
      stopBrowserSpeech();
      if (demoAudioRef.current) {
        demoAudioRef.current.pause();
      }
      if (musicAudioRef.current) {
        musicAudioRef.current.pause();
      }
    };
  }, []);

  const stopAllDemoAudio = () => {
    stopBrowserSpeech();
    if (demoAudioRef.current) {
      demoAudioRef.current.pause();
      demoAudioRef.current.currentTime = 0;
    }
    setActiveDemoId(null);
    setDemoProgress(0);
    setDemoCurrentSec(0);
  };

  const handleSelectPersona = (persona: VoicePersona) => {
    setSelectedPersonaId(persona.id);
    setGeminiVoice(persona.geminiVoice);
    setVoiceStyle(persona.geminiStyle);
    setSpeakingRate(persona.rate);
  };

  const getDemoCacheKey = (personaId: string) => `${personaId}_${provider}_${project.language}`;

  const handleGenerateWavDemo = async (persona: VoicePersona, autoPlay = true) => {
    setErrorMsg(null);
    setDemoBusyId(persona.id);
    stopAllDemoAudio();
    try {
      const demoLine = VOICE_DEMO_LINES[project.language][persona.category];
      const res = await fetch('/api/audio/voice-demo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          personaId: persona.id,
          text: demoLine,
          provider,
          language: project.language,
          rate: persona.rate,
          geminiVoice: persona.geminiVoice,
          geminiStyle: persona.geminiStyle,
          voiceCategory: persona.category,
          voiceLabel: `${persona.category} · ${persona.name}`,
          espeakVariant: persona.espeakVariant,
          edgeVoice: persona.edgeVoice[project.language],
          baseFreqHz: persona.baseFreqHz,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate voice demo.');

      const key = getDemoCacheKey(persona.id);
      setCachedDemos((prev) => ({
        ...prev,
        [key]: {
          audioUrl: data.audioUrl,
          durationSec: data.durationSec,
          peaks: data.peaks || [],
          engineUsed: data.engineUsed,
        },
      }));
      if (data.note) {
        setInfoMsg(data.note);
      }

      if (autoPlay && demoAudioRef.current) {
        demoAudioRef.current.src = data.audioUrl;
        demoAudioRef.current.ontimeupdate = () => {
          const el = demoAudioRef.current;
          if (!el) return;
          const dur = el.duration || data.durationSec || 1;
          setDemoCurrentSec(el.currentTime);
          setDemoProgress(Math.min(1, el.currentTime / dur));
        };
        demoAudioRef.current.onended = () => {
          setActiveDemoId(null);
          setDemoProgress(0);
          setDemoCurrentSec(0);
        };
        setDemoProgress(0);
        setDemoCurrentSec(0);
        setActiveDemoId(persona.id);
        demoAudioRef.current.play().catch(() => setActiveDemoId(null));
      }
    } catch (err: unknown) {
      const e = err as { message?: string };
      setErrorMsg(e.message || 'Failed to generate WAV demo audio.');
    } finally {
      setDemoBusyId(null);
    }
  };

  const playDemoForPersona = (persona: VoicePersona, _isHoldGesture = false) => {
    handleSelectPersona(persona);
    stopAllDemoAudio();

    const cached = cachedDemos[getDemoCacheKey(persona.id)];
    if (cached && demoAudioRef.current) {
      demoAudioRef.current.src = cached.audioUrl;
      demoAudioRef.current.ontimeupdate = () => {
        const el = demoAudioRef.current;
        if (!el) return;
        const dur = el.duration || cached.durationSec || 1;
        setDemoCurrentSec(el.currentTime);
        setDemoProgress(Math.min(1, el.currentTime / dur));
      };
      demoAudioRef.current.onended = () => {
        setActiveDemoId(null);
        setDemoProgress(0);
        setDemoCurrentSec(0);
      };
      setDemoProgress(0);
      setDemoCurrentSec(0);
      setActiveDemoId(persona.id);
      demoAudioRef.current.play().catch(() => setActiveDemoId(null));
      return;
    }

    // Always generate and play the real studio human neural WAV demo (never robotic browser speech)
    void handleGenerateWavDemo(persona, true);
  };

  const toggleDemoForPersona = (persona: VoicePersona) => {
    if (activeDemoId === persona.id) {
      stopAllDemoAudio();
    } else {
      playDemoForPersona(persona, false);
    }
  };

  // Gate: Script must be approved first
  if (!project.scriptApproved) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center max-w-xl mx-auto mt-10">
        <Lock className="w-8 h-8 text-slate-400 mx-auto mb-3" />
        <h1 className="text-lg font-bold text-slate-900">Approve Your Script First</h1>
        <p className="text-sm text-slate-600 mt-1.5">
          Audio Studio uses your approved script to lock segment structure and track replacement audio. Review and approve your script in Script Studio to continue.
        </p>
        <button
          type="button"
          onClick={onGoToScript}
          className="mt-5 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
        >
          Return to Script Studio
        </button>
      </div>
    );
  }

  const allSegmentsApproved =
    project.segments.length > 0 && project.segments.every((s) => Boolean(s.approvedAudio));
  const pendingCandidatesCount = project.segments.filter((s) => Boolean(s.candidateAudio)).length;
  const approvedSegmentsCount = project.segments.filter((s) => Boolean(s.approvedAudio)).length;

  const updateSingleSegment = (
    segId: string,
    updater: (seg: ScriptSegment) => ScriptSegment,
    invalidateMaster = false
  ) => {
    const next = project.segments.map((s) => (s.id === segId ? updater(s) : s));
    onUpdateSegments(next, invalidateMaster);
  };

  // --- Segment Boundary Operations ---
  const handleSplitSegment = (index: number) => {
    const seg = project.segments[index];
    if (!seg) return;
    const sentences = seg.text
      .split(/(?<=[.!?।])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    let firstText = seg.text;
    let secondText = '';

    if (sentences.length >= 2) {
      const mid = Math.ceil(sentences.length / 2);
      firstText = sentences.slice(0, mid).join(' ');
      secondText = sentences.slice(mid).join(' ');
    } else {
      const words = seg.text.trim().split(/\s+/);
      if (words.length < 4) return;
      const mid = Math.ceil(words.length / 2);
      firstText = words.slice(0, mid).join(' ');
      secondText = words.slice(mid).join(' ');
    }

    const updatedFirst: ScriptSegment = {
      ...seg,
      text: firstText,
      candidateAudio: null,
    };
    const insertedSecond: ScriptSegment = {
      id: `seg_${Date.now().toString(36)}_${index + 1}`,
      label: seg.label,
      text: secondText,
      visualCue: seg.visualCue,
      approvedAudio: null,
      candidateAudio: null,
    };

    const next = [...project.segments];
    next.splice(index, 1, updatedFirst, insertedSecond);
    onUpdateSegments(next, true);
    setInfoMsg('Segment split into two parts. Generate and approve audio for the updated segments.');
  };

  const handleMergeWithNext = (index: number) => {
    if (index >= project.segments.length - 1) return;
    const curr = project.segments[index];
    const nextSeg = project.segments[index + 1];
    const merged: ScriptSegment = {
      ...curr,
      text: `${curr.text.trim()} ${nextSeg.text.trim()}`,
      approvedAudio: null,
      candidateAudio: null,
    };
    const next = [...project.segments];
    next.splice(index, 2, merged);
    onUpdateSegments(next, true);
    setInfoMsg('Segments merged. Generate and approve replacement audio for the merged segment.');
  };

  const handleAddSegment = () => {
    const next: ScriptSegment[] = [
      ...project.segments,
      {
        id: `seg_${Date.now().toString(36)}`,
        label: 'Development',
        text: 'Add your new line or scene narration here.',
        visualCue: 'Supporting visual frame for new segment',
        approvedAudio: null,
        candidateAudio: null,
      },
    ];
    onUpdateSegments(next, true);
  };

  const handleDeleteSegment = (segId: string) => {
    if (project.segments.length <= 1) return;
    onUpdateSegments(
      project.segments.filter((s) => s.id !== segId),
      true
    );
  };

  const handleReparseFromScript = () => {
    const reparsed = parseScriptIntoSegments(project.script, project.segments);
    onUpdateSegments(reparsed, true);
    setInfoMsg('Re-parsed segments from your approved script.');
  };

  // --- Unified Single-Box Tagged Script Actions ---
  const handleInsertTag = (tag: string) => {
    const ta = unifiedTextareaRef.current;
    const insertText = `${tag} `;
    if (!ta) {
      setUnifiedTaggedScript((prev) => `${prev}${prev.endsWith('\n') || !prev ? '' : '\n'}${insertText}`);
      return;
    }
    const start = ta.selectionStart ?? unifiedTaggedScript.length;
    const end = ta.selectionEnd ?? unifiedTaggedScript.length;
    const before = unifiedTaggedScript.slice(0, start);
    const after = unifiedTaggedScript.slice(end);
    const needsLeadingSpace = before.length > 0 && !/[\s\n]$/.test(before);
    const snippet = `${needsLeadingSpace ? ' ' : ''}${insertText}`;
    const updated = `${before}${snippet}${after}`;
    setUnifiedTaggedScript(updated);

    requestAnimationFrame(() => {
      ta.focus();
      const cursorPos = start + snippet.length;
      ta.setSelectionRange(cursorPos, cursorPos);
    });
  };

  const handleResetUnifiedFromScript = () => {
    const baseText = project.script?.trim() || project.segments.map((s) => s.text).join('\n');
    setUnifiedTaggedScript(autoTagScriptLocally(baseText));
    setInfoMsg('Reset unified audio script from your approved script with fresh voice tags.');
  };

  const handleAutoTagScript = async () => {
    const raw = unifiedTaggedScript.trim() || project.script.trim();
    if (!raw) return;
    setAutoTagging(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/audio/auto-tag', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          script: stripVoiceTags(raw)
            .split(/(?<=[.!?।])\s+/)
            .join('\n'),
          language: project.language,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not auto-tag script.');
      if (data.taggedScript) {
        setUnifiedTaggedScript(data.taggedScript);
        setInfoMsg(
          'Auto-tagged your script with high, low, dramatic, and pause cues. Edit any tag or click Generate Speech.'
        );
      }
    } catch {
      setUnifiedTaggedScript(autoTagScriptLocally(raw));
      setInfoMsg('Applied automatic expressive voice tags across your script.');
    } finally {
      setAutoTagging(false);
    }
  };

  const handleGenerateFullSpeech = async () => {
    if (!unifiedTaggedScript.trim()) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setGeneratingFull(true);

    try {
      const res = await fetch('/api/audio/generate-full', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          taggedScript: unifiedTaggedScript,
          provider,
          language: project.language,
          rate: speakingRate,
          voiceCategory: selectedPersona.category,
          voiceLabel: `${selectedPersona.category} · ${selectedPersona.name}`,
          edgeVoice: selectedPersona.edgeVoice[project.language],
          geminiVoice,
          voiceStyle,
          baseFreqHz: selectedPersona.baseFreqHz,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate full script audio.');
      }

      const speechTimings = (data.speechTimings || []) as Array<{
        index: number;
        tag: string;
        text: string;
        startSec: number;
        endSec: number;
      }>;

      // Sync project segments with clean tag-stripped text and exact timestamps for Video Studio
      if (speechTimings.length > 0) {
        const beatOrder: SegmentLabel[] = [
          'Hook',
          'Setup',
          'Development',
          'Turn',
          'Payoff',
          'Callback',
          'CTA',
        ];
        const totalLines = speechTimings.length;
        const syncedSegments: ScriptSegment[] = speechTimings.map((item, idx) => {
          const existing = project.segments[idx];
          const label: SegmentLabel =
            existing?.label ||
            (idx === 0
              ? 'Hook'
              : idx === totalLines - 1
                ? 'CTA'
                : beatOrder[Math.min(beatOrder.length - 2, Math.max(1, Math.round((idx / Math.max(1, totalLines - 1)) * 5)))]);
          const segDur = Number(Math.max(0.4, item.endSec - item.startSec).toFixed(3));
          return {
            id: existing?.id || `seg_unified_${idx + 1}`,
            label,
            text: item.text,
            visualCue: existing?.visualCue || `${item.tag} ${item.text.slice(0, 72)}`,
            approvedAudio: {
              fileName: 'voiceover.wav',
              audioUrl: data.audioUrl,
              durationSec: segDur,
              peaks: data.peaks || [],
              engineUsed: data.engineUsed,
              generatedAt: new Date().toISOString(),
            },
            candidateAudio: null,
            startSec: item.startSec,
            endSec: item.endSec,
          };
        });
        onUpdateSegments(syncedSegments, false);
      }

      // Save as complete master audio awaiting explicit manual user approval (never auto-approve!)
      onUpdateMasterAudio({
        audioUrl: data.audioUrl,
        durationSec: data.durationSec,
        peaks: data.peaks || [],
        rebuiltAt: new Date().toISOString(),
        isSyncedWithSegments: true,
        approved: false,
        approvedAt: null,
      });

      let autoFilledMusicLabel: string | null = null;
      if (autoFillMusicOnGenerate && !project.music.audioUrl) {
        autoFilledMusicLabel = await handleAiAutoFillMusic(data.durationSec, true);
      }

      await onRefreshFiles();
      const baseNote =
        data.note ||
        `Generated ONE complete voiceover (${data.durationSec.toFixed(1)}s) with ${speechTimings.length} tag-modulated lines. Listen below and click "Approve Complete Voiceover" to continue.`;
      setInfoMsg(
        autoFilledMusicLabel
          ? `${baseNote} Also AI auto-filled matching background music: ${autoFilledMusicLabel}.`
          : baseNote
      );
    } catch (err: unknown) {
      const e = err as { message?: string };
      setErrorMsg(e.message || 'Could not generate speech from the tagged script.');
    } finally {
      setGeneratingFull(false);
    }
  };

  // --- Generate Replacement Candidate Audio (NEVER Auto-Approved) ---
  const handleGenerateCandidate = async (seg: ScriptSegment) => {
    setErrorMsg(null);
    setInfoMsg(null);
    setSegmentErrors((prev) => {
      if (!prev[seg.id]) return prev;
      const next = { ...prev };
      delete next[seg.id];
      return next;
    });
    setBusySegId(seg.id);

    try {
      let res: Response;
      if (provider === 'local') {
        res = await fetch('/api/audio/local-tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: project.id,
            segmentId: seg.id,
            text: seg.text,
            language: project.language,
            rate: speakingRate,
            preferredTool: selectedLocalTool || undefined,
            asCandidate: true,
            voiceCategory: selectedPersona.category,
            voiceLabel: `${selectedPersona.category} · ${selectedPersona.name}`,
            espeakVariant: selectedPersona.espeakVariant,
            edgeVoice: selectedPersona.edgeVoice[project.language],
            baseFreqHz: selectedPersona.baseFreqHz,
          }),
        });
      } else {
        const model =
          provider === 'gemini-flash' ? 'gemini-3.8-flash-tts' : 'gemini-3.8-flash-lite-tts';
        res = await fetch('/api/ai/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: project.id,
            segmentId: seg.id,
            text: seg.text,
            model,
            voiceName: geminiVoice,
            style: voiceStyle,
            dialogueMode: provider === 'gemini-flash' && dialogueMode,
            secondVoiceName: secondVoice,
            language: project.language,
            rate: speakingRate,
            voiceCategory: selectedPersona.category,
            voiceLabel: `${selectedPersona.category} · ${selectedPersona.name}`,
            espeakVariant: selectedPersona.espeakVariant,
            edgeVoice: selectedPersona.edgeVoice[project.language],
            baseFreqHz: selectedPersona.baseFreqHz,
          }),
        });
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Voice generation failed.');
      }

      const candidate: AudioTake = {
        fileName: data.fileName,
        audioUrl: data.audioUrl,
        durationSec: data.durationSec,
        peaks: data.peaks || [],
        engineUsed: data.engineUsed,
        generatedAt: new Date().toISOString(),
        note: data.note,
      };

      updateSingleSegment(seg.id, (s) => ({ ...s, candidateAudio: candidate }), false);
      setInfoMsg(
        `Generated replacement candidate for "${seg.label}" (${data.durationSec.toFixed(1)}s). Preview it below and click "Approve Replacement" to accept.`
      );
    } catch (err: unknown) {
      const e = err as { message?: string };
      const msg = e.message || 'Could not generate audio candidate.';
      setErrorMsg(msg);
      setSegmentErrors((prev) => ({ ...prev, [seg.id]: msg }));
    } finally {
      setBusySegId(null);
    }
  };

  // Batch generate candidates for segments missing audio (still requires manual review & approval!)
  const handleGenerateAllMissingCandidates = async () => {
    const missing = project.segments.filter((s) => !s.approvedAudio && !s.candidateAudio);
    if (missing.length === 0) return;
    setErrorMsg(null);
    setSegmentErrors({});

    let workingSegments = [...project.segments];
    let generatedCount = 0;
    for (const seg of missing) {
      setBusySegId(seg.id);
      try {
        const endpoint = provider === 'local' ? '/api/audio/local-tts' : '/api/ai/tts';
        const payload =
          provider === 'local'
            ? {
                projectId: project.id,
                segmentId: seg.id,
                text: seg.text,
                language: project.language,
                rate: speakingRate,
                preferredTool: selectedLocalTool || undefined,
                asCandidate: true,
                voiceCategory: selectedPersona.category,
                voiceLabel: `${selectedPersona.category} · ${selectedPersona.name}`,
                espeakVariant: selectedPersona.espeakVariant,
                edgeVoice: selectedPersona.edgeVoice[project.language],
                baseFreqHz: selectedPersona.baseFreqHz,
              }
            : {
                projectId: project.id,
                segmentId: seg.id,
                text: seg.text,
                model:
                  provider === 'gemini-flash'
                    ? 'gemini-3.8-flash-tts'
                    : 'gemini-3.8-flash-lite-tts',
                voiceName: geminiVoice,
                style: voiceStyle,
                dialogueMode: provider === 'gemini-flash' && dialogueMode,
                secondVoiceName: secondVoice,
                language: project.language,
                rate: speakingRate,
                voiceCategory: selectedPersona.category,
                voiceLabel: `${selectedPersona.category} · ${selectedPersona.name}`,
                espeakVariant: selectedPersona.espeakVariant,
                edgeVoice: selectedPersona.edgeVoice[project.language],
                baseFreqHz: selectedPersona.baseFreqHz,
              };

        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Voice generation failed.');

        const candidate: AudioTake = {
          fileName: data.fileName,
          audioUrl: data.audioUrl,
          durationSec: data.durationSec,
          peaks: data.peaks || [],
          engineUsed: data.engineUsed,
          generatedAt: new Date().toISOString(),
          note: data.note,
        };
        workingSegments = workingSegments.map((s) =>
          s.id === seg.id ? { ...s, candidateAudio: candidate } : s
        );
        generatedCount += 1;
        onUpdateSegments(workingSegments, false);
      } catch (err: unknown) {
        const e = err as { message?: string };
        const msg = e.message || 'Stopped batch generation due to error.';
        setErrorMsg(msg);
        setSegmentErrors((prev) => ({ ...prev, [seg.id]: msg }));
        break;
      }
    }
    setBusySegId(null);
    if (generatedCount > 0) {
      setInfoMsg(
        `Generated ${generatedCount} candidate take${generatedCount === 1 ? '' : 's'} for missing segments. Listen to each candidate and manually approve it—candidates are never auto-approved.`
      );
    }
  };

  // --- Record Local Microphone Audio per Segment ---
  const handleToggleMicRecord = async (seg: ScriptSegment) => {
    setErrorMsg(null);
    if (recordingSegId === seg.id && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecordingSegId(null);
      return;
    }

    if (recordingSegId) return;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordedChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordedChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        await uploadAudioBlobAsCandidate(seg, blob, 'Local Mic Recording');
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingSegId(seg.id);
    } catch {
      setErrorMsg('Microphone permission denied or unavailable. You can upload a local WAV/MP3 file or use TTS.');
    }
  };

  const uploadAudioBlobAsCandidate = async (
    seg: ScriptSegment,
    blob: Blob,
    engineLabel: string
  ) => {
    setBusySegId(seg.id);
    try {
      const base64 = await blobToBase64(blob);
      const res = await fetch('/api/audio/upload-segment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          segmentId: seg.id,
          audioBase64: base64,
          engineLabel,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed.');

      const candidate: AudioTake = {
        fileName: data.fileName,
        audioUrl: data.audioUrl,
        durationSec: data.durationSec,
        peaks: data.peaks || [],
        engineUsed: data.engineUsed,
        generatedAt: new Date().toISOString(),
      };
      updateSingleSegment(seg.id, (s) => ({ ...s, candidateAudio: candidate }), false);
      setInfoMsg(`Saved ${engineLabel} as pending candidate for "${seg.label}". Preview and approve manually.`);
    } catch (err: unknown) {
      const e = err as { message?: string };
      setErrorMsg(e.message || 'Could not process audio upload.');
    } finally {
      setBusySegId(null);
    }
  };

  // --- Manual Approval of Candidate Replacement ---
  const handleApproveCandidate = async (seg: ScriptSegment) => {
    if (!seg.candidateAudio) return;
    setErrorMsg(null);
    setBusySegId(seg.id);
    try {
      const res = await fetch('/api/audio/approve-segment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          segmentId: seg.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not approve segment audio.');

      const approvedTake: AudioTake = {
        ...seg.candidateAudio,
        fileName: data.fileName,
        audioUrl: data.audioUrl,
        durationSec: data.durationSec,
        peaks: data.peaks || seg.candidateAudio.peaks,
      };
      updateSingleSegment(
        seg.id,
        (s) => ({
          ...s,
          approvedAudio: approvedTake,
          candidateAudio: null,
        }),
        true
      );
      setInfoMsg(`Approved audio for "${seg.label}". Rebuild Master Voiceover when all segments are approved.`);
    } catch (err: unknown) {
      const e = err as { message?: string };
      setErrorMsg(e.message || 'Failed to approve segment.');
    } finally {
      setBusySegId(null);
    }
  };

  const handleDiscardCandidate = (segId: string) => {
    updateSingleSegment(segId, (s) => ({ ...s, candidateAudio: null }), false);
  };

  // --- Rebuild Master Voiceover from Approved Segments ---
  const handleRebuildMaster = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setRebuilding(true);
    try {
      const res = await fetch('/api/audio/rebuild-master', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          segmentIds: project.segments.map((s) => s.id),
          pauseSec: 0.22,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Master voiceover rebuild failed.');

      const timingMap = new Map<string, { startSec: number; endSec: number }>();
      for (const t of data.timings || []) {
        timingMap.set(t.id, { startSec: t.startSec, endSec: t.endSec });
      }

      const updatedSegments = project.segments.map((s) => {
        const tm = timingMap.get(s.id);
        return tm ? { ...s, startSec: tm.startSec, endSec: tm.endSec } : s;
      });
      onUpdateSegments(updatedSegments, false);

      onUpdateMasterAudio({
        audioUrl: data.audioUrl,
        durationSec: data.totalDurationSec,
        peaks: data.peaks || [],
        rebuiltAt: new Date().toISOString(),
        isSyncedWithSegments: true,
        // NEVER auto-approve the master voiceover!
        approved: false,
        approvedAt: null,
      });

      await onRefreshFiles();
      setInfoMsg(
        `Rebuilt complete voiceover.wav (${data.totalDurationSec.toFixed(1)}s). Listen to the complete track below and explicitly approve it before Video Studio.`
      );
    } catch (err: unknown) {
      const e = err as { message?: string };
      setErrorMsg(e.message || 'Failed to rebuild master voiceover.');
    } finally {
      setRebuilding(false);
    }
  };

  const handleApproveMaster = () => {
    if (!project.masterAudio.audioUrl || !project.masterAudio.isSyncedWithSegments) return;
    onUpdateMasterAudio({
      ...project.masterAudio,
      approved: true,
      approvedAt: new Date().toISOString(),
    });
    setInfoMsg('Master voiceover approved! Video Studio is now unlocked.');
  };

  // --- Background Music Handlers ---
  const stopMusicPreview = () => {
    if (musicAudioRef.current) {
      musicAudioRef.current.pause();
      musicAudioRef.current.currentTime = 0;
    }
    setMusicPlaying(false);
    setMusicProgress(0);
    setMusicCurrentSec(0);
  };

  const toggleMusicPreview = () => {
    const el = musicAudioRef.current;
    if (!el || !project.music.audioUrl) return;
    if (musicPlaying) {
      el.pause();
      setMusicPlaying(false);
    } else {
      stopAllDemoAudio();
      el.play()
        .then(() => setMusicPlaying(true))
        .catch(() => setMusicPlaying(false));
    }
  };

  const handleAiAutoFillMusic = async (
    overrideDurationSec?: number,
    silentStatus = false
  ): Promise<string | null> => {
    setAiMusicBusy(true);
    setMusicBusy(true);
    if (!silentStatus) {
      setErrorMsg(null);
      setInfoMsg(null);
    }
    stopMusicPreview();
    try {
      const targetDur = Math.max(
        15,
        Math.min(
          90,
          Math.ceil(
            overrideDurationSec ||
              project.masterAudio.durationSec ||
              project.topic?.targetSeconds ||
              45
          )
        )
      );
      const res = await fetch('/api/audio/ai-autofill-music', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          topic: project.topic?.title || project.name,
          category: project.topic?.category || 'Storytelling',
          tone: project.tone,
          script: unifiedTaggedScript || project.script,
          language: project.language,
          durationSec: targetDur,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not auto-fill AI background music.');

      if (data.lyriaPrompt) {
        setLyriaPrompt(data.lyriaPrompt);
      }

      onUpdateMusic({
        enabled: true,
        source: 'ai-autofill',
        label: data.label,
        audioUrl: data.audioUrl,
        durationSec: data.durationSec,
        volume: typeof data.volume === 'number' ? data.volume : project.music.volume || 0.18,
        reasoning: data.reasoning,
        peaks: data.peaks || [],
      });

      if (!silentStatus) {
        await onRefreshFiles();
        setInfoMsg(
          `AI auto-filled background music: ${data.label} (${data.durationSec.toFixed(1)}s). ${data.reasoning || ''}`
        );
      }
      return data.label as string;
    } catch (err: unknown) {
      if (!silentStatus) {
        const e = err as { message?: string };
        setErrorMsg(e.message || 'AI background music auto-fill failed.');
      }
      return null;
    } finally {
      setAiMusicBusy(false);
      setMusicBusy(false);
    }
  };

  const handleSynthesizeLocalMusic = async () => {
    setMusicBusy(true);
    setErrorMsg(null);
    stopMusicPreview();
    try {
      const dur = Math.max(15, Math.min(45, Math.ceil(project.masterAudio.durationSec || 28)));
      const synth = synthesizeProceduralMusicWavBase64(musicPreset, dur);
      const res = await fetch('/api/audio/save-music', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          audioBase64: synth.base64Wav,
          label: synth.label,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save synthesized music.');

      onUpdateMusic({
        enabled: true,
        source: 'procedural',
        label: synth.label,
        audioUrl: data.audioUrl,
        durationSec: data.durationSec,
        volume: project.music.volume || 0.18,
        peaks: data.peaks || [],
      });
      await onRefreshFiles();
      setInfoMsg(`Synthesized local background track: ${synth.label} (${data.durationSec.toFixed(1)}s).`);
    } catch (err: unknown) {
      const e = err as { message?: string };
      setErrorMsg(e.message || 'Failed to synthesize local music.');
    } finally {
      setMusicBusy(false);
    }
  };

  const handleUploadLocalMusic = async (file: File) => {
    setMusicBusy(true);
    setErrorMsg(null);
    try {
      const base64 = await blobToBase64(file);
      const res = await fetch('/api/audio/save-music', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          audioBase64: base64,
          label: file.name,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to upload music file.');

      onUpdateMusic({
        enabled: true,
        source: 'upload',
        label: file.name,
        audioUrl: data.audioUrl,
        durationSec: data.durationSec,
        volume: project.music.volume || 0.18,
      });
      await onRefreshFiles();
    } catch (err: unknown) {
      const e = err as { message?: string };
      setErrorMsg(e.message || 'Music upload failed.');
    } finally {
      setMusicBusy(false);
    }
  };

  const handleGenerateLyriaMusic = async () => {
    setMusicBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/ai/music', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          prompt: lyriaPrompt,
          model: lyriaModel,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Lyria music generation failed.');

      onUpdateMusic({
        enabled: true,
        source: 'lyria',
        label: `Lyria (${lyriaModel})`,
        audioUrl: data.audioUrl,
        durationSec: data.durationSec,
        volume: project.music.volume || 0.18,
        lyrics: data.lyrics || undefined,
      });
      await onRefreshFiles();
      setInfoMsg(`Generated Lyria background music (${data.durationSec.toFixed(1)}s).`);
    } catch (err: unknown) {
      const e = err as { message?: string };
      setErrorMsg(
        e.message ||
          'Lyria requires a billing-enabled Gemini API key. Use the free Local Procedural Soundtrack generator above instead.'
      );
    } finally {
      setMusicBusy(false);
    }
  };

  const toggleMasterPlay = () => {
    const el = masterAudioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            03. Audio Studio
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Pick a human voice, shape tone with expressive tags in one script box, auto-fill background music, and approve your voiceover before Video Studio.
          </p>
        </div>

        {project.masterAudio.approved && project.masterAudio.isSyncedWithSegments && (
          <button
            type="button"
            onClick={onContinueToVideo}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Proceed to Video Studio
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Voice Engine Configuration */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
        {/* Step 1: Unmistakable Engine Selector */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">1. Choose Voice Engine</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Pick unlimited Studio Human Neural voices or Gemini Expressive TTS. The highlighted engine below powers both Demo Audio and Voiceover Generation.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {(
              [
                {
                  id: 'local' as VoiceProvider,
                  title: 'Free Human Neural TTS',
                  subtitle: 'Unlimited · Studio Human Neural Voices (Man/Girl/Child), Mic & WAV upload',
                },
                {
                  id: 'gemini-lite' as VoiceProvider,
                  title: 'Gemini Fast TTS',
                  subtitle: 'Natural human voice · Auto-switches to Studio Human Neural Voice if quota ends',
                },
                {
                  id: 'gemini-flash' as VoiceProvider,
                  title: 'Gemini Expressive TTS',
                  subtitle: 'Expressive voice design & 2-speaker dialogue · Auto-failover enabled',
                },
              ] as const
            ).map((item) => {
              const isSelected = provider === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleChooseProvider(item.id)}
                  className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'bg-white border-slate-200 text-slate-800 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{item.title}</span>
                    {isSelected ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-100">
                        <Check className="w-3.5 h-3.5" /> Selected
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-400">Select</span>
                    )}
                  </div>
                  <div
                    className={`text-[11px] mt-1 leading-snug ${
                      isSelected ? 'text-blue-100' : 'text-slate-500'
                    }`}
                  >
                    {item.subtitle}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Hidden quick-play ref synced to the visible Demo Audio Player below */}
        <audio ref={demoAudioRef} className="hidden" />

        {/* Step 2: Voice Type (Man / Girl / Child) & Visible Demo Audio Player */}
        <div className="pt-4 border-t border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900">
                2. Select Voice Persona (Man / Girl / Child) &amp; Demo Audio
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Using{' '}
                <span className="font-semibold text-blue-700">
                  {provider === 'local'
                    ? 'Free Human Neural TTS'
                    : provider === 'gemini-lite'
                      ? 'Gemini Fast TTS'
                      : 'Gemini Expressive TTS'}
                </span>
                {' · '}Click <strong>Play Human Demo</strong> to audition any persona.
              </div>
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto shrink-0">
              {VOICE_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setVoiceCategoryFilter(cat)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    voiceCategoryFilter === cat
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Dedicated Always-Visible Demo Audio Player Box */}
          {(() => {
            const activeCached = cachedDemos[getDemoCacheKey(selectedPersona.id)];
            const isSelectedDemoPlaying = activeDemoId === selectedPersona.id;
            const isSelectedDemoBusy = demoBusyId === selectedPersona.id;
            return (
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900">
                      Demo Audio Player · {selectedPersona.name} ({selectedPersona.category})
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5 italic">
                      "{VOICE_DEMO_LINES[project.language][selectedPersona.category]}"
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isSelectedDemoBusy}
                      onClick={() => toggleDemoForPersona(selectedPersona)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                        isSelectedDemoPlaying
                          ? 'bg-red-600 hover:bg-red-700 text-white'
                          : 'bg-blue-600 hover:bg-blue-700 text-white disabled:bg-slate-300'
                      }`}
                    >
                      {isSelectedDemoBusy ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          Loading Natural Voice...
                        </>
                      ) : isSelectedDemoPlaying ? (
                        <>
                          <Square className="w-3 h-3" />
                          Stop Demo
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" />
                          Play Human Demo
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={isSelectedDemoBusy}
                      onPointerDown={() => playDemoForPersona(selectedPersona, true)}
                      onPointerUp={() => {
                        if (activeDemoId === selectedPersona.id) stopAllDemoAudio();
                      }}
                      onPointerLeave={() => {
                        if (activeDemoId === selectedPersona.id) stopAllDemoAudio();
                      }}
                      onPointerCancel={stopAllDemoAudio}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg select-none touch-none whitespace-nowrap cursor-pointer"
                      title="Press and hold to hear the voice; release to stop"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      Hold to Demo
                    </button>
                  </div>
                </div>

                {activeCached ? (
                  <div className="pt-2.5 border-t border-slate-200/80 space-y-2.5">
                    <WaveformBars
                      peaks={activeCached.peaks}
                      height={28}
                      progress={isSelectedDemoPlaying ? demoProgress : 0}
                      activeColor="#2563EB"
                      inactiveColor="#CBD5E1"
                    />
                    <div className="flex items-center gap-3 px-3 py-2 bg-white border border-slate-200 rounded-lg">
                      <button
                        type="button"
                        onClick={() => toggleDemoForPersona(selectedPersona)}
                        className={`inline-flex items-center justify-center w-7 h-7 rounded-md transition-colors shrink-0 cursor-pointer ${
                          isSelectedDemoPlaying
                            ? 'bg-red-600 hover:bg-red-700 text-white'
                            : 'bg-slate-900 hover:bg-slate-800 text-white'
                        }`}
                        aria-label={isSelectedDemoPlaying ? 'Stop demo audio' : 'Play demo audio'}
                      >
                        {isSelectedDemoPlaying ? (
                          <Square className="w-3 h-3" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <div
                        role="slider"
                        tabIndex={0}
                        aria-label="Seek demo audio"
                        aria-valuemin={0}
                        aria-valuemax={Number(activeCached.durationSec.toFixed(1))}
                        aria-valuenow={Number((isSelectedDemoPlaying ? demoCurrentSec : 0).toFixed(1))}
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                          const nextSec = ratio * (activeCached.durationSec || 1);
                          if (!demoAudioRef.current) return;
                          if (activeDemoId !== selectedPersona.id) {
                            playDemoForPersona(selectedPersona, false);
                          }
                          demoAudioRef.current.currentTime = nextSec;
                          setDemoCurrentSec(nextSec);
                          setDemoProgress(ratio);
                        }}
                        className="relative flex-1 h-5 flex items-center cursor-pointer group"
                      >
                        <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-blue-600 rounded-full transition-[width] duration-75"
                            style={{
                              width: `${Math.round((isSelectedDemoPlaying ? demoProgress : 0) * 100)}%`,
                            }}
                          />
                        </div>
                        <div
                          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-blue-600 ring-2 ring-white shadow-sm"
                          style={{
                            left: `${Math.round((isSelectedDemoPlaying ? demoProgress : 0) * 100)}%`,
                          }}
                        />
                      </div>

                      <span className="text-[11px] font-mono tabular-nums text-slate-600 shrink-0">
                        {(isSelectedDemoPlaying ? demoCurrentSec : 0).toFixed(1)}s /{' '}
                        {activeCached.durationSec.toFixed(1)}s
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Audition clip ready · {activeCached.engineUsed} · {activeCached.durationSec.toFixed(1)}s
                    </div>
                  </div>
                ) : provider === 'local' ? (
                  <div className="text-[11px] text-slate-600 pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Click <strong>Play Human Demo</strong> to hear a studio neural WAV sample for {selectedPersona.name} ({selectedPersona.category}, {project.language}) with zero daily limits.
                    </span>
                    {engineStatus?.geminiConfigured && (
                      <button
                        type="button"
                        onClick={() => handleChooseProvider('gemini-lite')}
                        className="text-blue-600 hover:text-blue-700 font-semibold whitespace-nowrap cursor-pointer"
                      >
                        Try Gemini Expressive Voice
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-200/80">
                    Click <strong>Play Human Demo</strong> above (or on any voice card below) to generate and play a real WAV voice demo for {selectedPersona.name}.
                  </div>
                )}
              </div>
            );
          })()}

          {/* Voice Persona Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {VOICE_PERSONAS.filter(
              (v) => voiceCategoryFilter === 'All' || v.category === voiceCategoryFilter
            ).map((persona) => {
              const isSelected = persona.id === selectedPersonaId;
              const isDemoPlaying = activeDemoId === persona.id;
              const isDemoBusy = demoBusyId === persona.id;
              const cached = cachedDemos[getDemoCacheKey(persona.id)];

              return (
                <div
                  key={persona.id}
                  className={`rounded-lg border p-3.5 transition-colors flex flex-col justify-between gap-3 ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/40 ring-1 ring-blue-600/20'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleSelectPersona(persona)}
                        className="text-left flex-1 cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-slate-900">
                          {persona.name}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {persona.category} ·{' '}
                          {provider === 'local'
                            ? `Neural: ${persona.edgeVoice[project.language].split(' - ')[0]}`
                            : `Gemini Voice: ${persona.geminiVoice}`}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectPersona(persona)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap cursor-pointer ${
                          isSelected
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {isSelected ? 'Selected' : 'Select'}
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-2 leading-relaxed">
                      {persona.description}
                    </p>
                  </div>

                  {/* Clean Play Demo + Hold to Demo actions wired directly to active engine */}
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isDemoBusy}
                        onClick={() => toggleDemoForPersona(persona)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                          isDemoPlaying
                            ? 'bg-red-600 text-white'
                            : 'bg-slate-900 text-white hover:bg-slate-800 disabled:bg-slate-300'
                        }`}
                      >
                        {isDemoBusy ? (
                          <>
                            <RefreshCw className="w-3 h-3 animate-spin" /> Loading...
                          </>
                        ) : isDemoPlaying ? (
                          <>
                            <Square className="w-2.5 h-2.5" /> Stop
                          </>
                        ) : (
                          <>
                            <Play className="w-3 h-3" /> Play Demo
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isDemoBusy}
                        onPointerDown={() => playDemoForPersona(persona, true)}
                        onPointerUp={() => {
                          if (activeDemoId === persona.id) stopAllDemoAudio();
                        }}
                        onPointerLeave={() => {
                          if (activeDemoId === persona.id) stopAllDemoAudio();
                        }}
                        onPointerCancel={stopAllDemoAudio}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md select-none touch-none cursor-pointer"
                        title="Press and hold to audition"
                      >
                        <Volume2 className="w-3 h-3" />
                        Hold
                      </button>
                    </div>

                    {cached && (
                      <span className="text-[10px] font-medium text-emerald-700 font-mono tabular-nums">
                        WAV {cached.durationSec.toFixed(1)}s
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Step 3: Provider-specific controls & Batch Generation */}
        {provider === 'local' ? (
          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-slate-200 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <div>
                <span className="text-slate-500 mr-2">Neural Voice Engine:</span>
                {engineStatus && engineStatus.localTtsTools.length > 0 ? (
                  <select
                    value={selectedLocalTool || engineStatus.localTtsTools[0].id}
                    onChange={(e) => setSelectedLocalTool(e.target.value)}
                    className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-md text-slate-800"
                  >
                    {engineStatus.localTtsTools.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="text-slate-700 font-medium">
                    Free Human Neural Voices (Unlimited · Man/Girl/Child) · Mic & WAV upload also available
                  </span>
                )}
              </div>

              <label className="flex items-center gap-2 text-slate-600">
                <span>Speed</span>
                <input
                  type="range"
                  min={0.8}
                  max={1.3}
                  step={0.05}
                  value={speakingRate}
                  onChange={(e) => setSpeakingRate(Number(e.target.value))}
                  className="w-24 accent-blue-600"
                />
                <span className="font-mono tabular-nums text-slate-800">{speakingRate.toFixed(2)}x</span>
              </label>
            </div>

            <span className="text-[11px] text-slate-500">
              Applies to the full script editor below — click <strong>Generate speech</strong> to build one complete audio.
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-3 border-t border-slate-100 text-xs">
            <div className="md:col-span-2">
              <label className="block text-slate-500 mb-1">Primary Voice</label>
              <select
                value={geminiVoice}
                onChange={(e) => setGeminiVoice(e.target.value as (typeof GEMINI_VOICES)[number])}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
              >
                {GEMINI_VOICES.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-5">
              <label className="block text-slate-500 mb-1">
                Voice Direction / Style ({provider === 'gemini-flash' ? 'gemini-3.8-flash-tts' : 'gemini-3.8-flash-lite-tts'})
              </label>
              <input
                type="text"
                value={voiceStyle}
                onChange={(e) => setVoiceStyle(e.target.value)}
                placeholder="e.g., Warm documentary narrator, crisp pacing"
                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
              />
            </div>

            {provider === 'gemini-flash' && (
              <div className="md:col-span-3 flex items-end gap-2">
                <label className="inline-flex items-center gap-1.5 py-1.5 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dialogueMode}
                    onChange={(e) => setDialogueMode(e.target.checked)}
                    className="rounded border-slate-300 accent-blue-600"
                  />
                  <span>2-Speaker</span>
                </label>
                {dialogueMode && (
                  <select
                    value={secondVoice}
                    onChange={(e) => setSecondVoice(e.target.value as (typeof GEMINI_VOICES)[number])}
                    className="flex-1 px-2 py-1.5 bg-white border border-slate-200 rounded-md"
                  >
                    {GEMINI_VOICES.map((v) => (
                      <option key={v} value={v}>
                        Co-Host: {v}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            <div className={`${provider === 'gemini-flash' ? 'md:col-span-2' : 'md:col-span-5'} flex items-end justify-end`}>
              <span className="text-[11px] text-slate-500 text-right leading-tight">
                Tags below steer pitch, volume &amp; pauses in one request.
              </span>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
        {infoMsg && !errorMsg && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
            <Volume2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <span>{infoMsg}</span>
          </div>
        )}
      </div>

      {/* Unified Single-Box Expressive Voice Script Editor */}
      {(() => {
        const parsedPreview = parseTaggedScript(unifiedTaggedScript);
        const activeTagCount = (unifiedTaggedScript.match(/\[[^\]]+\]/g) || []).length;
        const charCount = unifiedTaggedScript.length;

        const renderHighlightedScript = (text: string) => {
          const parts = text.split(/(\[[^\]]+\])/g);
          return parts.map((part, idx) => {
            if (part.startsWith('[') && part.endsWith(']')) {
              const def = getVoiceTagDef(part);
              if (def) {
                const chipTone =
                  def.category === 'high'
                    ? 'text-fuchsia-700 bg-fuchsia-50 ring-1 ring-fuchsia-300/90'
                    : def.category === 'low'
                      ? 'text-purple-700 bg-purple-50 ring-1 ring-purple-300/90'
                      : def.category === 'pause'
                        ? 'text-pink-700 bg-pink-50 ring-1 ring-pink-300/90'
                        : 'text-violet-700 bg-violet-50 ring-1 ring-violet-300/90';
                return (
                  <span key={idx} className={`${chipTone} rounded-[3px]`}>
                    {part}
                  </span>
                );
              }
            }
            return <React.Fragment key={idx}>{part}</React.Fragment>;
          });
        };

        return (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            {/* Top Tag Insert Bar */}
            <div className="px-5 py-3.5 bg-slate-50/80 border-b border-slate-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    3. Unified Script & Expressive Voice Tags (One Audio for All)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Edit your full script in one box. Tags automatically raise or lower voice volume, pitch, pace, and pauses when generating one complete voiceover.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleResetUnifiedFromScript}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 px-2.5 py-1 bg-white border border-slate-200 rounded-md cursor-pointer"
                >
                  Reset from Script
                </button>
              </div>

              {/* Click-to-Insert Expressive Tags */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-500 mr-1">Insert tag:</span>
                {VOICE_TAGS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleInsertTag(t.tag)}
                    title={`${t.tag} — ${t.effectHint}`}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                      t.category === 'high'
                        ? 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200 hover:bg-fuchsia-100'
                        : t.category === 'low'
                          ? 'bg-purple-50 text-purple-700 border-purple-200 hover:bg-purple-100'
                          : t.category === 'pause'
                            ? 'bg-pink-50 text-pink-700 border-pink-200 hover:bg-pink-100'
                            : 'bg-violet-50 text-violet-700 border-violet-200 hover:bg-violet-100'
                    }`}
                  >
                    {t.tag}
                  </button>
                ))}
              </div>
            </div>

            {/* Single Unified Editable Textarea with Pixel-Aligned Inline Purple Tag Chips */}
            <div className="relative bg-white min-h-[290px]">
              <div
                ref={unifiedBackdropRef}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-hidden p-5 font-sans text-[15px] leading-[1.85] tracking-normal whitespace-pre-wrap break-words text-slate-900"
              >
                {renderHighlightedScript(unifiedTaggedScript)}
                {unifiedTaggedScript.endsWith('\n') ? '\n ' : ' '}
              </div>
              <textarea
                ref={unifiedTextareaRef}
                value={unifiedTaggedScript}
                onChange={(e) => setUnifiedTaggedScript(e.target.value)}
                onScroll={(e) => {
                  if (unifiedBackdropRef.current) {
                    unifiedBackdropRef.current.scrollTop = e.currentTarget.scrollTop;
                  }
                }}
                spellCheck={false}
                placeholder="[intense] Write or paste your full script here...&#10;[short pause] Add tags like [whisper], [powerful], [soft], [sad], [inspiring] to raise or lower the voice."
                className="relative z-10 w-full min-h-[290px] max-h-[540px] resize-y p-5 font-sans text-[15px] leading-[1.85] tracking-normal bg-transparent text-transparent caret-slate-900 selection:bg-blue-200/60 focus:outline-none whitespace-pre-wrap break-words"
              />
            </div>

            {/* Bottom Action Bar (Matching Reference: Character Count · Auto-tag · Generate speech) */}
            <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                <span className="font-mono tabular-nums">
                  {charCount.toLocaleString()} characters
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {activeTagCount} voice {activeTagCount === 1 ? 'tag' : 'tags'} ·{' '}
                  {parsedPreview.filter((c) => c.kind === 'speech').length} beats
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoFillMusicOnGenerate}
                    onChange={(e) => setAutoFillMusicOnGenerate(e.target.checked)}
                    className="rounded border-slate-300 accent-blue-600"
                  />
                  <span>AI auto-fill music</span>
                </label>

                <button
                  type="button"
                  disabled={autoTagging || generatingFull || !unifiedTaggedScript.trim()}
                  onClick={handleAutoTagScript}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {autoTagging ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-fuchsia-600" />
                  ) : (
                    <Wand2 className="w-3.5 h-3.5 text-fuchsia-600" />
                  )}
                  {autoTagging ? 'Auto-tagging...' : 'Auto-tag'}
                </button>

                <button
                  type="button"
                  disabled={generatingFull || !unifiedTaggedScript.trim()}
                  onClick={handleGenerateFullSpeech}
                  className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {generatingFull ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      Generating speech...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      Generate speech
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Complete Master Voiceover Player & Explicit Approval Gate */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Complete Master Voiceover (voiceover.wav)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Listen to your generated narration with dynamic high/low voice shifts, then approve to unlock Video Studio.
            </p>
          </div>
          {showSegmentOverrides && (
            <button
              type="button"
              disabled={!allSegmentsApproved || rebuilding}
              onClick={handleRebuildMaster}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Disc className={`w-4 h-4 ${rebuilding ? 'animate-spin' : ''}`} />
              {rebuilding ? 'Rebuilding WAV...' : 'Rebuild from Segment Overrides'}
            </button>
          )}
        </div>

        {!project.masterAudio.audioUrl && (
          <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
            Click <strong>Generate speech</strong> above to synthesize one complete voiceover from your tagged script.
          </div>
        )}

        {project.masterAudio.audioUrl && (
          <div className="space-y-3 pt-1">
            {!project.masterAudio.isSyncedWithSegments && (
              <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                Audio changed since the last generation. Click "Generate speech" above (or rebuild segment overrides) before approving.
              </div>
            )}

            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={toggleMasterPlay}
                  className="w-9 h-9 rounded-lg bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center shrink-0 cursor-pointer"
                  aria-label={masterPlaying ? 'Pause master voiceover' : 'Play master voiceover'}
                >
                  {masterPlaying ? <Square className="w-3.5 h-3.5" /> : <Play className="w-4 h-4 ml-0.5" />}
                </button>
                <div className="flex-1 min-w-0">
                  <WaveformBars
                    peaks={project.masterAudio.peaks}
                    progress={masterProgress}
                    height={40}
                    onSeek={(ratio) => {
                      const el = masterAudioRef.current;
                      if (el && el.duration) {
                        el.currentTime = ratio * el.duration;
                      }
                    }}
                  />
                </div>
                <div className="font-mono text-xs text-slate-700 tabular-nums shrink-0">
                  {masterCurrentSec.toFixed(1)}s / {project.masterAudio.durationSec.toFixed(1)}s
                </div>
              </div>

              <audio
                ref={masterAudioRef}
                src={project.masterAudio.audioUrl}
                onPlay={() => setMasterPlaying(true)}
                onPause={() => setMasterPlaying(false)}
                onEnded={() => {
                  setMasterPlaying(false);
                  setMasterProgress(1);
                }}
                onTimeUpdate={(e) => {
                  const el = e.currentTarget;
                  setMasterCurrentSec(el.currentTime);
                  setMasterProgress(el.duration ? el.currentTime / el.duration : 0);
                }}
                className="w-full h-8"
                controls
              />
            </div>

            {/* Explicit Master Voiceover Approval Gate */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <div className="text-xs">
                {project.masterAudio.approved && project.masterAudio.isSyncedWithSegments ? (
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                    <CheckCircle2 className="w-4 h-4" />
                    Complete voiceover explicitly approved — ready for Video Studio.
                  </span>
                ) : (
                  <span className="text-amber-700 font-medium">
                    Listen to the complete voiceover above and approve manually to unlock Video Studio.
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={
                  !project.masterAudio.isSyncedWithSegments ||
                  (project.masterAudio.approved && project.masterAudio.isSyncedWithSegments)
                }
                onClick={handleApproveMaster}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg whitespace-nowrap cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                {project.masterAudio.approved && project.masterAudio.isSyncedWithSegments
                  ? 'Master Voiceover Approved'
                  : 'Approve Complete Voiceover'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Advanced Segment Overrides (Mic Recording / WAV Upload / Split) */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <button
          type="button"
          onClick={() => setShowSegmentOverrides((v) => !v)}
          className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div>
            <div className="text-sm font-semibold text-slate-900">
              Optional: Individual Segment Overrides (Mic / WAV Upload / Split)
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {project.segments.length} synced segments · Expand only if you want to record mic or upload a custom WAV for a single line.
            </div>
          </div>
          {showSegmentOverrides ? (
            <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
          )}
        </button>

        {showSegmentOverrides && (
          <div className="p-5 pt-2 border-t border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-500 font-mono tabular-nums">
                {approvedSegmentsCount}/{project.segments.length} approved
                {pendingCandidatesCount > 0 ? ` · ${pendingCandidatesCount} pending review` : ''}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleReparseFromScript}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
                >
                  Re-detect Segments
                </button>
                <button
                  type="button"
                  onClick={handleAddSegment}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Segment
                </button>
              </div>
            </div>

        <div className="space-y-3">
          {project.segments.map((seg, idx) => {
            const isBusy = busySegId === seg.id;
            const isRecording = recordingSegId === seg.id;

            return (
              <div
                key={seg.id}
                className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
              >
                {/* Top row: Index, Label selector, Timing, Boundary controls */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-xs font-semibold text-slate-400 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <select
                      aria-label="Segment label"
                      value={seg.label}
                      onChange={(e) =>
                        updateSingleSegment(
                          seg.id,
                          (s) => ({ ...s, label: e.target.value as SegmentLabel }),
                          false
                        )
                      }
                      className="text-xs font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1 focus:outline-none focus:border-blue-600"
                    >
                      {SEGMENT_LABELS.map((lbl) => (
                        <option key={lbl} value={lbl}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                    <span className="text-xs text-slate-400" aria-hidden="true">·</span>
                    <span
                      className={`text-xs font-medium ${
                        seg.candidateAudio
                          ? 'text-amber-700'
                          : seg.approvedAudio
                            ? 'text-emerald-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {seg.candidateAudio
                        ? 'Replacement ready for review'
                        : seg.approvedAudio
                          ? `Approved (${seg.approvedAudio.durationSec.toFixed(1)}s)`
                          : 'No approved audio yet'}
                    </span>
                    {seg.startSec !== undefined && seg.endSec !== undefined && (
                      <>
                        <span className="text-xs text-slate-300" aria-hidden="true">·</span>
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {seg.startSec.toFixed(1)}s – {seg.endSec.toFixed(1)}s
                        </span>
                      </>
                    )}
                  </div>

                  {/* Boundary editing controls */}
                  <div className="flex items-center gap-1.5 text-xs">
                    <button
                      type="button"
                      disabled={busySegId === seg.id}
                      onClick={() => {
                        const existingUrl =
                          seg.candidateAudio?.audioUrl || seg.approvedAudio?.audioUrl;
                        if (existingUrl && demoAudioRef.current) {
                          stopAllDemoAudio();
                          demoAudioRef.current.src = existingUrl;
                          demoAudioRef.current.play().catch(() => undefined);
                        } else {
                          void handleGenerateCandidate(seg);
                        }
                      }}
                      title={`Audition segment in natural neural voice (${selectedPersona.name})`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer disabled:opacity-50"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      {seg.candidateAudio || seg.approvedAudio
                        ? `Play (${selectedPersona.category})`
                        : `Generate (${selectedPersona.category})`}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSplitSegment(idx)}
                      title="Split this segment into two"
                      className="inline-flex items-center gap-1 px-2 py-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                    >
                      <Scissors className="w-3.5 h-3.5" />
                      Split
                    </button>
                    {idx < project.segments.length - 1 && (
                      <button
                        type="button"
                        onClick={() => handleMergeWithNext(idx)}
                        title="Merge with next segment"
                        className="inline-flex items-center gap-1 px-2 py-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                      >
                        <Combine className="w-3.5 h-3.5" />
                        Merge Next
                      </button>
                    )}
                    {project.segments.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteSegment(seg.id)}
                        aria-label="Delete segment"
                        className="p-1 text-slate-400 hover:text-red-600 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Editable Segment Text */}
                <textarea
                  rows={2}
                  value={seg.text}
                  onChange={(e) =>
                    updateSingleSegment(
                      seg.id,
                      (s) => ({ ...s, text: e.target.value }),
                      false
                    )
                  }
                  className="w-full p-3 text-sm text-slate-900 bg-slate-50/70 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />

                {/* Actions: Generate Replacement / Record Mic / Upload WAV */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy || !seg.text.trim()}
                    onClick={() => handleGenerateCandidate(seg)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                    {isBusy
                      ? 'Generating...'
                      : seg.approvedAudio
                        ? 'Generate Replacement Audio'
                        : 'Generate Segment Audio'}
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleToggleMicRecord(seg)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                      isRecording
                        ? 'bg-red-600 text-white border-red-600 hover:bg-red-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {isRecording ? <Square className="w-3 h-3" /> : <Mic className="w-3.5 h-3.5" />}
                    {isRecording ? 'Stop Recording' : 'Record Voice'}
                  </button>

                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload WAV/MP3</span>
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) uploadAudioBlobAsCandidate(seg, file, `Uploaded: ${file.name}`);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                {/* Inline Segment Error Banner (visible right inside this segment card) */}
                {segmentErrors[seg.id] && (
                  <div className="flex items-start justify-between gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      <span>{segmentErrors[seg.id]}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSegmentErrors((prev) => {
                          const next = { ...prev };
                          delete next[seg.id];
                          return next;
                        })
                      }
                      aria-label="Dismiss segment error"
                      className="text-red-500 hover:text-red-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Audio Tracks Comparison: Approved vs Pending Replacement Candidate */}
                {(seg.approvedAudio || seg.candidateAudio) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                    {/* Approved Audio */}
                    {seg.approvedAudio && (
                      <div className="p-3 rounded-lg bg-emerald-50/60 border border-emerald-200 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-emerald-900 flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            Approved Audio
                          </span>
                          <span className="font-mono text-[11px] text-emerald-800 tabular-nums">
                            {seg.approvedAudio.durationSec.toFixed(2)}s
                          </span>
                        </div>
                        <WaveformBars
                          peaks={seg.approvedAudio.peaks}
                          height={28}
                          activeColor="#059669"
                          inactiveColor="#A7F3D0"
                          progress={1}
                        />
                        <audio controls src={seg.approvedAudio.audioUrl} className="w-full h-8" />
                        <div className="text-[11px] text-emerald-800 truncate">
                          Source: {seg.approvedAudio.engineUsed}
                        </div>
                      </div>
                    )}

                    {/* Pending Replacement Candidate (Manual Approval Required) */}
                    {seg.candidateAudio && (
                      <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-300 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-amber-950">
                            Pending Candidate — Manual Approval Required
                          </span>
                          <span className="font-mono text-[11px] text-amber-900 tabular-nums">
                            {seg.candidateAudio.durationSec.toFixed(2)}s
                          </span>
                        </div>
                        <WaveformBars
                          peaks={seg.candidateAudio.peaks}
                          height={28}
                          activeColor="#D97706"
                          inactiveColor="#FDE68A"
                          progress={1}
                        />
                        <audio controls src={seg.candidateAudio.audioUrl} className="w-full h-8" />
                        <div className="text-[11px] text-amber-900">
                          Source: {seg.candidateAudio.engineUsed}
                          {seg.candidateAudio.note ? ` — ${seg.candidateAudio.note}` : ''}
                        </div>
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleApproveCandidate(seg)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-md cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Approve Replacement
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDiscardCandidate(seg.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            Discard
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
          </div>
        )}
      </div>

      {/* Background Music Bed (AI Auto-Fill + Local Synth + Upload + Optional Lyria) */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Music className="w-4 h-4 text-blue-600" />
              Background Music Bed
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Let AI analyze your topic, script, and voice tags to auto-fill a perfectly matched soundtrack, or customize it below.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {project.music.audioUrl && (
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={project.music.enabled}
                  onChange={(e) => onUpdateMusic({ ...project.music, enabled: e.target.checked })}
                  className="rounded border-slate-300 accent-blue-600"
                />
                Mix into Video
              </label>
            )}
            <button
              type="button"
              disabled={musicBusy || aiMusicBusy}
              onClick={() => void handleAiAutoFillMusic()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {aiMusicBusy ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  Composing AI Score...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  {project.music.audioUrl ? 'Regenerate AI Auto-Fill Music' : 'AI Auto-Fill Music'}
                </>
              )}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Manual Local Procedural Synth & Upload */}
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
            <div className="text-xs font-semibold text-slate-900">
              Manual Preset Synthesizer or Upload (Offline, Zero Cost)
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={musicPreset}
                onChange={(e) => setMusicPreset(e.target.value)}
                className="flex-1 min-w-[200px] px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md"
              >
                {PROCEDURAL_MUSIC_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.bpm} BPM)
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={musicBusy}
                onClick={handleSynthesizeLocalMusic}
                className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 rounded-md whitespace-nowrap cursor-pointer"
              >
                {musicBusy && !aiMusicBusy ? 'Working...' : 'Synthesize Preset'}
              </button>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-200/70">
              <span className="text-[11px] text-slate-500">Or use your own royalty-free track:</span>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Upload Music File
                <input
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadLocalMusic(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          {/* Optional Lyria AI Music Generation */}
          <div className="p-4 rounded-lg bg-white border border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900">
                Optional: Lyria AI Music Generation
              </span>
              <span className="text-[11px] text-slate-500">External · Paid Gemini Key</span>
            </div>
            <input
              type="text"
              value={lyriaPrompt}
              onChange={(e) => setLyriaPrompt(e.target.value)}
              placeholder="Describe instrumental mood, tempo, instruments..."
              className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:border-blue-600"
            />
            <div className="flex items-center justify-between gap-2">
              <select
                value={lyriaModel}
                onChange={(e) =>
                  setLyriaModel(e.target.value as 'lyria-3-clip-preview' | 'lyria-3-pro-preview')
                }
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
              >
                <option value="lyria-3-clip-preview">lyria-3-clip-preview (30s clip)</option>
                <option value="lyria-3-pro-preview">lyria-3-pro-preview (full track)</option>
              </select>
              <button
                type="button"
                disabled={musicBusy || !lyriaPrompt.trim()}
                onClick={handleGenerateLyriaMusic}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-md whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                Generate with Lyria
              </button>
            </div>
          </div>
        </div>

        {/* Active Music Track Player & Mix Volume */}
        {project.music.audioUrl && (
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
            <audio
              ref={musicAudioRef}
              src={project.music.audioUrl}
              className="hidden"
              onTimeUpdate={(e) => {
                const el = e.currentTarget;
                const dur = el.duration || project.music.durationSec || 1;
                setMusicCurrentSec(el.currentTime);
                setMusicProgress(Math.min(1, el.currentTime / dur));
              }}
              onEnded={() => {
                setMusicPlaying(false);
                setMusicProgress(0);
                setMusicCurrentSec(0);
              }}
            />

            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900">
                  Active Music Track: {project.music.label}{' '}
                  <span className="font-mono font-normal text-slate-500 tabular-nums">
                    ({project.music.durationSec.toFixed(1)}s)
                  </span>
                </div>
                {project.music.reasoning && (
                  <p className="text-[11px] text-slate-600 mt-0.5">{project.music.reasoning}</p>
                )}
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <label className="text-xs text-slate-600 flex items-center gap-2">
                  <span>Mix Volume</span>
                  <input
                    type="range"
                    min={0.05}
                    max={0.45}
                    step={0.01}
                    value={project.music.volume}
                    onChange={(e) =>
                      onUpdateMusic({ ...project.music, volume: Number(e.target.value) })
                    }
                    className="w-24 accent-blue-600"
                  />
                  <span className="font-mono text-xs tabular-nums w-9">
                    {Math.round(project.music.volume * 100)}%
                  </span>
                </label>
              </div>
            </div>

            {project.music.peaks && project.music.peaks.length > 0 && (
              <WaveformBars
                peaks={project.music.peaks}
                height={26}
                progress={musicProgress}
                activeColor="#2563EB"
                inactiveColor="#CBD5E1"
              />
            )}

            <div className="flex items-center gap-3 px-3 py-2 bg-white border border-slate-200 rounded-lg">
              <button
                type="button"
                onClick={toggleMusicPreview}
                className={`inline-flex items-center justify-center w-7 h-7 rounded-md transition-colors shrink-0 cursor-pointer ${
                  musicPlaying
                    ? 'bg-red-600 hover:bg-red-700 text-white'
                    : 'bg-slate-900 hover:bg-slate-800 text-white'
                }`}
                aria-label={musicPlaying ? 'Pause background music' : 'Play background music'}
              >
                {musicPlaying ? (
                  <Square className="w-3 h-3" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
              </button>

              <div
                role="slider"
                tabIndex={0}
                aria-label="Seek background music"
                aria-valuemin={0}
                aria-valuemax={Number((project.music.durationSec || 1).toFixed(1))}
                aria-valuenow={Number(musicCurrentSec.toFixed(1))}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                  const nextSec = ratio * (project.music.durationSec || 1);
                  if (musicAudioRef.current) {
                    musicAudioRef.current.currentTime = nextSec;
                  }
                  setMusicCurrentSec(nextSec);
                  setMusicProgress(ratio);
                }}
                className="relative flex-1 h-5 flex items-center cursor-pointer"
              >
                <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-600 rounded-full transition-[width] duration-75"
                    style={{ width: `${Math.round(musicProgress * 100)}%` }}
                  />
                </div>
                <div
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-blue-600 ring-2 ring-white shadow-sm"
                  style={{ left: `${Math.round(musicProgress * 100)}%` }}
                />
              </div>

              <span className="text-[11px] font-mono tabular-nums text-slate-600 shrink-0">
                {musicCurrentSec.toFixed(1)}s / {project.music.durationSec.toFixed(1)}s
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read audio file.'));
    reader.readAsDataURL(blob);
  });
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Image as ImageIcon,
  Lock,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  CameraMotionPreset,
  CaptionStylePreset,
  SceneBackdropId,
  StudioProject,
  VideoScene,
} from '../types/studio';
import { getBackdropById, STUDIO_BACKDROPS } from '../utils/sceneCanvas';
import { WaveformBars } from './WaveformBars';

interface VideoStudioStageProps {
  project: StudioProject;
  onUpdateVideoState: (patch: {
    scenes?: VideoScene[];
    captionStyle?: CaptionStylePreset;
    videoApproved?: boolean;
    videoApprovedAt?: string | null;
  }) => void;
  onSyncScenesFromAudio: () => void;
  onGoToAudio: () => void;
  onContinueToRender: () => void;
}

const MOTION_OPTIONS: Array<{ id: CameraMotionPreset; label: string }> = [
  { id: 'slow_zoom_in', label: 'Slow Zoom In' },
  { id: 'slow_zoom_out', label: 'Slow Zoom Out' },
  { id: 'pan_up', label: 'Gentle Pan Up' },
  { id: 'static_editorial', label: 'Static Editorial' },
];

const CAPTION_STYLES: Array<{ id: CaptionStylePreset; label: string }> = [
  { id: 'clean_lower', label: 'Clean Lower' },
  { id: 'bold_center', label: 'Bold Center' },
  { id: 'editorial_card', label: 'Editorial Card' },
];

export const VideoStudioStage: React.FC<VideoStudioStageProps> = ({
  project,
  onUpdateVideoState,
  onSyncScenesFromAudio,
  onGoToAudio,
  onContinueToRender,
}) => {
  const audioApproved =
    project.scriptApproved &&
    project.masterAudio.approved &&
    project.masterAudio.isSyncedWithSegments &&
    Boolean(project.masterAudio.audioUrl);

  const [selectedSceneId, setSelectedSceneId] = useState<string>(project.scenes[0]?.id || '');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [generatingSceneId, setGeneratingSceneId] = useState<string | null>(null);
  const [generatingAll, setGeneratingAll] = useState(false);
  const [genProgressText, setGenProgressText] = useState<string | null>(null);
  const [genError, setGenError] = useState<string | null>(null);
  const [seedCounter, setSeedCounter] = useState(1);

  const voiceRef = useRef<HTMLAudioElement | null>(null);
  const musicRef = useRef<HTMLAudioElement | null>(null);

  // Auto-populate scenes from approved master audio if empty
  useEffect(() => {
    if (audioApproved && project.scenes.length === 0) {
      onSyncScenesFromAudio();
    }
  }, [audioApproved, project.scenes.length, onSyncScenesFromAudio]);

  useEffect(() => {
    if (project.scenes.length > 0 && !project.scenes.some((s) => s.id === selectedSceneId)) {
      setSelectedSceneId(project.scenes[0].id);
    }
  }, [project.scenes, selectedSceneId]);

  const totalDuration = useMemo(() => {
    if (project.masterAudio.durationSec > 0) return project.masterAudio.durationSec;
    const last = project.scenes[project.scenes.length - 1];
    return last ? last.endSec : 1;
  }, [project.masterAudio.durationSec, project.scenes]);

  // Active scene during playback or manual selection
  const activePreviewScene = useMemo(() => {
    if (project.scenes.length === 0) return null;
    if (isPlaying || currentTime > 0.01) {
      const matched = project.scenes.find(
        (s) => currentTime >= s.startSec && currentTime <= s.endSec + 0.25
      );
      if (matched) return matched;
    }
    return project.scenes.find((s) => s.id === selectedSceneId) || project.scenes[0];
  }, [project.scenes, isPlaying, currentTime, selectedSceneId]);

  const activeSceneIndex = Math.max(
    0,
    project.scenes.findIndex((s) => s.id === activePreviewScene?.id)
  );

  const selectedScene =
    project.scenes.find((s) => s.id === selectedSceneId) || project.scenes[0] || null;

  if (!audioApproved) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center max-w-xl mx-auto mt-10">
        <Lock className="w-8 h-8 text-slate-400 mx-auto mb-3" />
        <h1 className="text-lg font-bold text-slate-900">Approve Master Voiceover First</h1>
        <p className="text-sm text-slate-600 mt-1.5">
          Video Studio analyzes your approved master voiceover to synchronize scenes and captions. Rebuild and explicitly approve your voiceover in Audio Studio first.
        </p>
        <button
          type="button"
          onClick={onGoToAudio}
          className="mt-5 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
        >
          Return to Audio Studio
        </button>
      </div>
    );
  }

  const togglePlayback = () => {
    const vo = voiceRef.current;
    const bg = musicRef.current;
    if (!vo) return;

    if (vo.paused) {
      vo.play().catch(() => {});
      if (bg && project.music.enabled && project.music.audioUrl) {
        bg.volume = Math.max(0.05, Math.min(0.45, project.music.volume));
        bg.currentTime = vo.currentTime % Math.max(1, bg.duration || 30);
        bg.play().catch(() => {});
      }
      setIsPlaying(true);
    } else {
      vo.pause();
      if (bg) bg.pause();
      setIsPlaying(false);
    }
  };

  const seekToTime = (sec: number) => {
    const clamped = Math.max(0, Math.min(totalDuration, sec));
    setCurrentTime(clamped);
    if (voiceRef.current) {
      voiceRef.current.currentTime = clamped;
    }
    if (musicRef.current && project.music.enabled && musicRef.current.duration) {
      musicRef.current.currentTime = clamped % musicRef.current.duration;
    }
  };

  const updateScene = (sceneId: string, patch: Partial<VideoScene>) => {
    const next = project.scenes.map((s) => (s.id === sceneId ? { ...s, ...patch } : s));
    onUpdateVideoState({
      scenes: next,
      videoApproved: false,
      videoApprovedAt: null,
    });
  };

  const handleUploadSceneImage = (sceneId: string, file: File) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      updateScene(sceneId, {
        backdropId: 'custom',
        customImageDataUrl: String(reader.result || ''),
      });
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateSceneFromScript = async (scene: VideoScene) => {
    setGenError(null);
    setGeneratingSceneId(scene.id);
    setGenProgressText(`Generating script visual for "${scene.label}"...`);
    const nextSalt = seedCounter + 1;
    setSeedCounter(nextSalt);

    try {
      const res = await fetch('/api/video/generate-scene-visual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          sceneId: scene.id,
          topic: project.topic?.title || project.name,
          category: project.topic?.category,
          language: project.language,
          label: scene.label,
          text: scene.text,
          visualDescription: scene.visualDescription,
          seedSalt: nextSalt,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not generate visual for this scene.');
      }

      updateScene(scene.id, {
        backdropId: 'custom',
        customImageDataUrl: data.imageUrl,
        visualDescription: data.visualDescription || scene.visualDescription,
        motion: (data.motion as CameraMotionPreset) || scene.motion,
      });
      const sourceLabel =
        data.sourceUsed === 'graphic-novel-ai'
          ? '2D Graphic-Novel Art'
          : '2D Illustrated Scene';
      setGenProgressText(
        `Illustrated "${scene.label}" directly from your script (${sourceLabel}).`
      );
    } catch (err: unknown) {
      const e = err as { message?: string };
      setGenError(e.message || 'Failed to generate scene visual.');
      setGenProgressText(null);
    } finally {
      setGeneratingSceneId(null);
    }
  };

  const handleGenerateAllScenesFromScript = async () => {
    if (project.scenes.length === 0 || generatingAll) return;
    setGenError(null);
    setGeneratingAll(true);
    setGenProgressText(`Analyzing script to plan ${project.scenes.length} scene visuals...`);
    const nextSalt = seedCounter + 1;
    setSeedCounter(nextSalt);

    try {
      const planRes = await fetch('/api/video/plan-script-visuals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: project.topic?.title || project.name,
          category: project.topic?.category,
          language: project.language,
          scenes: project.scenes.map((s) => ({
            id: s.id,
            label: s.label,
            text: s.text,
            visualDescription: s.visualDescription,
          })),
        }),
      });
      const planData = await planRes.json();
      if (!planRes.ok) {
        throw new Error(planData.error || 'Could not plan script visuals.');
      }

      const plannedList = (planData.visuals || []) as Array<{
        sceneId: string;
        imagePrompt: string;
        searchQuery: string;
        visualDescription: string;
        motion: CameraMotionPreset;
        moodPalette?: string;
        artBible?: string;
      }>;

      let workingScenes = [...project.scenes];
      let successCount = 0;

      for (let i = 0; i < workingScenes.length; i++) {
        const sc = workingScenes[i];
        const plan = plannedList.find((p) => p.sceneId === sc.id) || plannedList[i];
        setGeneratingSceneId(sc.id);
        setSelectedSceneId(sc.id);
        setGenProgressText(
          `Illustrating scene ${i + 1} of ${workingScenes.length} (${sc.label}) in 2D graphic-novel style — free GPU pacing updates each scene automatically...`
        );

        try {
          const genRes = await fetch('/api/video/generate-scene-visual', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              projectId: project.id,
              sceneId: sc.id,
              topic: project.topic?.title || project.name,
              category: project.topic?.category,
              language: project.language,
              label: sc.label,
              text: sc.text,
              visualDescription: plan?.visualDescription || sc.visualDescription,
              imagePrompt: plan?.imagePrompt,
              searchQuery: plan?.searchQuery,
              artBible: plan?.artBible,
              moodPalette: plan?.moodPalette,
              seedSalt: nextSalt + i,
            }),
          });
          const genData = await genRes.json();
          if (!genRes.ok) {
            throw new Error(genData.error || `Scene ${i + 1} failed.`);
          }

          workingScenes = workingScenes.map((item) =>
            item.id === sc.id
              ? {
                  ...item,
                  backdropId: 'custom',
                  customImageDataUrl: genData.imageUrl,
                  visualDescription: plan?.visualDescription || genData.visualDescription || item.visualDescription,
                  motion: plan?.motion || item.motion,
                }
              : item
          );
          successCount += 1;
          onUpdateVideoState({
            scenes: workingScenes,
            videoApproved: false,
            videoApprovedAt: null,
          });
        } catch (sceneErr: unknown) {
          const se = sceneErr as { message?: string };
          setGenError(se.message || `Skipped scene ${i + 1} due to an error.`);
        }
      }

      if (successCount > 0) {
        setGenProgressText(
          `Generated ${successCount}/${workingScenes.length} script-matched video scenes! Click Play Synced Preview, then Approve Video Preview to render your motion MP4.`
        );
      } else {
        setGenProgressText(null);
      }
    } catch (err: unknown) {
      const e = err as { message?: string };
      setGenError(e.message || 'Could not generate video visuals from script.');
      setGenProgressText(null);
    } finally {
      setGeneratingSceneId(null);
      setGeneratingAll(false);
    }
  };

  const handleApproveVideo = () => {
    onUpdateVideoState({
      videoApproved: true,
      videoApprovedAt: new Date().toISOString(),
    });
  };

  const previewBackdrop = activePreviewScene
    ? getBackdropById(activePreviewScene.backdropId)
    : STUDIO_BACKDROPS[0];

  const previewImageSrc =
    activePreviewScene?.backdropId === 'custom' && activePreviewScene.customImageDataUrl
      ? activePreviewScene.customImageDataUrl
      : previewBackdrop.imagePath;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            04. Video Studio
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Review audio-synced scenes, customize visual panels and captions, watch the live 9:16 preview, and approve before rendering.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={generatingAll || generatingSceneId !== null || project.scenes.length === 0}
            onClick={handleGenerateAllScenesFromScript}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {generatingAll ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {generatingAll ? 'Generating Script Visuals...' : 'Generate Video Visuals from Script'}
          </button>
          <button
            type="button"
            disabled={generatingAll}
            onClick={onSyncScenesFromAudio}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Re-sync from Audio
          </button>
          {project.videoApproved && (
            <button
              type="button"
              onClick={onContinueToRender}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Proceed to Render & Export
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Hidden synchronized audio elements */}
      <audio
        ref={voiceRef}
        src={project.masterAudio.audioUrl || undefined}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onEnded={() => {
          setIsPlaying(false);
          if (musicRef.current) musicRef.current.pause();
        }}
      />
      {project.music.enabled && project.music.audioUrl && (
        <audio ref={musicRef} src={project.music.audioUrl} loop />
      )}

      {/* Synchronized Audio Analysis & Timeline Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={togglePlayback}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {isPlaying ? 'Pause Preview' : 'Play Synced Preview'}
            </button>
            <span className="font-mono text-xs text-slate-700 tabular-nums">
              {currentTime.toFixed(1)}s / {totalDuration.toFixed(1)}s
            </span>
            <span className="text-xs text-slate-400" aria-hidden="true">·</span>
            <span className="text-xs text-slate-600">
              {project.scenes.length} audio-analyzed scenes
              {project.music.enabled && project.music.audioUrl ? ` · Music: ${project.music.label}` : ''}
            </span>
          </div>

          {/* Caption Style Segmented Selector */}
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">Captions</span>
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {CAPTION_STYLES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() =>
                    onUpdateVideoState({
                      captionStyle: st.id,
                      videoApproved: false,
                      videoApprovedAt: null,
                    })
                  }
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    project.captionStyle === st.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Waveform scrubber */}
        <WaveformBars
          peaks={project.masterAudio.peaks}
          progress={totalDuration > 0 ? currentTime / totalDuration : 0}
          height={42}
          onSeek={(ratio) => seekToTime(ratio * totalDuration)}
        />

        {/* Proportional Scene Strip */}
        <div className="flex gap-1 w-full">
          {project.scenes.map((scene, i) => {
            const widthPct = Math.max(
              8,
              ((scene.endSec - scene.startSec) / Math.max(0.5, totalDuration)) * 100
            );
            const isActive = activePreviewScene?.id === scene.id;
            return (
              <button
                key={scene.id}
                type="button"
                onClick={() => {
                  setSelectedSceneId(scene.id);
                  seekToTime(scene.startSec);
                }}
                style={{ width: `${widthPct}%` }}
                className={`px-2 py-1.5 text-left rounded-md border text-[11px] transition-colors truncate cursor-pointer ${
                  isActive
                    ? 'bg-slate-900 text-white border-slate-900 font-medium'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
                title={`${i + 1}. ${scene.label} (${scene.startSec.toFixed(1)}s–${scene.endSec.toFixed(1)}s)`}
              >
                {String(i + 1).padStart(2, '0')} · {scene.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main 2-Column Workspace: Scene Inspector (Left) + Live 9:16 Preview Phone Frame (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Scene List + Active Scene Editor */}
        <div className="lg:col-span-7 space-y-5">
          {/* Scene Selector Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Synchronized Scenes</h2>
              <span className="text-xs text-slate-500">Click any scene to edit visual panel</span>
            </div>
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {project.scenes.map((scene, idx) => {
                const isSelected = scene.id === selectedScene?.id;
                const isSceneBusy = generatingSceneId === scene.id;
                const bd = getBackdropById(scene.backdropId);
                const thumbSrc =
                  scene.backdropId === 'custom' && scene.customImageDataUrl
                    ? scene.customImageDataUrl
                    : bd.imagePath;
                const isScriptGenerated =
                  scene.backdropId === 'custom' &&
                  Boolean(scene.customImageDataUrl?.includes('/scenes/visual_'));
                return (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => {
                      setSelectedSceneId(scene.id);
                      seekToTime(scene.startSec);
                    }}
                    className={`w-full text-left px-5 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div
                      className="w-7 h-11 rounded overflow-hidden border border-slate-200 shrink-0 flex items-center justify-center"
                      style={{
                        background: `linear-gradient(180deg, ${bd.gradient[0]}, ${bd.gradient[1]})`,
                      }}
                    >
                      {thumbSrc ? (
                        <img
                          src={thumbSrc}
                          alt={scene.label}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-3 h-3 text-white/60" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono font-semibold text-slate-400 tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="font-semibold text-slate-900">{scene.label}</span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span
                          className={`truncate ${
                            isSceneBusy
                              ? 'text-blue-600 font-medium'
                              : isScriptGenerated
                                ? 'text-emerald-700 font-medium'
                                : 'text-slate-500'
                          }`}
                        >
                          {isSceneBusy
                            ? 'Generating visual...'
                            : isScriptGenerated
                              ? 'Script Visual'
                              : scene.backdropId === 'custom'
                                ? 'Custom Image'
                                : bd.name}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 truncate mt-1">{scene.text}</p>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0 text-right">
                      <div>
                        {scene.startSec.toFixed(1)}s – {scene.endSec.toFixed(1)}s
                      </div>
                      <div className="text-slate-400">{scene.durationSec.toFixed(1)}s</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Scene Visual & Caption Editor */}
          {selectedScene && (
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Edit Scene {project.scenes.findIndex((s) => s.id === selectedScene.id) + 1} · {selectedScene.label}
                  </h3>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {selectedScene.startSec.toFixed(1)}s – {selectedScene.endSec.toFixed(1)}s
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={generatingAll || generatingSceneId !== null}
                    onClick={() => handleGenerateSceneFromScript(selectedScene)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {generatingSceneId === selectedScene.id ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    {generatingSceneId === selectedScene.id
                      ? 'Generating Visual...'
                      : selectedScene.backdropId === 'custom' &&
                          selectedScene.customImageDataUrl?.includes('/scenes/visual_')
                        ? 'Regenerate Scene Visual'
                        : 'Generate Scene Visual from Script'}
                  </button>
                  <button
                    type="button"
                    disabled={generatingAll || generatingSceneId !== null}
                    onClick={handleGenerateAllScenesFromScript}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Generate All ({project.scenes.length})
                  </button>
                </div>
              </div>

              {genProgressText && (
                <div className="flex items-start gap-2 p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900">
                  {generatingAll || generatingSceneId ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-600 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  )}
                  <span>{genProgressText}</span>
                </div>
              )}

              {genError && (
                <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{genError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Visual Panel Headline
                  </label>
                  <input
                    type="text"
                    value={selectedScene.headline}
                    onChange={(e) => updateScene(selectedScene.id, { headline: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Camera Motion (animated in MP4 render)
                  </label>
                  <select
                    value={selectedScene.motion}
                    onChange={(e) =>
                      updateScene(selectedScene.id, {
                        motion: e.target.value as CameraMotionPreset,
                      })
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    {MOTION_OPTIONS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Scene Visual Description / Shot Direction
                </label>
                <textarea
                  rows={2}
                  value={selectedScene.visualDescription}
                  onChange={(e) =>
                    updateScene(selectedScene.id, { visualDescription: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Synchronized Subtitle / Caption Text
                </label>
                <textarea
                  rows={2}
                  value={selectedScene.text}
                  onChange={(e) => updateScene(selectedScene.id, { text: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              {/* Backdrop Picker + Local Image Upload */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-600">
                    Scene Visual Source (Script-Generated Visual, Studio Backdrop, or Upload)
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    Upload Scene Image
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadSceneImage(selectedScene.id, f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                  {STUDIO_BACKDROPS.map((bd) => {
                    const isPicked = selectedScene.backdropId === bd.id;
                    return (
                      <button
                        key={bd.id}
                        type="button"
                        onClick={() =>
                          updateScene(selectedScene.id, {
                            backdropId: bd.id as SceneBackdropId,
                          })
                        }
                        title={bd.name}
                        className={`relative aspect-[9/16] rounded-md overflow-hidden border transition-all cursor-pointer ${
                          isPicked
                            ? 'border-blue-600 ring-2 ring-blue-600/30'
                            : 'border-slate-200 hover:border-slate-400'
                        }`}
                        style={{
                          background: `linear-gradient(180deg, ${bd.gradient[0]}, ${bd.gradient[1]})`,
                        }}
                      >
                        {bd.imagePath ? (
                          <img
                            src={bd.imagePath}
                            alt={bd.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <ImageIcon className="w-3.5 h-3.5 text-white/60" />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Explicit Video Approval Gate */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="text-xs">
              {project.videoApproved ? (
                <div className="flex items-center gap-1.5 text-emerald-700 font-medium">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Video preview & scene plan approved — ready for Render & Export.</span>
                </div>
              ) : (
                <span className="text-amber-700 font-medium">
                  Play the synchronized preview on the right, then approve your video plan before rendering.
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {project.videoApproved && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateVideoState({ videoApproved: false, videoApprovedAt: null })
                  }
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reopen
                </button>
              )}
              <button
                type="button"
                disabled={project.scenes.length === 0 || project.videoApproved}
                onClick={handleApproveVideo}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg whitespace-nowrap cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                {project.videoApproved ? 'Video Plan Approved' : 'Approve Video Preview'}
              </button>
            </div>
          </div>
        </div>

        {/* Right: Live 9:16 Vertical Preview Canvas */}
        <div className="lg:col-span-5 flex flex-col items-center">
          <div className="w-full max-w-[330px] bg-slate-950 rounded-2xl p-2.5 border border-slate-800 shadow-sm">
            <div
              className="relative w-full aspect-[9/16] rounded-xl overflow-hidden select-none"
              style={{
                background: `linear-gradient(180deg, ${previewBackdrop.gradient[0]}, ${previewBackdrop.gradient[1]})`,
              }}
            >
              {/* Scene Backdrop Media */}
              {previewImageSrc && (
                <img
                  src={previewImageSrc}
                  alt={activePreviewScene?.visualDescription || 'Vertical scene preview'}
                  referrerPolicy="no-referrer"
                  className={`absolute inset-0 w-full h-full object-cover transition-transform duration-1000 ease-out ${
                    isPlaying && activePreviewScene?.motion === 'slow_zoom_in'
                      ? 'scale-110'
                      : isPlaying && activePreviewScene?.motion === 'slow_zoom_out'
                        ? 'scale-100'
                        : isPlaying && activePreviewScene?.motion === 'pan_up'
                          ? 'scale-110 -translate-y-3'
                          : 'scale-[1.03]'
                  }`}
                />
              )}

              {/* Full-bleed artwork for graphic-novel scenes; editorial scrim/header for studio backdrops */}
              {!(
                activePreviewScene?.backdropId === 'custom' &&
                activePreviewScene.customImageDataUrl?.includes('/scenes/visual_')
              ) ? (
                <>
                  <div className="absolute inset-0 bg-gradient-to-b from-slate-950/75 via-transparent to-slate-950/90" />
                  <div className="relative z-10 px-5 pt-7 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-medium text-slate-200/90 font-mono tabular-nums">
                      <span>
                        {String(activeSceneIndex + 1).padStart(2, '0')} /{' '}
                        {String(project.scenes.length).padStart(2, '0')} · {activePreviewScene?.label}
                      </span>
                      <span>{currentTime.toFixed(1)}s</span>
                    </div>
                    <div className="h-[2px] w-full bg-white/20 overflow-hidden">
                      <div
                        className="h-full bg-white transition-all duration-150"
                        style={{
                          width: `${Math.min(100, ((activeSceneIndex + 1) / Math.max(1, project.scenes.length)) * 100)}%`,
                        }}
                      />
                    </div>
                    {activePreviewScene?.headline && (
                      <h4 className="pt-3 text-lg font-bold text-white leading-snug drop-shadow-xs">
                        {activePreviewScene.headline}
                      </h4>
                    )}
                  </div>
                </>
              ) : (
                <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-slate-950/45 to-transparent pointer-events-none" />
              )}

              {/* Synchronized Caption Overlay */}
              {activePreviewScene && (
                <div
                  className={`absolute inset-x-4 z-10 flex justify-center ${
                    project.captionStyle === 'bold_center'
                      ? 'top-[54%] -translate-y-1/2 text-center'
                      : project.captionStyle === 'editorial_card'
                        ? 'bottom-10 text-left'
                        : 'top-[73%] -translate-y-1/2 text-center'
                  }`}
                >
                  {project.captionStyle === 'editorial_card' ? (
                    <div className="w-full p-3.5 rounded-xl bg-slate-950/85 border border-white/15 text-xs font-medium text-white leading-relaxed">
                      {activePreviewScene.text}
                    </div>
                  ) : activePreviewScene.backdropId === 'custom' &&
                    activePreviewScene.customImageDataUrl?.includes('/scenes/visual_') ? (
                    <span className="inline-block px-3 py-1.5 rounded-md bg-black/85 text-white text-xs font-bold leading-snug shadow-sm max-w-[92%]">
                      {activePreviewScene.text}
                    </span>
                  ) : (
                    <p
                      className={`text-white leading-snug drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)] ${
                        project.captionStyle === 'bold_center'
                          ? 'text-base font-bold'
                          : 'text-sm font-semibold'
                      }`}
                    >
                      {activePreviewScene.text}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between px-2 pt-2.5 pb-0.5 text-[11px] text-slate-400">
              <span>9:16 Preview (720×1280)</span>
              <span className="font-mono tabular-nums">30 fps</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

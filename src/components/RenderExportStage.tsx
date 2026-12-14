import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clipboard,
  Download,
  FileCode2,
  Film,
  Lock,
  Play,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import type {
  EngineEnvironmentStatus,
  ProjectFileEntry,
  PublishMetadata,
  QaReport,
  RenderState,
  StudioProject,
} from '../types/studio';
import { renderScenePanelToPng } from '../utils/sceneCanvas';
import { generateSubtitlesFromTimings } from '../utils/scriptEngine';

interface RenderExportStageProps {
  project: StudioProject;
  engineStatus: EngineEnvironmentStatus | null;
  projectFiles: ProjectFileEntry[];
  onRefreshEngineStatus: (customPath?: string) => Promise<void>;
  onUpdateRenderState: (patch: Partial<RenderState>) => void;
  onUpdatePublish: (publish: PublishMetadata) => void;
  onRefreshFiles: () => Promise<void>;
  onGoToVideo: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const RenderExportStage: React.FC<RenderExportStageProps> = ({
  project,
  engineStatus,
  projectFiles,
  onRefreshEngineStatus,
  onUpdateRenderState,
  onUpdatePublish,
  onRefreshFiles,
  onGoToVideo,
}) => {
  const [customEnginePath, setCustomEnginePath] = useState(
    engineStatus?.shortEngine.path || ''
  );
  const [rendering, setRendering] = useState(false);
  const [checkingQa, setCheckingQa] = useState(false);
  const [progressNote, setProgressNote] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  if (!project.videoApproved) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center max-w-xl mx-auto mt-10">
        <Lock className="w-8 h-8 text-slate-400 mx-auto mb-3" />
        <h1 className="text-lg font-bold text-slate-900">Approve Video Preview First</h1>
        <p className="text-sm text-slate-600 mt-1.5">
          Review the synchronized 9:16 preview and explicitly approve your video plan in Video Studio before building the short-engine bundle and rendering.
        </p>
        <button
          type="button"
          onClick={onGoToVideo}
          className="mt-5 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
        >
          Return to Video Studio
        </button>
      </div>
    );
  }

  const handleCopy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(label);
      setTimeout(() => setCopiedField((prev) => (prev === label ? null : prev)), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleBuildAndRender = async () => {
    setRendering(true);
    onUpdateRenderState({ error: null });
    try {
      setProgressNote(`Rendering ${project.scenes.length} vertical 9:16 scene panels...`);

      const renderedScenes = [];
      for (let i = 0; i < project.scenes.length; i++) {
        const sc = project.scenes[i];
        const pngDataUrl = await renderScenePanelToPng(
          sc,
          i,
          project.scenes.length,
          project.topic?.title || project.name,
          project.captionStyle
        );
        renderedScenes.push({
          id: sc.id,
          index: i + 1,
          label: sc.label,
          text: sc.text,
          visualDescription: sc.visualDescription,
          startSec: sc.startSec,
          endSec: sc.endSec,
          durationSec: sc.durationSec,
          motion: sc.motion,
          imageDataUrl: pngDataUrl,
        });
      }

      const subs = generateSubtitlesFromTimings(
        project.scenes.map((s) => ({
          text: s.text,
          startSec: s.startSec,
          endSec: s.endSec,
        }))
      );

      setProgressNote('Writing short-engine bundle (manifest, SRT/VTT subtitles, scenes, handoff script)...');
      const bundleRes = await fetch('/api/render/prepare-bundle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          projectTitle: project.topic?.title || project.name,
          language: project.language,
          script: project.script,
          subtitlesSrt: subs.srt,
          subtitlesVtt: subs.vtt,
          publish: project.publish,
          scenes: renderedScenes,
          musicEnabled: project.music.enabled && Boolean(project.music.audioUrl),
          musicVolume: project.music.volume,
          resolution: { width: 720, height: 1280, fps: 30 },
        }),
      });
      const bundleData = await bundleRes.json();
      if (!bundleRes.ok) {
        throw new Error(bundleData.error || 'Failed to prepare short-engine bundle.');
      }

      onUpdateRenderState({
        bundlePreparedAt: new Date().toISOString(),
        manifestPath: bundleData.manifestPath,
      });

      setProgressNote(
        engineStatus?.shortEngine.detected
          ? 'Executing local short-engine render...'
          : 'Running local ffmpeg render fallback (short-engine bundle also saved)...'
      );

      const renderRes = await fetch('/api/render/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          preferShortEngine: true,
          customShortEnginePath: customEnginePath.trim() || undefined,
        }),
      });
      const renderData = await renderRes.json();

      if (!renderRes.ok || !renderData.success) {
        onUpdateRenderState({
          logs: renderData.logs || [],
          error: renderData.error || 'Render failed.',
        });
        await onRefreshFiles();
        return;
      }

      onUpdateRenderState({
        renderedAt: new Date().toISOString(),
        engineUsed: renderData.engineUsed,
        videoUrl: renderData.videoUrl,
        fileSizeBytes: renderData.fileSizeBytes,
        durationSec: renderData.durationSec,
        logs: renderData.logs || [],
        error: null,
      });

      setProgressNote('Running automated Quality Assurance checks...');
      await runQaInternal();
      await onRefreshFiles();
    } catch (err: unknown) {
      const e = err as { message?: string };
      onUpdateRenderState({
        error: e.message || 'Render workflow failed unexpectedly.',
      });
    } finally {
      setRendering(false);
      setProgressNote(null);
    }
  };

  const runQaInternal = async () => {
    setCheckingQa(true);
    try {
      const res = await fetch('/api/render/qa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: project.id }),
      });
      const report = (await res.json()) as QaReport & { error?: string };
      if (!res.ok) {
        throw new Error(report.error || 'QA execution failed.');
      }
      onUpdateRenderState({ qaReport: report });
    } catch (err: unknown) {
      const e = err as { message?: string };
      onUpdateRenderState({ error: e.message || 'QA check failed.' });
    } finally {
      setCheckingQa(false);
    }
  };

  const qa = project.render.qaReport;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            05. Render, QA & Export
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Export a complete <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">short-engine</code> project bundle, render your 9:16 video, run QA validation, and copy YouTube Shorts / Reels publishing details.
          </p>
        </div>

        <button
          type="button"
          disabled={rendering}
          onClick={handleBuildAndRender}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-400 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {rendering ? (
            <RefreshCw className="w-4 h-4 animate-spin" />
          ) : (
            <Play className="w-4 h-4" />
          )}
          {rendering ? 'Rendering...' : 'Build Bundle & Render Video'}
        </button>
      </div>

      {/* short-engine Integration & Environment Panel */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Terminal className="w-4 h-4 text-slate-600" />
              short-engine Integration
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {engineStatus?.shortEngine.detected
                ? `Connected directly to local Rust binary at ${engineStatus.shortEngine.path}.`
                : 'short-engine binary not found in this environment. The dashboard generates a complete short-engine handoff bundle (project.short-engine.json + run-short-engine.sh) and renders a real MP4 via local ffmpeg fallback.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              type="text"
              value={customEnginePath}
              onChange={(e) => setCustomEnginePath(e.target.value)}
              placeholder="Optional path to short-engine binary"
              className="w-60 px-3 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:border-blue-600"
            />
            <button
              type="button"
              onClick={() => onRefreshEngineStatus(customEnginePath)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
            >
              Re-check Engine
            </button>
          </div>
        </div>

        {progressNote && (
          <div className="flex items-center gap-2.5 p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900">
            <RefreshCw className="w-4 h-4 text-blue-600 animate-spin shrink-0" />
            <span>{progressNote}</span>
          </div>
        )}

        {project.render.error && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">Render or QA Error</div>
              <div className="mt-0.5">{project.render.error}</div>
            </div>
          </div>
        )}
      </div>

      {/* Main Output Grid: Video Player + QA Report */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: QA Checks & Execution Log */}
        <div className="lg:col-span-7 space-y-6">
          {/* Quality Assurance Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-slate-600" />
                <h2 className="text-sm font-semibold text-slate-900">Quality Assurance Report</h2>
                {qa && (
                  <>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span
                      className={`text-xs font-semibold ${
                        qa.overall === 'pass'
                          ? 'text-emerald-700'
                          : qa.overall === 'warn'
                            ? 'text-amber-700'
                            : 'text-red-700'
                      }`}
                    >
                      {qa.overall === 'pass'
                        ? 'All checks passed'
                        : qa.overall === 'warn'
                          ? 'Passed with warnings'
                          : 'Checks failed'}
                    </span>
                  </>
                )}
              </div>

              <button
                type="button"
                disabled={checkingQa || !project.render.videoUrl}
                onClick={runQaInternal}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-md cursor-pointer"
              >
                {checkingQa ? 'Checking...' : 'Re-run QA'}
              </button>
            </div>

            {!qa ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Click "Build Bundle & Render Video" above to generate <span className="font-mono">output.mp4</span> and run automated QA validation.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <th className="py-2.5 px-4 font-medium">Check</th>
                      <th className="py-2.5 px-4 font-medium">Status</th>
                      <th className="py-2.5 px-4 font-medium">Measured</th>
                      <th className="py-2.5 px-4 font-medium">Target</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {qa.checks.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{c.name}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">{c.detail}</div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {c.status === 'pass' && (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Pass
                            </span>
                          )}
                          {c.status === 'warn' && (
                            <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                              <AlertTriangle className="w-3.5 h-3.5" /> Warn
                            </span>
                          )}
                          {c.status === 'fail' && (
                            <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                              <AlertCircle className="w-3.5 h-3.5" /> Fail
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {c.actual}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">
                          {c.expected}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Export Files & short-engine Handoff Downloads */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <FileCode2 className="w-4 h-4 text-slate-600" />
                Export Files & short-engine Handoff Artifacts
              </h2>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {projectFiles.length} files in workspace
              </span>
            </div>

            {projectFiles.length === 0 ? (
              <p className="text-xs text-slate-500">No files generated yet.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {projectFiles.map((f) => (
                  <a
                    key={f.name}
                    href={`/api/projects/${project.id}/files/${f.name}?download=1`}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-medium text-slate-900 truncate">
                        {f.name}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {formatBytes(f.sizeBytes)}
                      </div>
                    </div>
                    <Download className="w-4 h-4 text-slate-500 shrink-0" />
                  </a>
                ))}
              </div>
            )}

            {/* Handoff command for user's local machine */}
            {project.render.manifestPath && (
              <div className="pt-3 border-t border-slate-100 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">
                    Run locally with your Rust short-engine binary:
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        'cli',
                        `short-engine render "${project.render.manifestPath}" --output output.mp4`
                      )
                    }
                    className="text-blue-600 hover:text-blue-700 font-medium cursor-pointer"
                  >
                    {copiedField === 'cli' ? 'Copied' : 'Copy Command'}
                  </button>
                </div>
                <pre className="p-3 rounded-lg bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto">
                  {`short-engine render "${project.render.manifestPath}" --output output.mp4`}
                </pre>
              </div>
            )}
          </div>

          {/* Render Execution Logs */}
          {project.render.logs.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2">
              <h2 className="text-xs font-semibold text-slate-700">Engine Output Log</h2>
              <pre className="p-3 rounded-lg bg-slate-950 text-slate-200 font-mono text-[11px] leading-relaxed overflow-x-auto max-h-48">
                {project.render.logs.join('\n')}
              </pre>
            </div>
          )}
        </div>

        {/* Right: Finished Video Player & Publishing Metadata */}
        <div className="lg:col-span-5 space-y-6">
          {/* Rendered MP4 Player */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Film className="w-4 h-4 text-slate-600" />
                Finished Video
              </h2>
              {project.render.engineUsed && (
                <span className="font-mono text-[11px] text-slate-500">
                  {project.render.engineUsed} · {formatBytes(project.render.fileSizeBytes)}
                </span>
              )}
            </div>

            {project.render.videoUrl ? (
              <div className="space-y-3 flex flex-col items-center">
                <video
                  key={project.render.videoUrl}
                  src={project.render.videoUrl}
                  controls
                  playsInline
                  className="w-full max-w-[300px] aspect-[9/16] rounded-xl bg-slate-950 border border-slate-200"
                />
                <div className="flex items-center gap-2 w-full">
                  <a
                    href={`/api/projects/${project.id}/files/output.mp4?download=1`}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download MP4
                  </a>
                  <a
                    href={`/api/projects/${project.id}/files/subtitles.srt?download=1`}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    SRT
                  </a>
                </div>
              </div>
            ) : (
              <div className="py-12 px-6 text-center rounded-lg border border-dashed border-slate-200 bg-slate-50/50">
                <Film className="w-7 h-7 text-slate-400 mx-auto mb-2" />
                <p className="text-xs font-medium text-slate-700">No rendered MP4 yet</p>
                <p className="text-xs text-slate-500 mt-1">
                  Run "Build Bundle & Render Video" to assemble your approved voiceover, scenes, and subtitles.
                </p>
              </div>
            )}
          </div>

          {/* YouTube Shorts / Instagram Reels Publishing Kit */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">
              YouTube Shorts & Reels Publishing Details
            </h2>

            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-600">Video Title</label>
                  <button
                    type="button"
                    onClick={() => handleCopy('title', project.publish.title)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                  >
                    {copiedField === 'title' ? <Check className="w-3 h-3" /> : <Clipboard className="w-3 h-3" />}
                    {copiedField === 'title' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <input
                  type="text"
                  value={project.publish.title}
                  onChange={(e) =>
                    onUpdatePublish({ ...project.publish, title: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-600">Description</label>
                  <button
                    type="button"
                    onClick={() => handleCopy('desc', project.publish.description)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                  >
                    {copiedField === 'desc' ? <Check className="w-3 h-3" /> : <Clipboard className="w-3 h-3" />}
                    {copiedField === 'desc' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <textarea
                  rows={4}
                  value={project.publish.description}
                  onChange={(e) =>
                    onUpdatePublish({ ...project.publish, description: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-600">Hashtags</label>
                  <button
                    type="button"
                    onClick={() => handleCopy('tags', project.publish.hashtags.join(' '))}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                  >
                    {copiedField === 'tags' ? <Check className="w-3 h-3" /> : <Clipboard className="w-3 h-3" />}
                    {copiedField === 'tags' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <input
                  type="text"
                  value={project.publish.hashtags.join(' ')}
                  onChange={(e) =>
                    onUpdatePublish({
                      ...project.publish,
                      hashtags: e.target.value
                        .split(/\s+/)
                        .map((t) => t.trim())
                        .filter(Boolean)
                        .map((t) => (t.startsWith('#') ? t : `#${t}`)),
                    })
                  }
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-600">Pinned Comment Prompt</label>
                  <button
                    type="button"
                    onClick={() => handleCopy('comment', project.publish.pinnedComment)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                  >
                    {copiedField === 'comment' ? <Check className="w-3 h-3" /> : <Clipboard className="w-3 h-3" />}
                    {copiedField === 'comment' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <input
                  type="text"
                  value={project.publish.pinnedComment}
                  onChange={(e) =>
                    onUpdatePublish({ ...project.publish, pinnedComment: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

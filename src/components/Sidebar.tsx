import React from 'react';
import {
  CheckCircle2,
  Circle,
  Clock,
  FileText,
  Film,
  FolderOpen,
  Lock,
  Mic,
  Plus,
  Rocket,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  EngineEnvironmentStatus,
  ProjectFileEntry,
  StudioProject,
  WorkflowStage,
} from '../types/studio';

interface SidebarProps {
  projects: StudioProject[];
  activeProject: StudioProject;
  activeStage: WorkflowStage;
  projectFiles: ProjectFileEntry[];
  engineStatus: EngineEnvironmentStatus | null;
  onSelectStage: (stage: WorkflowStage) => void;
  onSelectProject: (id: string) => void;
  onCreateProject: () => void;
  onDeleteProject: (id: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const Sidebar: React.FC<SidebarProps> = ({
  projects,
  activeProject,
  activeStage,
  projectFiles,
  engineStatus,
  onSelectStage,
  onSelectProject,
  onCreateProject,
  onDeleteProject,
}) => {
  const hasTopic = Boolean(activeProject.topic?.title);
  const scriptReady = activeProject.scriptApproved;
  const audioReady =
    activeProject.masterAudio.approved && activeProject.masterAudio.isSyncedWithSegments;
  const videoReady = activeProject.videoApproved;
  const renderDone = Boolean(activeProject.render.videoUrl);
  const qaPass = activeProject.render.qaReport?.overall === 'pass';

  const stages: Array<{
    id: WorkflowStage;
    num: string;
    label: string;
    icon: React.ReactNode;
    statusText: string;
    statusTone: 'done' | 'attention' | 'locked' | 'idle';
    locked: boolean;
  }> = [
    {
      id: 'topic',
      num: '01',
      label: 'Topic Discovery',
      icon: <Search className="w-4 h-4 shrink-0" />,
      statusText: hasTopic ? 'Selected' : 'Choose topic',
      statusTone: hasTopic ? 'done' : 'idle',
      locked: false,
    },
    {
      id: 'script',
      num: '02',
      label: 'Script Studio',
      icon: <FileText className="w-4 h-4 shrink-0" />,
      statusText: scriptReady
        ? 'Approved'
        : activeProject.script.trim()
          ? 'Needs approval'
          : 'Draft script',
      statusTone: scriptReady ? 'done' : activeProject.script.trim() ? 'attention' : 'idle',
      locked: false,
    },
    {
      id: 'audio',
      num: '03',
      label: 'Audio Studio',
      icon: <Mic className="w-4 h-4 shrink-0" />,
      statusText: !scriptReady
        ? 'Approve script first'
        : audioReady
          ? 'Master approved'
          : 'Needs approval',
      statusTone: !scriptReady ? 'locked' : audioReady ? 'done' : 'attention',
      locked: !scriptReady,
    },
    {
      id: 'video',
      num: '04',
      label: 'Video Studio',
      icon: <Film className="w-4 h-4 shrink-0" />,
      statusText: !audioReady
        ? 'Approve audio first'
        : videoReady
          ? 'Preview approved'
          : 'Needs approval',
      statusTone: !audioReady ? 'locked' : videoReady ? 'done' : 'attention',
      locked: !audioReady,
    },
    {
      id: 'render',
      num: '05',
      label: 'Render & Export',
      icon: <Rocket className="w-4 h-4 shrink-0" />,
      statusText: !videoReady
        ? 'Approve video first'
        : qaPass
          ? 'Ready to publish'
          : renderDone
            ? 'Rendered · Run QA'
            : 'Ready to render',
      statusTone: !videoReady ? 'locked' : qaPass ? 'done' : 'attention',
      locked: !videoReady,
    },
  ];

  return (
    <aside className="w-64 shrink-0 bg-white border-r border-slate-200 flex flex-col h-full">
      {/* Brand header */}
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
        <span className="font-display font-bold text-base tracking-tight text-slate-900 whitespace-nowrap">
          ShortCraft Studio
        </span>
      </div>

      {/* Project selector */}
      <div className="px-4 py-3.5 border-b border-slate-200">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium text-slate-500">Local Projects</span>
          <button
            type="button"
            onClick={onCreateProject}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Short
          </button>
        </div>
        <div className="space-y-1 max-h-32 overflow-y-auto pr-0.5">
          {projects.map((p) => {
            const isActive = p.id === activeProject.id;
            return (
              <div
                key={p.id}
                className={`group flex items-center justify-between gap-1.5 rounded-md px-2.5 py-1.5 text-xs transition-colors ${
                  isActive
                    ? 'bg-slate-900 text-white font-medium'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectProject(p.id)}
                  className="text-left truncate flex-1 cursor-pointer"
                  title={p.name}
                >
                  {p.name}
                </button>
                {projects.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteProject(p.id)}
                    aria-label={`Delete ${p.name}`}
                    className={`opacity-0 group-hover:opacity-100 transition-opacity p-0.5 rounded cursor-pointer ${
                      isActive ? 'text-slate-300 hover:text-white' : 'text-slate-400 hover:text-red-600'
                    }`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Production pipeline stages */}
      <nav aria-label="Production stages" className="px-3 py-4 flex-1 overflow-y-auto">
        <div className="px-2 mb-2 text-xs font-medium text-slate-500">Production Workflow</div>
        <div className="space-y-1">
          {stages.map((stage) => {
            const isCurrent = activeStage === stage.id;
            return (
              <button
                key={stage.id}
                type="button"
                onClick={() => onSelectStage(stage.id)}
                className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors flex items-start gap-3 cursor-pointer ${
                  isCurrent
                    ? 'bg-blue-50 text-blue-950'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span
                  className={`mt-0.5 ${
                    isCurrent
                      ? 'text-blue-600'
                      : stage.statusTone === 'done'
                        ? 'text-emerald-600'
                        : stage.locked
                          ? 'text-slate-400'
                          : 'text-slate-500'
                  }`}
                >
                  {stage.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium truncate">
                      {stage.num}. {stage.label}
                    </span>
                    {stage.statusTone === 'done' && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    )}
                    {stage.statusTone === 'attention' && (
                      <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    )}
                    {stage.statusTone === 'locked' && (
                      <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                    {stage.statusTone === 'idle' && (
                      <Circle className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                    )}
                  </div>
                  <div
                    className={`text-xs mt-0.5 truncate ${
                      stage.statusTone === 'done'
                        ? 'text-emerald-700'
                        : stage.statusTone === 'attention'
                          ? 'text-amber-700'
                          : 'text-slate-500'
                    }`}
                  >
                    {stage.statusText}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Local Project Artifacts */}
        <div className="mt-6 pt-4 border-t border-slate-200 px-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 mb-2.5">
            <FolderOpen className="w-3.5 h-3.5" />
            <span>Generated Files ({projectFiles.length})</span>
          </div>
          {projectFiles.length === 0 ? (
            <p className="text-xs text-slate-400 leading-relaxed">
              Approved scripts, voiceovers, subtitles, and short-engine bundles appear here.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {projectFiles.map((f) => (
                <li
                  key={f.name}
                  className="flex items-center justify-between gap-2 text-xs text-slate-600"
                >
                  <a
                    href={`/api/projects/${activeProject.id}/files/${f.name}?download=1`}
                    className="font-mono text-[11px] truncate hover:text-blue-600 hover:underline"
                    title={`Download ${f.name}`}
                  >
                    {f.name}
                  </a>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                    {formatBytes(f.sizeBytes)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </nav>

      {/* Engine environment summary */}
      <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 text-xs text-slate-600 space-y-1">
        <div className="flex items-center justify-between">
          <span className="font-medium text-slate-700">short-engine</span>
          <span className="font-mono text-[11px] text-slate-600">
            {engineStatus?.shortEngine.detected ? 'CLI detected' : 'Bundle handoff'}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span>Local renderer</span>
          <span className="font-mono text-[11px] text-slate-600">
            {engineStatus?.ffmpeg.detected ? 'ffmpeg ready' : 'Unavailable'}
          </span>
        </div>
      </div>
    </aside>
  );
};

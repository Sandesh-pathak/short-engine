import { useCallback, useEffect, useState } from 'react';
import { Check, Menu, Plug, Save, X } from 'lucide-react';
import { AudioStudioStage } from './components/AudioStudioStage';
import { McpConnectModal } from './components/McpConnectModal';
import { RenderExportStage } from './components/RenderExportStage';
import { ScriptStudioStage } from './components/ScriptStudioStage';
import { Sidebar } from './components/Sidebar';
import { TopicDiscoveryStage } from './components/TopicDiscoveryStage';
import { VideoStudioStage } from './components/VideoStudioStage';
import type {
  EngineEnvironmentStatus,
  ProjectFileEntry,
  SceneBackdropId,
  ScriptSegment,
  StudioProject,
  VideoScene,
  WorkflowStage,
} from './types/studio';
import {
  buildLocalPublishMetadata,
  DEFAULT_CTA_BY_LANGUAGE,
} from './utils/scriptEngine';
import { localizeProjectTopic } from './data/topicLocalizations';

const STORAGE_KEY = 'shortcraft_studio_projects_v1';

const STAGE_TITLES: Record<WorkflowStage, string> = {
  topic: 'Topic Discovery',
  script: 'Script Studio',
  audio: 'Audio Studio',
  video: 'Video Studio',
  render: 'Render & Export',
};

const BACKDROP_ROTATION: SceneBackdropId[] = [
  'editorial_studio',
  'science_optics',
  'urban_dusk',
  'archive_study',
];

function createEmptyProject(index = 1): StudioProject {
  const now = new Date().toISOString();
  const id = `short_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    name: `Untitled Short ${index}`,
    createdAt: now,
    updatedAt: now,
    topic: null,
    language: 'English',
    tone: 'Clear documentary storytelling',
    script: '',
    ctaText: DEFAULT_CTA_BY_LANGUAGE.English,
    scriptApproved: false,
    scriptApprovedAt: null,
    segments: [],
    masterAudio: {
      audioUrl: null,
      durationSec: 0,
      peaks: [],
      rebuiltAt: null,
      isSyncedWithSegments: false,
      approved: false,
      approvedAt: null,
    },
    music: {
      enabled: false,
      source: 'none',
      label: '',
      audioUrl: null,
      durationSec: 0,
      volume: 0.18,
    },
    scenes: [],
    captionStyle: 'clean_lower',
    videoApproved: false,
    videoApprovedAt: null,
    publish: {
      title: '',
      description: '',
      hashtags: ['#Shorts', '#YouTubeShorts', '#Reels'],
      pinnedComment: 'What surprised you most? Let me know in the comments!',
    },
    render: {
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
}

function loadInitialProjects(): StudioProject[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StudioProject[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((proj) => {
          if (!proj.topic) return proj;
          const localizedTopic = localizeProjectTopic(proj.topic, proj.language);
          if (!localizedTopic || localizedTopic.title === proj.topic.title) return proj;
          return {
            ...proj,
            topic: localizedTopic,
            name: localizedTopic.title.slice(0, 56),
          };
        });
      }
    }
  } catch {
    // ignore corrupted local storage
  }
  return [createEmptyProject(1)];
}

export default function App() {
  const [projects, setProjects] = useState<StudioProject[]>(loadInitialProjects);
  const [activeProjectId, setActiveProjectId] = useState<string>(() => loadInitialProjects()[0].id);
  const [activeStage, setActiveStage] = useState<WorkflowStage>('topic');
  const [engineStatus, setEngineStatus] = useState<EngineEnvironmentStatus | null>(null);
  const [projectFiles, setProjectFiles] = useState<ProjectFileEntry[]>([]);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mcpModalOpen, setMcpModalOpen] = useState(false);

  const activeProject =
    projects.find((p) => p.id === activeProjectId) || projects[0];

  // Persist projects locally in localStorage whenever state updates
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
    } catch {
      // ignore quota errors
    }
  }, [projects]);

  const fetchEngineStatus = useCallback(async (customPath?: string) => {
    try {
      const query = customPath?.trim()
        ? `?shortEnginePath=${encodeURIComponent(customPath.trim())}`
        : '';
      const res = await fetch(`/api/engine/status${query}`);
      if (res.ok) {
        const data = (await res.json()) as EngineEnvironmentStatus;
        setEngineStatus(data);
      }
    } catch {
      // ignore offline check
    }
  }, []);

  const refreshProjectFiles = useCallback(async (projectId: string) => {
    try {
      const res = await fetch(`/api/projects/${projectId}/files`);
      if (res.ok) {
        const data = (await res.json()) as { files: ProjectFileEntry[] };
        setProjectFiles(data.files || []);
      }
    } catch {
      setProjectFiles([]);
    }
  }, []);

  // Load engine status and sync disk projects on mount
  useEffect(() => {
    fetchEngineStatus();
  }, [fetchEngineStatus]);

  useEffect(() => {
    if (activeProject?.id) {
      refreshProjectFiles(activeProject.id);
    }
  }, [activeProject?.id, refreshProjectFiles]);

  const updateActiveProject = useCallback(
    (updater: (prev: StudioProject) => StudioProject) => {
      setProjects((list) =>
        list.map((p) =>
          p.id === activeProject.id
            ? { ...updater(p), updatedAt: new Date().toISOString() }
            : p
        )
      );
    },
    [activeProject.id]
  );

  const saveProjectToDisk = useCallback(
    async (projectToSave: StudioProject) => {
      const res = await fetch(`/api/projects/${projectToSave.id}/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(projectToSave),
      });
      if (res.ok) {
        const data = (await res.json()) as { files: ProjectFileEntry[] };
        setProjectFiles(data.files || []);
      }
    },
    []
  );

  const handleManualSave = async () => {
    try {
      await saveProjectToDisk(activeProject);
      setSaveNotice('Saved to workspace');
      setTimeout(() => setSaveNotice(null), 2000);
    } catch {
      setSaveNotice('Saved locally');
      setTimeout(() => setSaveNotice(null), 2000);
    }
  };

  const handleCreateProject = () => {
    const fresh = createEmptyProject(projects.length + 1);
    setProjects((prev) => [fresh, ...prev]);
    setActiveProjectId(fresh.id);
    setActiveStage('topic');
    setProjectFiles([]);
    setMobileMenuOpen(false);
  };

  const handleDeleteProject = (id: string) => {
    if (projects.length <= 1) return;
    const remaining = projects.filter((p) => p.id !== id);
    setProjects(remaining);
    if (activeProjectId === id) {
      setActiveProjectId(remaining[0].id);
    }
  };

  const syncScenesFromApprovedAudio = useCallback(() => {
    updateActiveProject((prev) => {
      let cursor = 0;
      const scenes: VideoScene[] = prev.segments.map((seg, idx) => {
        const dur = seg.approvedAudio?.durationSec || 4.0;
        const startSec = seg.startSec !== undefined ? seg.startSec : Number(cursor.toFixed(3));
        const endSec =
          seg.endSec !== undefined ? seg.endSec : Number((startSec + dur).toFixed(3));
        cursor = endSec + 0.22;

        const existing = prev.scenes.find((s) => s.segmentId === seg.id);
        const avgEnergy =
          seg.approvedAudio?.peaks && seg.approvedAudio.peaks.length > 0
            ? seg.approvedAudio.peaks.reduce((a, b) => a + b, 0) / seg.approvedAudio.peaks.length
            : 0.45;

        return {
          id: existing?.id || `scene_${idx + 1}_${seg.id}`,
          segmentId: seg.id,
          label: seg.label,
          text: seg.text,
          headline:
            existing?.headline ||
            (idx === 0
              ? prev.topic?.title || prev.name
              : seg.label === 'CTA'
                ? prev.language === 'Hindi'
                  ? 'लाइक · सब्सक्राइब · शेयर'
                  : prev.language === 'Hinglish'
                    ? 'Like · Subscribe · Share Karo'
                    : 'Like · Subscribe · Share'
                : `${seg.label}`),
          visualDescription:
            existing?.visualDescription ||
            seg.visualCue ||
            `Visual panel illustrating ${seg.label}`,
          backdropId:
            existing?.backdropId || BACKDROP_ROTATION[idx % BACKDROP_ROTATION.length],
          customImageDataUrl: existing?.customImageDataUrl,
          motion: existing?.motion || (idx % 2 === 0 ? 'slow_zoom_in' : 'slow_zoom_out'),
          startSec,
          endSec,
          durationSec: Number(Math.max(0.6, endSec - startSec).toFixed(3)),
          energyLevel: Number(avgEnergy.toFixed(2)),
        };
      });

      return {
        ...prev,
        scenes,
        videoApproved: false,
        videoApprovedAt: null,
      };
    });
  }, [updateActiveProject]);

  const handleSyncWorkspaceProjects = useCallback(async (): Promise<number> => {
    const res = await fetch('/api/projects');
    if (!res.ok) return 0;
    const data = (await res.json()) as { projects?: StudioProject[] };
    const diskProjects = Array.isArray(data.projects) ? data.projects : [];
    if (diskProjects.length === 0) return 0;

    const existingById = new Map(projects.map((p) => [p.id, p]));
    let syncedCount = 0;
    let newestIncomingId: string | null = null;

    for (const incoming of diskProjects) {
      if (!incoming?.id) continue;
      const existing = existingById.get(incoming.id);
      if (
        !existing ||
        String(incoming.updatedAt || '') > String(existing.updatedAt || '')
      ) {
        syncedCount += 1;
        if (!newestIncomingId) newestIncomingId = incoming.id;
      }
    }

    if (syncedCount > 0) {
      setProjects((prev) => {
        const byId = new Map(prev.map((p) => [p.id, p]));
        for (const incoming of diskProjects) {
          if (!incoming?.id) continue;
          const existing = byId.get(incoming.id);
          if (
            !existing ||
            String(incoming.updatedAt || '') > String(existing.updatedAt || '')
          ) {
            byId.set(incoming.id, incoming);
          }
        }
        return Array.from(byId.values()).sort((a, b) =>
          String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
        );
      });
    }

    if (newestIncomingId) {
      setActiveProjectId(newestIncomingId);
      setActiveStage('audio');
      await refreshProjectFiles(newestIncomingId);
    }
    return syncedCount;
  }, [projects, refreshProjectFiles]);

  // Determine the single clearest "next step" label for top bar context
  const nextActionText = !activeProject.topic
    ? 'Next: Select a topic'
    : !activeProject.scriptApproved
      ? 'Next: Approve final script'
      : !activeProject.masterAudio.approved || !activeProject.masterAudio.isSyncedWithSegments
        ? 'Next: Approve master voiceover'
        : !activeProject.videoApproved
          ? 'Next: Approve video preview'
          : !activeProject.render.videoUrl
            ? 'Next: Render & run QA'
            : 'Ready to export & publish';

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      {/* Desktop Sidebar */}
      <div className="hidden lg:block sticky top-0 h-screen">
        <Sidebar
          projects={projects}
          activeProject={activeProject}
          activeStage={activeStage}
          projectFiles={projectFiles}
          engineStatus={engineStatus}
          onSelectStage={setActiveStage}
          onSelectProject={(id) => {
            setActiveProjectId(id);
            setActiveStage('topic');
          }}
          onCreateProject={handleCreateProject}
          onDeleteProject={handleDeleteProject}
        />
      </div>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="relative z-10 h-full">
            <Sidebar
              projects={projects}
              activeProject={activeProject}
              activeStage={activeStage}
              projectFiles={projectFiles}
              engineStatus={engineStatus}
              onSelectStage={(s) => {
                setActiveStage(s);
                setMobileMenuOpen(false);
              }}
              onSelectProject={(id) => {
                setActiveProjectId(id);
                setMobileMenuOpen(false);
              }}
              onCreateProject={handleCreateProject}
              onDeleteProject={handleDeleteProject}
            />
          </div>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-slate-900/40"
          />
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Contextual Top Bar (Breadcrumb left, 1 primary action right) */}
        <header className="sticky top-0 z-20 h-14 bg-white border-b border-slate-200 px-5 lg:px-8 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle workspace menu"
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-md cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
              <span className="font-medium text-slate-900 truncate max-w-[180px] sm:max-w-[280px]">
                {activeProject.name}
              </span>
              <span aria-hidden="true">/</span>
              <span className="text-slate-700 font-medium whitespace-nowrap shrink-0">
                {STAGE_TITLES[activeStage]}
              </span>
              <span className="hidden md:inline text-slate-300" aria-hidden="true">·</span>
              <span className="hidden md:inline text-slate-500 whitespace-nowrap truncate">
                {nextActionText}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {saveNotice && (
              <span className="hidden sm:inline-flex items-center gap-1 text-xs text-emerald-700 font-medium whitespace-nowrap">
                <Check className="w-3.5 h-3.5" />
                {saveNotice}
              </span>
            )}
            <button
              type="button"
              onClick={() => setMcpModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plug className="w-3.5 h-3.5" />
              MCP Server
            </button>
            <button
              type="button"
              onClick={handleManualSave}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Save Project
            </button>
          </div>
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-5 lg:px-8 py-7">
          {activeStage === 'topic' && (
            <TopicDiscoveryStage
              project={activeProject}
              onChangeLanguage={(lang) => {
                updateActiveProject((prev) => {
                  const localizedTopic = localizeProjectTopic(prev.topic, lang);
                  return {
                    ...prev,
                    language: lang,
                    ctaText: DEFAULT_CTA_BY_LANGUAGE[lang],
                    ...(localizedTopic
                      ? {
                          topic: localizedTopic,
                          name: localizedTopic.title.slice(0, 56),
                          publish: buildLocalPublishMetadata(
                            localizedTopic.title,
                            localizedTopic.angle,
                            lang,
                            localizedTopic.targetSeconds
                          ),
                        }
                      : {}),
                  };
                });
              }}
              onSelectTopic={(topic) => {
                updateActiveProject((prev) => ({
                  ...prev,
                  name: topic.title.slice(0, 56),
                  topic,
                  publish: buildLocalPublishMetadata(
                    topic.title,
                    topic.angle,
                    prev.language,
                    topic.targetSeconds
                  ),
                }));
              }}
              onContinueToScript={() => setActiveStage('script')}
            />
          )}

          {activeStage === 'script' && (
            <ScriptStudioStage
              project={activeProject}
              engineStatus={engineStatus}
              onUpdateScriptState={(patch) => {
                updateActiveProject((prev) => ({
                  ...prev,
                  ...patch,
                  // If script approval is revoked, downstream audio/video approvals must be reviewed
                  ...(patch.scriptApproved === false
                    ? {
                        masterAudio: {
                          ...prev.masterAudio,
                          approved: false,
                          approvedAt: null,
                        },
                        videoApproved: false,
                        videoApprovedAt: null,
                      }
                    : {}),
                }));
              }}
              onApproveScript={async (segments: ScriptSegment[]) => {
                const now = new Date().toISOString();
                const updated: StudioProject = {
                  ...activeProject,
                  segments,
                  scriptApproved: true,
                  scriptApprovedAt: now,
                  updatedAt: now,
                };
                setProjects((list) =>
                  list.map((p) => (p.id === updated.id ? updated : p))
                );
                await saveProjectToDisk(updated);
              }}
              onContinueToAudio={() => setActiveStage('audio')}
              onBackToTopic={() => setActiveStage('topic')}
            />
          )}

          {activeStage === 'audio' && (
            <AudioStudioStage
              project={activeProject}
              engineStatus={engineStatus}
              onUpdateSegments={(segments, markMasterOutOfSync) => {
                updateActiveProject((prev) => ({
                  ...prev,
                  segments,
                  masterAudio: markMasterOutOfSync
                    ? {
                        ...prev.masterAudio,
                        isSyncedWithSegments: false,
                        approved: false,
                        approvedAt: null,
                      }
                    : prev.masterAudio,
                  ...(markMasterOutOfSync
                    ? { videoApproved: false, videoApprovedAt: null }
                    : {}),
                }));
              }}
              onUpdateMasterAudio={(master) => {
                updateActiveProject((prev) => ({
                  ...prev,
                  masterAudio: master,
                  ...(master.approved
                    ? {}
                    : { videoApproved: false, videoApprovedAt: null }),
                }));
              }}
              onUpdateMusic={(music) => {
                updateActiveProject((prev) => ({ ...prev, music }));
              }}
              onRefreshFiles={() => refreshProjectFiles(activeProject.id)}
              onGoToScript={() => setActiveStage('script')}
              onContinueToVideo={() => {
                if (activeProject.scenes.length === 0) {
                  syncScenesFromApprovedAudio();
                }
                setActiveStage('video');
              }}
            />
          )}

          {activeStage === 'video' && (
            <VideoStudioStage
              project={activeProject}
              onUpdateVideoState={(patch) => {
                updateActiveProject((prev) => ({ ...prev, ...patch }));
              }}
              onSyncScenesFromAudio={syncScenesFromApprovedAudio}
              onGoToAudio={() => setActiveStage('audio')}
              onContinueToRender={() => setActiveStage('render')}
            />
          )}

          {activeStage === 'render' && (
            <RenderExportStage
              project={activeProject}
              engineStatus={engineStatus}
              projectFiles={projectFiles}
              onRefreshEngineStatus={fetchEngineStatus}
              onUpdateRenderState={(patch) => {
                updateActiveProject((prev) => ({
                  ...prev,
                  render: { ...prev.render, ...patch },
                }));
              }}
              onUpdatePublish={(publish) => {
                updateActiveProject((prev) => ({ ...prev, publish }));
              }}
              onRefreshFiles={() => refreshProjectFiles(activeProject.id)}
              onGoToVideo={() => setActiveStage('video')}
            />
          )}
        </main>
      </div>

      <McpConnectModal
        open={mcpModalOpen}
        onClose={() => setMcpModalOpen(false)}
        onSyncWorkspaceProjects={handleSyncWorkspaceProjects}
      />
    </div>
  );
}

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FileText,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {
  findCatalogTopic,
  localizeProjectTopic,
} from '../data/topicLocalizations';
import {
  formatTopicDuration,
  getDurationBucket,
  SHORT_DURATION_OPTIONS,
  VIDEO_DURATION_OPTIONS,
} from '../data/topics';
import type {
  EngineEnvironmentStatus,
  PublishMetadata,
  ScriptLanguage,
  ScriptSegment,
  StudioProject,
} from '../types/studio';
import {
  buildLocalPublishMetadata,
  countWords,
  DEFAULT_CTA_BY_LANGUAGE,
  estimateReadingSeconds,
  generateLocalScriptDraft,
  parseScriptIntoSegments,
} from '../utils/scriptEngine';

interface ScriptStudioStageProps {
  project: StudioProject;
  engineStatus: EngineEnvironmentStatus | null;
  onUpdateScriptState: (patch: {
    name?: string;
    topic?: StudioProject['topic'];
    language?: ScriptLanguage;
    tone?: string;
    script?: string;
    ctaText?: string;
    scriptApproved?: boolean;
    scriptApprovedAt?: string | null;
    segments?: ScriptSegment[];
    publish?: PublishMetadata;
  }) => void;
  onApproveScript: (segments: ScriptSegment[]) => Promise<void>;
  onContinueToAudio: () => void;
  onBackToTopic: () => void;
}

const TONE_OPTIONS = [
  'Clear documentary storytelling',
  'Fast, punchy curiosity explainer',
  'Conversational friend-to-friend',
  'Calm analytical breakdown',
];

export const ScriptStudioStage: React.FC<ScriptStudioStageProps> = ({
  project,
  engineStatus,
  onUpdateScriptState,
  onApproveScript,
  onContinueToAudio,
  onBackToTopic,
}) => {
  const [aiLoading, setAiLoading] = useState(false);
  const [approving, setApproving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const lastGeneratedScriptRef = useRef<string | null>(null);

  const words = useMemo(() => countWords(project.script), [project.script]);
  const estSeconds = useMemo(() => estimateReadingSeconds(project.script), [project.script]);
  const detectedSegments = useMemo(
    () => parseScriptIntoSegments(project.script, project.segments),
    [project.script, project.segments]
  );

  const handleLanguageChange = (lang: ScriptLanguage) => {
    if (lang === project.language) return;
    setErrorMsg(null);
    const newCta = DEFAULT_CTA_BY_LANGUAGE[lang];
    const localizedTopic = localizeProjectTopic(project.topic, lang);
    const isCatalogTopic = Boolean(findCatalogTopic(project.topic));

    const scriptTrimmed = project.script.trim();
    const shouldAutoRegenerate =
      scriptTrimmed.length > 0 &&
      (lastGeneratedScriptRef.current === project.script || !project.scriptApproved);

    if (shouldAutoRegenerate && localizedTopic) {
      const draft = generateLocalScriptDraft({
        topicId: localizedTopic.id,
        topic: localizedTopic.title,
        angle: localizedTopic.angle,
        hookIdea: localizedTopic.hookIdea,
        language: lang,
        tone: project.tone,
        targetSeconds: localizedTopic.targetSeconds,
        customCta: newCta,
      });
      const parsed = parseScriptIntoSegments(draft.script);
      lastGeneratedScriptRef.current = draft.script;
      onUpdateScriptState({
        language: lang,
        topic: localizedTopic,
        name: localizedTopic.title.slice(0, 56),
        script: draft.script,
        ctaText: draft.cta,
        segments: parsed,
        publish: draft.publish,
        scriptApproved: false,
        scriptApprovedAt: null,
      });
      setStatusMsg(
        isCatalogTopic
          ? `Switched topic and script draft to ${lang}. Review and approve when ready.`
          : `Switched draft to ${lang}. You can edit the topic title above or click "Optional: Draft with Gemini" to adapt your custom topic into ${lang}.`
      );
      return;
    }

    onUpdateScriptState({
      language: lang,
      ...(localizedTopic
        ? {
            topic: localizedTopic,
            name: localizedTopic.title.slice(0, 56),
            publish: buildLocalPublishMetadata(
              localizedTopic.title,
              localizedTopic.angle,
              lang
            ),
          }
        : {}),
      ctaText: newCta,
      scriptApproved: false,
      scriptApprovedAt: null,
    });
    setStatusMsg(
      isCatalogTopic
        ? `Switched topic and CTA to ${lang}. Click "Generate Local Draft" or "Optional: Draft with Gemini" to draft your ${lang} script.`
        : `Language set to ${lang}.`
    );
  };

  const handleLocalGenerate = () => {
    setErrorMsg(null);
    const localizedTopic = localizeProjectTopic(project.topic, project.language);
    const topicTitle =
      localizedTopic?.title || project.topic?.title || project.name || 'Hidden Everyday Engineering';
    const angle = localizedTopic?.angle || project.topic?.angle || '';
    const draft = generateLocalScriptDraft({
      topicId: localizedTopic?.id,
      topic: topicTitle,
      angle,
      hookIdea: localizedTopic?.hookIdea,
      language: project.language,
      tone: project.tone,
      targetSeconds: localizedTopic?.targetSeconds || project.topic?.targetSeconds || 60,
      customCta: project.ctaText || DEFAULT_CTA_BY_LANGUAGE[project.language],
    });

    const parsed = parseScriptIntoSegments(draft.script);
    lastGeneratedScriptRef.current = draft.script;
    onUpdateScriptState({
      ...(localizedTopic
        ? {
            topic: {
              ...localizedTopic,
              title: draft.localizedTopic,
              angle: draft.localizedAngle || localizedTopic.angle,
            },
            name: draft.localizedTopic.slice(0, 56),
          }
        : {}),
      script: draft.script,
      ctaText: draft.cta,
      segments: parsed,
      publish: draft.publish,
      scriptApproved: false,
      scriptApprovedAt: null,
    });
    setStatusMsg(`Generated local ${project.language} draft with ${parsed.length} segments. Review and approve when ready.`);
  };

  const handleGeminiGenerate = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setAiLoading(true);
    try {
      const topicTitle = project.topic?.title || project.name;
      const res = await fetch('/api/ai/script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topicTitle,
          angle: project.topic?.angle || '',
          language: project.language,
          tone: project.tone,
          targetSeconds: project.topic?.targetSeconds || 45,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Optional Gemini script generation failed.');
      }

      const taggedScript = (data.segments || [])
        .map((s: { label: string; text: string }) => `[${s.label}]\n${s.text}`)
        .join('\n\n');

      const parsed = parseScriptIntoSegments(taggedScript);
      // Preserve AI visual cues
      const withCues = parsed.map((seg, i) => ({
        ...seg,
        visualCue: data.segments?.[i]?.visualCue || seg.visualCue,
      }));

      lastGeneratedScriptRef.current = taggedScript;
      const updatedTopicTitle = data.localizedTopic?.trim() || project.topic?.title || project.name;
      const updatedTopicAngle = data.localizedAngle?.trim() || project.topic?.angle || '';

      onUpdateScriptState({
        ...(project.topic
          ? {
              topic: {
                ...project.topic,
                title: updatedTopicTitle,
                angle: updatedTopicAngle,
              },
              name: updatedTopicTitle.slice(0, 56),
            }
          : {}),
        script: taggedScript,
        ctaText: data.cta || project.ctaText,
        segments: withCues,
        publish: data.publish || project.publish,
        scriptApproved: false,
        scriptApprovedAt: null,
      });
      setStatusMsg(`Drafted ${project.language} script and localized topic with Gemini. Review carefully before approving.`);
    } catch (err: unknown) {
      const e = err as { message?: string };
      setErrorMsg(e.message || 'Could not reach optional Gemini script endpoint. Use Generate Local Draft instead.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleInsertCta = () => {
    const cta = project.ctaText.trim() || DEFAULT_CTA_BY_LANGUAGE[project.language];
    if (!project.script.trim()) {
      onUpdateScriptState({
        script: `[CTA]\n${cta}`,
        scriptApproved: false,
        scriptApprovedAt: null,
      });
      return;
    }
    const withoutOldCta = project.script.replace(/\n*\[CTA\][\s\S]*$/i, '').trim();
    onUpdateScriptState({
      script: `${withoutOldCta}\n\n[CTA]\n${cta}`,
      scriptApproved: false,
      scriptApprovedAt: null,
    });
  };

  const handleApproveClick = async () => {
    if (!project.script.trim()) return;
    setApproving(true);
    setErrorMsg(null);
    try {
      await onApproveScript(detectedSegments);
      setStatusMsg('Script approved and saved to project workspace (script.txt). You may now move to Audio Studio.');
    } catch (err: unknown) {
      const e = err as { message?: string };
      setErrorMsg(e.message || 'Failed to save approved script.');
    } finally {
      setApproving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            02. Script Studio
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Draft, edit, and manually approve your short-form script in English, Hindi, or Hinglish before generating voiceover.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {project.scriptApproved && (
            <button
              type="button"
              onClick={onContinueToAudio}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Proceed to Audio Studio
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Topic Context Strip (editable so topic title always matches your script language) */}
      <div className="bg-white border border-slate-200 rounded-lg px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-xs text-slate-500">
            Active Topic ({project.language})
            {project.topic?.category ? ` · ${project.topic.category}` : ''}
            {project.topic?.country ? ` · ${project.topic.country}` : ''}
          </div>
          {project.topic ? (
            <input
              type="text"
              aria-label="Active Topic Title"
              value={project.topic.title}
              onChange={(e) => {
                const nextTitle = e.target.value;
                onUpdateScriptState({
                  name: nextTitle.slice(0, 56) || project.name,
                  topic: { ...project.topic!, title: nextTitle },
                  publish: { ...project.publish, title: nextTitle },
                });
              }}
              className="w-full mt-1 text-sm font-semibold text-slate-900 bg-transparent border-b border-transparent hover:border-slate-200 focus:border-blue-600 focus:outline-none py-0.5"
            />
          ) : (
            <div className="text-sm font-semibold text-slate-900 truncate mt-0.5">
              No topic selected yet — write any script below or choose a topic
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onBackToTopic}
          className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Change Topic
        </button>
      </div>

      {/* Controls Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            {/* Language segmented control */}
            <div>
              <span className="block text-xs font-medium text-slate-600 mb-1.5">Language</span>
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(['English', 'Hindi', 'Hinglish'] as ScriptLanguage[]).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => handleLanguageChange(lang)}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      project.language === lang
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {lang}
                  </button>
                ))}
              </div>
            </div>

            {/* Target Length selector (Short 45-90s vs Video 2-10 min) */}
            <div>
              <label htmlFor="script-target-length" className="block text-xs font-medium text-slate-600 mb-1.5">
                Target Length
              </label>
              <select
                id="script-target-length"
                value={project.topic?.targetSeconds || 60}
                onChange={(e) => {
                  const nextSec = Number(e.target.value);
                  if (project.topic) {
                    onUpdateScriptState({
                      topic: { ...project.topic, targetSeconds: nextSec },
                      scriptApproved: false,
                      scriptApprovedAt: null,
                    });
                  }
                }}
                className="px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 cursor-pointer"
              >
                <optgroup label="Short (45–90s)">
                  {SHORT_DURATION_OPTIONS.map((sec) => (
                    <option key={sec} value={sec}>
                      Short · {formatTopicDuration(sec)}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Video (2–10 min)">
                  {VIDEO_DURATION_OPTIONS.map((sec) => (
                    <option key={sec} value={sec}>
                      Video · {formatTopicDuration(sec)}
                    </option>
                  ))}
                </optgroup>
                {project.topic?.targetSeconds &&
                  !([...SHORT_DURATION_OPTIONS, ...VIDEO_DURATION_OPTIONS] as number[]).includes(
                    project.topic.targetSeconds
                  ) && (
                    <option value={project.topic.targetSeconds}>
                      {getDurationBucket(project.topic.targetSeconds) === 'video' ? 'Video' : 'Short'} ·{' '}
                      {formatTopicDuration(project.topic.targetSeconds)}
                    </option>
                  )}
              </select>
            </div>

            {/* Tone selector */}
            <div>
              <label htmlFor="script-tone" className="block text-xs font-medium text-slate-600 mb-1.5">
                Narrative Style
              </label>
              <select
                id="script-tone"
                value={project.tone}
                onChange={(e) =>
                  onUpdateScriptState({
                    tone: e.target.value,
                    scriptApproved: false,
                    scriptApprovedAt: null,
                  })
                }
                className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                {TONE_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Generation Actions */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleLocalGenerate}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {project.script.trim() ? 'Regenerate Local Draft' : 'Generate Local Draft'}
            </button>

            <button
              type="button"
              onClick={handleGeminiGenerate}
              disabled={aiLoading}
              title={
                engineStatus?.geminiConfigured
                  ? 'Optional external AI draft via Gemini'
                  : 'Optional external API (requires GEMINI_API_KEY)'
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-600" />
              {aiLoading ? 'Drafting with Gemini...' : 'Optional: Draft with Gemini'}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {statusMsg && !errorMsg && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
            <FileText className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
            <span>{statusMsg}</span>
          </div>
        )}
      </div>

      {/* Main 2-column Editor + Detected Segments Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Script Editor */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="main-script-editor" className="text-sm font-semibold text-slate-900">
              Script Editor
            </label>
            <div className="flex items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
              <span>{words} words</span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  estSeconds > Math.max(95, (project.topic?.targetSeconds || 60) * 1.25)
                    ? 'text-amber-700 font-medium'
                    : ''
                }
              >
                ~{estSeconds >= 60 ? `${Math.floor(estSeconds / 60)}m ${estSeconds % 60}s` : `${estSeconds}s`} spoken
                {project.topic?.targetSeconds
                  ? ` (target ${formatTopicDuration(project.topic.targetSeconds)})`
                  : ''}
              </span>
              <span aria-hidden="true">·</span>
              <span>{detectedSegments.length} segments</span>
            </div>
          </div>

          <textarea
            id="main-script-editor"
            rows={15}
            value={project.script}
            onChange={(e) =>
              onUpdateScriptState({
                script: e.target.value,
                scriptApproved: false,
                scriptApprovedAt: null,
              })
            }
            placeholder={`Write or paste your script here, or click "Generate Local Draft" above.\n\nTip: Use [Hook], [Setup], [Development], [Turn], [Payoff], [Callback], [CTA] headings—or write plain paragraphs and Audio Studio will auto-segment them.`}
            className="w-full p-3.5 text-sm leading-relaxed text-slate-900 bg-slate-50/50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-y"
          />

          {/* Ending CTA Box */}
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="cta-input" className="text-xs font-semibold text-slate-800">
                Ending Call-to-Action (Like, Subscribe, Share, Comment)
              </label>
              <button
                type="button"
                onClick={handleInsertCta}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer whitespace-nowrap"
              >
                Insert / Update [CTA] in Script
              </button>
            </div>
            <textarea
              id="cta-input"
              rows={2}
              value={project.ctaText}
              onChange={(e) =>
                onUpdateScriptState({
                  ctaText: e.target.value,
                  scriptApproved: false,
                  scriptApprovedAt: null,
                })
              }
              className="w-full p-2.5 text-xs leading-relaxed text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          {/* Approval Gate Bar */}
          <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs">
              {project.scriptApproved ? (
                <div className="flex items-center gap-1.5 text-emerald-700 font-medium">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Script approved and saved to project ({project.scriptApprovedAt ? new Date(project.scriptApprovedAt).toLocaleTimeString() : 'saved'})
                  </span>
                </div>
              ) : (
                <span className="text-amber-700 font-medium">
                  Pending your approval — Audio Studio unlocks after approval.
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {project.scriptApproved && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateScriptState({ scriptApproved: false, scriptApprovedAt: null })
                  }
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reopen Draft
                </button>
              )}
              <button
                type="button"
                disabled={!project.script.trim() || approving}
                onClick={handleApproveClick}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                {approving
                  ? 'Saving...'
                  : project.scriptApproved
                    ? 'Script Approved'
                    : 'Approve & Save Final Script'}
              </button>
            </div>
          </div>
        </div>

        {/* Live Auto-Detected Narrative Structure */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Detected Script Segments
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Preview of how Audio Studio will split your script for per-segment voice generation and replacement.
            </p>
          </div>

          {detectedSegments.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg">
              Generate or type a script on the left to inspect segment boundaries.
            </div>
          ) : (
            <ol className="divide-y divide-slate-100">
              {detectedSegments.map((seg, idx) => (
                <li key={seg.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-semibold text-slate-900">
                      {String(idx + 1).padStart(2, '0')}. {seg.label}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      ~{Math.max(2, estimateReadingSeconds(seg.text))}s
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{seg.text}</p>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, Clock, Globe, Languages, Plus, RefreshCw, Search } from 'lucide-react';
import {
  formatTopicDuration,
  getDurationBucket,
  SHORT_DURATION_OPTIONS,
  TOPIC_CATALOG,
  TOPIC_CATEGORIES,
  TOPIC_COUNTRIES,
  VIDEO_DURATION_OPTIONS,
  type TimeFilterValue,
} from '../data/topics';
import {
  findCatalogTopic,
  getLocalizedTopicContent,
  TOPIC_LOCALIZATIONS,
} from '../data/topicLocalizations';
import type { ScriptLanguage, StudioProject, TopicItem } from '../types/studio';

interface TopicDiscoveryStageProps {
  project: StudioProject;
  onChangeLanguage: (language: ScriptLanguage) => void;
  onSelectTopic: (topic: {
    id?: string;
    title: string;
    angle: string;
    hookIdea?: string;
    category: string;
    country?: string;
    scope: 'Trending' | 'Niche' | 'Custom';
    targetSeconds: number;
  }) => void;
  onContinueToScript: () => void;
}

export const TopicDiscoveryStage: React.FC<TopicDiscoveryStageProps> = ({
  project,
  onChangeLanguage,
  onSelectTopic,
  onContinueToScript,
}) => {
  const [timeFilter, setTimeFilter] = useState<TimeFilterValue>('all');
  const [scopeFilter, setScopeFilter] = useState<'All' | 'Trending' | 'Niche'>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [countryFilter, setCountryFilter] = useState<string>('All Countries');
  const [searchQuery, setSearchQuery] = useState('');
  const [shuffleSeed, setShuffleSeed] = useState(0);

  // Custom topic form state
  const [customTitle, setCustomTitle] = useState('');
  const [customAngle, setCustomAngle] = useState('');
  const [customCategory, setCustomCategory] = useState<string>('Science & Space');
  const [customCountry, setCustomCountry] = useState<string>('Global');
  const [customSeconds, setCustomSeconds] = useState<number>(60);

  const customCategoryOptions = useMemo(
    () => ['General', ...TOPIC_CATEGORIES.filter((c) => c !== 'All')],
    []
  );
  const customCountryOptions = useMemo(
    () => TOPIC_COUNTRIES.filter((c) => c !== 'All Countries'),
    []
  );

  const selectedCatalogMatch = useMemo(
    () => findCatalogTopic(project.topic),
    [project.topic]
  );

  const baseFilteredTopics = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const queryTokens = q.split(/\s+/).filter(Boolean);

    return TOPIC_CATALOG.filter((item) => {
      if (timeFilter === 'short' && !(item.targetSeconds >= 45 && item.targetSeconds <= 90)) {
        return false;
      }
      if (timeFilter === 'video' && !(item.targetSeconds >= 120 && item.targetSeconds <= 600)) {
        return false;
      }
      if (scopeFilter !== 'All' && item.scope !== scopeFilter) return false;
      if (countryFilter !== 'All Countries' && item.country !== countryFilter) return false;
      if (queryTokens.length === 0) return true;

      const loc = TOPIC_LOCALIZATIONS[item.id];
      const localizedSearchText = loc
        ? `${loc.Hinglish.title} ${loc.Hinglish.angle} ${loc.Hinglish.hookIdea} ${loc.Hindi.title} ${loc.Hindi.angle} ${loc.Hindi.hookIdea}`
        : '';
      const haystack = `${item.title} ${item.angle} ${item.category} ${item.country} ${item.hookIdea} ${item.keywords.join(' ')} ${localizedSearchText}`.toLowerCase();
      const hayWords = haystack.split(/[^a-z0-9\u0900-\u097F]+/).filter(Boolean);

      return queryTokens.every((token) => {
        if (haystack.includes(token)) return true;
        if (token.length < 4) return false;
        const maxDist = token.length >= 7 ? 2 : 1;
        return hayWords.some(
          (w) => Math.abs(w.length - token.length) <= maxDist && editDistance(token, w) <= maxDist
        );
      });
    });
  }, [timeFilter, scopeFilter, countryFilter, searchQuery]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { All: baseFilteredTopics.length };
    for (const item of baseFilteredTopics) {
      counts[item.category] = (counts[item.category] || 0) + 1;
    }
    return counts;
  }, [baseFilteredTopics]);

  const filteredTopics = useMemo(() => {
    const list =
      categoryFilter === 'All'
        ? baseFilteredTopics
        : baseFilteredTopics.filter((item) => item.category === categoryFilter);

    if (shuffleSeed === 0) return list;

    // Deterministic rotation/shuffle when user clicks Refresh Suggestions
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = (i * 7 + shuffleSeed * 13) % (i + 1);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }, [baseFilteredTopics, categoryFilter, shuffleSeed]);

  const handleUseTopic = (item: TopicItem) => {
    const localized = getLocalizedTopicContent(item, project.language);
    onSelectTopic({
      id: item.id,
      title: localized.title,
      angle: localized.angle,
      hookIdea: localized.hookIdea,
      category: item.category,
      country: item.country,
      scope: item.scope,
      targetSeconds: item.targetSeconds,
    });
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim()) return;
    const defaultAngle =
      project.language === 'Hindi'
        ? 'एक स्पष्ट ओपनिंग हुक, चौंकाने वाले मोड़ और यादगार निष्कर्ष के साथ सटीक शॉर्ट-फ़ॉर्म कहानी।'
        : project.language === 'Hinglish'
          ? 'Ek punchy opening hook, surprising twist aur memorable takeaway ke saath crisp short-form story.'
          : 'A focused short-form breakdown with a clear opening hook, surprising turn, and memorable payoff.';
    onSelectTopic({
      title: customTitle.trim(),
      angle: customAngle.trim() || defaultAngle,
      category: customCategory.trim() || 'General',
      country: customCountry.trim() || 'Global',
      scope: 'Custom',
      targetSeconds: customSeconds,
    });
    setCustomTitle('');
    setCustomAngle('');
  };

  const customTitlePlaceholder =
    project.language === 'Hindi'
      ? 'जैसे: प्राचीन भारतीय बावड़ियाँ बिना बिजली के ठंडी कैसे रहती थीं'
      : project.language === 'Hinglish'
        ? 'e.g., Mechanical Keyboard Ek Saath Kai Keys Kaise Detect Karta Hai'
        : 'e.g., How Mechanical Keyboards Detect Simultaneous Keypresses';

  const customAnglePlaceholder =
    project.language === 'Hindi'
      ? 'जैसे: ख़ास बनावट और स्मार्ट तकनीक का असली कारण'
      : project.language === 'Hinglish'
        ? 'e.g., Chhote diodes 100-key matrix mein ghosting kaise rokte hain'
        : 'e.g., Tiny diodes stop ghosting in a 100-key matrix';

  return (
    <div className="space-y-8">
      {/* Stage header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            01. Topic Discovery
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">
            Browse trending and niche ideas in English, Hindi, or Hinglish—search any subject or enter your own story.
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap shrink-0">
          {/* Content Language selector */}
          <div className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 py-1">
            <Languages className="w-3.5 h-3.5 text-slate-400 ml-1 shrink-0" />
            {(['English', 'Hindi', 'Hinglish'] as ScriptLanguage[]).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => onChangeLanguage(lang)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  project.language === lang
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {lang}
              </button>
            ))}
          </div>
          {project.topic && (
            <button
              type="button"
              onClick={onContinueToScript}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Continue to Script Studio
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Selected Topic Summary */}
      {project.topic && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-emerald-700 font-medium mb-1">
              <Check className="w-3.5 h-3.5" />
              <span>Selected Topic</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-blue-700 font-medium">{project.language}</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-slate-500 font-normal">{project.topic.category}</span>
              {project.topic.country && (
                <>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="text-slate-500 font-normal">{project.topic.country}</span>
                </>
              )}
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-slate-500 font-normal font-mono tabular-nums">
                {getDurationBucket(project.topic.targetSeconds) === 'video' ? 'Video' : 'Short'} · ~{formatTopicDuration(project.topic.targetSeconds)}
              </span>
            </div>
            <h2 className="text-base font-semibold text-slate-900">
              {project.topic.title}
            </h2>
            <p className="text-sm text-slate-600 mt-1">{project.topic.angle}</p>
          </div>
          <button
            type="button"
            onClick={onContinueToScript}
            className="px-4 py-2 text-sm font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open in Script Studio
          </button>
        </div>
      )}

      {/* Custom Topic Entry */}
      <form
        onSubmit={handleCustomSubmit}
        className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Enter Your Own Topic</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Start directly with any subject, story, tutorial, or question in {project.language}.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-3">
            <label htmlFor="custom-topic-title" className="block text-xs font-medium text-slate-600 mb-1">
              Topic or Story Title ({project.language})
            </label>
            <input
              id="custom-topic-title"
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder={customTitlePlaceholder}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
          <div className="lg:col-span-3">
            <label htmlFor="custom-topic-angle" className="block text-xs font-medium text-slate-600 mb-1">
              Core Angle or Twist (Optional)
            </label>
            <input
              id="custom-topic-angle"
              type="text"
              value={customAngle}
              onChange={(e) => setCustomAngle(e.target.value)}
              placeholder={customAnglePlaceholder}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="custom-topic-cat" className="block text-xs font-medium text-slate-600 mb-1">
              Category
            </label>
            <select
              id="custom-topic-cat"
              value={customCategory}
              onChange={(e) => setCustomCategory(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 cursor-pointer"
            >
              {customCategoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="custom-topic-country" className="block text-xs font-medium text-slate-600 mb-1">
              Country
            </label>
            <select
              id="custom-topic-country"
              value={customCountry}
              onChange={(e) => setCustomCountry(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 cursor-pointer"
            >
              {customCountryOptions.map((country) => (
                <option key={country} value={country}>
                  {country}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="custom-topic-sec" className="block text-xs font-medium text-slate-600 mb-1">
              Length
            </label>
            <select
              id="custom-topic-sec"
              value={customSeconds}
              onChange={(e) => setCustomSeconds(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 cursor-pointer"
            >
              <optgroup label="Short (45–90s)">
                {SHORT_DURATION_OPTIONS.map((sec) => (
                  <option key={sec} value={sec}>
                    {formatTopicDuration(sec)}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Video (2–10 min)">
                {VIDEO_DURATION_OPTIONS.map((sec) => (
                  <option key={sec} value={sec}>
                    {formatTopicDuration(sec)}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={!customTitle.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Use Custom Topic
          </button>
        </div>
      </form>

      {/* Filter & Search Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3.5">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by keyword, subject, or story..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50/70 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {/* Time / Length filter select */}
            <div className="relative inline-flex items-center">
              <Clock className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
              <select
                aria-label="Filter topics by video length"
                value={timeFilter}
                onChange={(e) => setTimeFilter(e.target.value as TimeFilterValue)}
                className={`pl-8 pr-7 py-2 text-xs font-medium rounded-lg border focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 cursor-pointer ${
                  timeFilter !== 'all'
                    ? 'bg-blue-50 text-blue-800 border-blue-300'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                }`}
              >
                <option value="all">All Lengths</option>
                <option value="short">Short (45–90s)</option>
                <option value="video">Video (2–10 min)</option>
              </select>
            </div>

            {/* Country filter select */}
            <div className="relative inline-flex items-center">
              <Globe className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
              <select
                aria-label="Filter topics by country"
                value={countryFilter}
                onChange={(e) => setCountryFilter(e.target.value)}
                className={`pl-8 pr-7 py-2 text-xs font-medium rounded-lg border focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 cursor-pointer ${
                  countryFilter !== 'All Countries'
                    ? 'bg-blue-50 text-blue-800 border-blue-300'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                }`}
              >
                {TOPIC_COUNTRIES.map((country) => (
                  <option key={country} value={country}>
                    {country}
                  </option>
                ))}
              </select>
            </div>

            {/* Scope segmented filter */}
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['All', 'Trending', 'Niche'] as const).map((scope) => (
                <button
                  key={scope}
                  type="button"
                  onClick={() => setScopeFilter(scope)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    scopeFilter === scope
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {scope}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShuffleSeed((s) => s + 1)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>
        </div>

        {/* Category filter tabs (cleanly wrapped with live counts, no horizontal clipping) */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-slate-100">
          {TOPIC_CATEGORIES.map((cat) => {
            const count = categoryCounts[cat] || 0;
            const isActive = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : count === 0
                      ? 'bg-slate-50 text-slate-400 border border-slate-200/80 hover:text-slate-600'
                      : 'bg-white text-slate-700 border border-slate-200 hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                <span>{cat}</span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    isActive ? 'text-slate-300' : 'text-slate-400'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Topic Grid */}
      {filteredTopics.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
          <p className="text-sm font-medium text-slate-800">
            No built-in topics match the active filters{searchQuery ? ` for "${searchQuery}"` : ''}.
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Use the custom topic form above to start a script on this exact subject, or clear filters.
          </p>
          <div className="mt-4 flex items-center justify-center gap-3 flex-wrap">
            {searchQuery.trim() && (
              <button
                type="button"
                onClick={() =>
                  onSelectTopic({
                    title: searchQuery.trim(),
                    angle:
                      project.language === 'Hindi'
                        ? 'एक स्पष्ट ओपनिंग हुक, चौंकाने वाले मोड़ और यादगार निष्कर्ष के साथ सटीक शॉर्ट-फ़ॉर्म कहानी।'
                        : project.language === 'Hinglish'
                          ? 'Ek punchy opening hook, surprising twist aur memorable takeaway ke saath crisp short-form story.'
                          : 'A focused short-form breakdown with a clear opening hook, surprising turn, and memorable payoff.',
                    category: categoryFilter !== 'All' ? categoryFilter : customCategory,
                    country: countryFilter !== 'All Countries' ? countryFilter : customCountry,
                    scope: 'Custom',
                    targetSeconds: customSeconds,
                  })
                }
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                Use "{searchQuery.trim()}" as Custom Topic
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setTimeFilter('all');
                setScopeFilter('All');
                setCategoryFilter('All');
                setCountryFilter('All Countries');
              }}
              className="px-4 py-2 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredTopics.map((item) => {
            const localized = getLocalizedTopicContent(item, project.language);
            const bucket = getDurationBucket(item.targetSeconds);
            const isSelected =
              selectedCatalogMatch?.id === item.id ||
              project.topic?.id === item.id ||
              project.topic?.title === localized.title ||
              project.topic?.title === item.title;
            return (
              <article
                key={item.id}
                className={`bg-white border rounded-lg p-5 flex flex-col justify-between transition-colors ${
                  isSelected
                    ? 'border-blue-600 ring-1 ring-blue-600/20'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                    {localized.title}
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 mt-1.5">
                    <span>{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.country}</span>
                    <span aria-hidden="true">·</span>
                    <span className={bucket === 'video' ? 'text-blue-700 font-medium' : 'text-slate-600 font-medium'}>
                      {bucket === 'video' ? 'Video' : 'Short'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      ~{formatTopicDuration(item.targetSeconds)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-3 leading-relaxed">
                    {localized.angle}
                  </p>
                  <p className="text-xs text-slate-500 mt-2.5 pt-2.5 border-t border-slate-100 italic">
                    Hook: "{localized.hookIdea}"
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400 truncate">
                    {item.keywords.slice(0, 3).join(' · ')}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleUseTopic(item)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-slate-900 text-white hover:bg-slate-800'
                    }`}
                  >
                    {isSelected ? 'Selected' : 'Select Topic'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const prev = Array.from({ length: n + 1 }, (_, j) => j);
  const curr = new Array<number>(n + 1).fill(0);
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }
  return prev[n];
}

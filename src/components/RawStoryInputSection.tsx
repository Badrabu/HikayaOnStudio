import { useState } from 'react';
import { AlertCircle, ArrowRight, Loader2 } from 'lucide-react';
import { PARABLE_PRESETS } from '../data/presets';
import {
  STORY_PACING_OPTIONS,
  type ParableStoryboard,
  type StoryPacingMode,
} from '../types/storyboard';
import {
  detectConflictingStyleKeywords,
  detectPastedOutlineSceneCount,
} from '../utils/editorial';

interface RawStoryInputSectionProps {
  onGenerated: (storyboard: ParableStoryboard) => void;
}

export function RawStoryInputSection({ onGenerated }: RawStoryInputSectionProps) {
  const [rawStory, setRawStory] = useState('');
  const [sourceHint, setSourceHint] = useState('');
  const [pacingMode, setPacingMode] = useState<StoryPacingMode>('auto');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedPacing =
    STORY_PACING_OPTIONS.find((opt) => opt.id === pacingMode) || STORY_PACING_OPTIONS[0];

  const rawWordCount = rawStory.trim() ? rawStory.trim().split(/\s+/).length : 0;
  const pastedOutlineCount = detectPastedOutlineSceneCount(rawStory);
  const conflictingTerms = detectConflictingStyleKeywords(rawStory);
  const willExpandOutline =
    pastedOutlineCount > 0 &&
    pacingMode !== 'auto' &&
    pastedOutlineCount < selectedPacing.minScenes;

  const handleLoadStarter = (presetId: string) => {
    const found = PARABLE_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setRawStory(found.prompt);
    setSourceHint(found.source);
    if (found.recommendedPacing === 'epic' && pacingMode === 'auto') {
      // Keep auto-detect active so it naturally expands to 24-32 scenes, or let user switch explicitly
      setPacingMode('auto');
    }
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rawStory.trim().length < 8) {
      setError('Paste a raw Islamic story, Quranic parable, or Hadith (at least 8 characters).');
      return;
    }

    setIsGenerating(true);
    setError(null);

    try {
      const response = await fetch('/api/storyboard/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawStory: rawStory.trim(),
          sourceHint: sourceHint.trim() || undefined,
          pacingMode,
        }),
      });

      const payload = (await response.json()) as {
        storyboard?: ParableStoryboard;
        error?: string;
      };

      if (!response.ok || !payload.storyboard) {
        throw new Error(payload.error || 'Failed to generate dynamic storyboard.');
      }

      onGenerated(payload.storyboard);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to complete storyboard generation.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const ctaLabel =
    pacingMode === 'auto'
      ? 'Generate Dynamic Storyboard'
      : `Generate ${selectedPacing.sceneRangeLabel} Storyboard`;

  return (
    <section
      aria-labelledby="raw-story-heading"
      className="rounded-2xl border border-white/[0.08] bg-[#121520] p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <div className="text-xs text-[#E8B24B]">
            Gemini Structured Output · Dynamic 12–32 Scenes · YouTube Chapters · Levantine 2D Style Lock
          </div>
          <h2
            id="raw-story-heading"
            className="mt-1 font-display text-2xl font-semibold text-[#F3EFE6] sm:text-3xl"
          >
            Paste Raw Story / Hadith
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-[#9B9CA8]">
          <span>Load starter:</span>
          {PARABLE_PRESETS.slice(0, 4).map((preset) => (
            <button
              key={preset.id}
              type="button"
              disabled={isGenerating}
              onClick={() => handleLoadStarter(preset.id)}
              className="rounded-md border border-white/[0.1] bg-[#0B0D14] px-2.5 py-1 text-xs text-[#D5D0C5] transition-colors hover:border-[#D99B26]/60 hover:text-[#F3EFE6] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {preset.title_en}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-stretch">
          {/* Left: Raw Story / Hadith Input */}
          <div className="flex flex-col lg:col-span-8">
            <label htmlFor="raw-story-textarea" className="sr-only">
              Paste Raw Story / Hadith
            </label>
            <textarea
              id="raw-story-textarea"
              rows={5}
              value={rawStory}
              disabled={isGenerating}
              onChange={(e) => setRawStory(e.target.value)}
              placeholder="Paste any raw Quranic parable, authentic Hadith text, or multi-act Islamic narrative like The People of the Cave. Hikayah Studio dynamically breaks it into 12–32 scenes grouped into YouTube Chapters, with 18–24 word English narration, vocalized Fusha Arabic, visual prompts, and motion directions..."
              className="h-full min-h-[138px] w-full flex-1 rounded-xl border border-white/[0.1] bg-[#0B0D14] px-4 py-3 text-sm leading-relaxed text-[#F3EFE6] placeholder:text-[#6E707D] focus:border-[#D99B26] focus:outline-none disabled:opacity-60"
            />
          </div>

          {/* Right: Story Length / Pacing Selector & Source beside the Raw Story Input */}
          <div className="flex flex-col justify-between gap-3.5 rounded-xl border border-white/[0.08] bg-[#0E111B] p-4 lg:col-span-4">
            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="story-pacing-select"
                    className="text-xs font-medium text-[#F3EFE6]"
                  >
                    Story Length / Pacing
                  </label>
                  {rawWordCount > 0 && (
                    <span className="font-mono text-[11px] text-[#9B9CA8] tabular-nums">
                      {rawWordCount} words
                    </span>
                  )}
                </div>
                <select
                  id="story-pacing-select"
                  value={pacingMode}
                  disabled={isGenerating}
                  onChange={(e) => setPacingMode(e.target.value as StoryPacingMode)}
                  className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-[#0B0D14] px-3 py-2 text-xs font-medium text-[#F3EFE6] focus:border-[#D99B26] focus:outline-none disabled:opacity-60"
                >
                  {STORY_PACING_OPTIONS.map((option) => (
                    <option key={option.id} value={option.id} className="bg-[#121520]">
                      {option.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#9B9CA8]">
                  {willExpandOutline
                    ? `Detected ~${pastedOutlineCount} outline beats · Will expand major moments to ${selectedPacing.sceneRangeLabel}.`
                    : pacingMode === 'auto'
                      ? 'Automatically scales between 12 and 32 scenes with multi-act YouTube Chapters.'
                      : `Targets ${selectedPacing.sceneRangeLabel} (${selectedPacing.runtimeEstimate}) grouped into clean act chapters.`}
                </p>
                {conflictingTerms.length > 0 && (
                  <p className="mt-1 text-[11.5px] leading-relaxed text-[#E8B24B]">
                    Auto-scrubbing conflicting style tags ({conflictingTerms.slice(0, 3).join(', ')}) into Series 2D Art Style.
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="raw-story-source"
                  className="block text-xs font-medium text-[#9B9CA8]"
                >
                  Source Citation (Optional)
                </label>
                <input
                  id="raw-story-source"
                  type="text"
                  value={sourceHint}
                  disabled={isGenerating}
                  onChange={(e) => setSourceHint(e.target.value)}
                  placeholder="e.g., Surah Al-Kahf (18:9–26)"
                  className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#0B0D14] px-3 py-2 text-xs text-[#F3EFE6] placeholder:text-[#6E707D] focus:border-[#D99B26] focus:outline-none disabled:opacity-60"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isGenerating}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#D99B26] px-4 py-2.5 text-xs font-semibold text-[#0B0D14] transition-colors hover:bg-[#E8B24B] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8B24B]"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  Directing {selectedPacing.sceneRangeLabel}...
                </>
              ) : (
                <>
                  {ctaLabel}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-400/30 bg-red-950/35 px-4 py-3 text-xs leading-relaxed text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </form>
    </section>
  );
}

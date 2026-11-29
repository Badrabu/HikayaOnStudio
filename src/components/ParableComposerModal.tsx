import { useState } from 'react';
import { X, Loader2, ArrowRight, AlertCircle } from 'lucide-react';
import { PARABLE_PRESETS } from '../data/presets';
import {
  STORY_PACING_OPTIONS,
  type ParableStoryboard,
  type StoryPacingMode,
} from '../types/storyboard';

interface ParableComposerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onGenerated: (storyboard: ParableStoryboard) => void;
}

const EDITORIAL_RHYTHM_OPTIONS = [
  'Balanced documentary cadence with strong visual contrast',
  'Contemplative slow cinema emphasizing natural light and stillness',
  'High-retention narrative arc with sharp act transitions',
];

export function ParableComposerModal({
  isOpen,
  onClose,
  onGenerated,
}: ParableComposerModalProps) {
  const [parablePrompt, setParablePrompt] = useState('');
  const [sourceHint, setSourceHint] = useState('');
  const [pacingMode, setPacingMode] = useState<StoryPacingMode>('auto');
  const [pacingFocus, setPacingFocus] = useState(EDITORIAL_RHYTHM_OPTIONS[0]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const selectedPacing =
    STORY_PACING_OPTIONS.find((opt) => opt.id === pacingMode) || STORY_PACING_OPTIONS[0];

  const handleSelectPreset = (presetId: string) => {
    const found = PARABLE_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setParablePrompt(found.prompt);
    setSourceHint(found.source);
    if (found.recommendedPacing) {
      setPacingMode(found.recommendedPacing);
    }
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parablePrompt.trim() || parablePrompt.trim().length < 8) {
      setError('Please describe an authentic Quranic or Prophetic parable to adapt.');
      return;
    }

    setIsGenerating(true);
    setError(null);

    try {
      const response = await fetch('/api/storyboard/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawStory: parablePrompt.trim(),
          sourceHint: sourceHint.trim() || undefined,
          pacingFocus,
          pacingMode,
        }),
      });

      const payload = (await response.json()) as {
        storyboard?: ParableStoryboard;
        error?: string;
      };

      if (!response.ok || !payload.storyboard) {
        throw new Error(payload.error || 'Failed to generate storyboard.');
      }

      onGenerated(payload.storyboard);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to complete storyboard generation.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="composer-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#06070B]/85 p-4 backdrop-blur-sm overflow-y-auto"
    >
      <div className="my-8 w-full max-w-3xl overflow-hidden rounded-2xl border border-white/[0.1] bg-[#121520] shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] px-6 py-5">
          <div>
            <h2
              id="composer-title"
              className="font-display text-2xl font-semibold text-[#F3EFE6]"
            >
              Paste Raw Story / Hadith
            </h2>
            <p className="mt-1 text-xs text-[#9B9CA8]">
              Dynamically scales from 12 to 32 bilingual scenes grouped into YouTube Chapters, with Levantine 2D visual prompts, motion prompts, and a YouTube Short cut.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isGenerating}
            aria-label="Close composer"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#9B9CA8] transition-colors hover:bg-white/[0.06] hover:text-[#F3EFE6] cursor-pointer disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6 p-6">
          <div>
            <div className="text-xs font-medium text-[#D5D0C5]">
              Curated Parable Starters
            </div>
            <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {PARABLE_PRESETS.map((preset) => {
                const isSelected = sourceHint === preset.source && parablePrompt === preset.prompt;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={isGenerating}
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`rounded-xl border p-3.5 text-left transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D99B26] ${
                      isSelected
                        ? 'border-[#D99B26]/70 bg-[#D99B26]/[0.08]'
                        : 'border-white/[0.08] bg-[#0E1019] hover:border-white/[0.18]'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold text-[#F3EFE6] truncate">
                        {preset.title_en}
                      </span>
                      <span
                        dir="rtl"
                        lang="ar"
                        className="font-arabic text-sm text-[#E8B24B] shrink-0"
                      >
                        {preset.title_ar}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-[#9B9CA8]">
                      {preset.category} · {preset.source}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="parable-prompt-input"
              className="block text-xs font-medium text-[#D5D0C5]"
            >
              Paste Raw Story / Hadith
            </label>
            <textarea
              id="parable-prompt-input"
              rows={5}
              value={parablePrompt}
              disabled={isGenerating}
              onChange={(e) => setParablePrompt(e.target.value)}
              placeholder="Paste any raw Islamic story, Quranic parable, or multi-act narrative like The People of the Cave..."
              className="mt-2 w-full rounded-xl border border-white/[0.1] bg-[#0B0D14] px-4 py-3 text-sm leading-relaxed text-[#F3EFE6] placeholder:text-[#6E707D] focus:border-[#D99B26] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="modal-pacing-mode"
                className="block text-xs font-medium text-[#D5D0C5]"
              >
                Story Length / Pacing
              </label>
              <select
                id="modal-pacing-mode"
                value={pacingMode}
                disabled={isGenerating}
                onChange={(e) => setPacingMode(e.target.value as StoryPacingMode)}
                className="mt-2 w-full rounded-lg border border-white/[0.1] bg-[#0B0D14] px-3 py-2.5 text-xs text-[#F3EFE6] focus:border-[#D99B26] focus:outline-none"
              >
                {STORY_PACING_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id} className="bg-[#121520]">
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="source-hint-input"
                className="block text-xs font-medium text-[#D5D0C5]"
              >
                Source Citation (Optional)
              </label>
              <input
                id="source-hint-input"
                type="text"
                value={sourceHint}
                disabled={isGenerating}
                onChange={(e) => setSourceHint(e.target.value)}
                placeholder="e.g., Surah Al-Kahf (18:9–26)"
                className="mt-2 w-full rounded-lg border border-white/[0.1] bg-[#0B0D14] px-3 py-2.5 text-xs text-[#F3EFE6] placeholder:text-[#6E707D] focus:border-[#D99B26] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="pacing-select"
                className="block text-xs font-medium text-[#D5D0C5]"
              >
                Editorial Rhythm
              </label>
              <select
                id="pacing-select"
                value={pacingFocus}
                disabled={isGenerating}
                onChange={(e) => setPacingFocus(e.target.value)}
                className="mt-2 w-full rounded-lg border border-white/[0.1] bg-[#0B0D14] px-3 py-2.5 text-xs text-[#F3EFE6] focus:border-[#D99B26] focus:outline-none"
              >
                {EDITORIAL_RHYTHM_OPTIONS.map((opt) => (
                  <option key={opt} value={opt} className="bg-[#121520]">
                    {opt}
                  </option>
                ))}
              </select>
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

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.08] pt-5">
            <p className="text-xs text-[#9B9CA8]">
              Strict Visual Reverence, Levantine Style Lock & YouTube Chapters applied.
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={isGenerating}
                className="rounded-lg border border-white/[0.12] px-4 py-2 text-xs font-medium text-[#D5D0C5] transition-colors hover:bg-white/[0.05] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isGenerating}
                className="inline-flex items-center gap-2 rounded-lg bg-[#D99B26] px-5 py-2 text-xs font-semibold text-[#0B0D14] transition-colors hover:bg-[#E8B24B] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Directing {selectedPacing.sceneRangeLabel}...
                  </>
                ) : (
                  <>
                    Generate {pacingMode === 'auto' ? 'Dynamic' : selectedPacing.sceneRangeLabel} Storyboard
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

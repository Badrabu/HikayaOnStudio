import { Play, PenLine } from 'lucide-react';
import { HERO_ARTWORK_URL } from '../data/presets';
import { type ParableStoryboard } from '../types/storyboard';
import { auditStoryboard, formatTimecode } from '../utils/editorial';

interface HeroSectionProps {
  storyboard: ParableStoryboard;
  onLaunchScreening: () => void;
  onOpenComposer: () => void;
  onJumpToShorts: () => void;
}

export function HeroSection({
  storyboard,
  onLaunchScreening,
  onOpenComposer,
  onJumpToShorts,
}: HeroSectionProps) {
  const audit = auditStoryboard(storyboard);
  const heroImage =
    storyboard.scenes.find((s) => s.artwork_url)?.artwork_url || HERO_ARTWORK_URL;
  const { start_scene, end_scene } = storyboard.shorts_scene_range;

  return (
    <section className="mx-auto max-w-[1360px] px-6 pt-10 pb-8">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-stretch">
        <div className="flex flex-col justify-between lg:col-span-5">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs tracking-wide text-[#9B9CA8]">
              <span className="text-[#E8B24B] font-medium">
                {storyboard.source_reference}
              </span>
              <span aria-hidden="true">·</span>
              <span>{storyboard.scenes.length}-Scene Bilingual Documentary</span>
            </div>

            <h1 className="mt-4 font-display text-4xl font-semibold leading-[1.08] tracking-tight text-[#F3EFE6] sm:text-5xl">
              {storyboard.title_en}
            </h1>

            <p
              dir="rtl"
              lang="ar"
              className="mt-3 font-arabic text-2xl text-[#E8B24B]/95 text-right"
            >
              {storyboard.title_ar}
            </p>

            <p className="mt-5 max-w-prose text-[15px] leading-relaxed text-[#B9B9C4]">
              {storyboard.hook_strategy}
            </p>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onLaunchScreening}
              className="inline-flex items-center gap-2 rounded-lg bg-[#D99B26] px-5 py-2.5 text-sm font-semibold text-[#0B0D14] transition-colors duration-150 hover:bg-[#E8B24B] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8B24B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0D14]"
            >
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
              Watch Screening
            </button>

            <button
              type="button"
              onClick={onOpenComposer}
              className="inline-flex items-center gap-2 rounded-lg border border-white/[0.14] bg-transparent px-5 py-2.5 text-sm font-medium text-[#F3EFE6] transition-colors duration-150 hover:border-white/30 hover:bg-white/[0.04] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D99B26]"
            >
              <PenLine className="h-4 w-4" aria-hidden="true" />
              Adapt Another Parable
            </button>
          </div>
        </div>

        <div className="lg:col-span-7">
          <button
            type="button"
            onClick={onLaunchScreening}
            aria-label={`Open screening room for ${storyboard.title_en}`}
            className="group relative block h-full min-h-[300px] w-full overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121520] text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D99B26]"
          >
            <img
              src={heroImage}
              alt={`Painterly 2D storybook frame for ${storyboard.title_en}`}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02] lg:h-full"
            />
            <div
              className="absolute inset-0 bg-gradient-to-t from-[#0B0D14]/90 via-[#0B0D14]/25 to-transparent"
              aria-hidden="true"
            />
            <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-6">
              <div>
                <div className="flex items-center gap-2 text-xs text-[#D5D0C5]">
                  <span>Scene 01</span>
                  <span aria-hidden="true">·</span>
                  <span>Pattern-Interrupt Hook</span>
                  <span aria-hidden="true">·</span>
                  <span>16:9 Wide-Angle</span>
                </div>
                <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-[#F3EFE6]">
                  “{storyboard.scenes[0]?.narration_en}”
                </p>
              </div>
              <span className="hidden sm:inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/25 bg-[#0B0D14]/65 text-[#F3EFE6] transition-colors group-hover:border-[#E8B24B] group-hover:text-[#E8B24B]">
                <Play className="h-4 w-4 translate-x-0.5 fill-current" aria-hidden="true" />
              </span>
            </div>
          </button>
        </div>
      </div>

      {/* Full-width 4-column editorial strip below the hero split */}
      <div className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.08] lg:grid-cols-4">
        <div className="bg-[#11141E] px-5 py-4">
          <div className="text-xs text-[#9B9CA8]">Total Runtime</div>
          <div className="mt-1 flex items-baseline gap-2 font-mono text-lg font-medium text-[#F3EFE6] tabular-nums">
            <span>{formatTimecode(audit.totalDurationSec)}</span>
            <span className="font-sans text-xs font-normal text-[#9B9CA8]">
              · {storyboard.scenes.length} Scenes · {audit.chapterCount} Chapters
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onJumpToShorts}
          className="bg-[#11141E] px-5 py-4 text-left transition-colors hover:bg-[#171B29] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#D99B26]"
        >
          <div className="text-xs text-[#9B9CA8]">YouTube Shorts Cut</div>
          <div className="mt-1 flex items-baseline gap-2 font-mono text-lg font-medium text-[#E8B24B] tabular-nums">
            <span>
              S{String(start_scene).padStart(2, '0')}–S{String(end_scene).padStart(2, '0')}
            </span>
            <span className="font-sans text-xs font-normal text-[#9B9CA8]">
              · {audit.shortsDurationSec}s Loop
            </span>
          </div>
        </button>

        <div className="bg-[#11141E] px-5 py-4">
          <div className="text-xs text-[#9B9CA8]">Visual Style Lock</div>
          <div className="mt-1 flex items-baseline gap-2 font-mono text-lg font-medium text-[#F3EFE6] tabular-nums">
            <span>
              {audit.styleLockCount}/{storyboard.scenes.length}
            </span>
            <span className="font-sans text-xs font-normal text-[#9B9CA8]">
              · {audit.reverencePassCount === storyboard.scenes.length ? 'Reverence Verified' : 'Check Needed'}
            </span>
          </div>
        </div>

        <div className="bg-[#11141E] px-5 py-4">
          <div className="text-xs text-[#9B9CA8]">Voiceover Pacing</div>
          <div className="mt-1 flex items-baseline gap-2 font-mono text-lg font-medium text-[#F3EFE6] tabular-nums">
            <span>
              {audit.wordCountPassCount}/{storyboard.scenes.length}
            </span>
            <span className="font-sans text-xs font-normal text-[#9B9CA8]">
              · 18–24 Words Target
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

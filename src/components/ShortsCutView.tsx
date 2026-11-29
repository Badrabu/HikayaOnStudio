import { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Repeat,
  Square,
  Volume2,
} from 'lucide-react';
import { HERO_ARTWORK_URL } from '../data/presets';
import { type ParableStoryboard, type StoryboardScene } from '../types/storyboard';
import { countEnglishWords, triggerFileDownload } from '../utils/editorial';

interface ShortsCutViewProps {
  storyboard: ParableStoryboard;
  playingAudioKey: string | null;
  loadingAudioKey: string | null;
  onPlayAudio: (scene: StoryboardScene) => void;
  onUpdateShortsRange: (startScene: number, endScene: number) => void;
}

export function ShortsCutView({
  storyboard,
  playingAudioKey,
  loadingAudioKey,
  onPlayAudio,
  onUpdateShortsRange,
}: ShortsCutViewProps) {
  const { start_scene, end_scene, rationale, loop_bridge_en, loop_bridge_ar } =
    storyboard.shorts_scene_range;

  const shortScenes = storyboard.scenes.filter(
    (s) => s.scene_number >= start_scene && s.scene_number <= end_scene
  );

  const [previewIdx, setPreviewIdx] = useState(0);
  const [captionMode, setCaptionMode] = useState<'both' | 'en' | 'ar'>('both');

  const safeIdx = Math.min(previewIdx, Math.max(0, shortScenes.length - 1));
  const activeScene = shortScenes[safeIdx] || storyboard.scenes[0];
  const totalShortSeconds = shortScenes.reduce((sum, s) => sum + s.duration_sec, 0);

  const activeArtwork =
    activeScene?.artwork_url ||
    shortScenes.find((s) => s.artwork_url)?.artwork_url ||
    HERO_ARTWORK_URL;

  const handleStartChange = (newStart: number) => {
    const maxStart = Math.max(1, storyboard.scenes.length - 2);
    const clampedStart = Math.max(1, Math.min(maxStart, newStart));
    const currentSpan = Math.max(2, Math.min(3, end_scene - start_scene));
    const nextEnd = Math.min(storyboard.scenes.length, clampedStart + currentSpan);
    setPreviewIdx(0);
    onUpdateShortsRange(clampedStart, nextEnd);
  };

  const handleLengthChange = (sceneCount: 3 | 4) => {
    const desiredEnd = start_scene + sceneCount - 1;
    if (desiredEnd <= storyboard.scenes.length) {
      onUpdateShortsRange(start_scene, desiredEnd);
    } else {
      const shiftedStart = Math.max(1, storyboard.scenes.length - sceneCount + 1);
      onUpdateShortsRange(shiftedStart, storyboard.scenes.length);
    }
    setPreviewIdx(0);
  };

  const handleExportShortsScript = () => {
    const content = [
      `# YouTube Short Cut — ${storyboard.title_en} (${storyboard.title_ar})`,
      `Source: ${storyboard.source_reference}`,
      `Scenes: ${start_scene}–${end_scene} (${totalShortSeconds}s)`,
      ``,
      `## Seamless Loop Bridge`,
      `EN: ${loop_bridge_en}`,
      `AR: ${loop_bridge_ar}`,
      ``,
      ...shortScenes.map(
        (s) =>
          `### Scene ${String(s.scene_number).padStart(2, '0')} — ${s.title_en} (${s.duration_sec}s)\nEN: ${s.narration_en}\nAR: ${s.narration_ar}\nImage Prompt: ${s.image_prompt}\nMotion Prompt: ${s.motion_prompt}\n`
      ),
    ].join('\n');
    triggerFileDownload(
      `shorts-cut-s${start_scene}-s${end_scene}.md`,
      content,
      'text/markdown;charset=utf-8'
    );
  };

  const arKey = `${activeScene.scene_number}-ar`;

  return (
    <section className="mx-auto max-w-[1360px] px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-6 border-b border-white/[0.08] pb-6">
        <div>
          <div className="text-xs text-[#E8B24B]">
            Self-Contained 45-Second Vertical Cut · Seamless Loop Architecture
          </div>
          <h1 className="mt-2 font-display text-4xl font-semibold text-[#F3EFE6]">
            YouTube Shorts Cut
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#9B9CA8]">
            {rationale}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportShortsScript}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] px-3.5 py-2 text-xs font-medium text-[#F3EFE6] hover:bg-white/[0.05] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Shorts Script (.md)
          </button>
        </div>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-12">
        {/* Left: 9:16 Vertical Frame Simulator */}
        <div className="flex flex-col items-center lg:col-span-5">
          <div className="w-full max-w-[360px]">
            <div className="mb-3 flex items-center justify-between text-xs text-[#9B9CA8] tabular-nums">
              <span>
                Clip {safeIdx + 1} of {shortScenes.length} · Scene{' '}
                {String(activeScene.scene_number).padStart(2, '0')}
              </span>
              <span>{totalShortSeconds}s total</span>
            </div>

            <div className="relative aspect-[9/16] w-full overflow-hidden rounded-2xl border border-white/[0.12] bg-[#0B0D14]">
              <img
                src={activeArtwork}
                alt={`Vertical Short preview for Scene ${activeScene.scene_number}`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div
                className="absolute inset-0 bg-gradient-to-t from-[#06070B]/95 via-[#06070B]/30 to-[#06070B]/55"
                aria-hidden="true"
              />

              {/* Top progress bars */}
              <div className="absolute inset-x-4 top-4 flex gap-1.5">
                {shortScenes.map((s, idx) => (
                  <button
                    key={s.scene_number}
                    type="button"
                    aria-label={`Jump to Short clip ${idx + 1}`}
                    onClick={() => setPreviewIdx(idx)}
                    className={`h-1 flex-1 rounded-full transition-colors cursor-pointer ${
                      idx <= safeIdx ? 'bg-[#E8B24B]' : 'bg-white/25'
                    }`}
                  />
                ))}
              </div>

              <div className="absolute inset-x-5 top-9 flex items-center justify-between text-[11px] font-mono text-[#E6E2D8] tabular-nums">
                <span>
                  SCENE {String(activeScene.scene_number).padStart(2, '0')} · {activeScene.act}
                </span>
                <span>{activeScene.duration_sec}s</span>
              </div>

              {/* Captions overlay */}
              <div className="absolute inset-x-5 bottom-6 space-y-3">
                {(captionMode === 'both' || captionMode === 'ar') && (
                  <p
                    dir="rtl"
                    lang="ar"
                    className="font-arabic text-right text-lg leading-[1.9] text-[#F3EFE6] drop-shadow"
                  >
                    {activeScene.narration_ar}
                  </p>
                )}
                {(captionMode === 'both' || captionMode === 'en') && (
                  <p className="text-sm font-medium leading-relaxed text-[#F3EFE6] drop-shadow">
                    {activeScene.narration_en}
                  </p>
                )}
              </div>
            </div>

            {/* Simulator controls */}
            <div className="mt-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setPreviewIdx((i) => (i - 1 + shortScenes.length) % shortScenes.length)
                  }
                  aria-label="Previous clip"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.12] text-[#F3EFE6] hover:bg-white/[0.06] cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewIdx((i) => (i + 1) % shortScenes.length)}
                  aria-label="Next clip"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.12] text-[#F3EFE6] hover:bg-white/[0.06] cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <div className="flex items-center rounded-lg border border-white/[0.1] bg-[#121520] p-0.5 text-xs">
                {(['both', 'en', 'ar'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setCaptionMode(mode)}
                    className={`rounded-md px-2.5 py-1 font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      captionMode === mode
                        ? 'bg-[#D99B26] text-[#0B0D14]'
                        : 'text-[#9B9CA8] hover:text-[#F3EFE6]'
                    }`}
                  >
                    {mode === 'both' ? 'EN + AR' : mode.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={() => onPlayAudio(activeScene)}
                disabled={loadingAudioKey === arKey}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.12] py-2 text-xs font-medium text-[#F3EFE6] hover:bg-white/[0.05] whitespace-nowrap cursor-pointer"
              >
                {loadingAudioKey === arKey ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : playingAudioKey === arKey ? (
                  <Square className="h-3 w-3 fill-current text-[#E8B24B]" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
                Audition Arabic
              </button>
            </div>
          </div>
        </div>

        {/* Right: Range Selector, Loop Bridge & Clip Breakdown */}
        <div className="space-y-8 lg:col-span-7">
          {/* Range Configuration */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#121520] p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#F3EFE6]">
                  Clip Window Selection
                </h2>
                <p className="mt-1 text-xs text-[#9B9CA8]">
                  Adjust the 3–4 consecutive scenes used for your vertical cut.
                </p>
              </div>
              <div className="flex items-center rounded-lg border border-white/[0.1] bg-[#0B0D14] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => handleLengthChange(3)}
                  className={`rounded-md px-3 py-1.5 font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    shortScenes.length === 3
                      ? 'bg-[#D99B26] text-[#0B0D14]'
                      : 'text-[#9B9CA8] hover:text-[#F3EFE6]'
                  }`}
                >
                  3 Scenes
                </button>
                <button
                  type="button"
                  onClick={() => handleLengthChange(4)}
                  className={`rounded-md px-3 py-1.5 font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    shortScenes.length === 4
                      ? 'bg-[#D99B26] text-[#0B0D14]'
                      : 'text-[#9B9CA8] hover:text-[#F3EFE6]'
                  }`}
                >
                  4 Scenes
                </button>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-4 gap-2 sm:grid-cols-8">
              {storyboard.scenes.map((scene) => {
                const inRange =
                  scene.scene_number >= start_scene && scene.scene_number <= end_scene;
                return (
                  <button
                    key={scene.scene_number}
                    type="button"
                    onClick={() => handleStartChange(scene.scene_number)}
                    title={`Start Short at Scene ${scene.scene_number}: ${scene.title_en}`}
                    className={`flex h-9 items-center justify-center rounded-lg border font-mono text-xs tabular-nums transition-colors cursor-pointer ${
                      inRange
                        ? 'border-[#D99B26] bg-[#D99B26]/20 font-semibold text-[#E8B24B]'
                        : 'border-white/[0.08] bg-[#0B0D14] text-[#9B9CA8] hover:border-white/25 hover:text-[#F3EFE6]'
                    }`}
                  >
                    {String(scene.scene_number).padStart(2, '0')}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Seamless Loop Bridge */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#121520] p-6">
            <div className="flex items-center gap-2 text-xs font-medium text-[#E8B24B]">
              <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Seamless Loop Bridge (Scene {end_scene} → Scene {start_scene})</span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[#EAE5DB]">
              {loop_bridge_en}
            </p>
            <p
              dir="rtl"
              lang="ar"
              className="mt-3 border-t border-white/[0.07] pt-3 font-arabic text-right text-lg leading-[1.95] text-[#F3EFE6]"
            >
              {loop_bridge_ar}
            </p>
          </div>

          {/* Included Scenes List */}
          <div className="divide-y divide-white/[0.08] rounded-2xl border border-white/[0.08] bg-[#121520]">
            {shortScenes.map((scene, index) => {
              const isSelected = index === safeIdx;
              return (
                <button
                  key={scene.scene_number}
                  type="button"
                  onClick={() => setPreviewIdx(index)}
                  className={`block w-full p-5 text-left transition-colors cursor-pointer ${
                    isSelected ? 'bg-[#191E2F]' : 'hover:bg-white/[0.02]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9B9CA8] tabular-nums">
                    <span className="font-mono text-[#E8B24B]">
                      Scene {String(scene.scene_number).padStart(2, '0')} · {scene.act} ·{' '}
                      {scene.duration_sec}s · {countEnglishWords(scene.narration_en)} words
                    </span>
                    <span dir="rtl" lang="ar" className="font-arabic text-base text-[#D5D0C5]">
                      {scene.title_ar}
                    </span>
                  </div>
                  <div className="mt-1.5 text-sm font-semibold text-[#F3EFE6]">
                    {scene.title_en}
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#C9C6BE]">
                    {scene.narration_en}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

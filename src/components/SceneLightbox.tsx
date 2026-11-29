import { useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { type ParableStoryboard, type StoryboardScene } from '../types/storyboard';

interface SceneLightboxProps {
  storyboard: ParableStoryboard;
  sceneNumber: number | null;
  playingAudioKey: string | null;
  loadingAudioKey: string | null;
  onClose: () => void;
  onNavigate: (nextSceneNumber: number) => void;
  onPlayAudio: (scene: StoryboardScene) => void;
}

export function SceneLightbox({
  storyboard,
  sceneNumber,
  playingAudioKey,
  loadingAudioKey,
  onClose,
  onNavigate,
  onPlayAudio,
}: SceneLightboxProps) {
  useEffect(() => {
    if (sceneNumber === null) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') {
        const next = sceneNumber >= storyboard.scenes.length ? 1 : sceneNumber + 1;
        onNavigate(next);
      }
      if (e.key === 'ArrowLeft') {
        const prev = sceneNumber <= 1 ? storyboard.scenes.length : sceneNumber - 1;
        onNavigate(prev);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [sceneNumber, storyboard.scenes.length, onClose, onNavigate]);

  if (sceneNumber === null) return null;

  const scene =
    storyboard.scenes.find((s) => s.scene_number === sceneNumber) || storyboard.scenes[0];
  if (!scene) return null;

  const isShort =
    scene.scene_number >= storyboard.shorts_scene_range.start_scene &&
    scene.scene_number <= storyboard.shorts_scene_range.end_scene;

  const arKey = `${scene.scene_number}-ar`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Screening room: Scene ${scene.scene_number}`}
      className="fixed inset-0 z-50 flex flex-col bg-[#05060A]/96 backdrop-blur-md"
    >
      {/* Top screening bar */}
      <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] px-6 py-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#9B9CA8] tabular-nums">
          <span className="font-mono font-medium text-[#F3EFE6]">
            Scene {String(scene.scene_number).padStart(2, '0')} / {storyboard.scenes.length}
          </span>
          {scene.chapter_title && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#D5D0C5]">{scene.chapter_title}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>{scene.act}</span>
          <span aria-hidden="true">·</span>
          <span>{scene.duration_sec}s</span>
          {isShort && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#E8B24B]">YouTube Short Window</span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close screening room"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.14] text-[#F3EFE6] hover:bg-white/[0.08] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Main screening viewport */}
      <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-6">
        <div className="w-full max-w-5xl space-y-6">
          <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0D1019]">
            {scene.video_url ? (
              <video
                key={scene.video_url}
                src={scene.video_url}
                poster={scene.artwork_url}
                controls
                autoPlay
                loop
                playsInline
                className="h-full w-full object-cover"
              />
            ) : scene.artwork_url ? (
              <img
                src={scene.artwork_url}
                alt={`Scene ${scene.scene_number}: ${scene.title_en}`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              <div
                className="flex h-full w-full flex-col items-center justify-center p-10 text-center"
                style={{
                  background:
                    'radial-gradient(circle at 50% 35%, rgba(217,155,38,0.18), transparent 60%), linear-gradient(160deg, #161B2B 0%, #090B12 80%)',
                }}
              >
                <div className="font-mono text-xs text-[#E8B24B] tabular-nums">
                  STORYBOARD FRAME {String(scene.scene_number).padStart(2, '0')}
                </div>
                <h2 className="mt-2 font-display text-3xl font-semibold text-[#F3EFE6] sm:text-4xl">
                  {scene.title_en}
                </h2>
                <p
                  dir="rtl"
                  lang="ar"
                  className="mt-1 font-arabic text-2xl text-[#E8B24B]/90"
                >
                  {scene.title_ar}
                </p>
                <p className="mt-5 max-w-2xl text-sm leading-relaxed text-[#C9C6BE]">
                  {scene.camera_direction}
                </p>
              </div>
            )}

            {!scene.video_url && (
              <>
                <div
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#05060A]/92 via-transparent to-transparent"
                  aria-hidden="true"
                />

                <div className="pointer-events-none absolute inset-x-0 bottom-0 p-6 sm:p-8">
                  <p
                    dir="rtl"
                    lang="ar"
                    className="font-arabic text-right text-xl leading-[1.9] text-[#F3EFE6] sm:text-2xl"
                  >
                    {scene.narration_ar}
                  </p>
                  <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#E6E2D8] sm:text-base">
                    {scene.narration_en}
                  </p>
                </div>
              </>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 rounded-xl border border-white/[0.08] bg-[#11141E] p-5 text-xs text-[#9B9CA8] md:grid-cols-4">
            <div>
              <div className="font-medium text-[#E8B24B]">Cartoon Motion Prompt</div>
              <p className="mt-1 leading-relaxed text-[#D5D0C5]">{scene.motion_prompt}</p>
            </div>
            <div>
              <div className="font-medium text-[#F3EFE6]">Camera Direction</div>
              <p className="mt-1 leading-relaxed">{scene.camera_direction}</p>
            </div>
            <div>
              <div className="font-medium text-[#F3EFE6]">Sound Design</div>
              <p className="mt-1 leading-relaxed">{scene.sound_design}</p>
            </div>
            <div>
              <div className="font-medium text-[#F3EFE6]">Visual Reverence Note</div>
              <p className="mt-1 leading-relaxed">{scene.reverence_note}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom navigation & audio bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.08] px-6 py-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onPlayAudio(scene)}
            disabled={loadingAudioKey === arKey}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.14] px-3.5 py-2 text-xs font-medium text-[#F3EFE6] hover:bg-white/[0.06] whitespace-nowrap cursor-pointer"
          >
            {loadingAudioKey === arKey ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : playingAudioKey === arKey ? (
              <Square className="h-3 w-3 fill-current text-[#E8B24B]" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" />
            )}
            {playingAudioKey === arKey ? 'Stop AR' : 'Play Arabic Voiceover'}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onNavigate(scene.scene_number <= 1 ? storyboard.scenes.length : scene.scene_number - 1)
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.14] px-3.5 py-2 text-xs font-medium text-[#F3EFE6] hover:bg-white/[0.06] whitespace-nowrap cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Previous
          </button>
          <button
            type="button"
            onClick={() =>
              onNavigate(scene.scene_number >= storyboard.scenes.length ? 1 : scene.scene_number + 1)
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#D99B26] px-4 py-2 text-xs font-semibold text-[#0B0D14] hover:bg-[#E8B24B] whitespace-nowrap cursor-pointer"
          >
            Next Scene
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

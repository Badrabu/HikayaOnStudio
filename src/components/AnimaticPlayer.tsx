import { useEffect, useRef, useState } from 'react';
import { Lock, LockOpen, Pause, Play, SkipBack, SkipForward, Star } from 'lucide-react';
import {
  CAMERA_MOVE_LABELS,
  type ParableStoryboard,
  type StoryboardScene,
} from '../types/storyboard';
import { cutStats, formatRuntime, planCameras } from '../media/shotDirector';

interface AnimaticPlayerProps {
  storyboard: ParableStoryboard;
  audioUrlByScene: Record<number, string | undefined>;
  cutApproved: boolean;
  omniSelected: boolean;
  onApplyCameras: () => void;
  onToggleHero: (scene: StoryboardScene) => void;
  onToggleLock: (scene: StoryboardScene) => void;
  onApproveCut: () => void;
}

export function AnimaticPlayer({
  storyboard,
  audioUrlByScene,
  cutApproved,
  omniSelected,
  onApplyCameras,
  onToggleHero,
  onToggleLock,
  onApproveCut,
}: AnimaticPlayerProps) {
  const ordered = [...storyboard.scenes].sort((a, b) => a.scene_number - b.scene_number);
  const cameras = planCameras(ordered);
  const stats = cutStats(ordered);

  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const indexRef = useRef(0);
  const elapsedRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const orderedRef = useRef(ordered);
  orderedRef.current = ordered;
  const audioUrlRef = useRef(audioUrlByScene);
  audioUrlRef.current = audioUrlByScene;

  useEffect(() => {
    indexRef.current = 0;
    elapsedRef.current = 0;
    setIndex(0);
    setElapsed(0);
    setPlaying(false);
  }, [storyboard.id]);

  const safeIndex = Math.min(index, Math.max(0, ordered.length - 1));
  const scene = ordered[safeIndex];
  const camera = cameras[safeIndex] || 'push_in';

  const playAudio = (sceneNumber: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const url = audioUrlRef.current[sceneNumber];
    audio.pause();
    if (!url) {
      audio.removeAttribute('src');
      return;
    }
    audio.src = url;
    audio.currentTime = 0;
    void audio.play().catch(() => {
      // Autoplay can fail before a gesture. The play button is that gesture.
    });
  };

  const goTo = (nextIndex: number, autoplay: boolean) => {
    const clamped = Math.max(0, Math.min(ordered.length - 1, nextIndex));
    indexRef.current = clamped;
    elapsedRef.current = 0;
    setIndex(clamped);
    setElapsed(0);
    if (autoplay) playAudio(ordered[clamped].scene_number);
  };

  useEffect(() => {
    if (!playing || ordered.length === 0) return;
    let frame = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const frames = orderedRef.current;
      const current = frames[indexRef.current];
      if (!current) return;
      elapsedRef.current += dt;
      if (elapsedRef.current >= current.duration_sec) {
        if (indexRef.current >= frames.length - 1) {
          elapsedRef.current = current.duration_sec;
          setElapsed(current.duration_sec);
          setPlaying(false);
          audioRef.current?.pause();
          return;
        }
        const next = indexRef.current + 1;
        indexRef.current = next;
        elapsedRef.current = 0;
        setIndex(next);
        setElapsed(0);
        playAudio(frames[next].scene_number);
      } else {
        setElapsed(elapsedRef.current);
      }
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  if (!scene) return null;

  const progress = Math.min(1, elapsed / Math.max(0.1, scene.duration_sec));
  const shownSec = Math.min(scene.duration_sec, elapsed);

  const togglePlay = () => {
    if (playing) {
      setPlaying(false);
      audioRef.current?.pause();
      return;
    }
    if (safeIndex === ordered.length - 1 && elapsed >= scene.duration_sec - 0.05) {
      goTo(0, true);
    } else {
      playAudio(scene.scene_number);
    }
    setPlaying(true);
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121520]">
      <div className="flex flex-col gap-3 border-b border-white/[0.07] px-5 py-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-xs text-[#E8B24B]">Episode cut</div>
          <h2 className="font-display text-2xl font-semibold text-[#F3EFE6]">
            Watch the parable before you animate it
          </h2>
          <p className="mt-1 text-xs text-[#9B9CA8] tabular-nums">
            {formatRuntime(stats.totalSec)} runtime · longest scene {stats.longestSec}s ·{' '}
            {stats.heroCount} hero {stats.heroCount === 1 ? 'shot' : 'shots'}
            {stats.missingArt > 0 ? ` · ${stats.missingArt} scenes still need a still` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onApplyCameras}
            className="rounded-lg border border-white/[0.14] px-3 py-2 text-xs font-medium text-[#D5D0C5] hover:bg-white/[0.06] cursor-pointer"
          >
            Write camera moves
          </button>
          <button
            type="button"
            onClick={onApproveCut}
            className={`rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer ${
              cutApproved
                ? 'bg-emerald-400/15 text-emerald-300'
                : 'bg-[#D99B26] text-[#0B0D14] hover:bg-[#E8B24B]'
            }`}
          >
            {cutApproved ? 'Cut approved' : 'Approve this cut'}
          </button>
        </div>
      </div>

      <div className="relative aspect-video w-full overflow-hidden bg-[#0B0D14]">
        {scene.artwork_url ? (
          <img
            key={`${scene.scene_number}-${camera}-${playing ? 'run' : 'hold'}`}
            src={scene.artwork_url}
            alt=""
            className={`h-full w-full object-cover ${playing ? `hikaya-cam-${camera}` : ''}`}
            style={playing ? { animationDuration: `${scene.duration_sec}s` } : undefined}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-start justify-end bg-[#16110c] p-8">
            <div className="font-display text-3xl text-[#F3EFE6] sm:text-5xl">{scene.title_en}</div>
            <p className="mt-3 max-w-xl text-sm text-[#D5D0C5]">{scene.narration_en}</p>
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-4">
          <div className="rounded-lg bg-[#0B0D14]/75 px-3 py-2 text-xs text-[#F3EFE6] backdrop-blur-sm">
            <span className="tabular-nums text-[#E8B24B]">
              {String(scene.scene_number).padStart(2, '0')} / {String(ordered.length).padStart(2, '0')}
            </span>
            <span className="mx-2 text-white/30">·</span>
            {scene.title_en}
            <span className="mx-2 text-white/30">·</span>
            {CAMERA_MOVE_LABELS[camera]}
          </div>
          {scene.is_hero_clip && (
            <div className="rounded-lg bg-[#D99B26] px-2.5 py-1 text-[11px] font-semibold text-[#0B0D14]">
              Hero
            </div>
          )}
        </div>

        <div className="absolute inset-x-0 bottom-0 hidden bg-gradient-to-t from-[#0B0D14] via-[#0B0D14]/80 to-transparent px-5 pt-16 pb-4 sm:block">
          <p className="font-arabic text-lg text-[#F3EFE6] sm:text-2xl" dir="rtl">
            {scene.narration_ar}
          </p>
          <p className="mt-1 max-w-3xl text-sm text-[#D5D0C5]">{scene.narration_en}</p>
        </div>
      </div>

      <div className="space-y-1 border-b border-white/[0.07] px-4 py-3 sm:hidden">
        <p className="font-arabic text-base text-[#F3EFE6]" dir="rtl">
          {scene.narration_ar}
        </p>
        <p className="text-xs text-[#D5D0C5]">{scene.narration_en}</p>
      </div>

      <div className="space-y-3 px-4 py-3">
        <div className="h-1 overflow-hidden rounded-full bg-white/[0.08]">
          <div
            className="h-full bg-[#D99B26]"
            style={{ width: `${progress * 100}%` }}
          />
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => goTo(safeIndex - 1, playing)}
              aria-label="Previous scene"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.12] text-[#D5D0C5] hover:text-[#F3EFE6] cursor-pointer"
            >
              <SkipBack className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              className="inline-flex items-center gap-2 rounded-lg bg-[#F3EFE6] px-4 py-2 text-xs font-semibold text-[#0B0D14] cursor-pointer"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 fill-current" />}
              {playing ? 'Pause' : 'Play cut'}
            </button>
            <button
              type="button"
              onClick={() => goTo(safeIndex + 1, playing)}
              aria-label="Next scene"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.12] text-[#D5D0C5] hover:text-[#F3EFE6] cursor-pointer"
            >
              <SkipForward className="h-4 w-4" />
            </button>
            <span className="text-xs tabular-nums text-[#9B9CA8]">
              {shownSec.toFixed(1)}s / {scene.duration_sec}s
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleHero(scene)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer ${
                scene.is_hero_clip
                  ? 'border-[#D99B26]/60 text-[#E8B24B]'
                  : 'border-white/[0.12] text-[#D5D0C5]'
              }`}
            >
              <Star className={`h-3.5 w-3.5 ${scene.is_hero_clip ? 'fill-current' : ''}`} />
              {scene.is_hero_clip ? 'Hero shot' : 'Mark hero'}
            </button>
            <button
              type="button"
              onClick={() => onToggleLock(scene)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] px-3 py-2 text-xs font-medium text-[#D5D0C5] cursor-pointer"
            >
              {scene.prompt_locked ? <Lock className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />}
              {scene.prompt_locked ? 'Prompt locked' : 'Lock prompt'}
            </button>
          </div>
        </div>

        <div className="flex gap-1 overflow-x-auto px-1 pb-1">
          {ordered.map((item, itemIndex) => (
            <button
              key={item.scene_number}
              type="button"
              onClick={() => goTo(itemIndex, playing)}
              className={`h-1.5 shrink-0 cursor-pointer rounded-full ${
                itemIndex === safeIndex ? 'w-8 bg-[#E8B24B]' : 'w-4 bg-white/20 hover:bg-white/40'
              }`}
              aria-label={`Scene ${item.scene_number}`}
            />
          ))}
        </div>

        <p className="text-xs text-[#9B9CA8]">
          {omniSelected
            ? cutApproved
              ? 'This cut is approved. Omni clips can run.'
              : 'Omni stays off until you approve this cut. Local Ken Burns can still render.'
            : 'This engine is local Ken Burns. Approving the cut is for when you switch to Omni.'}
          {audioUrlByScene[scene.scene_number]
            ? ' Arabic narration for this scene is ready and will play with the cut.'
            : ' Narration text is on the frame. Generate Arabic voiceover when you want to hear it.'}
        </p>
      </div>
      <audio ref={audioRef} preload="none" />
    </section>
  );
}

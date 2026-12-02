import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Edit3,
  Expand,
  Film,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Scissors,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import {
  ANIMATION_ENGINE_OPTIONS,
  getAnimationEngineOption,
  getImageProviderBadgeLabel,
  type AnimationEngineId,
  type ImageProviderId,
  type StoryboardScene,
} from '../types/storyboard';
import {
  applyStyleLock,
  checkVisualReverence,
  hasExactStyleLock,
} from '../utils/editorial';
import { estimateArabicDurationSec } from '../../services/audioService';
import { getVideoExtensionFromMime } from '../../services/mediaService';

const DURATION_BALANCE_TOLERANCE_SEC = 2.5;

interface SceneCardProps {
  scene: StoryboardScene;
  totalScenes: number;
  isShortScene: boolean;
  startTimecode: string;
  exactArDurationSec?: number;
  syncedSlotDurationSec?: number;
  playingAudioKey: string | null;
  loadingAudioKey: string | null;
  cachedAudioUrls: Record<string, string>;
  isGeneratingImage: boolean;
  isAnimatingVideo: boolean;
  isExtendingMotion: boolean;
  isSplittingScene: boolean;
  animationStatusText?: string;
  isMediaBatchBusy: boolean;
  defaultAnimationEngine: AnimationEngineId;
  onGenerateImage: (scene: StoryboardScene) => void;
  onAnimateScene: (scene: StoryboardScene, engineId?: AnimationEngineId) => void;
  onExtendMotionPrompt: (
    scene: StoryboardScene,
    videoDurationSec: number,
    speakerDurationSec: number
  ) => Promise<void>;
  onSplitScene: (
    scene: StoryboardScene,
    videoDurationSec: number,
    speakerDurationSec: number
  ) => Promise<void>;
  onVideoDurationMeasured: (sceneNumber: number, durationSec: number) => void;
  onPlayAudio: (scene: StoryboardScene) => void;
  onUpdateScene: (updated: StoryboardScene) => void;
  onRefineScene: (scene: StoryboardScene, instruction: string) => Promise<void>;
  onOpenLightbox: (sceneNumber: number) => void;
  onWritePrompt: (sceneNumber: number) => void;
}

export function SceneCard({
  scene,
  totalScenes,
  isShortScene,
  startTimecode,
  exactArDurationSec,
  syncedSlotDurationSec,
  playingAudioKey,
  loadingAudioKey,
  cachedAudioUrls,
  isGeneratingImage,
  isAnimatingVideo,
  isExtendingMotion,
  isSplittingScene,
  animationStatusText,
  isMediaBatchBusy,
  defaultAnimationEngine,
  onGenerateImage,
  onAnimateScene,
  onExtendMotionPrompt,
  onSplitScene,
  onVideoDurationMeasured,
  onPlayAudio,
  onUpdateScene,
  onRefineScene,
  onOpenLightbox,
  onWritePrompt,
}: SceneCardProps) {
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copiedMotion, setCopiedMotion] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [isRevisingOpen, setIsRevisingOpen] = useState(false);
  const [revisionNote, setRevisionNote] = useState('');
  const [isRevising, setIsRevising] = useState(false);
  const [reviseError, setReviseError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [isCheckingStill, setIsCheckingStill] = useState(false);
  const [stillCheckError, setStillCheckError] = useState<string | null>(null);
  const [mediaViewMode, setMediaViewMode] = useState<'video' | 'still'>('video');

  useEffect(() => {
    setImgFailed(false);
  }, [scene.artwork_url]);

  useEffect(() => {
    if (scene.video_url) {
      setMediaViewMode('video');
    }
  }, [scene.video_url]);

  const [draftChapter, setDraftChapter] = useState(scene.chapter_title);
  const [draftEn, setDraftEn] = useState(scene.narration_en);
  const [draftAr, setDraftAr] = useState(scene.narration_ar);
  const [draftPrompt, setDraftPrompt] = useState(scene.image_prompt);
  const [draftMotion, setDraftMotion] = useState(scene.motion_prompt);
  const [draftHeroClip, setDraftHeroClip] = useState(Boolean(scene.is_hero_clip));
  const [draftEngine, setDraftEngine] = useState<AnimationEngineId>(
    scene.animation_engine || defaultAnimationEngine
  );

  const selectedEngine: AnimationEngineId =
    scene.animation_engine || defaultAnimationEngine;
  const selectedEngineOption = getAnimationEngineOption(selectedEngine);

  // Scene vs. Speaker Duration Comparator calculations
  const videoDurationSec =
    typeof scene.video_duration_sec === 'number' && scene.video_duration_sec > 0
      ? scene.video_duration_sec
      : selectedEngineOption.durationSec;
  const hasMeasuredVideo =
    typeof scene.video_duration_sec === 'number' && scene.video_duration_sec > 0;

  const hasExactSpeaker =
    typeof exactArDurationSec === 'number' && exactArDurationSec > 0;
  const speakerDurationSec = hasExactSpeaker
    ? exactArDurationSec
    : estimateArabicDurationSec(scene.narration_ar, scene.duration_sec);

  const overageSec = speakerDurationSec - videoDurationSec;
  const isSpeakerTooLong = overageSec > DURATION_BALANCE_TOLERANCE_SEC;
  const isBalanced = Math.abs(overageSec) <= DURATION_BALANCE_TOLERANCE_SEC;

  const styleLocked = hasExactStyleLock(scene.image_prompt);
  const reverence = checkVisualReverence(scene.image_prompt);

  const arAudioKey = `${scene.scene_number}-ar`;
  const isPlayingAr = playingAudioKey === arAudioKey;
  const isLoadingAr = loadingAudioKey === arAudioKey;

  const handleCopyPrompt = async () => {
    await navigator.clipboard.writeText(scene.image_prompt);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 1800);
  };

  const handleCopyMotion = async () => {
    await navigator.clipboard.writeText(scene.motion_prompt);
    setCopiedMotion(true);
    setTimeout(() => setCopiedMotion(false), 1800);
  };

  const handleStartEdit = () => {
    setDraftChapter(scene.chapter_title);
    setDraftEn(scene.narration_en);
    setDraftAr(scene.narration_ar);
    setDraftPrompt(scene.image_prompt);
    setDraftMotion(scene.motion_prompt);
    setDraftHeroClip(Boolean(scene.is_hero_clip));
    setDraftEngine(scene.animation_engine || defaultAnimationEngine);
    setIsEditing(true);
  };

  const handleSaveEdit = () => {
    onUpdateScene({
      ...scene,
      chapter_title: draftChapter.trim() || scene.chapter_title,
      narration_en: draftEn.trim() || scene.narration_en,
      narration_ar: draftAr.trim() || scene.narration_ar,
      image_prompt: draftPrompt.trim() || scene.image_prompt,
      motion_prompt: draftMotion.trim() || scene.motion_prompt,
      is_hero_clip: draftHeroClip,
      animation_engine: draftEngine,
    });
    setIsEditing(false);
  };

  const handleEnforceLock = () => {
    const fixed = applyStyleLock(scene.image_prompt);
    setDraftPrompt(fixed);
    onUpdateScene({ ...scene, image_prompt: fixed });
  };

  const handleSubmitRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revisionNote.trim()) return;
    setIsRevising(true);
    setReviseError(null);
    try {
      await onRefineScene(scene, revisionNote.trim());
      setRevisionNote('');
      setIsRevisingOpen(false);
    } catch (err) {
      setReviseError(err instanceof Error ? err.message : 'Unable to revise scene.');
    } finally {
      setIsRevising(false);
    }
  };

  const sceneIndexStr = String(scene.scene_number).padStart(2, '0');

  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121520] transition-colors duration-200 hover:border-white/[0.15]">
      {/* 16:9 Visual Storyboard Frame (Real Illustration or Inline Playable Video) */}
      <div className="group relative aspect-video w-full overflow-hidden border-b border-white/[0.07] bg-[#0D1019]">
        {scene.video_url && mediaViewMode === 'video' ? (
          <video
            key={scene.video_url}
            src={scene.video_url}
            poster={scene.artwork_url}
            controls
            loop
            playsInline
            onLoadedMetadata={(e) => {
              const dur = e.currentTarget.duration;
              if (
                Number.isFinite(dur) &&
                dur > 0.1 &&
                (!scene.video_duration_sec ||
                  Math.abs(scene.video_duration_sec - dur) > 0.15)
              ) {
                onVideoDurationMeasured(scene.scene_number, dur);
              }
            }}
            className="h-full w-full object-cover"
          />
        ) : scene.artwork_url && !imgFailed ? (
          <button
            type="button"
            onClick={() => onOpenLightbox(scene.scene_number)}
            aria-label={`Open full preview for Scene ${scene.scene_number}: ${scene.title_en}`}
            className="relative block h-full w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#D99B26]"
          >
            <img
              src={scene.artwork_url}
              alt={`Storyboard cartoon illustration for Scene ${scene.scene_number}: ${scene.title_en}`}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
            />
            <div
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0D14]/85 via-transparent to-[#0B0D14]/35"
              aria-hidden="true"
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between px-4 py-3 text-xs font-mono text-[#D5D0C5] tabular-nums">
              <span>
                FRAME {sceneIndexStr} / {totalScenes}
              </span>
              <span>{startTimecode}</span>
            </div>
          </button>
        ) : (
          <div
            className="flex h-full w-full flex-col justify-between p-5"
            style={{
              background:
                scene.act === 'Climax'
                  ? 'radial-gradient(circle at 82% 24%, rgba(217,155,38,0.18), transparent 52%), linear-gradient(145deg, #13192B 0%, #0B0D14 70%)'
                  : scene.act === 'Reflection'
                    ? 'radial-gradient(circle at 22% 78%, rgba(232,178,75,0.22), transparent 55%), linear-gradient(155deg, #191826 0%, #0D1019 75%)'
                    : 'radial-gradient(circle at 75% 20%, rgba(217,155,38,0.2), transparent 55%), linear-gradient(150deg, #161A28 0%, #0B0D14 75%)',
            }}
          >
            <div className="flex items-center justify-between text-xs font-mono text-[#9B9CA8] tabular-nums">
              <span>
                FRAME {sceneIndexStr} / {totalScenes}
              </span>
              <span>16:9</span>
            </div>

            <div className="flex flex-col items-center justify-center gap-2.5 text-center">
              <button
                type="button"
                disabled={isGeneratingImage || isAnimatingVideo || isMediaBatchBusy}
                onClick={() => onGenerateImage(scene)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#D99B26] px-3.5 py-2 text-xs font-semibold text-[#0B0D14] transition-colors hover:bg-[#E8B24B] whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Generate Cartoon Illustration
              </button>
              <span className="text-[11px] text-[#9B9CA8]">
                Uses Story Bible anchors & Levantine 2D style lock
              </span>
            </div>

            <div className="max-w-lg">
              <div className="text-xs text-[#E8B24B]">
                {scene.chapter_title ? `${scene.chapter_title} · ${scene.act}` : scene.act}
              </div>
              <p className="mt-1 line-clamp-1 text-xs leading-relaxed text-[#C9C6BE]">
                {scene.motion_prompt || scene.camera_direction}
              </p>
            </div>
          </div>
        )}

        {/* Video / Still Switcher when animated clip exists */}
        {scene.video_url && scene.artwork_url && (
          <div className="absolute top-3.5 left-3.5 z-10 flex items-center rounded-lg border border-white/[0.14] bg-[#0B0D14]/82 p-0.5 text-[11px] font-medium">
            <button
              type="button"
              onClick={() => setMediaViewMode('video')}
              className={`rounded-md px-2 py-1 transition-colors cursor-pointer ${
                mediaViewMode === 'video'
                  ? 'bg-[#D99B26] text-[#0B0D14]'
                  : 'text-[#D5D0C5] hover:text-white'
              }`}
            >
              Video Clip
            </button>
            <button
              type="button"
              onClick={() => setMediaViewMode('still')}
              className={`rounded-md px-2 py-1 transition-colors cursor-pointer ${
                mediaViewMode === 'still'
                  ? 'bg-[#D99B26] text-[#0B0D14]'
                  : 'text-[#D5D0C5] hover:text-white'
              }`}
            >
              Still PNG
            </button>
          </div>
        )}

        {/* Image Provider Attribution Badge (Gemini / NVIDIA FLUX / HF SDXL / CF FLUX) */}
        {(scene.image_provider ||
          (scene.artwork_url && scene.artwork_url.startsWith('data:image/'))) && (() => {
          const provider: ImageProviderId = scene.image_provider || 'gemini';
          const badgeLabel = getImageProviderBadgeLabel(provider);
          const badgeTone =
            provider === 'nvidia-flux'
              ? 'border-emerald-400/45 bg-[#0B0D14]/84 text-emerald-300'
              : provider === 'hf-flux'
                ? 'border-sky-400/45 bg-[#0B0D14]/84 text-sky-300'
                : provider === 'cf-flux'
                  ? 'border-orange-400/45 bg-[#0B0D14]/84 text-orange-300'
                  : 'border-[#D99B26]/45 bg-[#0B0D14]/84 text-[#E8B24B]';
          return (
            <span
              title={`Illustration rendered by ${badgeLabel}`}
              className={`pointer-events-none absolute top-3.5 right-13 z-10 inline-flex items-center rounded-md border px-2 py-1 text-[10.5px] font-semibold tracking-wide backdrop-blur-xs ${badgeTone}`}
            >
              {badgeLabel}
            </span>
          );
        })()}

        {/* Open Screening Room Lightbox Button */}
        <button
          type="button"
          onClick={() => onOpenLightbox(scene.scene_number)}
          aria-label={`Open screening room for Scene ${scene.scene_number}`}
          className="absolute top-3.5 right-3.5 z-10 flex h-8 w-8 items-center justify-center rounded-lg bg-[#0B0D14]/75 text-[#D5D0C5] transition-colors hover:bg-[#0B0D14]/95 hover:text-[#E8B24B] cursor-pointer"
        >
          <Expand className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        {/* Live Generation / Animation Progress Overlay */}
        {(isGeneratingImage || isAnimatingVideo) && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2.5 bg-[#0B0D14]/84 px-6 text-center backdrop-blur-xs">
            <Loader2 className="h-7 w-7 animate-spin text-[#E8B24B]" aria-hidden="true" />
            <div className="text-xs font-medium text-[#F3EFE6]">
              {isAnimatingVideo
                ? animationStatusText || 'Animating scene clip...'
                : 'Generating 16:9 cartoon illustration...'}
            </div>
          </div>
        )}
      </div>

      {/* Editorial Body */}
      <div className="flex flex-1 flex-col p-6">
        {/* Clean Metadata Line */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#9B9CA8] tabular-nums">
          <span className="font-mono font-medium text-[#F3EFE6]">
            Scene {sceneIndexStr}
          </span>
          <span aria-hidden="true">·</span>
          <span>{scene.act}</span>
          <span aria-hidden="true">·</span>
          <span>{startTimecode}</span>
          {typeof syncedSlotDurationSec === 'number' && (
            <>
              <span aria-hidden="true">·</span>
              <span>Resolve Slot {syncedSlotDurationSec.toFixed(1)}s</span>
            </>
          )}
          {isShortScene && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-[#E8B24B]">Shorts Cut</span>
            </>
          )}
          {scene.is_hero_clip && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-emerald-300">Hero Clip</span>
            </>
          )}
        </div>

        {/* Scene vs. Speaker Duration Comparator Pill */}
        <div
          className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs tabular-nums ${
            isSpeakerTooLong
              ? 'border-amber-400/40 bg-amber-500/10 text-amber-200'
              : 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200'
          }`}
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-mono font-medium text-[#F3EFE6]">
              Video: {videoDurationSec.toFixed(1)}s{!hasMeasuredVideo ? ' est' : ''} | Speaker:{' '}
              {speakerDurationSec.toFixed(1)}s{!hasExactSpeaker ? ' est' : ''}
            </span>
            <span aria-hidden="true" className="opacity-50">
              ·
            </span>
            <span className="font-semibold">
              {isSpeakerTooLong
                ? `⚠️ +${overageSec.toFixed(1)}s Long — Add Motion or Split`
                : isBalanced
                  ? '✅ Balanced'
                  : `✅ Balanced (Video +${Math.abs(overageSec).toFixed(1)}s)`}
            </span>
          </div>

          {isSpeakerTooLong && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isExtendingMotion || isSplittingScene || isMediaBatchBusy}
                onClick={() =>
                  onExtendMotionPrompt(scene, videoDurationSec, speakerDurationSec)
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/60 bg-amber-400/20 px-2.5 py-1 text-[11px] font-semibold text-amber-100 transition-colors hover:bg-amber-400/30 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {isExtendingMotion ? (
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                )}
                {isExtendingMotion ? 'Extending...' : 'Extend Motion Prompt'}
              </button>

              <button
                type="button"
                disabled={isSplittingScene || isExtendingMotion || isMediaBatchBusy}
                onClick={() =>
                  onSplitScene(scene, videoDurationSec, speakerDurationSec)
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/45 bg-[#0B0D14]/55 px-2.5 py-1 text-[11px] font-semibold text-amber-100 transition-colors hover:border-amber-300/80 hover:bg-amber-400/20 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {isSplittingScene ? (
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                ) : (
                  <Scissors className="h-3 w-3" aria-hidden="true" />
                )}
                {isSplittingScene ? 'Splitting...' : 'Split Scene into 2'}
              </button>
            </div>
          )}
        </div>

        {/* Scene Titles */}
        <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-2xl font-semibold text-[#F3EFE6]">
            {scene.title_en}
          </h3>
          <span
            dir="rtl"
            lang="ar"
            className="font-arabic text-lg text-[#E8B24B]/90"
          >
            {scene.title_ar}
          </span>
        </div>

        {/* Narration & Prompt Section (Edit vs Read) */}
        {isEditing ? (
          <div className="mt-4 space-y-4">
            <div>
              <label
                htmlFor={`chapter-${scene.scene_number}`}
                className="block text-xs text-[#9B9CA8]"
              >
                Chapter / Act Title (YouTube Chapters Grouping)
              </label>
              <input
                id={`chapter-${scene.scene_number}`}
                type="text"
                value={draftChapter}
                onChange={(e) => setDraftChapter(e.target.value)}
                placeholder="e.g., Act 1: The Tyrant's Decree"
                className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-[#0B0D14] px-3 py-2 text-xs text-[#F3EFE6] focus:border-[#D99B26] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor={`ar-${scene.scene_number}`}
                className="block text-xs text-[#E8B24B]"
              >
                Arabic Master Voiceover (Fully Vocalized Fusha · Gemini TTS Orus)
              </label>
              <textarea
                id={`ar-${scene.scene_number}`}
                dir="rtl"
                lang="ar"
                rows={3}
                value={draftAr}
                onChange={(e) => setDraftAr(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-[#0B0D14] p-3 font-arabic text-base text-[#F3EFE6] focus:border-[#D99B26] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor={`en-${scene.scene_number}`}
                className="block text-xs text-[#9B9CA8]"
              >
                English Script Reference (Producer Notes Only — Not Synthesized)
              </label>
              <textarea
                id={`en-${scene.scene_number}`}
                rows={2}
                value={draftEn}
                onChange={(e) => setDraftEn(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-[#0B0D14] p-3 text-xs leading-relaxed text-[#D5D0C5] focus:border-[#D99B26] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor={`prompt-${scene.scene_number}`}
                className="block text-xs text-[#9B9CA8]"
              >
                Visual Prompt (Must end with Levantine Style Lock)
              </label>
              <textarea
                id={`prompt-${scene.scene_number}`}
                rows={4}
                value={draftPrompt}
                onChange={(e) => setDraftPrompt(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-[#0B0D14] p-3 font-mono text-xs leading-relaxed text-[#D5D0C5] focus:border-[#D99B26] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor={`motion-${scene.scene_number}`}
                className="block text-xs text-[#9B9CA8]"
              >
                Cartoon Motion Prompt (Character/Environment Action + Camera Movement)
              </label>
              <textarea
                id={`motion-${scene.scene_number}`}
                rows={3}
                value={draftMotion}
                onChange={(e) => setDraftMotion(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-[#0B0D14] p-3 font-mono text-xs leading-relaxed text-[#D5D0C5] focus:border-[#D99B26] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor={`engine-edit-${scene.scene_number}`}
                className="block text-xs text-[#9B9CA8]"
              >
                Animation Model / Cost Tier (for this scene)
              </label>
              <select
                id={`engine-edit-${scene.scene_number}`}
                value={draftEngine}
                onChange={(e) => setDraftEngine(e.target.value as AnimationEngineId)}
                className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-[#0B0D14] px-3 py-2 text-xs text-[#F3EFE6] focus:border-[#D99B26] focus:outline-none"
              >
                <optgroup label="Free Local Motion ($0 API Quota)" className="bg-[#121520]">
                  {ANIMATION_ENGINE_OPTIONS.filter((o) => o.provider === 'local').map((opt) => (
                    <option key={opt.id} value={opt.id} className="bg-[#121520]">
                      {opt.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup
                  label="Gemini Omni Flash AI Video (gemini-omni-1.2-flash)"
                  className="bg-[#121520]"
                >
                  {ANIMATION_ENGINE_OPTIONS.filter((o) => o.provider === 'gemini-omni').map(
                    (opt) => (
                      <option key={opt.id} value={opt.id} className="bg-[#121520]">
                        {opt.label}
                      </option>
                    )
                  )}
                </optgroup>
              </select>
            </div>

            <label className="flex items-center gap-2 text-xs text-[#D5D0C5] cursor-pointer">
              <input
                type="checkbox"
                checked={draftHeroClip}
                onChange={(e) => setDraftHeroClip(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-white/20 bg-[#0B0D14] accent-[#D99B26]"
              />
              <span>Mark as Hero Clip (included in Batch Animate Hero Clips)</span>
            </label>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="rounded-lg border border-white/[0.12] px-3.5 py-1.5 text-xs font-medium text-[#9B9CA8] hover:text-[#F3EFE6] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                className="rounded-lg bg-[#D99B26] px-4 py-1.5 text-xs font-semibold text-[#0B0D14] hover:bg-[#E8B24B] cursor-pointer"
              >
                Save Scene
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {/* Primary Vocalized Fusha Arabic Voiceover */}
            <div>
              <p
                dir="rtl"
                lang="ar"
                className="font-arabic text-right text-[19px] leading-[2] text-[#F3EFE6]"
              >
                {scene.narration_ar}
              </p>
            </div>

            {/* Subtle Producer English Script Reference */}
            <div className="border-t border-white/[0.06] pt-2.5">
              <div className="text-[11px] font-medium text-[#7F8291]">
                English Script Reference
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#9B9CA8]">
                {scene.narration_en}
              </p>
            </div>

            {/* Camera & Sound Direction */}
            <div className="grid grid-cols-1 gap-2 border-t border-white/[0.07] pt-3.5 text-xs leading-relaxed text-[#9B9CA8] sm:grid-cols-2">
              <div>
                <span className="font-medium text-[#D5D0C5]">Camera: </span>
                {scene.camera_direction}
              </div>
              <div>
                <span className="font-medium text-[#D5D0C5]">Sound: </span>
                {scene.sound_design}
              </div>
            </div>

            {/* Cartoon Motion Prompt Block */}
            <div className="border-t border-white/[0.07] pt-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[#E8B24B]">
                  Motion Prompt ·{' '}
                  <span className="font-normal text-[#9B9CA8]">2D Action & Camera</span>
                </span>
                <button
                  type="button"
                  onClick={handleCopyMotion}
                  className="inline-flex items-center gap-1.5 text-xs text-[#9B9CA8] transition-colors hover:text-[#F3EFE6] whitespace-nowrap cursor-pointer"
                >
                  {copiedMotion ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#E8B24B]" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copy Motion
                    </>
                  )}
                </button>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#D5D0C5]">
                {scene.motion_prompt}
              </p>

              {scene.split_suggestion && (
                <div className="mt-2.5 rounded-lg border border-amber-400/30 bg-amber-500/8 px-3 py-2 text-[11.5px] leading-relaxed text-amber-200/95">
                  <span className="font-semibold text-amber-200">Split Option: </span>
                  {scene.split_suggestion}
                </div>
              )}
            </div>

            <div className="border-t border-white/[0.07] pt-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[#E8B24B]">
                  Shot card
                  {scene.prompt_stale ? ' · stale' : ''}
                </span>
                <span className="text-[#9B9CA8]">
                  {getAnimationEngineOption(scene.animation_engine || defaultAnimationEngine).costLabel}
                  {scene.prompt_version ? ` · ${scene.prompt_version}` : ''}
                </span>
              </div>
              {scene.shot_card ? (
                <p className="mt-1.5 text-xs leading-relaxed text-[#D5D0C5]">
                  {scene.shot_card.shotSize.replaceAll('_', ' ')} · {scene.shot_card.lensMm}mm ·{' '}
                  {scene.shot_card.cameraMove}
                  {scene.shot_card.hero ? ` · hero ${scene.shot_card.durationSec}s` : ' · still move'}
                  {scene.shot_card.wardrobe.length
                    ? ` · ${scene.shot_card.wardrobe.join(' ')}`
                    : ''}
                </p>
              ) : (
                <p className="mt-1.5 text-xs text-[#9B9CA8]">
                  Write the shot prompt before generating this still. Locked lines are copied as written.
                </p>
              )}
              {scene.prompt_note && (
                <p className="mt-1.5 text-xs text-amber-200">{scene.prompt_note}</p>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onWritePrompt(scene.scene_number)}
                  disabled={scene.prompt_locked}
                  className="rounded-lg border border-white/[0.12] px-2.5 py-1.5 text-xs text-[#F3EFE6] hover:bg-white/[0.06] cursor-pointer disabled:opacity-50"
                >
                  {scene.prompt_locked ? 'Prompt locked' : 'Write this prompt'}
                </button>
                {scene.artwork_url && scene.shot_card && (
                  <button
                    type="button"
                    disabled={isCheckingStill || (scene.vision_attempts || 0) >= 2}
                    onClick={() => {
                      setIsCheckingStill(true);
                      setStillCheckError(null);
                      void fetch('/api/media/review-still', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          imageDataUrl: scene.artwork_url,
                          shotCard: scene.shot_card,
                          attempts: scene.vision_attempts || 0,
                        }),
                      })
                        .then(async (response) => {
                          const payload = (await response.json()) as {
                            pass?: boolean;
                            reasons?: string[];
                            attempts?: number;
                            error?: string;
                          };
                          if (!response.ok || typeof payload.pass !== 'boolean') {
                            throw new Error(payload.error || 'The still check failed.');
                          }
                          onUpdateScene({
                            ...scene,
                            vision_pass: payload.pass,
                            vision_reasons: payload.reasons || [],
                            vision_attempts: payload.attempts || (scene.vision_attempts || 0) + 1,
                          });
                        })
                        .catch((error: unknown) => {
                          setStillCheckError(
                            error instanceof Error ? error.message : 'The still check failed.'
                          );
                        })
                        .finally(() => setIsCheckingStill(false));
                    }}
                    className="rounded-lg border border-[#D99B26]/50 px-2.5 py-1.5 text-xs text-[#E8B24B] hover:bg-[#D99B26]/10 cursor-pointer disabled:opacity-50"
                  >
                    {isCheckingStill ? 'Checking still...' : 'Check this still'}
                  </button>
                )}
              </div>
              {typeof scene.vision_pass === 'boolean' && (
                <p className={`mt-1.5 text-xs ${scene.vision_pass ? 'text-emerald-300' : 'text-amber-200'}`}>
                  {scene.vision_pass ? 'Still matches the shot card.' : 'Still needs another look.'}{' '}
                  {(scene.vision_reasons || []).join(' ')}
                </p>
              )}
              {stillCheckError && <p className="mt-1.5 text-xs text-red-300">{stillCheckError}</p>}
            </div>

            {/* Visual Prompt Block */}
            <div className="border-t border-white/[0.07] pt-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[#D5D0C5]">
                  Visual Prompt ·{' '}
                  <span className={styleLocked ? 'text-[#9B9CA8] font-normal' : 'text-[#E8B24B]'}>
                    {styleLocked ? 'Levantine Style Lock' : 'Style Lock Missing'}
                  </span>
                </span>
                <div className="flex items-center gap-3">
                  {!styleLocked && (
                    <button
                      type="button"
                      onClick={handleEnforceLock}
                      className="text-xs font-medium text-[#E8B24B] underline underline-offset-4 hover:text-[#F3EFE6] cursor-pointer"
                    >
                      Restore Style Lock
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCopyPrompt}
                    className="inline-flex items-center gap-1.5 text-xs text-[#9B9CA8] transition-colors hover:text-[#F3EFE6] whitespace-nowrap cursor-pointer"
                  >
                    {copiedPrompt ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#E8B24B]" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        Copy Prompt
                      </>
                    )}
                  </button>
                </div>
              </div>

              <p className="mt-2 font-mono text-[11.5px] leading-relaxed text-[#9B9CA8]">
                {scene.image_prompt}
              </p>

              {!reverence.compliant && (
                <div className="mt-2 flex items-center gap-2 text-xs text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    Reverence check: review term “{reverence.flaggedTerm}” to preserve symbolic framing.
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Gemini Scene Revision Drawer */}
        {isRevisingOpen && (
          <form
            onSubmit={handleSubmitRevision}
            className="mt-4 space-y-2.5 border-t border-white/[0.08] pt-4"
          >
            <label
              htmlFor={`revise-${scene.scene_number}`}
              className="block text-xs font-medium text-[#D5D0C5]"
            >
              Director’s Revision Note
            </label>
            <div className="flex gap-2">
              <input
                id={`revise-${scene.scene_number}`}
                type="text"
                value={revisionNote}
                disabled={isRevising}
                onChange={(e) => setRevisionNote(e.target.value)}
                placeholder="e.g., Tighten Arabic narration to 6 seconds, add a second action beat..."
                className="min-w-0 flex-1 rounded-lg border border-white/[0.12] bg-[#0B0D14] px-3 py-2 text-xs text-[#F3EFE6] placeholder:text-[#6E707D] focus:border-[#D99B26] focus:outline-none"
              />
              <button
                type="submit"
                disabled={isRevising || !revisionNote.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#D99B26] px-3.5 py-2 text-xs font-semibold text-[#0B0D14] hover:bg-[#E8B24B] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {isRevising ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Apply
              </button>
            </div>
            {reviseError && (
              <p className="text-xs text-red-300">{reviseError}</p>
            )}
          </form>
        )}

        {/* Action Toolbar */}
        <div className="mt-auto pt-5 space-y-3">
          {/* Media Generation & Animation Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onGenerateImage(scene)}
                disabled={isGeneratingImage || isAnimatingVideo || isMediaBatchBusy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D99B26]/55 bg-[#D99B26]/10 px-3 py-1.5 text-xs font-medium text-[#E8B24B] transition-colors hover:bg-[#D99B26]/20 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {isGeneratingImage ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : scene.artwork_url ? (
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {isGeneratingImage
                  ? 'Generating...'
                  : scene.artwork_url
                    ? 'Regenerate Image'
                    : 'Generate Image'}
              </button>

              <div className="flex flex-wrap items-center gap-1.5">
                <label htmlFor={`scene-engine-${scene.scene_number}`} className="sr-only">
                  Animation model for Scene {scene.scene_number}
                </label>
                <select
                  id={`scene-engine-${scene.scene_number}`}
                  value={selectedEngine}
                  disabled={isGeneratingImage || isAnimatingVideo || isMediaBatchBusy}
                  onChange={(e) => {
                    const nextEngine = e.target.value as AnimationEngineId;
                    setDraftEngine(nextEngine);
                    onUpdateScene({
                      ...scene,
                      animation_engine: nextEngine,
                    });
                  }}
                  title="Choose animation model / cost tier for this scene"
                  className="max-w-[185px] rounded-lg border border-white/[0.12] bg-[#0B0D14] px-2 py-1.5 text-xs text-[#D5D0C5] focus:border-[#D99B26] focus:outline-none disabled:opacity-50"
                >
                  <optgroup label="Free Local ($0 API)" className="bg-[#121520]">
                    {ANIMATION_ENGINE_OPTIONS.filter((o) => o.provider === 'local').map((opt) => (
                      <option key={opt.id} value={opt.id} className="bg-[#121520]">
                        {opt.shortLabel}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Gemini Omni Flash" className="bg-[#121520]">
                    {ANIMATION_ENGINE_OPTIONS.filter((o) => o.provider === 'gemini-omni').map(
                      (opt) => (
                        <option key={opt.id} value={opt.id} className="bg-[#121520]">
                          {opt.shortLabel}
                        </option>
                      )
                    )}
                  </optgroup>
                </select>

                <button
                  type="button"
                  onClick={() => onAnimateScene(scene, selectedEngine)}
                  disabled={isGeneratingImage || isAnimatingVideo || isMediaBatchBusy}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                    scene.video_url
                      ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                      : 'border-white/[0.14] text-[#F3EFE6] hover:border-[#D99B26]/60 hover:text-[#E8B24B]'
                  }`}
                >
                  {isAnimatingVideo ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Film className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {isAnimatingVideo
                    ? 'Animating...'
                    : scene.video_url
                      ? 'Re-Animate Clip'
                      : 'Animate Scene'}
                </button>
              </div>

              {scene.video_url && (() => {
                const ext = getVideoExtensionFromMime(
                  scene.video_mime_type || scene.video_blob?.type
                );
                return (
                  <a
                    href={scene.video_url}
                    download={`scene_${sceneIndexStr}.${ext}`}
                    title={`Download Scene ${sceneIndexStr} ${ext.toUpperCase()} video clip`}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] px-2.5 py-1.5 text-xs text-[#D5D0C5] transition-colors hover:border-[#D99B26]/60 hover:text-[#E8B24B] whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    {ext.toUpperCase()}
                  </a>
                );
              })()}
            </div>

            {scene.artwork_url && !scene.video_url && (
              <a
                href={scene.artwork_url}
                download={`scene_${sceneIndexStr}.png`}
                title={`Download Scene ${sceneIndexStr} illustration PNG`}
                className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] px-2.5 py-1.5 text-xs text-[#9B9CA8] transition-colors hover:border-[#D99B26]/60 hover:text-[#E8B24B] whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                PNG
              </a>
            )}
          </div>

          {/* Arabic Audio & Script Editing Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onPlayAudio(scene)}
                disabled={isLoadingAr}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isPlayingAr
                    ? 'border-[#D99B26] bg-[#D99B26]/15 text-[#E8B24B]'
                    : 'border-white/[0.14] text-[#F3EFE6] hover:border-[#D99B26]/60 hover:text-[#E8B24B]'
                }`}
              >
                {isLoadingAr ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : isPlayingAr ? (
                  <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {isLoadingAr ? 'Synthesizing AR...' : isPlayingAr ? 'Stop Arabic' : 'Play Arabic'}
              </button>

              {cachedAudioUrls[arAudioKey] && (
                <a
                  href={cachedAudioUrls[arAudioKey]}
                  download={`scene_${sceneIndexStr}_ar.wav`}
                  title={`Download Scene ${sceneIndexStr} Arabic WAV`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.1] text-[#E8B24B] transition-colors hover:border-[#D99B26]/60"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="sr-only">Download AR WAV</span>
                </a>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={isSplittingScene || isExtendingMotion || isMediaBatchBusy}
                onClick={() =>
                  onSplitScene(scene, videoDurationSec, speakerDurationSec)
                }
                title="Split this scene into 2 story-consistent consecutive scenes"
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#9B9CA8] transition-colors hover:bg-white/[0.05] hover:text-[#E8B24B] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {isSplittingScene ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E8B24B]" aria-hidden="true" />
                ) : (
                  <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {isSplittingScene ? 'Splitting...' : 'Split into 2'}
              </button>
              <button
                type="button"
                onClick={() => setIsRevisingOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#9B9CA8] transition-colors hover:bg-white/[0.05] hover:text-[#F3EFE6] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Rewrite
              </button>
              <button
                type="button"
                onClick={isEditing ? () => setIsEditing(false) : handleStartEdit}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#9B9CA8] transition-colors hover:bg-white/[0.05] hover:text-[#F3EFE6] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                Edit
              </button>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

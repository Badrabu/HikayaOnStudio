import { useState } from 'react';
import { Check, Copy, Loader2, Square, Volume2 } from 'lucide-react';
import {
  SLOT_PADDING_SECONDS,
  type ArabicMasterBundle,
  type ExportProgressUpdate,
  type SyncedSceneSlot,
} from '../../services/exportService';
import {
  type ParableStoryboard,
  type StoryboardScene,
  type VoiceName,
} from '../types/storyboard';
import {
  fallbackChapterTitle,
  formatTimecode,
  formatYoutubeChaptersBlock,
  groupScenesByChapter,
} from '../utils/editorial';
import { AudioEngineBar } from './AudioEngineBar';

interface VoiceoverStudioViewProps {
  storyboard: ParableStoryboard;
  arVoice: VoiceName;
  onSelectArVoice: (voice: VoiceName) => void;
  deliveryInstruction: string;
  onChangeDeliveryInstruction: (value: string) => void;
  onResetDeliveryInstruction: () => void;
  isDefaultDelivery: boolean;
  playingAudioKey: string | null;
  loadingAudioKey: string | null;
  exactArDurations: Record<number, number>;
  syncedSlots: Record<number, SyncedSceneSlot>;
  onPlayAudio: (scene: StoryboardScene) => void;
  exportProgress: ExportProgressUpdate | null;
  onRenderFullEpisodeZip: () => void;
  onCancelRender: () => void;
  masterBundle: ArabicMasterBundle | null;
  isPlayingMasterAr: boolean;
  onTogglePlayMasterAr: () => void;
  onDownloadZip: () => void;
  onDownloadMasterArWav: () => void;
  baseDriveFolderName?: string | null;
  driveFallbackNotice?: string | null;
}

export function VoiceoverStudioView({
  storyboard,
  arVoice,
  onSelectArVoice,
  deliveryInstruction,
  onChangeDeliveryInstruction,
  onResetDeliveryInstruction,
  isDefaultDelivery,
  playingAudioKey,
  loadingAudioKey,
  exactArDurations,
  syncedSlots,
  onPlayAudio,
  exportProgress,
  onRenderFullEpisodeZip,
  onCancelRender,
  masterBundle,
  isPlayingMasterAr,
  onTogglePlayMasterAr,
  onDownloadZip,
  onDownloadMasterArWav,
  baseDriveFolderName,
  driveFallbackNotice,
}: VoiceoverStudioViewProps) {
  const [copiedTitleKey, setCopiedTitleKey] = useState<string | null>(null);

  const handleCopyTitle = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedTitleKey(key);
    setTimeout(() => setCopiedTitleKey(null), 1600);
  };

  const syncedArCount = Object.keys(exactArDurations).length;

  const startSecByScene: Record<number, number> = {};
  let calcCursor = 0;
  for (const s of storyboard.scenes) {
    const slot = syncedSlots[s.scene_number];
    const arDur = exactArDurations[s.scene_number];
    const startSec = slot ? slot.startSec : calcCursor;
    startSecByScene[s.scene_number] = startSec;
    const slotDur = slot
      ? slot.slotDurationSec
      : (arDur ?? s.duration_sec) + SLOT_PADDING_SECONDS;
    calcCursor = startSec + slotDur;
  }

  const chapterGroups = groupScenesByChapter(storyboard.scenes, startSecByScene);
  const youtubeChaptersText = formatYoutubeChaptersBlock(storyboard.scenes, startSecByScene);

  let runningSeconds = 0;
  let lastChapterHeading = '';

  return (
    <section className="mx-auto max-w-[1360px] px-6 py-10 space-y-8">
      <div className="border-b border-white/[0.08] pb-6">
        <div className="text-xs text-[#E8B24B]">
          Gemini 3.8 Flash TTS · Arabic-Only Master & DaVinci Resolve Pipeline
        </div>
        <h1 className="mt-2 font-display text-4xl font-semibold text-[#F3EFE6]">
          Arabic Voiceover & DaVinci Resolve Export Desk
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#9B9CA8]">
          Audition vocalized Fusha Arabic ({arVoice}) on any scene, or package all {storyboard.scenes.length} scenes into conformed 8-bit H.264 clips (/01_Video_H264/), matched Arabic WAVs + master_vo_ar.wav (/02_Voiceover_AR/), and an FCP7 XML v5 timeline.xml for 1-click DaVinci Resolve import.
        </p>
      </div>

      <AudioEngineBar
        arVoice={arVoice}
        onSelectArVoice={onSelectArVoice}
        deliveryInstruction={deliveryInstruction}
        onChangeDeliveryInstruction={onChangeDeliveryInstruction}
        onResetDeliveryInstruction={onResetDeliveryInstruction}
        isDefaultDelivery={isDefaultDelivery}
        exportProgress={exportProgress}
        onRenderFullEpisodeZip={onRenderFullEpisodeZip}
        onCancelRender={onCancelRender}
        masterBundle={masterBundle}
        isPlayingMasterAr={isPlayingMasterAr}
        onTogglePlayMasterAr={onTogglePlayMasterAr}
        onDownloadZip={onDownloadZip}
        onDownloadMasterArWav={onDownloadMasterArWav}
        syncedArCount={syncedArCount}
        totalScenes={storyboard.scenes.length}
        baseDriveFolderName={baseDriveFolderName}
        driveFallbackNotice={driveFallbackNotice}
      />

      {/* Arabic Recording Sheet */}
      <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121520]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] px-6 py-4 text-xs text-[#9B9CA8]">
          <span>
            {storyboard.scenes.length}-Scene Arabic Recording Sheet · AR Voice:{' '}
            <strong className="text-[#E8B24B]">{arVoice}</strong>
          </span>
          <span className="font-mono tabular-nums">
            {Object.keys(syncedSlots).length > 0
              ? 'Locked to exact Arabic WAV + 0.6s Resolve slots'
              : 'Click Save Episode Version to render, conform & version all scenes'}
          </span>
        </div>

        <div className="divide-y divide-white/[0.07]">
          {storyboard.scenes.map((scene) => {
            const slot = syncedSlots[scene.scene_number];
            const arDur = exactArDurations[scene.scene_number];

            const startSec = slot ? slot.startSec : runningSeconds;
            const slotDur = slot
              ? slot.slotDurationSec
              : (arDur ?? scene.duration_sec) + SLOT_PADDING_SECONDS;
            const spokenEndSec = slot
              ? slot.spokenEndSec
              : startSec + (arDur ?? scene.duration_sec);
            runningSeconds = startSec + slotDur;

            const startTc = formatTimecode(startSec);
            const endTc = formatTimecode(spokenEndSec);

            const arKey = `${scene.scene_number}-ar`;
            const isPlayingAr = playingAudioKey === arKey;
            const isLoadingAr = loadingAudioKey === arKey;
            const idxStr = String(scene.scene_number).padStart(2, '0');
            const chapterTitle = fallbackChapterTitle(scene);
            const showChapterDivider = chapterTitle !== lastChapterHeading;
            lastChapterHeading = chapterTitle;

            return (
              <div key={scene.scene_number}>
                {showChapterDivider && (
                  <div className="flex items-center justify-between gap-4 bg-[#0E111B] px-6 py-2.5 text-xs">
                    <span className="font-medium text-[#E8B24B]">{chapterTitle}</span>
                    <span className="font-mono text-[#9B9CA8] tabular-nums">
                      {startTc}
                    </span>
                  </div>
                )}
                <div className="grid grid-cols-1 gap-4 px-6 py-5 lg:grid-cols-12 lg:items-center">
                  <div className="lg:col-span-3">
                    <div className="font-mono text-xs text-[#E8B24B] tabular-nums">
                      Scene {idxStr} · {startTc} → {endTc}
                    </div>
                    <div className="mt-1 text-sm font-semibold text-[#F3EFE6]">
                      {scene.title_ar || scene.title_en}
                    </div>
                    <div className="mt-0.5 text-xs text-[#9B9CA8] tabular-nums">
                      {typeof arDur === 'number'
                        ? `AR ${arDur.toFixed(1)}s (+0.6s slot)`
                        : `${scene.duration_sec}s est · AR pending`}
                    </div>
                  </div>

                  <div className="space-y-1.5 lg:col-span-7">
                    <p
                      dir="rtl"
                      lang="ar"
                      className="font-arabic text-right text-lg leading-[1.9] text-[#F3EFE6]"
                    >
                      {scene.narration_ar}
                    </p>
                    <p className="text-xs leading-relaxed text-[#7F8291]">
                      Ref: {scene.narration_en}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-start gap-2 lg:col-span-2 lg:justify-end">
                    <button
                      type="button"
                      onClick={() => onPlayAudio(scene)}
                      disabled={isLoadingAr || Boolean(exportProgress)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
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
                      {isPlayingAr ? 'Stop AR' : 'Play AR'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Timestamped YouTube Chapters Block */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#121520] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#F3EFE6]">
              YouTube Chapters ({chapterGroups.length} Acts)
            </h2>
            <p className="mt-1 text-xs text-[#9B9CA8]">
              Compiled automatically from scene chapter titles and included in youtube_seo.txt.
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleCopyTitle('youtube-chapters', youtubeChaptersText)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] px-3.5 py-1.5 text-xs font-medium text-[#F3EFE6] hover:bg-white/[0.05] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedTitleKey === 'youtube-chapters' ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#E8B24B]" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Chapters
              </>
            )}
          </button>
        </div>

        <div className="mt-4 divide-y divide-white/[0.06] rounded-xl border border-white/[0.07] bg-[#0B0D14] px-4">
          {chapterGroups.map((chapter) => (
            <div
              key={`${chapter.chapterIndex}-${chapter.title}`}
              className="flex items-center justify-between gap-4 py-2.5 text-xs"
            >
              <div className="flex items-center gap-3">
                <span className="font-mono font-medium text-[#E8B24B] tabular-nums">
                  {chapter.startTimecode}
                </span>
                <span className="font-medium text-[#F3EFE6]">{chapter.title}</span>
              </div>
              <span className="font-mono text-[#9B9CA8] tabular-nums">
                S{String(chapter.startScene).padStart(2, '0')}–S
                {String(chapter.endScene).padStart(2, '0')}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* YouTube Documentary Packaging Titles */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/[0.08] bg-[#121520] p-6">
          <h2 className="font-display text-2xl font-semibold text-[#F3EFE6]">
            YouTube Titles — Arabic
          </h2>
          <div className="mt-4 divide-y divide-white/[0.07]">
            {storyboard.youtube_titles_ar.map((title, idx) => {
              const key = `ar-${idx}`;
              return (
                <div
                  key={key}
                  className="flex items-center justify-between gap-4 py-3"
                >
                  <button
                    type="button"
                    onClick={() => handleCopyTitle(key, title)}
                    className="inline-flex items-center gap-1 text-xs text-[#9B9CA8] hover:text-[#F3EFE6] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedTitleKey === key ? (
                      <Check className="h-3.5 w-3.5 text-[#E8B24B]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedTitleKey === key ? 'Copied' : 'Copy'}
                  </button>
                  <span
                    dir="rtl"
                    lang="ar"
                    className="font-arabic text-right text-lg text-[#F3EFE6]"
                  >
                    {title}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#121520] p-6">
          <h2 className="font-display text-2xl font-semibold text-[#F3EFE6]">
            YouTube Titles — English Reference
          </h2>
          <div className="mt-4 divide-y divide-white/[0.07]">
            {storyboard.youtube_titles_en.map((title, idx) => {
              const key = `en-${idx}`;
              return (
                <div
                  key={key}
                  className="flex items-center justify-between gap-4 py-3 text-sm text-[#EAE5DB]"
                >
                  <span>{title}</span>
                  <button
                    type="button"
                    onClick={() => handleCopyTitle(key, title)}
                    className="inline-flex items-center gap-1 text-xs text-[#9B9CA8] hover:text-[#F3EFE6] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedTitleKey === key ? (
                      <Check className="h-3.5 w-3.5 text-[#E8B24B]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedTitleKey === key ? 'Copied' : 'Copy'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

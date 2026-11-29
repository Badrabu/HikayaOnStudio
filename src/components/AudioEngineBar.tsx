import {
  Archive,
  Download,
  FolderCheck,
  FolderDown,
  Loader2,
  Play,
  Square,
  X,
} from 'lucide-react';
import {
  type ArabicMasterBundle,
  type ExportProgressUpdate,
} from '../../services/exportService';
import { VOICE_OPTIONS, type VoiceName } from '../types/storyboard';
import { formatTimecode } from '../utils/editorial';

interface AudioEngineBarProps {
  arVoice: VoiceName;
  onSelectArVoice: (voice: VoiceName) => void;
  deliveryInstruction: string;
  onChangeDeliveryInstruction: (value: string) => void;
  onResetDeliveryInstruction: () => void;
  isDefaultDelivery: boolean;
  exportProgress: ExportProgressUpdate | null;
  onRenderFullEpisodeZip: () => void;
  onCancelRender: () => void;
  masterBundle: ArabicMasterBundle | null;
  isPlayingMasterAr: boolean;
  onTogglePlayMasterAr: () => void;
  onDownloadZip: () => void;
  onDownloadMasterArWav: () => void;
  syncedArCount: number;
  totalScenes: number;
  baseDriveFolderName?: string | null;
  driveFallbackNotice?: string | null;
}

export function AudioEngineBar({
  arVoice,
  onSelectArVoice,
  deliveryInstruction,
  onChangeDeliveryInstruction,
  onResetDeliveryInstruction,
  isDefaultDelivery,
  exportProgress,
  onRenderFullEpisodeZip,
  onCancelRender,
  masterBundle,
  isPlayingMasterAr,
  onTogglePlayMasterAr,
  onDownloadZip,
  onDownloadMasterArWav,
  syncedArCount,
  totalScenes,
  baseDriveFolderName,
  driveFallbackNotice,
}: AudioEngineBarProps) {
  const isRendering = Boolean(exportProgress);
  const progressPct =
    exportProgress && exportProgress.totalSteps > 0
      ? Math.round((exportProgress.completedSteps / exportProgress.totalSteps) * 100)
      : 0;

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#121520] p-5">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        {/* Left: Arabic-Only Voice Casting */}
        <div className="flex flex-wrap items-center gap-3.5">
          <div className="flex items-center gap-2">
            <label
              htmlFor="ar-voice-select"
              className="text-xs font-medium text-[#9B9CA8] whitespace-nowrap"
            >
              Arabic Voice (Fusha)
            </label>
            <select
              id="ar-voice-select"
              value={arVoice}
              disabled={isRendering}
              onChange={(e) => onSelectArVoice(e.target.value as VoiceName)}
              className="rounded-lg border border-white/[0.12] bg-[#0B0D14] px-2.5 py-1.5 text-xs font-medium text-[#E8B24B] focus:border-[#D99B26] focus:outline-none disabled:opacity-50"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id} className="bg-[#121520]">
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div className="hidden sm:flex items-center gap-2 text-xs text-[#9B9CA8] tabular-nums">
            <span>Gemini 3.8 Flash TTS</span>
            <span aria-hidden="true">·</span>
            <span>8-bit H.264 + FCP7 XML</span>
            <span aria-hidden="true">·</span>
            <span>
              AR {syncedArCount}/{totalScenes}
            </span>
            <span aria-hidden="true">·</span>
            <span className={baseDriveFolderName ? 'text-emerald-300 font-medium' : 'text-[#9B9CA8]'}>
              {baseDriveFolderName ? `Drive: ${baseDriveFolderName}` : 'Versioned ZIP Export'}
            </span>
          </div>
        </div>

        {/* Right: Save Episode Version (Local Drive Folder or Identical-Hierarchy ZIP Fallback) */}
        <div className="flex flex-wrap items-center gap-2.5">
          {isRendering && exportProgress ? (
            <div className="flex items-center gap-3">
              <div
                className={`flex items-center gap-2 text-xs tabular-nums ${
                  exportProgress.retrying ? 'text-amber-300' : 'text-[#E8B24B]'
                }`}
              >
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                <span>
                  {exportProgress.detail} ({progressPct}%)
                </span>
              </div>
              <button
                type="button"
                onClick={onCancelRender}
                className="inline-flex items-center gap-1 rounded-lg border border-white/[0.14] px-3 py-1.5 text-xs font-medium text-[#D5D0C5] hover:bg-white/[0.06] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onRenderFullEpisodeZip}
              className="inline-flex items-center gap-2 rounded-lg bg-[#D99B26] px-4 py-2 text-xs font-semibold text-[#0B0D14] transition-colors hover:bg-[#E8B24B] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8B24B]"
            >
              {baseDriveFolderName ? (
                <FolderDown className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Archive className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Save Episode Version ({totalScenes} Scenes)
            </button>
          )}
        </div>
      </div>

      {/* Fallback Notice when File System Access API is blocked in embedded iframe */}
      {driveFallbackNotice && !baseDriveFolderName && (
        <div className="mt-3 rounded-lg border border-amber-400/25 bg-amber-500/8 px-3 py-2 text-[11.5px] leading-relaxed text-amber-200/90">
          {driveFallbackNotice}
        </div>
      )}

      {/* Progress Bar when rendering */}
      {isRendering && exportProgress && (
        <div className="mt-4 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-mono text-[#9B9CA8] tabular-nums">
            <span>
              {exportProgress.retrying
                ? `Retrying after rate limit · ${exportProgress.detail}`
                : exportProgress.phase === 'audio'
                  ? exportProgress.detail
                  : exportProgress.phase === 'stitching'
                    ? 'Padding Per-Scene Arabic WAVs & Stitching master_vo_ar.wav'
                    : exportProgress.phase === 'conforming'
                      ? `FFmpeg 8-bit H.264 Conform · ${exportProgress.detail}`
                      : exportProgress.phase === 'writing'
                        ? `Writing Versioned Drive Folder · ${exportProgress.detail}`
                        : `Packaging Versioned DaVinci Resolve Archive · Scene ${exportProgress.sceneNumber}/${exportProgress.totalScenes}`}
            </span>
            <span>{progressPct}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className={`h-full transition-all duration-300 ${
                exportProgress.retrying ? 'bg-amber-400' : 'bg-[#D99B26]'
              }`}
              style={{ width: `${Math.max(4, progressPct)}%` }}
            />
          </div>
        </div>
      )}

      {/* Calm Storyteller Delivery Direction */}
      <div className="mt-4 flex flex-col gap-2 border-t border-white/[0.07] pt-3.5 sm:flex-row sm:items-center sm:gap-3">
        <label
          htmlFor="delivery-instruction-input"
          className="text-xs font-medium text-[#9B9CA8] whitespace-nowrap shrink-0"
        >
          Arabic Voice Direction
        </label>
        <input
          id="delivery-instruction-input"
          type="text"
          value={deliveryInstruction}
          disabled={isRendering}
          onChange={(e) => onChangeDeliveryInstruction(e.target.value)}
          className="min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-[#0B0D14] px-3 py-1.5 text-xs text-[#D5D0C5] focus:border-[#D99B26] focus:outline-none disabled:opacity-50"
        />
        {!isDefaultDelivery && (
          <button
            type="button"
            onClick={onResetDeliveryInstruction}
            className="text-xs text-[#E8B24B] hover:text-[#F3EFE6] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Reset Default
          </button>
        )}
      </div>

      {/* DaVinci Resolve Production Version Saved Strip */}
      {masterBundle && !isRendering && (
        <div className="mt-4 space-y-2 border-t border-white/[0.07] pt-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-[#D5D0C5] tabular-nums">
              {masterBundle.exportMode === 'directory' ? (
                <span className="inline-flex items-center gap-1.5 font-mono font-medium text-emerald-300">
                  <FolderCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Saved to {masterBundle.savedPathDisplay}
                </span>
              ) : (
                <span className="font-mono font-medium text-[#E8B24B]">
                  {masterBundle.zipFilename}
                </span>
              )}
              <span aria-hidden="true">·</span>
              <span>
                {formatTimecode(masterBundle.totalDurationSec)} (
                {masterBundle.totalDurationSec.toFixed(2)}s Arabic runtime)
              </span>
              <span aria-hidden="true">·</span>
              <span>
                story_master.json · 01_Video_H264/ · 02_Voiceover_AR/ · timeline.xml
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onTogglePlayMasterAr}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isPlayingMasterAr
                    ? 'border-[#D99B26] bg-[#D99B26]/15 text-[#E8B24B]'
                    : 'border-white/[0.14] text-[#F3EFE6] hover:bg-white/[0.05]'
                }`}
              >
                {isPlayingMasterAr ? (
                  <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                ) : (
                  <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                )}
                {isPlayingMasterAr ? 'Stop AR' : 'Play Master AR'}
              </button>

              <button
                type="button"
                onClick={onDownloadMasterArWav}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.14] px-2.5 py-1.5 text-xs font-medium text-[#D5D0C5] hover:bg-white/[0.05] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Master AR WAV
              </button>

              {masterBundle.zipBlobUrl && (
                <button
                  type="button"
                  onClick={onDownloadZip}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D99B26]/60 bg-[#D99B26]/12 px-3 py-1.5 text-xs font-semibold text-[#E8B24B] hover:bg-[#D99B26]/22 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                  Download Version ZIP
                </button>
              )}
            </div>
          </div>

          {masterBundle.fallbackNotice && (
            <p className="text-[11px] text-amber-200/90">
              {masterBundle.fallbackNotice}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

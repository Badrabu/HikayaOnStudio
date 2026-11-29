import {
  type StoryboardScene,
  type VoiceName,
} from '../src/types/storyboard';
import {
  DEFAULT_PROXY_URL,
  getMediaProxyUrl,
  normalizeProxyUrl,
} from '../src/utils/apiSettings';
import { parseWavBase64, type ParsedWav } from '../src/utils/wavAudio';
import {
  TransientApiError,
  isHardQuotaMessage,
  runResilientBatchQueue,
  withRateLimitBackoff,
  type RateLimitRetryInfo,
} from './mediaService';

export const proxyUrl = DEFAULT_PROXY_URL;
export const TTS_PROXY_PATH = '/tts';
export const DEFAULT_VOICE_AR: VoiceName = 'Orus';
export const SLOT_PADDING_SECONDS = 0.6;

export const DEFAULT_DELIVERY_AR =
  'Warm documentary baritone storyteller speaking vocalized Classical Fusha Arabic with calm, unhurried, contemplative cadence and crisp articulation.';

export interface CachedAudioClip {
  base64: string;
  dataUrl: string;
  durationSec: number;
  voice: VoiceName;
  language: 'ar';
}

export interface SyncedSceneSlot {
  sceneNumber: number;
  startSec: number;
  spokenEndSec: number;
  slotEndSec: number;
  arDurationSec: number;
  slotDurationSec: number;
}

export interface RawSceneArabicAudio {
  sceneNumber: number;
  arWav: ParsedWav;
}

export interface MatchedSceneAudioFiles {
  sceneNumber: number;
  arFilename: string;
  arDurationSec: number;
  slotDurationSec: number;
  arPaddedWavBlob: Blob;
}

export interface SyncedArabicMasterAudio {
  arBlob: Blob;
  totalDurationSec: number;
  slots: SyncedSceneSlot[];
  sceneFiles: MatchedSceneAudioFiles[];
}

export interface AudioBatchProgressUpdate {
  sceneIndex: number;
  sceneNumber: number;
  totalScenes: number;
  language: 'ar';
  cached: boolean;
  retrying?: boolean;
  message: string;
}

/**
 * Estimates spoken Classical Fusha Arabic narration duration (in seconds) when the
 * scene's exact WAV hasn't been synthesized yet.
 * Calibrated for calm documentary baritone delivery (~2.05 Arabic words/sec + brief phrasing pauses).
 */
export function estimateArabicDurationSec(arabicText: string, fallbackSec = 6): number {
  const cleaned = (arabicText || '').trim();
  if (!cleaned) return Math.max(2, fallbackSec);

  const words = cleaned.split(/\s+/).filter(Boolean).length;
  const clausePauses = (cleaned.match(/[،؛.!؟:]/g) || []).length * 0.22;
  const estimated = words / 2.05 + clausePauses;
  return Math.max(2.0, Number(estimated.toFixed(1)));
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function encodeWavFromPcm(
  pcmBytes: Uint8Array,
  sampleRate: number,
  numChannels: number,
  bitsPerSample: number
): Blob {
  const blockAlign = numChannels * (bitsPerSample / 8);
  const byteRate = sampleRate * blockAlign;
  const headerSize = 44;
  const buffer = new ArrayBuffer(headerSize + pcmBytes.byteLength);
  const view = new DataView(buffer);
  const out = new Uint8Array(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + pcmBytes.byteLength, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, pcmBytes.byteLength, true);

  out.set(pcmBytes, headerSize);
  return new Blob([buffer], { type: 'audio/wav' });
}

interface RawTtsPayload {
  audioBase64?: string;
  mimeType?: string;
  durationSec?: number;
  error?: string;
  retryable?: boolean;
}

async function parseTtsResponse(response: Response): Promise<RawTtsPayload> {
  const contentType = (response.headers.get('content-type') || '').toLowerCase();

  if (
    response.ok &&
    (contentType.startsWith('audio/') ||
      contentType.includes('application/octet-stream'))
  ) {
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > 0) {
      return {
        audioBase64: arrayBufferToBase64(buffer),
        mimeType: contentType.startsWith('audio/')
          ? contentType.split(';')[0]
          : 'audio/wav',
      };
    }
  }

  const rawText = await response.text().catch(() => '');
  let parsed: Record<string, unknown> = {};
  if (rawText) {
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      parsed = { error: rawText.slice(0, 260) };
    }
  }

  const nestedData =
    parsed.data && typeof parsed.data === 'object'
      ? (parsed.data as Record<string, unknown>)
      : undefined;
  const rawAudio =
    (typeof parsed.audioBase64 === 'string' && parsed.audioBase64) ||
    (typeof parsed.audio === 'string' && parsed.audio) ||
    (typeof parsed.audioContent === 'string' && parsed.audioContent) ||
    (typeof nestedData?.audioBase64 === 'string' && nestedData.audioBase64) ||
    (typeof nestedData?.audio === 'string' && nestedData.audio) ||
    '';

  const dataUrlMatch = rawAudio.match(/^data:([^;]+);base64,(.+)$/s);
  const audioBase64 = dataUrlMatch ? dataUrlMatch[2] : rawAudio;
  const mimeType =
    (typeof parsed.mimeType === 'string' && parsed.mimeType) ||
    (dataUrlMatch ? dataUrlMatch[1] : undefined) ||
    'audio/wav';

  return {
    audioBase64: audioBase64 || undefined,
    mimeType,
    durationSec:
      typeof parsed.durationSec === 'number' ? parsed.durationSec : undefined,
    error: typeof parsed.error === 'string' ? parsed.error : undefined,
    retryable:
      typeof parsed.retryable === 'boolean' ? parsed.retryable : undefined,
  };
}

/**
 * Synthesizes a single scene's vocalized Fusha Arabic WAV clip.
 * Automatically routes through the configured Cloudflare Worker `proxyUrl` (`/tts`)
 * when enabled, and seamlessly falls back to the local `/api/audio/narrate` endpoint
 * (Gemini 3.8 Flash TTS · `gemini-3.8-flash-tts`, default voice `Orus`) if the proxy
 * route is unavailable or unreachable.
 */
export async function synthesizeNarrationClip(params: {
  text: string;
  voiceName?: VoiceName;
  deliveryInstruction?: string;
  proxyUrl?: string;
  fetchImpl?: typeof fetch;
  shouldCancel?: () => boolean;
  onRetry?: (info: RateLimitRetryInfo) => void;
}): Promise<CachedAudioClip> {
  const voice = params.voiceName || DEFAULT_VOICE_AR;
  const delivery = params.deliveryInstruction?.trim() || DEFAULT_DELIVERY_AR;
  const fetchImpl = params.fetchImpl ?? fetch;
  const activeProxyUrl =
    params.proxyUrl !== undefined
      ? normalizeProxyUrl(params.proxyUrl)
      : getMediaProxyUrl();

  const requestBody = JSON.stringify({
    text: params.text,
    language: 'ar',
    voiceName: voice,
    deliveryInstruction: delivery,
  });

  const payload = await withRateLimitBackoff(
    async () => {
      if (activeProxyUrl) {
        try {
          const proxyResponse = await fetchImpl(
            `${activeProxyUrl}${TTS_PROXY_PATH}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: requestBody,
            }
          );

          const proxyData = await parseTtsResponse(proxyResponse);
          if (proxyResponse.ok && proxyData.audioBase64) {
            return proxyData;
          }

          // If the Worker proxy does not yet expose /tts (404/405/501) or is
          // rate-limited/unavailable, seamlessly fall back to local /api/audio/narrate.
          const shouldFallbackToLocal =
            proxyResponse.status === 404 ||
            proxyResponse.status === 405 ||
            proxyResponse.status === 501 ||
            proxyResponse.status === 429 ||
            proxyResponse.status === 502 ||
            proxyResponse.status === 503 ||
            proxyResponse.status === 504;

          if (!shouldFallbackToLocal) {
            throw new Error(
              proxyData.error ||
                `Media proxy TTS returned HTTP ${proxyResponse.status}.`
            );
          }
        } catch (proxyErr) {
          // Network/CORS failure on external proxy -> fall back to local /api/audio/narrate
          if (
            proxyErr instanceof Error &&
            proxyErr.message.startsWith('Media proxy TTS returned HTTP ')
          ) {
            throw proxyErr;
          }
        }
      }

      const response = await fetchImpl('/api/audio/narrate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: requestBody,
      });

      const data = await parseTtsResponse(response);

      const isTransientStatus =
        response.status === 429 ||
        response.status === 503 ||
        response.status === 502 ||
        response.status === 504;

      if (
        isTransientStatus &&
        data.retryable !== false &&
        !isHardQuotaMessage(data.error || '')
      ) {
        throw new TransientApiError(
          data.error || `Rate limit or temporary server error (HTTP ${response.status})`,
          response.status
        );
      }

      if (!response.ok || !data.audioBase64) {
        throw new Error(data.error || 'Gemini 3.8 Flash TTS failed to synthesize Arabic audio.');
      }

      return data;
    },
    {
      shouldCancel: params.shouldCancel,
      onRetry: params.onRetry,
    }
  );

  const mimeType = payload.mimeType || 'audio/wav';
  let exactDuration = Number(payload.durationSec) || 0;
  if (mimeType.includes('wav')) {
    try {
      const parsed = parseWavBase64(payload.audioBase64!);
      if (parsed.durationSec > 0) {
        exactDuration = parsed.durationSec;
      }
    } catch {
      // Fallback to durationSec or word-rate estimate below
    }
  }
  if (exactDuration <= 0) {
    exactDuration = estimateArabicDurationSec(params.text);
  }

  return {
    base64: payload.audioBase64!,
    dataUrl: `data:${mimeType};base64,${payload.audioBase64!}`,
    durationSec: exactDuration,
    voice,
    language: 'ar',
  };
}

/**
 * Arabic-Only Batch TTS: ensures every scene has its vocalized Fusha Arabic (`Orus` default)
 * WAV audio clip, auto-generating ONLY missing Arabic tracks with live
 * "Rendering Scene X/Y Audio..." progress while reusing valid cached clips.
 */
export async function ensureAllScenesArabicAudio(params: {
  scenes: StoryboardScene[];
  arVoice?: VoiceName;
  deliveryAr?: string;
  existingCache: Record<string, CachedAudioClip>;
  onClipRendered?: (key: string, clip: CachedAudioClip) => void;
  onProgress?: (update: AudioBatchProgressUpdate) => void;
  shouldCancel?: () => boolean;
}): Promise<RawSceneArabicAudio[] | null> {
  const {
    scenes,
    arVoice = DEFAULT_VOICE_AR,
    deliveryAr = DEFAULT_DELIVERY_AR,
    existingCache,
    onClipRendered,
    onProgress,
    shouldCancel,
  } = params;

  const orderedScenes = [...scenes].sort((a, b) => a.scene_number - b.scene_number);
  const localCache: Record<string, CachedAudioClip> = { ...existingCache };

  return runResilientBatchQueue<StoryboardScene, RawSceneArabicAudio>({
    items: orderedScenes,
    labelForItem: (_scene, idx, total) => `Rendering Scene ${idx + 1}/${total} Arabic Audio...`,
    shouldCancel,
    worker: async (scene, idx, total) => {
      const displayIdx = idx + 1;
      const arKey = `${scene.scene_number}-ar`;
      let arClip = localCache[arKey];
      const arCached = Boolean(arClip && arClip.voice === arVoice);

      onProgress?.({
        sceneIndex: displayIdx,
        sceneNumber: scene.scene_number,
        totalScenes: total,
        language: 'ar',
        cached: arCached,
        message: arCached
          ? `Scene ${displayIdx}/${total} Arabic Audio ready (${arVoice} cached)`
          : `Rendering Scene ${displayIdx}/${total} Audio... (Arabic · ${arVoice})`,
      });

      if (!arCached) {
        arClip = await synthesizeNarrationClip({
          text: scene.narration_ar,
          voiceName: arVoice,
          deliveryInstruction: deliveryAr,
          shouldCancel,
          onRetry: (info) => {
            onProgress?.({
              sceneIndex: displayIdx,
              sceneNumber: scene.scene_number,
              totalScenes: total,
              language: 'ar',
              cached: false,
              retrying: true,
              message: `Rate limit · Retrying Scene ${displayIdx}/${total} Arabic Audio in ${Math.round(info.delayMs / 1000)}s...`,
            });
          },
        });
        localCache[arKey] = arClip;
        onClipRendered?.(arKey, arClip);
      }

      return {
        sceneNumber: scene.scene_number,
        arWav: parseWavBase64(arClip!.base64),
      };
    },
  });
}

/**
 * Arabic-Only WAV Padder & Master Stitcher:
 * Measures exact `dur_ar` per scene, sets `slot_duration = dur_ar + 0.6s`,
 * pads each individual `scene_XX_ar.wav` with trailing PCM silence to `slot_duration`,
 * and stitches the combined `master_vo_ar.wav`.
 */
export function stitchArabicTracks(
  clips: RawSceneArabicAudio[],
  paddingSec = SLOT_PADDING_SECONDS
): SyncedArabicMasterAudio {
  if (clips.length === 0) {
    throw new Error('No Arabic scene audio clips available to stitch.');
  }

  const sampleRate = clips[0].arWav.sampleRate || 24000;
  const numChannels = clips[0].arWav.numChannels || 1;
  const bitsPerSample = clips[0].arWav.bitsPerSample || 16;
  const blockAlign = numChannels * (bitsPerSample / 8);
  const byteRate = sampleRate * blockAlign;
  const pauseSamples = Math.round(sampleRate * paddingSec);

  const slotSampleCounts: number[] = [];
  let totalSamples = 0;

  for (const clip of clips) {
    const arSamples = Math.floor(clip.arWav.pcmData.byteLength / blockAlign);
    const slotSamples = arSamples + pauseSamples;
    slotSampleCounts.push(slotSamples);
    totalSamples += slotSamples;
  }

  const totalPcmBytes = totalSamples * blockAlign;
  const masterArPcm = new Uint8Array(totalPcmBytes);

  let writeByteOffset = 0;
  let timeCursorSec = 0;
  const slots: SyncedSceneSlot[] = [];
  const sceneFiles: MatchedSceneAudioFiles[] = [];

  for (let i = 0; i < clips.length; i++) {
    const { sceneNumber, arWav } = clips[i];
    const slotBytes = slotSampleCounts[i] * blockAlign;

    // Zero-initialized buffer for trailing silence padding
    const sceneArPcm = new Uint8Array(slotBytes);
    const arCopyLen = Math.min(arWav.pcmData.byteLength, slotBytes);
    sceneArPcm.set(arWav.pcmData.subarray(0, arCopyLen), 0);

    masterArPcm.set(sceneArPcm, writeByteOffset);

    const arDurationSec = arCopyLen / byteRate;
    const slotDurationSec = slotBytes / byteRate;

    const idx = String(sceneNumber).padStart(2, '0');
    const arPaddedWavBlob = encodeWavFromPcm(
      sceneArPcm,
      sampleRate,
      numChannels,
      bitsPerSample
    );

    sceneFiles.push({
      sceneNumber,
      arFilename: `scene_${idx}_ar.wav`,
      arDurationSec,
      slotDurationSec,
      arPaddedWavBlob,
    });

    slots.push({
      sceneNumber,
      startSec: timeCursorSec,
      spokenEndSec: timeCursorSec + arDurationSec,
      slotEndSec: timeCursorSec + slotDurationSec,
      arDurationSec,
      slotDurationSec,
    });

    writeByteOffset += slotBytes;
    timeCursorSec += slotDurationSec;
  }

  const arBlob = encodeWavFromPcm(masterArPcm, sampleRate, numChannels, bitsPerSample);

  return {
    arBlob,
    totalDurationSec: timeCursorSec,
    slots,
    sceneFiles,
  };
}

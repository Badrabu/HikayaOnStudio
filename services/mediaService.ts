import {
  STYLE_LOCK,
  getAnimationEngineOption,
  getImageProviderBadgeLabel,
  type AnimationEngineId,
  type ImageProviderId,
  type ParableStoryboard,
  type StoryBible,
  type StoryBibleCharacter,
  type StoryBibleLocation,
  type StoryboardScene,
} from '../src/types/storyboard';
import {
  DEFAULT_PROXY_URL,
  getFallbackImageApiKeys,
  getMediaProxyUrl,
  normalizeProxyUrl,
  type FallbackImageApiKeys,
} from '../src/utils/apiSettings';
import {
  applyStyleLock,
  scrubConflictingStyleTokens,
} from '../src/utils/editorial';
import { measureVideoBlobDuration } from './ffmpegService';

export const proxyUrl = DEFAULT_PROXY_URL;
export const RATE_LIMIT_BASE_BACKOFF_MS = 4000;
export const BATCH_IMAGE_PACING_MS = 4000;
export const DEFAULT_MAX_RETRY_ATTEMPTS = 4;
export const HF_SDXL_WIDTH = 1024;
export const HF_SDXL_HEIGHT = 576;
export const FALLBACK_FLUX_STEPS = 4;
const VIDEO_POLL_INTERVAL_MS = 4000;
const VIDEO_MAX_POLL_WAIT_MS = 360_000; // 6 minutes max per animated clip

export interface RateLimitRetryInfo {
  attempt: number;
  maxAttempts: number;
  delayMs: number;
  reason: string;
}

export interface ImageFallbackNotice {
  from: 'Gemini' | 'NVIDIA FLUX' | 'HF SDXL';
  to: 'NVIDIA FLUX' | 'HF SDXL' | 'CF FLUX';
  reason: string;
}

export interface BatchQueueProgress<TItem> {
  index: number;
  total: number;
  item: TItem;
  status: 'processing' | 'retrying' | 'completed';
  message: string;
  retryInfo?: RateLimitRetryInfo;
}

export interface ReferenceImagePayload {
  data: string;
  mimeType: string;
  label?: string;
}

export interface GeneratedImageResult {
  base64: string;
  mimeType: string;
  dataUrl: string;
  blob: Blob;
  model: string;
  provider: ImageProviderId;
  providerLabel: 'Gemini' | 'NVIDIA FLUX' | 'HF SDXL' | 'CF FLUX';
}

export interface GeneratedVideoResult {
  interactionId: string;
  mimeType: string;
  blob: Blob;
  objectUrl: string;
  engineLabel: string;
  durationSec: number;
}

export function getVideoExtensionFromMime(mimeType?: string): 'mp4' | 'webm' {
  const lower = (mimeType || '').toLowerCase();
  if (lower.includes('webm')) return 'webm';
  return 'mp4';
}

export interface PreparedSceneMedia {
  sceneNumber: number;
  pngFilename?: string;
  pngBlob?: Blob;
  linkedFilename: string;
  hasVideo: boolean;
  videoFilename?: string;
  videoBlob?: Blob;
}

export type AnchorSubjectItem =
  | { kind: 'character'; data: StoryBibleCharacter }
  | { kind: 'location'; data: StoryBibleLocation };

export interface PreparedAnchorAsset {
  id: string;
  kind: 'character' | 'location';
  name: string;
  subtitle: string;
  filename: string;
  referencePrompt: string;
  pngBlob: Blob;
  dataUrl: string;
}

export class TransientApiError extends Error {
  readonly status?: number;
  readonly retryable = true;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'TransientApiError';
    this.status = status;
  }
}

export function isHardQuotaMessage(message: string): boolean {
  const lower = (message || '').toLowerCase();
  return (
    lower.includes('quota exhausted') ||
    lower.includes('limit: 0') ||
    lower.includes('exceeded your current quota') ||
    lower.includes('spending cap') ||
    lower.includes('spend cap') ||
    lower.includes('billing') ||
    lower.includes('perday') ||
    lower.includes('daily')
  );
}

export function isTransientRateLimitError(err: unknown): boolean {
  if (err instanceof TransientApiError) return true;
  const message = err instanceof Error ? err.message : String(err);
  if (isHardQuotaMessage(message)) return false;
  return (
    /\b429\b/.test(message) ||
    /\b503\b/.test(message) ||
    /\b502\b/.test(message) ||
    /\b504\b/.test(message) ||
    /RESOURCE_EXHAUSTED/i.test(message) ||
    /rate limit/i.test(message) ||
    /too many requests/i.test(message) ||
    /UNAVAILABLE/i.test(message) ||
    /overloaded/i.test(message) ||
    /Failed to fetch/i.test(message) ||
    /network/i.test(message)
  );
}

export function isFallbackTriggerStatus(status?: number, message?: string): boolean {
  if (status === 429 || status === 503) return true;
  const text = message || '';
  return (
    /\b429\b/.test(text) ||
    /\b503\b/.test(text) ||
    /RESOURCE_EXHAUSTED/i.test(text) ||
    /rate limit/i.test(text) ||
    /too many requests/i.test(text) ||
    /quota/i.test(text) ||
    /UNAVAILABLE/i.test(text) ||
    /overloaded/i.test(text)
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function cancelableSleep(
  ms: number,
  shouldCancel?: () => boolean
): Promise<boolean> {
  let waited = 0;
  while (waited < ms) {
    if (shouldCancel?.()) return true;
    const chunk = Math.min(250, ms - waited);
    await sleep(chunk);
    waited += chunk;
  }
  return Boolean(shouldCancel?.());
}

/**
 * Ensures any visual prompt sent to Gemini image generation is scrubbed of conflicting
 * camera/photo/generator tags and locked to the active Series Art Style.
 */
export function sanitizeMediaPrompt(
  prompt: string,
  seriesArtStyle: string = STYLE_LOCK
): string {
  return applyStyleLock(scrubConflictingStyleTokens(prompt), seriesArtStyle);
}

/**
 * NVIDIA NIM's `black-forest-labs/flux.1-schnell` safety filter has a known
 * false positive on the standalone word "seven" (e.g., "Seven youths" / "People of the Cave"),
 * silently returning HTTP 200 with a solid-black JPEG. Rewriting standalone "seven" to "7"
 * preserves exact scene meaning while preventing false-positive black frames.
 */
export function sanitizeNvidiaFluxPrompt(prompt: string): string {
  return (prompt || '').replace(/\bseven\b/gi, '7');
}

/**
 * Decodes an image data URL onto a 32x32 offscreen canvas in the browser and detects
 * solid-black / safety-blanked frames (such as NVIDIA NIM or SDXL NSFW blackouts).
 * Returns `false` in non-DOM test environments unless a custom detector is provided.
 */
export async function isImageDataUrlSolidBlack(dataUrl: string): Promise<boolean> {
  if (!dataUrl || typeof document === 'undefined' || typeof Image === 'undefined') {
    return false;
  }

  return new Promise<boolean>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const size = 32;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(false);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const pixels = ctx.getImageData(0, 0, size, size).data;
        let sampled = 0;
        let maxChannel = 0;
        let totalLuma = 0;
        let nearBlack = 0;

        for (let i = 0; i < pixels.length; i += 4) {
          const alpha = pixels[i + 3];
          if (alpha < 16) continue;
          const r = pixels[i];
          const g = pixels[i + 1];
          const b = pixels[i + 2];
          sampled += 1;
          if (r > maxChannel) maxChannel = r;
          if (g > maxChannel) maxChannel = g;
          if (b > maxChannel) maxChannel = b;
          totalLuma += 0.299 * r + 0.587 * g + 0.114 * b;
          if (r <= 14 && g <= 14 && b <= 14) {
            nearBlack += 1;
          }
        }

        if (sampled === 0) {
          resolve(true);
          return;
        }
        const avgLuma = totalLuma / sampled;
        const nearBlackRatio = nearBlack / sampled;
        resolve(maxChannel <= 16 || (avgLuma <= 4 && nearBlackRatio >= 0.985));
      } catch {
        resolve(false);
      }
    };
    img.onerror = () => resolve(false);
    img.src = dataUrl;
  });
}

/**
 * Decodes raw base64 bytes directly into a binary Blob (PNG image or MP4 video).
 */
export function base64ToBlob(base64: string, mimeType: string): Blob {
  const clean = base64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

/**
 * Reads any Blob into raw base64 (without data URL prefix) and MIME type.
 */
export function blobToBase64(blob: Blob): Promise<{ data: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const match = result.match(/^data:([^;]+);base64,(.+)$/s);
      if (!match) {
        reject(new Error('Failed to encode media blob as base64.'));
        return;
      }
      resolve({
        mimeType: match[1] || blob.type || 'image/png',
        data: match[2],
      });
    };
    reader.onerror = () => reject(new Error('Unable to read media bytes.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Fetches or decodes an existing image/video URL (data:, blob:, or asset path) directly into a Blob.
 */
export async function fetchMediaUrlAsBlob(url: string): Promise<Blob> {
  const dataMatch = url.match(/^data:([^;]+);base64,(.+)$/s);
  if (dataMatch) {
    return base64ToBlob(dataMatch[2], dataMatch[1] || 'image/png');
  }

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Unable to load media asset (HTTP ${response.status}).`);
  }
  return response.blob();
}

/**
 * Extracts raw base64 bytes and MIME type from a data URL, blob URL, or asset URL.
 */
export async function extractBase64FromImageUrl(
  url: string
): Promise<{ data: string; mimeType: string }> {
  const dataMatch = url.match(/^data:([^;]+);base64,(.+)$/s);
  if (dataMatch) {
    return {
      mimeType: dataMatch[1] || 'image/png',
      data: dataMatch[2],
    };
  }
  const blob = await fetchMediaUrlAsBlob(url);
  return blobToBase64(blob);
}

/**
 * Executes an async API/media operation with automatic 2-second exponential backoff
 * (2s -> 4s -> 8s) on transient rate limits (HTTP 429/503) or temporary network drops.
 */
export async function withRateLimitBackoff<T>(
  operation: () => Promise<T>,
  options?: {
    maxAttempts?: number;
    baseBackoffMs?: number;
    shouldCancel?: () => boolean;
    onRetry?: (info: RateLimitRetryInfo) => void;
  }
): Promise<T> {
  const maxAttempts = options?.maxAttempts ?? DEFAULT_MAX_RETRY_ATTEMPTS;
  const baseBackoffMs = options?.baseBackoffMs ?? RATE_LIMIT_BASE_BACKOFF_MS;

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (options?.shouldCancel?.()) {
      throw new Error('Batch operation cancelled.');
    }

    try {
      return await operation();
    } catch (err) {
      lastError = err;
      const retryable = isTransientRateLimitError(err);
      if (!retryable || attempt >= maxAttempts) {
        throw err;
      }

      const delayMs = baseBackoffMs * Math.pow(2, attempt - 1);
      const reason = err instanceof Error ? err.message : 'Transient API rate limit';

      options?.onRetry?.({
        attempt,
        maxAttempts,
        delayMs,
        reason,
      });

      let waited = 0;
      while (waited < delayMs) {
        if (options?.shouldCancel?.()) {
          throw new Error('Batch operation cancelled.');
        }
        const chunk = Math.min(250, delayMs - waited);
        await sleep(chunk);
        waited += chunk;
      }
    }
  }

  throw lastError;
}

/**
 * Resilient sequential batch queue that iterates dynamically over items.length
 * (supporting 12 to 32+ scenes and story_bible anchor assets), supports configurable
 * inter-request pacing (e.g., 4-second spacing between batch image generations),
 * reports live "Rendering Scene X of Y..." progress, and retries transient rate limits
 * automatically with exponential backoff.
 */
export async function runResilientBatchQueue<TItem, TResult>(params: {
  items: TItem[];
  labelForItem: (item: TItem, index: number, total: number) => string;
  worker: (item: TItem, index: number, total: number) => Promise<TResult>;
  onProgress?: (update: BatchQueueProgress<TItem>) => void;
  shouldCancel?: () => boolean;
  maxAttempts?: number;
  baseBackoffMs?: number;
  pacingDelayMs?: number;
  shouldSkipPacing?: (item: TItem, result: TResult) => boolean;
}): Promise<TResult[] | null> {
  const {
    items,
    labelForItem,
    worker,
    onProgress,
    shouldCancel,
    maxAttempts = DEFAULT_MAX_RETRY_ATTEMPTS,
    baseBackoffMs = RATE_LIMIT_BASE_BACKOFF_MS,
    pacingDelayMs = 0,
    shouldSkipPacing,
  } = params;

  const total = items.length;
  const results: TResult[] = [];

  for (let index = 0; index < total; index++) {
    if (shouldCancel?.()) return null;

    const item = items[index];
    const baseLabel = labelForItem(item, index, total);

    onProgress?.({
      index,
      total,
      item,
      status: 'processing',
      message: baseLabel,
    });

    try {
      const result = await withRateLimitBackoff(
        () => worker(item, index, total),
        {
          maxAttempts,
          baseBackoffMs,
          shouldCancel,
          onRetry: (retryInfo) => {
            const waitSec = Math.round(retryInfo.delayMs / 1000);
            onProgress?.({
              index,
              total,
              item,
              status: 'retrying',
              message: `Rate limit hit · Retrying ${baseLabel} in ${waitSec}s (attempt ${retryInfo.attempt + 1}/${retryInfo.maxAttempts})`,
              retryInfo,
            });
          },
        }
      );

      results.push(result);

      onProgress?.({
        index,
        total,
        item,
        status: 'completed',
        message: baseLabel,
      });

      if (
        pacingDelayMs > 0 &&
        index < total - 1 &&
        !shouldSkipPacing?.(item, result)
      ) {
        const paceSec = Math.max(1, Math.round(pacingDelayMs / 1000));
        onProgress?.({
          index,
          total,
          item,
          status: 'processing',
          message: `Pacing ${paceSec}s before next item (${index + 1}/${total} complete)...`,
        });
        const cancelled = await cancelableSleep(pacingDelayMs, shouldCancel);
        if (cancelled) return null;
      }
    } catch (err) {
      if (shouldCancel?.()) return null;
      throw err;
    }
  }

  return results;
}

interface ServerFallbackEnvStatus {
  nvidiaEnvConfigured: boolean;
  hfEnvConfigured: boolean;
  cloudflareEnvConfigured: boolean;
}

let cachedServerEnvStatus: ServerFallbackEnvStatus | null = null;

async function getServerFallbackEnvStatus(
  fetchImpl: typeof fetch
): Promise<ServerFallbackEnvStatus> {
  if (cachedServerEnvStatus) return cachedServerEnvStatus;
  try {
    const res = await fetchImpl('/api/media/fallback-status');
    if (res.ok) {
      const data = (await res.json()) as Partial<ServerFallbackEnvStatus>;
      cachedServerEnvStatus = {
        nvidiaEnvConfigured: Boolean(data.nvidiaEnvConfigured),
        hfEnvConfigured: Boolean(data.hfEnvConfigured),
        cloudflareEnvConfigured: Boolean(data.cloudflareEnvConfigured),
      };
      return cachedServerEnvStatus;
    }
  } catch {
    // Non-fatal; rely on localStorage keys
  }
  return {
    nvidiaEnvConfigured: false,
    hfEnvConfigured: false,
    cloudflareEnvConfigured: false,
  };
}

interface RawFallbackResponse {
  ok: boolean;
  status: number;
  imageBase64?: string;
  mimeType?: string;
  model?: string;
  provider?: ImageProviderId;
  error?: string;
  retryable?: boolean;
  unconfigured?: boolean;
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

function detectImageMimeFromBase64(
  base64: string,
  fallbackMime = 'image/png'
): string {
  const clean = base64.replace(/^data:[^;]+;base64,/, '').trim();
  if (clean.startsWith('/9j/')) return 'image/jpeg';
  if (clean.startsWith('iVBOR')) return 'image/png';
  if (clean.startsWith('UklGR')) return 'image/webp';
  return fallbackMime;
}

async function parseExternalProxyImageResponse(
  response: Response,
  provider: 'nvidia' | 'huggingface' | 'cloudflare'
): Promise<RawFallbackResponse> {
  const defaultModel =
    provider === 'nvidia'
      ? 'black-forest-labs/flux.1-schnell'
      : provider === 'huggingface'
        ? 'stabilityai/stable-diffusion-xl-base-1.0'
        : '@cf/black-forest-labs/flux-1-schnell';
  const defaultProviderId: ImageProviderId =
    provider === 'nvidia'
      ? 'nvidia-flux'
      : provider === 'huggingface'
        ? 'hf-flux'
        : 'cf-flux';
  const defaultMime = provider === 'cloudflare' ? 'image/jpeg' : 'image/jpeg';

  const contentType = (response.headers.get('content-type') || '').toLowerCase();

  if (response.ok && contentType.startsWith('image/')) {
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > 0) {
      return {
        ok: true,
        status: response.status,
        imageBase64: arrayBufferToBase64(buffer),
        mimeType: contentType.split(';')[0] || defaultMime,
        model: defaultModel,
        provider: defaultProviderId,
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

  const resultObj =
    parsed.result && typeof parsed.result === 'object'
      ? (parsed.result as Record<string, unknown>)
      : undefined;
  const artifacts = Array.isArray(parsed.artifacts)
    ? (parsed.artifacts as Array<Record<string, unknown>>)
    : undefined;
  const dataArr = Array.isArray(parsed.data)
    ? (parsed.data as Array<Record<string, unknown>>)
    : undefined;

  const finishReason = String(
    (typeof parsed.finish_reason === 'string' && parsed.finish_reason) ||
      (typeof artifacts?.[0]?.finishReason === 'string' && artifacts[0].finishReason) ||
      ''
  ).toUpperCase();

  if (finishReason === 'CONTENT_FILTERED' || parsed.blackFrame === true) {
    return {
      ok: false,
      status: 422,
      error: `${defaultProviderId} safety filter returned a blank black image frame.`,
      retryable: false,
    };
  }

  const rawImage =
    (typeof parsed.imageBase64 === 'string' && parsed.imageBase64) ||
    (typeof parsed.image === 'string' && parsed.image) ||
    (typeof resultObj?.image === 'string' && resultObj.image) ||
    (typeof artifacts?.[0]?.base64 === 'string' && artifacts[0].base64) ||
    (typeof dataArr?.[0]?.b64_json === 'string' && dataArr[0].b64_json) ||
    '';

  const dataUrlMatch = rawImage.match(/^data:([^;]+);base64,(.+)$/s);
  const cleanBase64 = (dataUrlMatch ? dataUrlMatch[2] : rawImage).trim();

  if (response.ok && cleanBase64) {
    const mimeType =
      (typeof parsed.mimeType === 'string' && parsed.mimeType) ||
      (dataUrlMatch ? dataUrlMatch[1] : undefined) ||
      detectImageMimeFromBase64(cleanBase64, defaultMime);
    return {
      ok: true,
      status: response.status,
      imageBase64: cleanBase64,
      mimeType,
      model:
        (typeof parsed.model === 'string' && parsed.model) || defaultModel,
      provider: defaultProviderId,
    };
  }

  const errorMessage =
    (typeof parsed.error === 'string' && parsed.error) ||
    (typeof parsed.detail === 'string' && parsed.detail) ||
    (typeof parsed.message === 'string' && parsed.message) ||
    (Array.isArray(parsed.errors) &&
    parsed.errors[0] &&
    typeof (parsed.errors[0] as Record<string, unknown>).message === 'string'
      ? String((parsed.errors[0] as Record<string, unknown>).message)
      : '') ||
    `Proxy ${provider} image request returned HTTP ${response.status}.`;

  return {
    ok: false,
    status: response.status,
    error: errorMessage,
    retryable:
      response.status === 429 ||
      response.status === 503 ||
      response.status === 502 ||
      response.status === 504,
  };
}

async function callLocalFallbackImageProvider(params: {
  provider: 'nvidia' | 'huggingface' | 'cloudflare';
  prompt: string;
  apiKey: string;
  accountId?: string;
  fetchImpl: typeof fetch;
}): Promise<RawFallbackResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (params.apiKey) {
    headers['X-Provider-Api-Key'] = params.apiKey;
  }

  const body: Record<string, unknown> =
    params.provider === 'nvidia'
      ? {
          provider: 'nvidia',
          prompt: params.prompt,
          steps: FALLBACK_FLUX_STEPS,
        }
      : params.provider === 'huggingface'
        ? {
            provider: 'huggingface',
            prompt: params.prompt,
            width: HF_SDXL_WIDTH,
            height: HF_SDXL_HEIGHT,
          }
        : {
            provider: 'cloudflare',
            prompt: params.prompt,
            steps: FALLBACK_FLUX_STEPS,
            accountId: params.accountId || '',
          };

  const response = await params.fetchImpl('/api/media/generate-image-fallback', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  const data = (await response.json().catch(() => ({}))) as {
    imageBase64?: string;
    mimeType?: string;
    model?: string;
    provider?: ImageProviderId;
    error?: string;
    retryable?: boolean;
    unconfigured?: boolean;
  };

  return {
    ok: response.ok && Boolean(data.imageBase64),
    status: response.status,
    ...data,
  };
}

async function callFallbackImageProvider(params: {
  provider: 'nvidia' | 'huggingface' | 'cloudflare';
  prompt: string;
  apiKey: string;
  accountId?: string;
  proxyBaseUrl?: string;
  canFallbackToLocal?: boolean;
  fetchImpl: typeof fetch;
}): Promise<RawFallbackResponse> {
  const activeProxy = normalizeProxyUrl(params.proxyBaseUrl);

  if (activeProxy) {
    // Route directly through the configured Cloudflare Worker proxy using strictly
    // CORS-allowed headers (`Content-Type` and `Authorization`).
    const endpoint =
      params.provider === 'nvidia'
        ? `${activeProxy}/nvidia-flux`
        : params.provider === 'huggingface'
          ? `${activeProxy}/hf-flux`
          : `${activeProxy}/cf-flux`;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (params.apiKey) {
      headers.Authorization = `Bearer ${params.apiKey}`;
    }

    const effectivePrompt =
      params.provider === 'nvidia'
        ? sanitizeNvidiaFluxPrompt(params.prompt)
        : params.prompt;

    const body: Record<string, unknown> =
      params.provider === 'nvidia'
        ? {
            prompt: effectivePrompt,
            steps: FALLBACK_FLUX_STEPS,
          }
        : params.provider === 'huggingface'
          ? {
              inputs: effectivePrompt,
              parameters: {
                width: HF_SDXL_WIDTH,
                height: HF_SDXL_HEIGHT,
              },
            }
          : {
              prompt: effectivePrompt,
              num_steps: FALLBACK_FLUX_STEPS,
              ...(params.accountId ? { accountId: params.accountId } : {}),
            };

    try {
      const response = await params.fetchImpl(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });

      const parsed = await parseExternalProxyImageResponse(
        response,
        params.provider
      );
      if (parsed.ok) {
        return parsed;
      }

      // If the Worker route isn't deployed (404/405) and local fallback credentials exist,
      // gracefully fall back to the local Express proxy route.
      if (
        (response.status === 404 || response.status === 405) &&
        params.canFallbackToLocal
      ) {
        return callLocalFallbackImageProvider(params);
      }

      return parsed;
    } catch (err) {
      if (params.canFallbackToLocal) {
        return callLocalFallbackImageProvider(params);
      }
      return {
        ok: false,
        status: 503,
        error:
          err instanceof Error
            ? `Media proxy (${endpoint}) unreachable: ${err.message}`
            : `Media proxy (${endpoint}) unreachable.`,
        retryable: true,
      };
    }
  }

  return callLocalFallbackImageProvider(params);
}

function buildGeneratedImageResult(payload: {
  imageBase64: string;
  mimeType?: string;
  model?: string;
  provider: ImageProviderId;
}): GeneratedImageResult {
  const mimeType = payload.mimeType || 'image/png';
  const base64 = payload.imageBase64;
  const blob = base64ToBlob(base64, mimeType);
  const dataUrl = `data:${mimeType};base64,${base64}`;

  return {
    base64,
    mimeType,
    dataUrl,
    blob,
    model: payload.model || 'gemini-3.1-flash-lite-image',
    provider: payload.provider,
    providerLabel: getImageProviderBadgeLabel(payload.provider),
  };
}

/**
 * 4-Tier Automatic Image Fallback Chain (routed via configured `proxyUrl` by default):
 * - Tier 1: Primary Gemini image model (`gemini-3.1-flash-lite-image`) via `/api/media/generate-image`.
 * - Tier 2: On HTTP 429 (quota/rate limit) or 503, falls back to NVIDIA NIM
 *   (`POST ${proxyUrl}/nvidia-flux`, `{ prompt, seed: 0, steps: 4 }`, omitting width/height).
 * - Tier 3: Falls back to Hugging Face Router (`POST ${proxyUrl}/hf-flux`,
 *   `{ inputs, parameters: { width: 1024, height: 576 } }`).
 * - Tier 4: Falls back to Cloudflare Workers AI (`POST ${proxyUrl}/cf-flux`,
 *   `{ prompt, num_steps: 4 }`), working automatically via the Worker binding or user CF credentials.
 * - Wraps the waterfall with exponential backoff retry on transient `429` / `503` responses.
 */
export async function generateIllustration(params: {
  prompt: string;
  aspectRatio?: string;
  referenceImages?: ReferenceImagePayload[];
  fallbackKeys?: Partial<FallbackImageApiKeys>;
  proxyUrl?: string;
  fetchImpl?: typeof fetch;
  detectSolidBlack?: (dataUrl: string) => Promise<boolean>;
  maxAttempts?: number;
  baseBackoffMs?: number;
  shouldCancel?: () => boolean;
  onRetry?: (info: RateLimitRetryInfo) => void;
  onFallback?: (info: ImageFallbackNotice) => void;
}): Promise<GeneratedImageResult> {
  const fetchImpl = params.fetchImpl ?? fetch;
  const checkSolidBlack = params.detectSolidBlack ?? isImageDataUrlSolidBlack;
  const storedKeys = getFallbackImageApiKeys();

  const resolvedProxyUrl =
    params.proxyUrl !== undefined
      ? normalizeProxyUrl(params.proxyUrl)
      : params.fallbackKeys?.proxyUrl !== undefined
        ? normalizeProxyUrl(params.fallbackKeys.proxyUrl)
        : getMediaProxyUrl();

  const localKeys: FallbackImageApiKeys = params.fallbackKeys
    ? {
        proxyUrl: resolvedProxyUrl,
        nvidiaApiKey: (params.fallbackKeys.nvidiaApiKey ?? '').trim(),
        hfToken: (params.fallbackKeys.hfToken ?? '').trim(),
        cloudflareAccountId: (params.fallbackKeys.cloudflareAccountId ?? '').trim(),
        cloudflareApiToken: (params.fallbackKeys.cloudflareApiToken ?? '').trim(),
      }
    : {
        ...storedKeys,
        proxyUrl: resolvedProxyUrl,
      };

  const missingAnyLocal =
    !localKeys.nvidiaApiKey ||
    !localKeys.hfToken ||
    !(localKeys.cloudflareAccountId && localKeys.cloudflareApiToken);

  const envStatus = missingAnyLocal
    ? await getServerFallbackEnvStatus(fetchImpl)
    : {
        nvidiaEnvConfigured: false,
        hfEnvConfigured: false,
        cloudflareEnvConfigured: false,
      };

  const hasNvidia = Boolean(localKeys.nvidiaApiKey || envStatus.nvidiaEnvConfigured);
  const hasHf = Boolean(localKeys.hfToken || envStatus.hfEnvConfigured);
  const hasCloudflare = Boolean(
    resolvedProxyUrl ||
      (localKeys.cloudflareAccountId && localKeys.cloudflareApiToken) ||
      envStatus.cloudflareEnvConfigured
  );
  const hasAnyFallback = hasNvidia || hasHf || hasCloudflare;

  return withRateLimitBackoff(
    async () => {
      // Tier 1: Primary Gemini Image Generation
      const geminiRes = await fetchImpl('/api/media/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: params.prompt,
          aspectRatio: params.aspectRatio || '16:9',
          referenceImages: params.referenceImages || [],
          fastFallback: hasAnyFallback,
        }),
      });

      const geminiData = (await geminiRes.json().catch(() => ({}))) as {
        imageBase64?: string;
        mimeType?: string;
        model?: string;
        provider?: ImageProviderId;
        error?: string;
        retryable?: boolean;
      };

      let geminiWasBlackFrame = false;
      if (geminiRes.ok && geminiData.imageBase64) {
        const candidate = buildGeneratedImageResult({
          imageBase64: geminiData.imageBase64,
          mimeType: geminiData.mimeType || 'image/png',
          model: geminiData.model || 'gemini-3.1-flash-lite-image',
          provider: 'gemini',
        });
        if (!(await checkSolidBlack(candidate.dataUrl))) {
          return candidate;
        }
        geminiWasBlackFrame = true;
      }

      const geminiErrMsg = geminiWasBlackFrame
        ? 'Gemini returned a solid-black filtered image frame.'
        : geminiData.error || `Gemini image API returned HTTP ${geminiRes.status}.`;
      const shouldTryFallback =
        geminiWasBlackFrame || isFallbackTriggerStatus(geminiRes.status, geminiErrMsg);

      if (!shouldTryFallback) {
        const isOtherTransient = geminiRes.status === 502 || geminiRes.status === 504;
        if (isOtherTransient && geminiData.retryable !== false) {
          throw new TransientApiError(geminiErrMsg, geminiRes.status);
        }
        throw new Error(geminiErrMsg);
      }

      const tierErrors: string[] = [
        `Gemini (${geminiWasBlackFrame ? 'black-frame' : geminiRes.status}): ${geminiErrMsg}`,
      ];
      let anyFallbackRetryable = false;
      let lastFailedProvider: 'Gemini' | 'NVIDIA FLUX' | 'HF SDXL' = 'Gemini';

      // Tier 2: NVIDIA NIM FLUX.1-schnell ({ prompt, steps: 4 }, omitting seed/width/height)
      if (hasNvidia) {
        params.onFallback?.({
          from: lastFailedProvider,
          to: 'NVIDIA FLUX',
          reason: geminiWasBlackFrame
            ? 'Gemini returned black frame'
            : `HTTP ${geminiRes.status}`,
        });

        const useProxyForNvidia = Boolean(
          resolvedProxyUrl && localKeys.nvidiaApiKey
        );
        const nvidiaResult = await callFallbackImageProvider({
          provider: 'nvidia',
          prompt: sanitizeNvidiaFluxPrompt(params.prompt),
          apiKey: localKeys.nvidiaApiKey,
          proxyBaseUrl: useProxyForNvidia ? resolvedProxyUrl : '',
          canFallbackToLocal: Boolean(
            localKeys.nvidiaApiKey || envStatus.nvidiaEnvConfigured
          ),
          fetchImpl,
        });

        let nvidiaWasBlackFrame = false;
        if (nvidiaResult.ok && nvidiaResult.imageBase64) {
          const candidate = buildGeneratedImageResult({
            imageBase64: nvidiaResult.imageBase64,
            mimeType: nvidiaResult.mimeType || 'image/jpeg',
            model: nvidiaResult.model || 'black-forest-labs/flux.1-schnell',
            provider: 'nvidia-flux',
          });
          if (!(await checkSolidBlack(candidate.dataUrl))) {
            return candidate;
          }
          nvidiaWasBlackFrame = true;
        }

        if (!nvidiaResult.unconfigured || nvidiaWasBlackFrame) {
          lastFailedProvider = 'NVIDIA FLUX';
          tierErrors.push(
            nvidiaWasBlackFrame
              ? 'NVIDIA FLUX (black-frame): Safety filter returned a solid-black frame'
              : `NVIDIA FLUX (${nvidiaResult.status}): ${nvidiaResult.error || 'failed'}`
          );
          if (
            !nvidiaWasBlackFrame &&
            (nvidiaResult.retryable ||
              isFallbackTriggerStatus(nvidiaResult.status, nvidiaResult.error))
          ) {
            anyFallbackRetryable = true;
          }
        }
      }

      // Tier 3: Hugging Face Router SDXL 1.0 (1024x576)
      if (hasHf) {
        params.onFallback?.({
          from: lastFailedProvider,
          to: 'HF SDXL',
          reason:
            lastFailedProvider === 'NVIDIA FLUX'
              ? 'NVIDIA unavailable or returned black filtered frame'
              : `HTTP ${geminiRes.status}`,
        });

        const useProxyForHf = Boolean(resolvedProxyUrl && localKeys.hfToken);
        const hfResult = await callFallbackImageProvider({
          provider: 'huggingface',
          prompt: params.prompt,
          apiKey: localKeys.hfToken,
          proxyBaseUrl: useProxyForHf ? resolvedProxyUrl : '',
          canFallbackToLocal: Boolean(
            localKeys.hfToken || envStatus.hfEnvConfigured
          ),
          fetchImpl,
        });

        let hfWasBlackFrame = false;
        if (hfResult.ok && hfResult.imageBase64) {
          const candidate = buildGeneratedImageResult({
            imageBase64: hfResult.imageBase64,
            mimeType: hfResult.mimeType || 'image/jpeg',
            model: hfResult.model || 'stabilityai/stable-diffusion-xl-base-1.0',
            provider: 'hf-flux',
          });
          if (!(await checkSolidBlack(candidate.dataUrl))) {
            return candidate;
          }
          hfWasBlackFrame = true;
        }

        if (!hfResult.unconfigured || hfWasBlackFrame) {
          lastFailedProvider = 'HF SDXL';
          tierErrors.push(
            hfWasBlackFrame
              ? 'HF SDXL (black-frame): Returned a solid-black blank frame'
              : `HF SDXL (${hfResult.status}): ${hfResult.error || 'failed'}`
          );
          if (
            !hfWasBlackFrame &&
            (hfResult.retryable ||
              isFallbackTriggerStatus(hfResult.status, hfResult.error))
          ) {
            anyFallbackRetryable = true;
          }
        }
      }

      // Tier 4: Cloudflare Workers AI (@cf/black-forest-labs/flux-1-schnell, num_steps: 4)
      if (hasCloudflare) {
        params.onFallback?.({
          from: lastFailedProvider,
          to: 'CF FLUX',
          reason:
            lastFailedProvider === 'Gemini'
              ? `HTTP ${geminiRes.status}`
              : `${lastFailedProvider} unavailable or returned black filtered frame`,
        });

        const cfResult = await callFallbackImageProvider({
          provider: 'cloudflare',
          prompt: params.prompt,
          apiKey: localKeys.cloudflareApiToken,
          accountId: localKeys.cloudflareAccountId,
          proxyBaseUrl: resolvedProxyUrl,
          canFallbackToLocal: Boolean(
            (localKeys.cloudflareAccountId && localKeys.cloudflareApiToken) ||
              envStatus.cloudflareEnvConfigured
          ),
          fetchImpl,
        });

        let cfWasBlackFrame = false;
        if (cfResult.ok && cfResult.imageBase64) {
          const candidate = buildGeneratedImageResult({
            imageBase64: cfResult.imageBase64,
            mimeType: cfResult.mimeType || 'image/jpeg',
            model: cfResult.model || '@cf/black-forest-labs/flux-1-schnell',
            provider: 'cf-flux',
          });
          if (!(await checkSolidBlack(candidate.dataUrl))) {
            return candidate;
          }
          cfWasBlackFrame = true;

          // Retry once with a softened scenic prompt if CF FLUX ever returns a black frame
          const softenedPrompt = sanitizeNvidiaFluxPrompt(params.prompt);
          const cfRetry = await callFallbackImageProvider({
            provider: 'cloudflare',
            prompt: `Warm sunlit storybook landscape illustration. ${softenedPrompt}`,
            apiKey: localKeys.cloudflareApiToken,
            accountId: localKeys.cloudflareAccountId,
            proxyBaseUrl: resolvedProxyUrl,
            canFallbackToLocal: Boolean(
              (localKeys.cloudflareAccountId && localKeys.cloudflareApiToken) ||
                envStatus.cloudflareEnvConfigured
            ),
            fetchImpl,
          });
          if (cfRetry.ok && cfRetry.imageBase64) {
            const retryCandidate = buildGeneratedImageResult({
              imageBase64: cfRetry.imageBase64,
              mimeType: cfRetry.mimeType || 'image/jpeg',
              model: cfRetry.model || '@cf/black-forest-labs/flux-1-schnell',
              provider: 'cf-flux',
            });
            if (!(await checkSolidBlack(retryCandidate.dataUrl))) {
              return retryCandidate;
            }
          }
        }

        if (!cfResult.unconfigured || cfWasBlackFrame) {
          tierErrors.push(
            cfWasBlackFrame
              ? 'CF FLUX (black-frame): Returned a solid-black blank frame'
              : `CF FLUX (${cfResult.status}): ${cfResult.error || 'failed'}`
          );
          if (
            !cfWasBlackFrame &&
            (cfResult.retryable ||
              isFallbackTriggerStatus(cfResult.status, cfResult.error))
          ) {
            anyFallbackRetryable = true;
          }
        }
      }

      const geminiTransient =
        !geminiWasBlackFrame &&
        geminiData.retryable !== false &&
        !isHardQuotaMessage(geminiErrMsg);

      if (geminiTransient || anyFallbackRetryable) {
        throw new TransientApiError(tierErrors.join(' · '), 429);
      }

      if (!hasAnyFallback) {
        throw new Error(
          `${geminiErrMsg} Configure the Media Proxy URL or add optional NVIDIA NIM, Hugging Face, or Cloudflare Workers AI keys in Settings (API Keys) for automatic 429 fallback.`
        );
      }

      throw new Error(tierErrors.join(' · '));
    },
    {
      maxAttempts: params.maxAttempts ?? DEFAULT_MAX_RETRY_ATTEMPTS,
      baseBackoffMs: params.baseBackoffMs ?? RATE_LIMIT_BASE_BACKOFF_MS,
      shouldCancel: params.shouldCancel,
      onRetry: params.onRetry,
    }
  );
}

/**
 * Generates a real 16:9 cartoon anchor illustration for a Story Bible character,
 * animal companion, or key architectural landmark via Gemini (with automatic NVIDIA / HF FLUX fallback).
 */
export async function generateStoryBibleAnchorImage(
  item: AnchorSubjectItem,
  seriesArtStyle: string = STYLE_LOCK,
  options?: {
    shouldCancel?: () => boolean;
    onRetry?: (info: RateLimitRetryInfo) => void;
    onFallback?: (info: ImageFallbackNotice) => void;
  }
): Promise<GeneratedImageResult> {
  const basePrompt = sanitizeMediaPrompt(item.data.reference_prompt, seriesArtStyle);
  const framingNote =
    item.kind === 'character'
      ? `Character/subject visual reference illustration of ${item.data.name}. Locked traits: ${item.data.visual_traits}. ${basePrompt}`
      : `Establishing architectural landmark illustration of ${item.data.name}. Architecture & palette: ${item.data.architecture_and_palette}. Lighting: ${item.data.lighting_mood}. ${basePrompt}`;

  return generateIllustration({
    prompt: framingNote,
    aspectRatio: '16:9',
    shouldCancel: options?.shouldCancel,
    onRetry: options?.onRetry,
    onFallback: options?.onFallback,
  });
}

/**
 * Selects which Story Bible anchor items apply to a given scene:
 * - When `scene.present_entities` is defined (including `[]`), strictly filters `storyBible.characters`
 *   so ONLY characters whose `id` appears in `scene.present_entities` are passed as visual references
 *   (preventing absent characters like a shepherd dog or full group from leaking into solo scenes).
 * - Locations are filtered by `present_entities` if any location ID is listed, or matched against
 *   `scene.image_prompt` otherwise.
 * - When `scene` or `scene.present_entities` is undefined (legacy storyboards), preserves all anchors.
 */
export function selectStoryBibleAnchorCandidatesForScene(
  storyBible?: StoryBible,
  scene?: StoryboardScene
): Array<{ id: string; url?: string; label: string; kind: 'character' | 'location' }> {
  if (!storyBible) return [];

  const hasPresentFilter = Boolean(scene && Array.isArray(scene.present_entities));
  const presentSet = new Set(
    (scene?.present_entities || []).map((id) => id.trim().toLowerCase()).filter(Boolean)
  );

  const characters = hasPresentFilter
    ? (storyBible.characters || []).filter((c) =>
        presentSet.has(c.id.trim().toLowerCase())
      )
    : storyBible.characters || [];

  const allLocations = storyBible.key_locations || [];
  let locations = allLocations;
  if (hasPresentFilter) {
    const explicitLocs = allLocations.filter((l) =>
      presentSet.has(l.id.trim().toLowerCase())
    );
    if (explicitLocs.length > 0) {
      locations = explicitLocs;
    } else if (scene?.image_prompt) {
      const promptLower = scene.image_prompt.toLowerCase();
      const matchedLocs = allLocations.filter(
        (l) =>
          promptLower.includes(l.name.toLowerCase()) ||
          promptLower.includes(l.id.toLowerCase())
      );
      locations = matchedLocs.length > 0 ? matchedLocs : allLocations.slice(0, 2);
    }
  }

  return [
    ...characters.map((c) => ({
      id: c.id,
      url: c.reference_image_url,
      label: c.name,
      kind: 'character' as const,
    })),
    ...locations.map((l) => ({
      id: l.id,
      url: l.reference_image_url,
      label: l.name,
      kind: 'location' as const,
    })),
  ];
}

/**
 * Collects generated Story Bible anchor illustrations (up to 4) as inlineData references,
 * strictly respecting `scene.present_entities` when present so absent characters are never injected.
 */
export async function collectStoryBibleReferences(
  storyBible?: StoryBible,
  scene?: StoryboardScene,
  encodedAnchorCache?: Map<string, ReferenceImagePayload>
): Promise<ReferenceImagePayload[]> {
  if (!storyBible) return [];

  const refs: ReferenceImagePayload[] = [];
  const candidates = selectStoryBibleAnchorCandidatesForScene(storyBible, scene);

  for (const item of candidates) {
    if (!item.url) continue;
    if (refs.length >= 4) break;
    const cacheKey = `${item.kind}:${item.id}:${item.url.slice(0, 48)}`;
    const cached = encodedAnchorCache?.get(cacheKey);
    if (cached) {
      refs.push(cached);
      continue;
    }
    try {
      const encoded = await extractBase64FromImageUrl(item.url);
      const payload: ReferenceImagePayload = {
        data: encoded.data,
        mimeType: encoded.mimeType,
        label: item.label,
      };
      encodedAnchorCache?.set(cacheKey, payload);
      refs.push(payload);
    } catch {
      // Skip unreadable optional reference URL without breaking generation
    }
  }

  return refs;
}

/**
 * Generates a real 16:9 cartoon illustration for a single storyboard scene via Gemini
 * (with automatic fallback to NVIDIA NIM FLUX / Hugging Face FLUX on 429/503),
 * automatically passing only the Story Bible anchor illustrations present in `scene.present_entities`.
 */
export async function generateSceneIllustration(params: {
  scene: StoryboardScene;
  storyBible?: StoryBible;
  cachedReferences?: ReferenceImagePayload[];
  encodedAnchorCache?: Map<string, ReferenceImagePayload>;
  shouldCancel?: () => boolean;
  onRetry?: (info: RateLimitRetryInfo) => void;
  onFallback?: (info: ImageFallbackNotice) => void;
}): Promise<GeneratedImageResult> {
  const seriesStyle = params.storyBible?.series_art_style || STYLE_LOCK;
  const cleanPrompt = sanitizeMediaPrompt(params.scene.image_prompt, seriesStyle);
  const referenceImages =
    params.cachedReferences ??
    (await collectStoryBibleReferences(
      params.storyBible,
      params.scene,
      params.encodedAnchorCache
    ));

  return generateIllustration({
    prompt: cleanPrompt,
    aspectRatio: '16:9',
    referenceImages,
    shouldCancel: params.shouldCancel,
    onRetry: params.onRetry,
    onFallback: params.onFallback,
  });
}

/**
 * Generates real cartoon illustrations sequentially for all Story Bible anchors
 * with 4-second inter-request pacing and 3-tier automatic fallback on 429/503.
 */
export async function batchGenerateStoryBibleAnchors(params: {
  storyBible: StoryBible;
  onlyMissing?: boolean;
  pacingDelayMs?: number;
  onAnchorGenerated?: (item: AnchorSubjectItem, result: GeneratedImageResult) => void;
  onProgress?: (update: BatchQueueProgress<AnchorSubjectItem>) => void;
  shouldCancel?: () => boolean;
}): Promise<PreparedAnchorAsset[] | null> {
  const {
    storyBible,
    onlyMissing = false,
    pacingDelayMs = BATCH_IMAGE_PACING_MS,
    onAnchorGenerated,
    onProgress,
    shouldCancel,
  } = params;
  const seriesStyle = storyBible.series_art_style || STYLE_LOCK;

  const items: AnchorSubjectItem[] = [
    ...(storyBible.characters || []).map(
      (data): AnchorSubjectItem => ({ kind: 'character', data })
    ),
    ...(storyBible.key_locations || []).map(
      (data): AnchorSubjectItem => ({ kind: 'location', data })
    ),
  ];

  if (items.length === 0) return [];

  const reusedIds = new Set<string>();

  return runResilientBatchQueue<AnchorSubjectItem, PreparedAnchorAsset>({
    items,
    labelForItem: (item, index, total) =>
      `Generating Anchor ${index + 1} of ${total} · ${item.data.name}`,
    onProgress,
    shouldCancel,
    maxAttempts: 1,
    pacingDelayMs,
    shouldSkipPacing: (item) => reusedIds.has(item.data.id),
    worker: async (item, index, total) => {
      const subtitle =
        item.kind === 'character'
          ? item.data.subject_type === 'animal_companion'
            ? 'Animal Companion'
            : item.data.subject_type === 'symbolic_figure'
              ? 'Symbolic Figure'
              : 'Human Silhouette'
          : 'Key Location';

      if (onlyMissing && item.data.reference_image_url) {
        reusedIds.add(item.data.id);
        const existingBlob = await fetchMediaUrlAsBlob(item.data.reference_image_url);
        return {
          id: item.data.id,
          kind: item.kind,
          name: item.data.name,
          subtitle,
          filename: item.data.anchor_filename,
          referencePrompt: sanitizeMediaPrompt(item.data.reference_prompt, seriesStyle),
          pngBlob: existingBlob,
          dataUrl: item.data.reference_image_url,
        };
      }

      const generated = await generateStoryBibleAnchorImage(item, seriesStyle, {
        shouldCancel,
        onFallback: (fb) => {
          onProgress?.({
            index,
            total,
            item,
            status: 'retrying',
            message: `${fb.from} quota/rate-limit · Switching Anchor ${index + 1}/${total} (${item.data.name}) to ${fb.to}...`,
          });
        },
        onRetry: (retryInfo) => {
          const waitSec = Math.round(retryInfo.delayMs / 1000);
          onProgress?.({
            index,
            total,
            item,
            status: 'retrying',
            message: `Rate limit hit · Retrying Anchor ${index + 1}/${total} in ${waitSec}s (attempt ${retryInfo.attempt + 1}/${retryInfo.maxAttempts})`,
            retryInfo,
          });
        },
      });
      onAnchorGenerated?.(item, generated);

      return {
        id: item.data.id,
        kind: item.kind,
        name: item.data.name,
        subtitle,
        filename: item.data.anchor_filename,
        referencePrompt: sanitizeMediaPrompt(item.data.reference_prompt, seriesStyle),
        pngBlob: generated.blob,
        dataUrl: generated.dataUrl,
      };
    },
  });
}

/**
 * Generates real 16:9 cartoon illustrations sequentially across all storyboard scenes (12–32+),
 * spaced by 4 seconds with automatic exponential backoff retry on 429 and 3-tier fallback
 * (Gemini -> NVIDIA NIM FLUX.1-schnell -> Hugging Face FLUX.1-schnell).
 */
export async function batchGenerateAllSceneImages(params: {
  storyboard: ParableStoryboard;
  onlyMissing?: boolean;
  pacingDelayMs?: number;
  onSceneImageGenerated?: (sceneNumber: number, result: GeneratedImageResult) => void;
  onProgress?: (update: BatchQueueProgress<StoryboardScene>) => void;
  shouldCancel?: () => boolean;
}): Promise<Array<{ sceneNumber: number; result: GeneratedImageResult }> | null> {
  const {
    storyboard,
    onlyMissing = false,
    pacingDelayMs = BATCH_IMAGE_PACING_MS,
    onSceneImageGenerated,
    onProgress,
    shouldCancel,
  } = params;

  const ordered = [...storyboard.scenes].sort((a, b) => a.scene_number - b.scene_number);
  const targets = onlyMissing ? ordered.filter((s) => !s.artwork_url) : ordered;

  if (targets.length === 0) return [];

  const encodedAnchorCache = new Map<string, ReferenceImagePayload>();

  return runResilientBatchQueue<
    StoryboardScene,
    { sceneNumber: number; result: GeneratedImageResult }
  >({
    items: targets,
    labelForItem: (scene, index, total) =>
      `Rendering Scene ${scene.scene_number} (${index + 1} of ${total}) · Illustration`,
    onProgress,
    shouldCancel,
    maxAttempts: 1,
    pacingDelayMs,
    worker: async (scene, index, total) => {
      const result = await generateSceneIllustration({
        scene,
        storyBible: storyboard.story_bible,
        encodedAnchorCache,
        shouldCancel,
        onFallback: (fb) => {
          onProgress?.({
            index,
            total,
            item: scene,
            status: 'retrying',
            message: `${fb.from} ${fb.reason} · Rendering Scene ${scene.scene_number} (${index + 1}/${total}) via ${fb.to}...`,
          });
        },
        onRetry: (retryInfo) => {
          const waitSec = Math.round(retryInfo.delayMs / 1000);
          onProgress?.({
            index,
            total,
            item: scene,
            status: 'retrying',
            message: `Rate limit hit · Retrying Scene ${scene.scene_number} (${index + 1}/${total}) in ${waitSec}s (attempt ${retryInfo.attempt + 1}/${retryInfo.maxAttempts})`,
            retryInfo,
          });
        },
      });
      onSceneImageGenerated?.(scene.scene_number, result);
      return { sceneNumber: scene.scene_number, result };
    },
  });
}

type KenBurnsCameraMove = 'push_in' | 'pull_back' | 'pan_left' | 'pan_right' | 'tilt_up';

function inferKenBurnsMove(motionPrompt: string, sceneNumber: number): KenBurnsCameraMove {
  const lower = (motionPrompt || '').toLowerCase();
  if (/pull[\s-]?back|zoom\s*out|wide\s+reveal|receding/.test(lower)) return 'pull_back';
  if (/pan\s*left|track\s*left|drift\s*left|leftward/.test(lower)) return 'pan_left';
  if (/pan\s*right|track\s*right|drift\s*right|rightward|pan\s+across/.test(lower)) return 'pan_right';
  if (/tilt\s*up|crane\s*up|rise|skyward|upward|soar/.test(lower)) return 'tilt_up';
  if (/push[\s-]?in|zoom\s*in|dolly\s*in|slowly\s+approach/.test(lower)) return 'push_in';
  const cycle: KenBurnsCameraMove[] = ['push_in', 'pan_right', 'pull_back', 'pan_left', 'tilt_up'];
  return cycle[(Math.max(1, sceneNumber) - 1) % cycle.length];
}

function inferTwoBeatKenBurnsMoves(
  motionPrompt: string,
  sceneNumber: number
): [KenBurnsCameraMove, KenBurnsCameraMove | null] {
  const beatSplit = (motionPrompt || '').split(/\b(?:then\s+beat\s*2|beat\s*2)\s*:/i);
  if (beatSplit.length >= 2 && beatSplit[1].trim().length > 4) {
    const move1 = inferKenBurnsMove(beatSplit[0], sceneNumber);
    const move2 = inferKenBurnsMove(beatSplit[1], sceneNumber + 1);
    return [move1, move2];
  }
  return [inferKenBurnsMove(motionPrompt, sceneNumber), null];
}

function evaluateKenBurnsPose(
  move: KenBurnsCameraMove,
  eased: number
): { scale: number; panXFrac: number; panYFrac: number } {
  switch (move) {
    case 'push_in':
      return {
        scale: 1.0 + 0.11 * eased,
        panXFrac: -0.012 * eased,
        panYFrac: -0.008 * eased,
      };
    case 'pull_back':
      return {
        scale: 1.12 - 0.11 * eased,
        panXFrac: 0.012 * (1 - eased),
        panYFrac: 0.006 * (1 - eased),
      };
    case 'pan_left':
      return {
        scale: 1.11,
        panXFrac: 0.042 - 0.084 * eased,
        panYFrac: -0.005 * eased,
      };
    case 'pan_right':
      return {
        scale: 1.11,
        panXFrac: -0.042 + 0.084 * eased,
        panYFrac: 0.005 * eased,
      };
    case 'tilt_up':
      return {
        scale: 1.12,
        panXFrac: -0.006 + 0.012 * eased,
        panYFrac: 0.042 - 0.084 * eased,
      };
  }
}

function selectSupportedRecorderMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'video/webm';
  const candidates = [
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4;codecs=avc1.4D401E',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // Ignore unsupported mime check
    }
  }
  return 'video/webm';
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('Unable to load the scene illustration image for local animation.'));
    img.src = src;
  });
}

/**
 * Zero-cost ($0 API) local 2.5D Ken Burns animation renderer:
 * Animates the scene's REAL generated cartoon illustration using smooth eased camera
 * movement (push-in, pull-back, pan, or tilt matched to motion_prompt, including sequential
 * Beat 1 -> Beat 2 camera transitions) plus subtle floating golden dust motes & warm light
 * breathing, recording a real playable 16:9 video Blob.
 */
async function animateSceneLocallyKenBurns(params: {
  scene: StoryboardScene;
  imageDataUrl: string;
  resolution: '720p' | '1080p';
  durationSec: number;
  engineLabel: string;
  shouldCancel?: () => boolean;
  onStatus?: (message: string) => void;
}): Promise<GeneratedVideoResult> {
  if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') {
    throw new Error(
      'Local 2.5D video recording is not supported in this browser. Switch to an Omni Flash engine.'
    );
  }

  const width = params.resolution === '1080p' ? 1920 : 1280;
  const height = params.resolution === '1080p' ? 1080 : 720;
  const fps = 24;
  const durationSec = Math.max(3, Math.min(8, params.durationSec || 5));
  const durationMs = durationSec * 1000;

  params.onStatus?.(
    `Loading Scene ${params.scene.scene_number} artwork for local 2.5D motion (${params.resolution})...`
  );
  const img = await loadImageElement(params.imageDataUrl);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize 2D rendering context for local animation.');
  }

  const [move1, move2] = inferTwoBeatKenBurnsMoves(
    `${params.scene.motion_prompt || ''} ${params.scene.camera_direction || ''}`,
    params.scene.scene_number
  );

  // Deterministic subtle warm dust motes (no text or cards — pure atmospheric lighting over artwork)
  const dustParticles = Array.from({ length: 24 }, (_, idx) => {
    const seed = (params.scene.scene_number * 37 + idx * 19) % 97;
    return {
      x: ((seed * 13) % 100) / 100,
      y: ((seed * 29 + idx * 11) % 100) / 100,
      r: 1.4 + (idx % 4) * 0.85,
      vx: ((idx % 2 === 0 ? 1 : -1) * (0.008 + (idx % 5) * 0.003)),
      vy: -(0.012 + (idx % 4) * 0.004),
      alpha: 0.14 + (idx % 5) * 0.055,
      phase: idx * 0.8,
    };
  });

  const mimeChoice = selectSupportedRecorderMimeType();
  const baseMime = mimeChoice.split(';')[0] || 'video/webm';
  const stream = canvas.captureStream(fps);
  const chunks: Blob[] = [];

  const recorder = new MediaRecorder(stream, {
    mimeType: mimeChoice,
    videoBitsPerSecond: params.resolution === '1080p' ? 5_500_000 : 3_200_000,
  });

  const recordingDone = new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = (evt) => {
      if (evt.data && evt.data.size > 0) {
        chunks.push(evt.data);
      }
    };
    recorder.onerror = () => {
      reject(new Error('Browser video recorder encountered an error while encoding the clip.'));
    };
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      const finalBlob = new Blob(chunks, { type: baseMime });
      resolve(finalBlob);
    };
  });

  // Compute cover dimensions for the source illustration
  const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
  const canvasAspect = width / height;
  let baseDrawW = width;
  let baseDrawH = height;
  if (imgAspect > canvasAspect) {
    baseDrawH = height;
    baseDrawW = height * imgAspect;
  } else {
    baseDrawW = width;
    baseDrawH = width / imgAspect;
  }

  const drawFrame = (progressRaw: number) => {
    const t = Math.max(0, Math.min(1, progressRaw));
    const eased = 0.5 - 0.5 * Math.cos(Math.PI * t);

    let scale = 1.04;
    let panXFrac = 0;
    let panYFrac = 0;

    if (move2 && move2 !== move1) {
      // Smooth continuous blend from Beat 1 pose -> Beat 2 pose
      const pose1 = evaluateKenBurnsPose(move1, Math.min(1, eased * 1.4));
      const pose2 = evaluateKenBurnsPose(move2, Math.max(0, (eased - 0.3) / 0.7));
      const blend = 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, (t - 0.25) / 0.5)));
      scale = pose1.scale * (1 - blend) + pose2.scale * blend;
      panXFrac = pose1.panXFrac * (1 - blend) + pose2.panXFrac * blend;
      panYFrac = pose1.panYFrac * (1 - blend) + pose2.panYFrac * blend;
    } else {
      const pose = evaluateKenBurnsPose(move1, eased);
      scale = pose.scale;
      panXFrac = pose.panXFrac;
      panYFrac = pose.panYFrac;
    }

    const drawW = baseDrawW * scale;
    const drawH = baseDrawH * scale;
    const dx = (width - drawW) / 2 + panXFrac * width;
    const dy = (height - drawH) / 2 + panYFrac * height;

    ctx.clearRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, dx, dy, drawW, drawH);

    // Subtle warm lantern-light atmospheric pulse
    const glowStrength = 0.045 + 0.025 * Math.sin(t * Math.PI * 3);
    const radial = ctx.createRadialGradient(
      width * 0.55,
      height * 0.42,
      width * 0.06,
      width * 0.55,
      height * 0.42,
      width * 0.68
    );
    radial.addColorStop(0, `rgba(246, 200, 108, ${glowStrength.toFixed(3)})`);
    radial.addColorStop(1, 'rgba(11, 13, 20, 0.16)');
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, width, height);

    // Soft floating golden dust motes
    for (const p of dustParticles) {
      const px = ((p.x + p.vx * t * durationSec + 2) % 1) * width;
      const py = ((p.y + p.vy * t * durationSec + 2) % 1) * height;
      const flicker = 0.6 + 0.4 * Math.sin(t * Math.PI * 4 + p.phase);
      ctx.beginPath();
      ctx.arc(px, py, p.r * (width / 1280), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(252, 224, 152, ${(p.alpha * flicker).toFixed(3)})`;
      ctx.fill();
    }
  };

  // Paint initial frame before starting MediaRecorder
  drawFrame(0);
  recorder.start(250);

  const startMs = performance.now();
  let lastReportedSec = -1;

  await new Promise<void>((resolve, reject) => {
    const step = () => {
      if (params.shouldCancel?.()) {
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch {
          // ignore
        }
        reject(new Error('Batch operation cancelled.'));
        return;
      }

      const elapsedMs = performance.now() - startMs;
      const progress = Math.min(1, elapsedMs / durationMs);
      drawFrame(progress);

      const currentSec = Math.min(durationSec, Math.floor(elapsedMs / 1000));
      if (currentSec !== lastReportedSec) {
        lastReportedSec = currentSec;
        params.onStatus?.(
          `Rendering Local 2.5D motion for Scene ${params.scene.scene_number} (${currentSec}s / ${durationSec}s · $0 API)...`
        );
      }

      if (elapsedMs >= durationMs) {
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch {
          // ignore
        }
        resolve();
        return;
      }

      requestAnimationFrame(step);
    };

    requestAnimationFrame(step);
  });

  const blob = await recordingDone;
  const measuredDuration = await measureVideoBlobDuration(blob, durationSec);
  return {
    interactionId: `local_ken_burns_${params.scene.scene_number}_${Date.now()}`,
    mimeType: baseMime,
    blob,
    objectUrl: URL.createObjectURL(blob),
    engineLabel: params.engineLabel,
    durationSec: measuredDuration,
  };
}

/**
 * Animates a scene's generated 16:9 illustration into a real video clip using either:
 * - Zero-cost Local 2.5D Ken Burns Motion ($0 API, 720p or 1080p) rendered directly from the artwork, or
 * - Gemini Omni Flash (`gemini-omni-1.2-flash`) at the selected resolution (360p/720p/1080p) & duration (3s–6s).
 */
export async function animateSceneClip(params: {
  scene: StoryboardScene;
  imageDataUrl?: string;
  engineId?: AnimationEngineId;
  shouldCancel?: () => boolean;
  onStatus?: (message: string) => void;
  onRetry?: (info: RateLimitRetryInfo) => void;
}): Promise<GeneratedVideoResult> {
  const sourceImageUrl = params.imageDataUrl || params.scene.artwork_url;
  if (!sourceImageUrl) {
    throw new Error(
      `Scene ${params.scene.scene_number} needs a generated illustration before it can be animated.`
    );
  }

  const engine = getAnimationEngineOption(params.engineId);

  if (engine.provider === 'local') {
    return animateSceneLocallyKenBurns({
      scene: params.scene,
      imageDataUrl: sourceImageUrl,
      resolution: engine.resolution === '1080p' ? '1080p' : '720p',
      durationSec: engine.durationSec,
      engineLabel: engine.shortLabel,
      shouldCancel: params.shouldCancel,
      onStatus: params.onStatus,
    });
  }

  const encodedImage = await extractBase64FromImageUrl(sourceImageUrl);
  const motionPrompt =
    params.scene.motion_prompt?.trim() ||
    params.scene.camera_direction?.trim() ||
    'Gentle 2D painterly animation with subtle natural wind and slow cinematic camera push-in.';

  params.onStatus?.(
    `Starting ${engine.shortLabel} render for Scene ${params.scene.scene_number}...`
  );

  let startPayload: {
    interactionId?: string;
    status?: string;
    videoBase64?: string;
    mimeType?: string;
    error?: string;
    retryable?: boolean;
  };

  try {
    startPayload = await withRateLimitBackoff(
      async () => {
        const response = await fetch('/api/media/animate-scene', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: encodedImage.data,
            mimeType: encodedImage.mimeType,
            motionPrompt,
            durationSec: engine.durationSec,
            resolution: engine.resolution,
          }),
        });

        const data = (await response.json().catch(() => ({}))) as {
          interactionId?: string;
          status?: string;
          videoBase64?: string;
          mimeType?: string;
          error?: string;
          retryable?: boolean;
        };

        const isTransientStatus =
          response.status === 429 ||
          response.status === 503 ||
          response.status === 502 ||
          response.status === 504;

        if (isTransientStatus && data.retryable !== false && !isHardQuotaMessage(data.error || '')) {
          throw new TransientApiError(
            data.error || `Omni Flash video API returned HTTP ${response.status}.`,
            response.status
          );
        }

        if (!response.ok) {
          throw new Error(
            data.error || `Failed to start video animation (HTTP ${response.status}).`
          );
        }

        return data;
      },
      {
        maxAttempts: 2,
        shouldCancel: params.shouldCancel,
        onRetry: params.onRetry,
      }
    );
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    const canAutoFallbackLocal =
      typeof document !== 'undefined' &&
      typeof MediaRecorder !== 'undefined' &&
      !params.shouldCancel?.() &&
      (isHardQuotaMessage(errMsg) || isFallbackTriggerStatus(undefined, errMsg));

    if (canAutoFallbackLocal) {
      const localRes: '720p' | '1080p' =
        engine.resolution === '1080p' ? '1080p' : '720p';
      params.onStatus?.(
        `Gemini Omni Flash quota exhausted · Switching Scene ${params.scene.scene_number} to Local 2.5D Motion (${localRes} · $0 API)...`
      );
      return animateSceneLocallyKenBurns({
        scene: params.scene,
        imageDataUrl: sourceImageUrl,
        resolution: localRes,
        durationSec: engine.durationSec,
        engineLabel: `Local 2.5D Fallback (${localRes})`,
        shouldCancel: params.shouldCancel,
        onStatus: params.onStatus,
      });
    }
    throw err;
  }

  if (startPayload.status === 'completed' && startPayload.videoBase64) {
    const mimeType = startPayload.mimeType || 'video/mp4';
    const blob = base64ToBlob(startPayload.videoBase64, mimeType);
    const measuredDuration = await measureVideoBlobDuration(blob, engine.durationSec);
    return {
      interactionId: startPayload.interactionId || '',
      mimeType,
      blob,
      objectUrl: URL.createObjectURL(blob),
      engineLabel: engine.shortLabel,
      durationSec: measuredDuration,
    };
  }

  const interactionId = startPayload.interactionId;
  if (!interactionId) {
    throw new Error('Omni Flash did not return an interaction ID for video polling.');
  }

  const startedAt = Date.now();
  let pollCount = 0;

  while (Date.now() - startedAt < VIDEO_MAX_POLL_WAIT_MS) {
    if (params.shouldCancel?.()) {
      throw new Error('Batch operation cancelled.');
    }

    await sleep(VIDEO_POLL_INTERVAL_MS);

    if (params.shouldCancel?.()) {
      throw new Error('Batch operation cancelled.');
    }

    pollCount += 1;
    const elapsedSec = Math.round((Date.now() - startedAt) / 1000);
    params.onStatus?.(
      `Animating Scene ${params.scene.scene_number} · ${engine.shortLabel} (${elapsedSec}s)...`
    );

    const statusPayload = await withRateLimitBackoff(
      async () => {
        const res = await fetch(
          `/api/media/video-status/${encodeURIComponent(interactionId)}`
        );
        const data = (await res.json().catch(() => ({}))) as {
          status?: string;
          videoBase64?: string;
          mimeType?: string;
          error?: string;
          retryable?: boolean;
        };

        const isTransientStatus =
          res.status === 429 || res.status === 503 || res.status === 502 || res.status === 504;

        if (isTransientStatus && data.retryable !== false && !isHardQuotaMessage(data.error || '')) {
          throw new TransientApiError(
            data.error || `Video status poll returned HTTP ${res.status}.`,
            res.status
          );
        }

        if (!res.ok) {
          throw new Error(
            data.error || `Failed to poll video status (HTTP ${res.status}).`
          );
        }

        return data;
      },
      {
        maxAttempts: 3,
        shouldCancel: params.shouldCancel,
        onRetry: params.onRetry,
      }
    );

    if (statusPayload.status === 'failed') {
      throw new Error(
        statusPayload.error || `Omni Flash video animation failed for Scene ${params.scene.scene_number}.`
      );
    }

    if (statusPayload.status === 'completed' && statusPayload.videoBase64) {
      const mimeType = statusPayload.mimeType || 'video/mp4';
      const blob = base64ToBlob(statusPayload.videoBase64, mimeType);
      const measuredDuration = await measureVideoBlobDuration(blob, engine.durationSec);
      return {
        interactionId,
        mimeType,
        blob,
        objectUrl: URL.createObjectURL(blob),
        engineLabel: engine.shortLabel,
        durationSec: measuredDuration,
      };
    }

    if (pollCount > 90) {
      break;
    }
  }

  throw new Error(
    `Timed out waiting for Omni Flash animation on Scene ${params.scene.scene_number}.`
  );
}

/**
 * Batch animates a list of scenes sequentially using the selected Animation Engine
 * (either $0 Local 2.5D Ken Burns or Gemini Omni Flash 360p/720p/1080p).
 * If a scene does not yet have an illustration, generates its real Gemini illustration first.
 */
export async function batchAnimateScenes(params: {
  scenes: StoryboardScene[];
  storyBible?: StoryBible;
  engineId?: AnimationEngineId;
  onSceneImageGenerated?: (sceneNumber: number, result: GeneratedImageResult) => void;
  onSceneVideoGenerated?: (sceneNumber: number, result: GeneratedVideoResult) => void;
  onProgress?: (update: BatchQueueProgress<StoryboardScene>) => void;
  shouldCancel?: () => boolean;
}): Promise<Array<{ sceneNumber: number; result: GeneratedVideoResult }> | null> {
  const {
    scenes,
    storyBible,
    engineId,
    onSceneImageGenerated,
    onSceneVideoGenerated,
    onProgress,
    shouldCancel,
  } = params;

  const ordered = [...scenes].sort((a, b) => a.scene_number - b.scene_number);
  if (ordered.length === 0) return [];

  const encodedAnchorCache = new Map<string, ReferenceImagePayload>();

  return runResilientBatchQueue<
    StoryboardScene,
    { sceneNumber: number; result: GeneratedVideoResult }
  >({
    items: ordered,
    labelForItem: (scene, index, total) => {
      const sceneEngine = getAnimationEngineOption(scene.animation_engine || engineId);
      return `Animating Scene ${scene.scene_number} (${index + 1} of ${total}) · ${sceneEngine.shortLabel}`;
    },
    onProgress,
    shouldCancel,
    worker: async (scene, index, total) => {
      let imageDataUrl = scene.artwork_url;

      if (!imageDataUrl) {
        onProgress?.({
          index,
          total,
          item: scene,
          status: 'processing',
          message: `Generating Scene ${scene.scene_number} illustration before animating (${index + 1} of ${total})...`,
        });
        const generatedImg = await generateSceneIllustration({
          scene,
          storyBible,
          encodedAnchorCache,
          shouldCancel,
        });
        imageDataUrl = generatedImg.dataUrl;
        onSceneImageGenerated?.(scene.scene_number, generatedImg);
      }

      const chosenEngineId = scene.animation_engine || engineId;
      const result = await animateSceneClip({
        scene,
        imageDataUrl,
        engineId: chosenEngineId,
        shouldCancel,
        onStatus: (statusMessage) => {
          onProgress?.({
            index,
            total,
            item: scene,
            status: 'processing',
            message: `${statusMessage} (${index + 1} of ${total})`,
          });
        },
      });

      onSceneVideoGenerated?.(scene.scene_number, result);
      return { sceneNumber: scene.scene_number, result };
    },
  });
}

/**
 * Prepares real Story Bible anchor PNG assets for ZIP export.
 * Uses existing generated anchor illustrations or generates missing ones via Gemini (never canvas text cards).
 */
export async function batchPrepareStoryBibleAnchors(params: {
  storyBible: StoryBible;
  onAnchorGenerated?: (item: AnchorSubjectItem, result: GeneratedImageResult) => void;
  onProgress?: (update: BatchQueueProgress<AnchorSubjectItem>) => void;
  shouldCancel?: () => boolean;
}): Promise<PreparedAnchorAsset[] | null> {
  return batchGenerateStoryBibleAnchors({
    storyBible: params.storyBible,
    onlyMissing: true,
    onAnchorGenerated: params.onAnchorGenerated,
    onProgress: params.onProgress,
    shouldCancel: params.shouldCancel,
  });
}

/**
 * Prepares real media assets for ZIP and FCPXML production export across all scenes (12–32+):
 * - Whenever a scene has an animated video clip, exports `scene_XX.mp4` and links it in `timeline.fcpxml`
 *   instead of a static PNG.
 * - Otherwise exports `scene_XX.png` from the scene's real Gemini illustration (generating it via Gemini
 *   if not yet rendered — NEVER drawing text cards onto an HTML5 canvas).
 */
export async function batchPrepareSceneMedia(params: {
  scenes: StoryboardScene[];
  storyBible?: StoryBible;
  pacingDelayMs?: number;
  onSceneImageGenerated?: (sceneNumber: number, result: GeneratedImageResult) => void;
  onProgress?: (update: BatchQueueProgress<StoryboardScene>) => void;
  shouldCancel?: () => boolean;
}): Promise<PreparedSceneMedia[] | null> {
  const ordered = [...params.scenes].sort((a, b) => a.scene_number - b.scene_number);
  const encodedAnchorCache = new Map<string, ReferenceImagePayload>();
  const generatedScenes = new Set<number>();

  return runResilientBatchQueue<StoryboardScene, PreparedSceneMedia>({
    items: ordered,
    labelForItem: (scene, _index, total) =>
      `Preparing Scene ${scene.scene_number} of ${total} · ${
        scene.video_blob || scene.video_url ? 'MP4 Clip' : 'Cartoon Illustration'
      }`,
    onProgress: params.onProgress,
    shouldCancel: params.shouldCancel,
    maxAttempts: 1,
    pacingDelayMs: params.pacingDelayMs ?? BATCH_IMAGE_PACING_MS,
    shouldSkipPacing: (scene) => !generatedScenes.has(scene.scene_number),
    worker: async (scene, index, total) => {
      const idx = String(scene.scene_number).padStart(2, '0');

      // Prefer real animated video clip (scene_XX.mp4 or scene_XX.webm) whenever available
      if (scene.video_blob || scene.video_url) {
        const videoBlob =
          scene.video_blob || (await fetchMediaUrlAsBlob(scene.video_url!));
        const ext = getVideoExtensionFromMime(scene.video_mime_type || videoBlob.type);
        const videoFilename = `scene_${idx}.${ext}`;

        let pngBlob: Blob | undefined;
        let pngFilename: string | undefined;
        if (scene.artwork_url) {
          try {
            pngBlob = await fetchMediaUrlAsBlob(scene.artwork_url);
            pngFilename = `scene_${idx}.png`;
          } catch {
            // Optional still frame if video exists
          }
        }

        return {
          sceneNumber: scene.scene_number,
          pngFilename,
          pngBlob,
          linkedFilename: videoFilename,
          hasVideo: true,
          videoFilename,
          videoBlob,
        };
      }

      // Otherwise use real generated illustration PNG (or generate via 3-tier chain if missing)
      const pngFilename = `scene_${idx}.png`;
      let pngBlob: Blob;

      if (scene.artwork_url) {
        pngBlob = await fetchMediaUrlAsBlob(scene.artwork_url);
      } else {
        const generated = await generateSceneIllustration({
          scene,
          storyBible: params.storyBible,
          encodedAnchorCache,
          shouldCancel: params.shouldCancel,
          onFallback: (fb) => {
            params.onProgress?.({
              index,
              total,
              item: scene,
              status: 'retrying',
              message: `${fb.from} ${fb.reason} · Rendering Scene ${scene.scene_number} (${index + 1}/${total}) via ${fb.to}...`,
            });
          },
          onRetry: (retryInfo) => {
            const waitSec = Math.round(retryInfo.delayMs / 1000);
            params.onProgress?.({
              index,
              total,
              item: scene,
              status: 'retrying',
              message: `Rate limit hit · Retrying Scene ${scene.scene_number} in ${waitSec}s (attempt ${retryInfo.attempt + 1}/${retryInfo.maxAttempts})`,
              retryInfo,
            });
          },
        });
        generatedScenes.add(scene.scene_number);
        pngBlob = generated.blob;
        params.onSceneImageGenerated?.(scene.scene_number, generated);
      }

      return {
        sceneNumber: scene.scene_number,
        pngFilename,
        pngBlob,
        linkedFilename: pngFilename,
        hasVideo: false,
      };
    },
  });
}

import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';

let ffmpegInstance: FFmpeg | null = null;
let ffmpegLoadPromise: Promise<FFmpeg> | null = null;

export const MIN_RETIME_SPEED = 0.75; // Smooth slow-down floor: 0.75x (6.0s -> 8.0s)
export const MAX_SLOW_PTS_FACTOR = 1 / MIN_RETIME_SPEED; // 1.333333...
export const HOLD_DRIFT_FINAL_ZOOM = 1.03; // Subtle 1.03x slow zoom drift on cloned final frame

/**
 * Lazily loads the single-threaded @ffmpeg/ffmpeg WASM core served from same-origin
 * `/ffmpeg-core` (works inside sandboxed iframes without COOP/COEP SharedArrayBuffer).
 */
export async function getFFmpeg(onStatus?: (message: string) => void): Promise<FFmpeg> {
  if (ffmpegInstance && ffmpegInstance.loaded) {
    return ffmpegInstance;
  }
  if (ffmpegLoadPromise) {
    return ffmpegLoadPromise;
  }

  ffmpegLoadPromise = (async () => {
    onStatus?.('Loading FFmpeg 8-bit H.264 encoder engine...');
    const ffmpeg = new FFmpeg();
    const baseURL = '/ffmpeg-core';

    const coreURL = await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript');
    const wasmURL = await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm');

    await ffmpeg.load({ coreURL, wasmURL });
    ffmpegInstance = ffmpeg;
    return ffmpeg;
  })();

  try {
    return await ffmpegLoadPromise;
  } catch (err) {
    ffmpegLoadPromise = null;
    ffmpegInstance = null;
    throw new Error(
      err instanceof Error
        ? `Failed to initialize FFmpeg WASM engine: ${err.message}`
        : 'Failed to initialize FFmpeg WASM engine.'
    );
  }
}

/**
 * Measures the real duration (in seconds) of a video Blob using an offscreen HTMLVideoElement.
 * Handles the Chromium MediaRecorder WebM `Infinity` duration quirk gracefully.
 */
export async function measureVideoBlobDuration(
  blob: Blob,
  fallbackSec?: number
): Promise<number> {
  if (typeof document === 'undefined') {
    return fallbackSec && fallbackSec > 0 ? fallbackSec : 5;
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    return await new Promise<number>((resolve) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;

      let settled = false;
      const finish = (seconds: number) => {
        if (settled) return;
        settled = true;
        video.onloadedmetadata = null;
        video.ondurationchange = null;
        video.ontimeupdate = null;
        video.onerror = null;
        video.src = '';
        const valid =
          Number.isFinite(seconds) && seconds > 0.1
            ? seconds
            : fallbackSec && fallbackSec > 0
              ? fallbackSec
              : 5;
        resolve(valid);
      };

      const timeoutId = window.setTimeout(() => {
        finish(fallbackSec && fallbackSec > 0 ? fallbackSec : 5);
      }, 6000);

      video.onloadedmetadata = () => {
        if (Number.isFinite(video.duration) && video.duration > 0.1) {
          window.clearTimeout(timeoutId);
          finish(video.duration);
          return;
        }
        // MediaRecorder WebM streams often report Infinity until seeking near EOF
        video.ontimeupdate = () => {
          if (Number.isFinite(video.duration) && video.duration > 0.1) {
            window.clearTimeout(timeoutId);
            finish(video.duration);
          }
        };
        try {
          video.currentTime = 1e7;
        } catch {
          window.clearTimeout(timeoutId);
          finish(fallbackSec && fallbackSec > 0 ? fallbackSec : 5);
        }
      };

      video.ondurationchange = () => {
        if (Number.isFinite(video.duration) && video.duration > 0.1) {
          window.clearTimeout(timeoutId);
          finish(video.duration);
        }
      };

      video.onerror = () => {
        window.clearTimeout(timeoutId);
        finish(fallbackSec && fallbackSec > 0 ? fallbackSec : 5);
      };

      video.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export interface ConformPlan {
  strategy: 'still_image' | 'trim_or_exact' | 'slow_retime' | 'slow_retime_hold_drift';
  sourceDurationSec: number;
  targetDurationSec: number;
  ptsFactor: number;
  retimedDurationSec: number;
  holdDriftSec: number;
  holdDriftFinalZoom: number;
}

/**
 * Pure helper computing the exact DaVinci-Resolve-safe conform strategy:
 * - NEVER loops (`-stream_loop`) or reverse-replays character action.
 * - Smoothly retimes video speed down to `0.75x` (`ptsFactor` up to `4/3`, e.g., 6.0s -> 8.0s).
 * - If any fraction of a second remains beyond `0.75x` (e.g., 8.0s -> 8.5s), holds the final
 *   frame via `tpad=stop_mode=clone` with a subtle `1.03x` slow centered zoom drift so
 *   character actions never repeat twice in one shot.
 */
export function computeVideoConformPlan(params: {
  sourceDurationSec: number;
  targetDurationSec: number;
  isStillImage?: boolean;
}): ConformPlan {
  const target = Math.max(0.25, params.targetDurationSec);

  if (params.isStillImage) {
    return {
      strategy: 'still_image',
      sourceDurationSec: 0,
      targetDurationSec: target,
      ptsFactor: 1,
      retimedDurationSec: target,
      holdDriftSec: 0,
      holdDriftFinalZoom: 1,
    };
  }

  const source = Math.max(0.25, params.sourceDurationSec);

  if (source >= target - 0.015) {
    return {
      strategy: 'trim_or_exact',
      sourceDurationSec: source,
      targetDurationSec: target,
      ptsFactor: 1,
      retimedDurationSec: target,
      holdDriftSec: 0,
      holdDriftFinalZoom: 1,
    };
  }

  const maxSlowDuration = source * MAX_SLOW_PTS_FACTOR;
  if (target <= maxSlowDuration + 0.015) {
    const ptsFactor = Math.min(MAX_SLOW_PTS_FACTOR, target / source);
    return {
      strategy: 'slow_retime',
      sourceDurationSec: source,
      targetDurationSec: target,
      ptsFactor,
      retimedDurationSec: target,
      holdDriftSec: 0,
      holdDriftFinalZoom: 1,
    };
  }

  const holdDriftSec = Math.max(0.02, target - maxSlowDuration);

  return {
    strategy: 'slow_retime_hold_drift',
    sourceDurationSec: source,
    targetDurationSec: target,
    ptsFactor: MAX_SLOW_PTS_FACTOR,
    retimedDurationSec: maxSlowDuration,
    holdDriftSec,
    holdDriftFinalZoom: HOLD_DRIFT_FINAL_ZOOM,
  };
}

/**
 * Builds the exact FFmpeg CLI argument array for 1920x1080 24fps 8-bit H.264 (`yuv420p`)
 * DaVinci Resolve conformance. Exported so automated verification can inspect & run it.
 */
export function buildConformFfmpegArgs(params: {
  inputName: string;
  outputName: string;
  plan: ConformPlan;
}): string[] {
  const { inputName, outputName, plan } = params;
  const targetStr = plan.targetDurationSec.toFixed(3);
  const scalePad =
    'scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=24';

  const outputCodecArgs = [
    '-t',
    targetStr,
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-profile:v',
    'high',
    '-level',
    '4.1',
    '-preset',
    'ultrafast',
    '-crf',
    '20',
    '-movflags',
    '+faststart',
    '-an',
    '-y',
    outputName,
  ];

  if (plan.strategy === 'still_image') {
    return [
      '-loop',
      '1',
      '-framerate',
      '24',
      '-i',
      inputName,
      '-vf',
      scalePad,
      ...outputCodecArgs,
    ];
  }

  if (plan.strategy === 'slow_retime_hold_drift') {
    const retimedStartStr = plan.retimedDurationSec.toFixed(3);
    const holdDivisorStr = Math.max(0.05, plan.holdDriftSec).toFixed(3);
    // Add 0.5s safety cushion to tpad clone duration before exact `-t` trim so small
    // container-duration variances never end prematurely.
    const padDurationStr = (plan.holdDriftSec + 0.5).toFixed(3);
    const zoomDelta = (plan.holdDriftFinalZoom - 1).toFixed(4);
    const zoomExpr = `(1+${zoomDelta}*clip((t-${retimedStartStr})/${holdDivisorStr},0,1))`;
    const holdDriftFilter = [
      `setpts=${plan.ptsFactor.toFixed(6)}*(PTS-STARTPTS)`,
      scalePad,
      `tpad=stop_mode=clone:stop_duration=${padDurationStr}`,
      'format=yuv444p',
      `scale=w='trunc(1920*${zoomExpr}/2)*2':h='trunc(1080*${zoomExpr}/2)*2':eval=frame:flags=bicubic`,
      'crop=1920:1080:(iw-1920)/2:(ih-1080)/2',
      'setsar=1',
      'format=yuv420p',
    ].join(',');

    return ['-i', inputName, '-vf', holdDriftFilter, ...outputCodecArgs];
  }

  if (plan.strategy === 'slow_retime') {
    return [
      '-i',
      inputName,
      '-vf',
      `setpts=${plan.ptsFactor.toFixed(6)}*(PTS-STARTPTS),${scalePad}`,
      ...outputCodecArgs,
    ];
  }

  // trim_or_exact
  return [
    '-i',
    inputName,
    '-vf',
    `setpts=PTS-STARTPTS,${scalePad}`,
    ...outputCodecArgs,
  ];
}

export interface ConformedSceneVideo {
  mp4Blob: Blob;
  durationSec: number;
  plan: ConformPlan;
}

/**
 * Conforms a scene's animated video (or still PNG artwork) into a uniform 1920x1080 24fps
 * 8-bit H.264 (`libx264`, `yuv420p`) `.mp4` whose exact duration matches `targetDurationSec`
 * (the exact `scene_XX_ar.wav` duration) to the millisecond.
 *
 * If the source video is shorter than the Arabic WAV:
 * - Smoothly retimes speed down to `0.75x` (`setpts=1.333333*(PTS-STARTPTS)`, up to 8.0s for a 6s clip).
 * - If any fraction of a second remains, holds the final frame with a subtle `1.03x` slow zoom drift.
 * - NEVER loops or reverse-replays character motion.
 */
export async function conformSceneToH264MatchDuration(params: {
  sceneNumber: number;
  targetDurationSec: number;
  videoBlob?: Blob;
  videoMimeType?: string;
  sourceDurationHintSec?: number;
  stillImageBlob?: Blob;
  onStatus?: (message: string) => void;
}): Promise<ConformedSceneVideo> {
  const {
    sceneNumber,
    targetDurationSec,
    videoBlob,
    videoMimeType,
    sourceDurationHintSec,
    stillImageBlob,
    onStatus,
  } = params;

  if (!videoBlob && !stillImageBlob) {
    throw new Error(`Scene ${sceneNumber} has neither a video clip nor artwork to conform.`);
  }

  const ffmpeg = await getFFmpeg(onStatus);
  const idx = String(sceneNumber).padStart(2, '0');
  const isStillImage = !videoBlob;

  const inputExt = isStillImage
    ? 'png'
    : (videoMimeType || videoBlob!.type || '').toLowerCase().includes('webm')
      ? 'webm'
      : 'mp4';

  const inputName = `in_scene_${idx}.${inputExt}`;
  const outputName = `out_scene_${idx}.mp4`;

  const sourceDurationSec = isStillImage
    ? 0
    : await measureVideoBlobDuration(videoBlob!, sourceDurationHintSec);

  const plan = computeVideoConformPlan({
    sourceDurationSec,
    targetDurationSec,
    isStillImage,
  });

  const actionLabel =
    plan.strategy === 'still_image'
      ? `Encoding Scene ${idx} still frame to 8-bit H.264 (${targetDurationSec.toFixed(2)}s)...`
      : plan.strategy === 'slow_retime_hold_drift'
        ? `Conforming Scene ${idx} H.264 (0.75x retime + 1.03x hold-drift → ${targetDurationSec.toFixed(2)}s)...`
        : plan.strategy === 'slow_retime'
          ? `Conforming Scene ${idx} H.264 (${(1 / plan.ptsFactor).toFixed(2)}x retime → ${targetDurationSec.toFixed(2)}s)...`
          : `Conforming Scene ${idx} to 8-bit H.264 (${targetDurationSec.toFixed(2)}s)...`;

  onStatus?.(actionLabel);

  try {
    const sourceData = await fetchFile(isStillImage ? stillImageBlob! : videoBlob!);
    await ffmpeg.writeFile(inputName, sourceData);

    const args = buildConformFfmpegArgs({
      inputName,
      outputName,
      plan,
    });

    const exitCode = await ffmpeg.exec(args);
    if (exitCode !== 0) {
      throw new Error(
        `FFmpeg failed to conform Scene ${idx} to 8-bit H.264 (exit code ${exitCode}).`
      );
    }

    const outData = await ffmpeg.readFile(outputName);
    const bytes =
      outData instanceof Uint8Array
        ? new Uint8Array(outData)
        : new TextEncoder().encode(String(outData));

    if (bytes.byteLength < 1024) {
      throw new Error(`FFmpeg produced an empty H.264 clip for Scene ${idx}.`);
    }

    const mp4Blob = new Blob([bytes.buffer], { type: 'video/mp4' });
    return {
      mp4Blob,
      durationSec: targetDurationSec,
      plan,
    };
  } finally {
    try {
      await ffmpeg.deleteFile(inputName);
    } catch {
      // ignore cleanup error
    }
    try {
      await ffmpeg.deleteFile(outputName);
    } catch {
      // ignore cleanup error
    }
  }
}

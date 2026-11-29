export interface ParsedWav {
  sampleRate: number;
  numChannels: number;
  bitsPerSample: number;
  pcmData: Uint8Array;
  durationSec: number;
}

export interface StitchedSceneTiming {
  sceneNumber: number;
  startSec: number;
  endSec: number;
  durationSec: number;
}

export interface StitchedMasterWav {
  blob: Blob;
  blobUrl: string;
  totalDurationSec: number;
  timings: StitchedSceneTiming[];
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function parseWavBytes(bytes: Uint8Array): ParsedWav {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Default Gemini 3.8 TTS WAV specs (24kHz, mono, 16-bit PCM)
  let sampleRate = 24000;
  let numChannels = 1;
  let bitsPerSample = 16;
  let dataOffset = 44;
  let dataLength = Math.max(0, bytes.byteLength - 44);

  const isRiff =
    bytes.byteLength >= 44 &&
    view.getUint8(0) === 0x52 && // R
    view.getUint8(1) === 0x49 && // I
    view.getUint8(2) === 0x46 && // F
    view.getUint8(3) === 0x46; // F

  if (isRiff) {
    let offset = 12;
    let foundData = false;
    while (offset + 8 <= bytes.byteLength) {
      const chunkId = String.fromCharCode(
        view.getUint8(offset),
        view.getUint8(offset + 1),
        view.getUint8(offset + 2),
        view.getUint8(offset + 3)
      );
      const chunkSize = view.getUint32(offset + 4, true);
      const chunkBodyStart = offset + 8;

      if (chunkId === 'fmt ' && chunkBodyStart + 16 <= bytes.byteLength) {
        numChannels = view.getUint16(chunkBodyStart + 2, true) || 1;
        sampleRate = view.getUint32(chunkBodyStart + 4, true) || 24000;
        bitsPerSample = view.getUint16(chunkBodyStart + 14, true) || 16;
      } else if (chunkId === 'data') {
        dataOffset = chunkBodyStart;
        dataLength = Math.min(chunkSize, bytes.byteLength - chunkBodyStart);
        foundData = true;
        break;
      }

      // Chunks are word-aligned (padded to even byte boundary)
      offset = chunkBodyStart + chunkSize + (chunkSize % 2);
    }

    if (!foundData) {
      dataOffset = 44;
      dataLength = Math.max(0, bytes.byteLength - 44);
    }
  } else {
    // Fallback if raw PCM is ever encountered
    dataOffset = 0;
    dataLength = bytes.byteLength;
  }

  const pcmData = bytes.subarray(dataOffset, dataOffset + dataLength);
  const bytesPerSecond = sampleRate * numChannels * (bitsPerSample / 8);
  const durationSec = bytesPerSecond > 0 ? pcmData.byteLength / bytesPerSecond : 0;

  return {
    sampleRate,
    numChannels,
    bitsPerSample,
    pcmData,
    durationSec,
  };
}

export function parseWavBase64(base64: string): ParsedWav {
  return parseWavBytes(base64ToUint8Array(base64));
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

export function stitchWavClipsWithPause(
  clips: Array<{ sceneNumber: number; wav: ParsedWav }>,
  pauseSeconds = 0.6
): StitchedMasterWav {
  if (clips.length === 0) {
    throw new Error('Cannot stitch an empty list of audio clips.');
  }

  const { sampleRate, numChannels, bitsPerSample } = clips[0].wav;
  const blockAlign = numChannels * (bitsPerSample / 8);
  const byteRate = sampleRate * blockAlign;
  const pauseSamples = Math.round(sampleRate * pauseSeconds);
  const pauseByteLength = pauseSamples * blockAlign;
  const exactPauseDuration = pauseSamples / sampleRate;

  let totalPcmBytes = 0;
  for (let i = 0; i < clips.length; i++) {
    totalPcmBytes += clips[i].wav.pcmData.byteLength;
    if (i < clips.length - 1) {
      totalPcmBytes += pauseByteLength;
    }
  }

  const headerSize = 44;
  const outputBuffer = new ArrayBuffer(headerSize + totalPcmBytes);
  const view = new DataView(outputBuffer);
  const outputBytes = new Uint8Array(outputBuffer);

  // RIFF / WAVE header
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + totalPcmBytes, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // PCM format = 1
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, totalPcmBytes, true);

  let writeCursor = headerSize;
  let timeCursorSec = 0;
  const timings: StitchedSceneTiming[] = [];

  for (let i = 0; i < clips.length; i++) {
    const { sceneNumber, wav } = clips[i];
    const startSec = timeCursorSec;
    outputBytes.set(wav.pcmData, writeCursor);
    writeCursor += wav.pcmData.byteLength;

    const clipDuration = wav.pcmData.byteLength / byteRate;
    const endSec = startSec + clipDuration;
    timings.push({
      sceneNumber,
      startSec,
      endSec,
      durationSec: clipDuration,
    });

    timeCursorSec = endSec;
    if (i < clips.length - 1) {
      // ArrayBuffer is zero-initialized, so advancing writeCursor inserts clean PCM silence
      writeCursor += pauseByteLength;
      timeCursorSec += exactPauseDuration;
    }
  }

  const blob = new Blob([outputBuffer], { type: 'audio/wav' });
  const blobUrl = URL.createObjectURL(blob);

  return {
    blob,
    blobUrl,
    totalDurationSec: timeCursorSec,
    timings,
  };
}

import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  createGeminiClient,
  extendSceneMotionPrompt,
  generateStoryboard,
  mapGeminiError,
  refineStoryboardScene,
  splitStoryboardSceneIntoTwo,
  withRetry,
} from './services/storyboardService.ts';
import {
  type StoryContext,
  type StoryPacingMode,
  type StoryboardScene,
  type VoiceName,
} from './src/types/storyboard.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const VALID_VOICES: VoiceName[] = ['Charon', 'Orus', 'Kore', 'Fenrir', 'Zephyr', 'Puck'];
const VALID_PACING_MODES: StoryPacingMode[] = ['auto', 'short', 'standard', 'epic'];
const IMAGE_GENERATION_MODEL = 'gemini-3.1-flash-lite-image';
const VIDEO_ANIMATION_MODEL = 'gemini-omni-1.2-flash';
const NVIDIA_FLUX_ENDPOINT =
  'https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.1-schnell';
const HF_SDXL_ENDPOINT =
  'https://router.huggingface.co/hf-inference/models/stabilityai/stable-diffusion-xl-base-1.0';
const CF_ACCOUNT_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;

function detectImageMimeFromBuffer(buf: Buffer, headerMime?: string | null): string {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'image/png';
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf.length >= 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  const cleanHeader = (headerMime || '').split(';')[0].trim().toLowerCase();
  if (cleanHeader.startsWith('image/')) {
    return cleanHeader;
  }
  return 'image/jpeg';
}

function stripDataUrlPrefix(raw: string): { base64: string; detectedMime?: string } {
  const match = raw.match(/^data:([^;]+);base64,(.+)$/s);
  if (match) {
    return { detectedMime: match[1], base64: match[2].trim() };
  }
  return { base64: raw.trim() };
}

function extractVideoFromInteraction(interaction: unknown): {
  data?: string;
  uri?: string;
  mimeType?: string;
} | null {
  const obj = interaction as {
    output_video?: { data?: string; uri?: string; mime_type?: string } | null;
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; data?: string; uri?: string; mime_type?: string }>;
    }>;
    outputs?: Array<{ type?: string; data?: string; uri?: string; mime_type?: string }>;
  };

  if (obj?.output_video && (obj.output_video.data || obj.output_video.uri)) {
    return {
      data: obj.output_video.data,
      uri: obj.output_video.uri,
      mimeType: obj.output_video.mime_type || 'video/mp4',
    };
  }

  if (Array.isArray(obj?.steps)) {
    for (let i = obj.steps.length - 1; i >= 0; i--) {
      const step = obj.steps[i];
      if (!Array.isArray(step?.content)) continue;
      for (const part of step.content) {
        if (part.type === 'video' && (part.data || part.uri)) {
          return {
            data: part.data,
            uri: part.uri,
            mimeType: part.mime_type || 'video/mp4',
          };
        }
      }
    }
  }

  if (Array.isArray(obj?.outputs)) {
    for (let i = obj.outputs.length - 1; i >= 0; i--) {
      const part = obj.outputs[i];
      if (part?.type === 'video' && (part.data || part.uri)) {
        return {
          data: part.data,
          uri: part.uri,
          mimeType: part.mime_type || 'video/mp4',
        };
      }
    }
  }

  return null;
}

async function fetchVideoUriAsBase64(uri: string): Promise<{ base64: string; mimeType: string }> {
  const apiKey = process.env.GEMINI_API_KEY || '';
  const response = await fetch(uri, {
    headers: apiKey ? { 'x-goog-api-key': apiKey } : undefined,
  });
  if (!response.ok) {
    throw new Error(`Failed to download generated video artifact (HTTP ${response.status}).`);
  }
  const arrayBuffer = await response.arrayBuffer();
  const contentType = response.headers.get('content-type') || 'video/mp4';
  return {
    base64: Buffer.from(arrayBuffer).toString('base64'),
    mimeType: contentType.split(';')[0] || 'video/mp4',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '35mb' }));
  app.use(
    '/ffmpeg-core',
    express.static(path.resolve(__dirname, 'node_modules/@ffmpeg/core/dist/esm'))
  );

  app.post('/api/storyboard/generate', async (req, res) => {
    try {
      const { rawStory, parablePrompt, sourceHint, pacingFocus, pacingMode } = req.body as {
        rawStory?: string;
        parablePrompt?: string;
        sourceHint?: string;
        pacingFocus?: string;
        pacingMode?: StoryPacingMode;
      };

      const storyText = (rawStory ?? parablePrompt ?? '').trim();
      if (!storyText || storyText.length < 8) {
        res.status(400).json({
          error:
            'Please paste a raw Islamic story, Quranic parable, or Hadith (at least 8 characters).',
        });
        return;
      }

      const resolvedPacing: StoryPacingMode = VALID_PACING_MODES.includes(
        pacingMode as StoryPacingMode
      )
        ? (pacingMode as StoryPacingMode)
        : 'auto';

      const storyboard = await generateStoryboard({
        rawStory: storyText,
        sourceHint,
        pacingFocus,
        pacingMode: resolvedPacing,
      });

      res.json({ storyboard });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/storyboard/refine-scene', async (req, res) => {
    try {
      const {
        storyboardTitle,
        sourceReference,
        totalScenes,
        scene,
        instruction,
        storyContext,
        prevScene,
        nextScene,
      } = req.body as {
        storyboardTitle?: string;
        sourceReference?: string;
        totalScenes?: number;
        scene?: StoryboardScene;
        instruction?: string;
        storyContext?: StoryContext;
        prevScene?: StoryboardScene | null;
        nextScene?: StoryboardScene | null;
      };

      if (!scene || !instruction || !instruction.trim()) {
        res.status(400).json({ error: 'Scene data and refinement instruction are required.' });
        return;
      }

      const revised = await refineStoryboardScene({
        storyboardTitle: storyboardTitle ?? '',
        sourceReference: sourceReference ?? '',
        totalScenes,
        scene,
        instruction,
        storyContext,
        prevScene,
        nextScene,
      });

      res.json({ scene: revised });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message, retryable: mapped.retryable });
    }
  });

  app.post('/api/storyboard/extend-motion', async (req, res) => {
    try {
      const {
        storyboardTitle,
        sourceReference,
        scene,
        videoDurationSec,
        speakerDurationSec,
        storyContext,
        prevScene,
        nextScene,
      } = req.body as {
        storyboardTitle?: string;
        sourceReference?: string;
        scene?: StoryboardScene;
        videoDurationSec?: number;
        speakerDurationSec?: number;
        storyContext?: StoryContext;
        prevScene?: StoryboardScene | null;
        nextScene?: StoryboardScene | null;
      };

      if (!scene || typeof scene.scene_number !== 'number') {
        res.status(400).json({ error: 'Valid scene payload is required.' });
        return;
      }

      const extended = await extendSceneMotionPrompt({
        storyboardTitle: storyboardTitle || 'Hikayah Parable',
        sourceReference: sourceReference || 'Quranic Parable',
        scene,
        videoDurationSec: Number(videoDurationSec) || scene.duration_sec || 6,
        speakerDurationSec: Number(speakerDurationSec) || scene.duration_sec || 10,
        storyContext,
        prevScene,
        nextScene,
      });

      res.json(extended);
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message, retryable: mapped.retryable });
    }
  });

  app.post('/api/storyboard/split-scene', async (req, res) => {
    try {
      const {
        storyboardTitle,
        sourceReference,
        scene,
        videoDurationSec,
        speakerDurationSec,
        storyContext,
        prevScene,
        nextScene,
      } = req.body as {
        storyboardTitle?: string;
        sourceReference?: string;
        scene?: StoryboardScene;
        videoDurationSec?: number;
        speakerDurationSec?: number;
        storyContext?: StoryContext;
        prevScene?: StoryboardScene | null;
        nextScene?: StoryboardScene | null;
      };

      if (!scene || typeof scene.scene_number !== 'number') {
        res.status(400).json({ error: 'Valid scene payload is required to split.' });
        return;
      }

      const splitResult = await splitStoryboardSceneIntoTwo({
        storyboardTitle: storyboardTitle || 'Hikayah Parable',
        sourceReference: sourceReference || 'Quranic Parable',
        scene,
        videoDurationSec: Number(videoDurationSec) || scene.duration_sec || 6,
        speakerDurationSec: Number(speakerDurationSec) || scene.duration_sec || 11,
        storyContext,
        prevScene,
        nextScene,
      });

      res.json(splitResult);
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message, retryable: mapped.retryable });
    }
  });

  app.post('/api/audio/narrate', async (req, res) => {
    try {
      const { text, language, voiceName, deliveryInstruction } = req.body as {
        text?: string;
        language?: 'en' | 'ar';
        voiceName?: VoiceName;
        deliveryInstruction?: string;
      };

      if (!text || typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Narration text is required for audio synthesis.' });
        return;
      }

      const defaultVoiceForLang: VoiceName = 'Orus';
      const selectedVoice: VoiceName = VALID_VOICES.includes(voiceName as VoiceName)
        ? (voiceName as VoiceName)
        : defaultVoiceForLang;

      const defaultStyle =
        'Warm documentary baritone storyteller speaking vocalized Classical Fusha Arabic with calm, unhurried, deeply contemplative cadence and clear articulation';

      const stylePrompt =
        typeof deliveryInstruction === 'string' && deliveryInstruction.trim().length > 0
          ? deliveryInstruction.trim()
          : defaultStyle;

      const ai = createGeminiClient('v1beta');
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.8-flash-tts',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: text.trim(),
                  speechMetadata: {
                    style: stylePrompt,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: selectedVoice },
              },
            },
          },
        })
      );

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

      if (!base64Audio) {
        throw new Error('Audio synthesis returned no audio payload.');
      }

      const wavBuffer = Buffer.from(base64Audio, 'base64');
      let sampleRate = 24000;
      let numChannels = 1;
      let bitsPerSample = 16;
      let dataBytes = Math.max(0, wavBuffer.length - 44);
      if (wavBuffer.length >= 44 && wavBuffer.toString('ascii', 0, 4) === 'RIFF') {
        let offset = 12;
        while (offset + 8 <= wavBuffer.length) {
          const chunkId = wavBuffer.toString('ascii', offset, offset + 4);
          const chunkSize = wavBuffer.readUInt32LE(offset + 4);
          const bodyStart = offset + 8;
          if (chunkId === 'fmt ' && bodyStart + 16 <= wavBuffer.length) {
            numChannels = wavBuffer.readUInt16LE(bodyStart + 2) || 1;
            sampleRate = wavBuffer.readUInt32LE(bodyStart + 4) || 24000;
            bitsPerSample = wavBuffer.readUInt16LE(bodyStart + 14) || 16;
          } else if (chunkId === 'data') {
            dataBytes = Math.min(chunkSize, wavBuffer.length - bodyStart);
            break;
          }
          offset = bodyStart + chunkSize + (chunkSize % 2);
        }
      }
      const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
      const durationSec = byteRate > 0 ? Number((dataBytes / byteRate).toFixed(3)) : 0;

      res.json({
        audioBase64: base64Audio,
        mimeType: 'audio/wav',
        durationSec,
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message, retryable: mapped.retryable });
    }
  });

  app.post('/api/media/generate-image', async (req, res) => {
    try {
      const { prompt, aspectRatio, referenceImages, fastFallback } = req.body as {
        prompt?: string;
        aspectRatio?: string;
        fastFallback?: boolean;
        referenceImages?: Array<{
          data?: string;
          mimeType?: string;
          label?: string;
        }>;
      };

      if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ error: 'An illustration prompt is required.' });
        return;
      }

      const validRefs = Array.isArray(referenceImages)
        ? referenceImages
            .filter((r) => typeof r?.data === 'string' && r.data.trim().length > 20)
            .slice(0, 4)
        : [];

      const parts: Array<
        | { inlineData: { data: string; mimeType: string } }
        | { text: string }
      > = [];

      const refLabels: string[] = [];
      for (const ref of validRefs) {
        const { base64, detectedMime } = stripDataUrlPrefix(ref.data!);
        parts.push({
          inlineData: {
            data: base64,
            mimeType: ref.mimeType || detectedMime || 'image/png',
          },
        });
        if (ref.label) {
          refLabels.push(ref.label);
        }
      }

      const referenceDirective =
        validRefs.length > 0
          ? `Maintain strict visual continuity with the attached Story Bible anchor reference illustration(s)${
              refLabels.length > 0 ? ` (${refLabels.join(', ')})` : ''
            } for consistent character silhouettes, animal companions, stone architecture, and color palette. `
          : '';

      const finalPrompt = `${referenceDirective}Create a single full-bleed widescreen 16:9 2D painterly cartoon animation still frame with absolutely no text, no captions, no borders, and no UI elements. Scene description: ${prompt.trim()}`;
      parts.push({ text: finalPrompt });

      const ai = createGeminiClient();
      const invokeGeminiImage = () =>
        ai.models.generateContent({
          model: IMAGE_GENERATION_MODEL,
          contents: { parts },
          config: {
            imageConfig: {
              aspectRatio: aspectRatio || '16:9',
            },
          },
        });

      const response = fastFallback
        ? await invokeGeminiImage()
        : await withRetry(invokeGeminiImage);

      let imageBase64: string | undefined;
      let mimeType = 'image/png';
      let modelTextNote = '';

      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.inlineData?.data) {
          imageBase64 = part.inlineData.data;
          mimeType = part.inlineData.mimeType || 'image/png';
          break;
        }
        if (part.text) {
          modelTextNote += part.text;
        }
      }

      if (!imageBase64) {
        const finishReason = response.candidates?.[0]?.finishReason;
        const reason =
          modelTextNote.trim() ||
          (finishReason ? `Generation stopped (${finishReason}).` : '') ||
          'Gemini returned no image bytes for this prompt.';
        res.status(422).json({
          error: `Illustration generation failed: ${reason}`,
        });
        return;
      }

      res.json({
        imageBase64,
        mimeType,
        model: IMAGE_GENERATION_MODEL,
        provider: 'gemini',
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message, retryable: mapped.retryable });
    }
  });

  app.get('/api/media/fallback-status', (_req, res) => {
    res.json({
      nvidiaEnvConfigured: Boolean((process.env.NVIDIA_NIM_API_KEY || '').trim()),
      hfEnvConfigured: Boolean((process.env.HUGGINGFACE_TOKEN || '').trim()),
      cloudflareEnvConfigured: Boolean(
        (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim() &&
          (process.env.CLOUDFLARE_API_TOKEN || '').trim()
      ),
    });
  });

  app.post('/api/media/generate-image-fallback', async (req, res) => {
    try {
      const { provider, prompt, width, height, steps, accountId } = req.body as {
        provider?: 'nvidia' | 'huggingface' | 'cloudflare';
        prompt?: string;
        width?: number;
        height?: number;
        steps?: number;
        accountId?: string;
      };

      if (
        provider !== 'nvidia' &&
        provider !== 'huggingface' &&
        provider !== 'cloudflare'
      ) {
        res.status(400).json({
          error: 'Invalid fallback image provider.',
          retryable: false,
        });
        return;
      }

      if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({
          error: 'An illustration prompt is required.',
          retryable: false,
        });
        return;
      }

      const cleanPrompt = prompt.trim().slice(0, 4000);
      const resolvedSteps = Math.min(8, Math.max(1, Math.round(Number(steps) || 4)));

      const headerKey = (req.header('x-provider-api-key') || '').trim();
      const envKey =
        provider === 'nvidia'
          ? (process.env.NVIDIA_NIM_API_KEY || '').trim()
          : provider === 'huggingface'
            ? (process.env.HUGGINGFACE_TOKEN || '').trim()
            : (process.env.CLOUDFLARE_API_TOKEN || '').trim();
      const apiKey = headerKey || envKey;

      if (!apiKey) {
        res.status(400).json({
          error:
            provider === 'nvidia'
              ? 'NVIDIA NIM API key is not configured.'
              : provider === 'huggingface'
                ? 'Hugging Face token is not configured.'
                : 'Cloudflare API token is not configured.',
          unconfigured: true,
          retryable: false,
        });
        return;
      }

      const finalPrompt = `Full-bleed widescreen 16:9 2D painterly cartoon animation still frame, no text, no captions, no borders, no watermarks. ${cleanPrompt}`;

      if (provider === 'nvidia') {
        // NVIDIA NIM flux.1-schnell rejects width/height with HTTP 422; send only prompt, seed, steps.
        const upstream = await fetch(NVIDIA_FLUX_ENDPOINT, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            prompt: finalPrompt,
            seed: 0,
            steps: resolvedSteps,
          }),
        });

        if (!upstream.ok) {
          const status = upstream.status;
          const retryable = status === 429 || status === 503 || status === 502 || status === 504;
          const errLabel =
            status === 401 || status === 403
              ? 'NVIDIA NIM authentication failed. Verify your NVIDIA NIM API Key in Settings.'
              : status === 429
                ? 'NVIDIA NIM rate limit reached (HTTP 429).'
                : `NVIDIA NIM image request failed (HTTP ${status}).`;
          res.status(status).json({ error: errLabel, retryable });
          return;
        }

        const contentType = upstream.headers.get('content-type') || '';
        if (contentType.toLowerCase().startsWith('image/')) {
          const buf = Buffer.from(await upstream.arrayBuffer());
          const mimeType = detectImageMimeFromBuffer(buf, contentType);
          res.json({
            imageBase64: buf.toString('base64'),
            mimeType,
            provider: 'nvidia-flux',
            model: 'black-forest-labs/flux.1-schnell',
          });
          return;
        }

        const data = (await upstream.json().catch(() => ({}))) as {
          image?: string;
          artifacts?: Array<{ base64?: string }>;
          data?: Array<{ b64_json?: string }>;
        };

        const rawBase64 =
          data.image || data.artifacts?.[0]?.base64 || data.data?.[0]?.b64_json;

        if (!rawBase64 || typeof rawBase64 !== 'string') {
          res.status(502).json({
            error: 'NVIDIA NIM returned an empty image payload.',
            retryable: true,
          });
          return;
        }

        const { base64, detectedMime } = stripDataUrlPrefix(rawBase64);
        const decodedBuf = Buffer.from(base64, 'base64');
        const mimeType = detectImageMimeFromBuffer(decodedBuf, detectedMime || 'image/jpeg');

        res.json({
          imageBase64: base64,
          mimeType,
          provider: 'nvidia-flux',
          model: 'black-forest-labs/flux.1-schnell',
        });
        return;
      }

      if (provider === 'huggingface') {
        // Hugging Face Router -> stabilityai/stable-diffusion-xl-base-1.0 (1024x576)
        const hfWidth = Math.min(1344, Math.max(512, Math.round(Number(width) || 1024)));
        const hfHeight = Math.min(1024, Math.max(512, Math.round(Number(height) || 576)));

        const upstream = await fetch(HF_SDXL_ENDPOINT, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            Accept: 'image/jpeg',
          },
          body: JSON.stringify({
            inputs: finalPrompt,
            parameters: {
              width: hfWidth,
              height: hfHeight,
            },
          }),
        });

        if (!upstream.ok) {
          const status = upstream.status;
          const retryable = status === 429 || status === 503 || status === 502 || status === 504;
          const errLabel =
            status === 401 || status === 403
              ? 'Hugging Face authentication failed. Verify your Hugging Face Token in Settings.'
              : status === 429
                ? 'Hugging Face Inference rate limit reached (HTTP 429).'
                : status === 503
                  ? 'Hugging Face SDXL model is warming up (HTTP 503).'
                  : `Hugging Face image request failed (HTTP ${status}).`;
          res.status(status).json({ error: errLabel, retryable });
          return;
        }

        const contentType = upstream.headers.get('content-type') || '';
        if (contentType.toLowerCase().includes('application/json')) {
          const data = (await upstream.json().catch(() => ({}))) as {
            image?: string;
            error?: string;
          };
          if (data.image && typeof data.image === 'string') {
            const { base64, detectedMime } = stripDataUrlPrefix(data.image);
            const decodedBuf = Buffer.from(base64, 'base64');
            const mimeType = detectImageMimeFromBuffer(decodedBuf, detectedMime || 'image/jpeg');
            res.json({
              imageBase64: base64,
              mimeType,
              provider: 'hf-flux',
              model: 'stabilityai/stable-diffusion-xl-base-1.0',
            });
            return;
          }
          res.status(502).json({
            error: data.error
              ? `Hugging Face Inference error: ${String(data.error).slice(0, 180)}`
              : 'Hugging Face Inference returned JSON without image bytes.',
            retryable: true,
          });
          return;
        }

        const buf = Buffer.from(await upstream.arrayBuffer());
        if (buf.length < 128) {
          res.status(502).json({
            error: 'Hugging Face Inference returned an empty image payload.',
            retryable: true,
          });
          return;
        }

        const mimeType = detectImageMimeFromBuffer(buf, contentType);
        res.json({
          imageBase64: buf.toString('base64'),
          mimeType,
          provider: 'hf-flux',
          model: 'stabilityai/stable-diffusion-xl-base-1.0',
        });
        return;
      }

      // Cloudflare Workers AI (@cf/black-forest-labs/flux-1-schnell)
      const resolvedAccountId =
        (typeof accountId === 'string' ? accountId.trim() : '') ||
        (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();

      if (!resolvedAccountId) {
        res.status(400).json({
          error: 'Cloudflare Account ID is not configured.',
          unconfigured: true,
          retryable: false,
        });
        return;
      }

      if (!CF_ACCOUNT_ID_PATTERN.test(resolvedAccountId)) {
        res.status(400).json({
          error: 'Invalid Cloudflare Account ID format.',
          retryable: false,
        });
        return;
      }

      const cfEndpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
        resolvedAccountId
      )}/ai/run/@cf/black-forest-labs/flux-1-schnell`;

      const upstream = await fetch(cfEndpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          prompt: finalPrompt,
          num_steps: resolvedSteps,
        }),
      });

      if (!upstream.ok) {
        const status = upstream.status;
        const retryable = status === 429 || status === 503 || status === 502 || status === 504;
        const errLabel =
          status === 401 || status === 403
            ? 'Cloudflare Workers AI authentication failed. Verify your Account ID and API Token in Settings.'
            : status === 429
              ? 'Cloudflare Workers AI rate limit reached (HTTP 429).'
              : `Cloudflare Workers AI image request failed (HTTP ${status}).`;
        res.status(status).json({ error: errLabel, retryable });
        return;
      }

      const contentType = upstream.headers.get('content-type') || '';
      if (contentType.toLowerCase().startsWith('image/')) {
        const buf = Buffer.from(await upstream.arrayBuffer());
        const mimeType = detectImageMimeFromBuffer(buf, contentType);
        res.json({
          imageBase64: buf.toString('base64'),
          mimeType,
          provider: 'cf-flux',
          model: '@cf/black-forest-labs/flux-1-schnell',
        });
        return;
      }

      const data = (await upstream.json().catch(() => ({}))) as {
        success?: boolean;
        result?: { image?: string };
        image?: string;
        errors?: Array<{ message?: string }>;
      };

      const rawBase64 = data.result?.image || data.image;
      if (!rawBase64 || typeof rawBase64 !== 'string') {
        const errDetail = data.errors?.[0]?.message;
        res.status(502).json({
          error: errDetail
            ? `Cloudflare Workers AI error: ${String(errDetail).slice(0, 180)}`
            : 'Cloudflare Workers AI returned an empty image payload.',
          retryable: true,
        });
        return;
      }

      const { base64, detectedMime } = stripDataUrlPrefix(rawBase64);
      const decodedBuf = Buffer.from(base64, 'base64');
      const mimeType = detectImageMimeFromBuffer(decodedBuf, detectedMime || 'image/png');

      res.json({
        imageBase64: base64,
        mimeType,
        provider: 'cf-flux',
        model: '@cf/black-forest-labs/flux-1-schnell',
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Fallback image generation request failed.';
      res.status(502).json({
        error: `Fallback image proxy error: ${message.slice(0, 180)}`,
        retryable: true,
      });
    }
  });

  app.post('/api/media/animate-scene', async (req, res) => {
    try {
      const { imageBase64, mimeType, motionPrompt, durationSec, resolution } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        motionPrompt?: string;
        durationSec?: number;
        resolution?: '360p' | '720p' | '1080p';
      };

      if (!imageBase64 || typeof imageBase64 !== 'string' || !imageBase64.trim()) {
        res.status(400).json({
          error: 'A generated scene illustration image is required before animating the clip.',
          retryable: false,
        });
        return;
      }

      const { base64, detectedMime } = stripDataUrlPrefix(imageBase64);
      const resolvedMime = mimeType || detectedMime || 'image/png';
      const resolvedDuration = Math.min(10, Math.max(3, Math.round(durationSec || 5)));
      const validResolutions = ['360p', '720p', '1080p'] as const;
      const resolvedResolution = validResolutions.includes(
        resolution as (typeof validResolutions)[number]
      )
        ? (resolution as (typeof validResolutions)[number])
        : '720p';
      const cleanMotion = (motionPrompt || '').trim() ||
        'Subtle 2D painterly cartoon animation: gentle atmospheric wind, soft golden lantern flicker, and a smooth slow cinematic push-in camera movement.';

      const animationPrompt = `Animate this exact 2D painterly cartoon illustration seamlessly in widescreen 16:9 while preserving its art style, colors, lighting, and characters. Keep motion graceful, reverent, and subtle with zero text or watermarks. Motion direction: ${cleanMotion}`;

      const ai = createGeminiClient('v1beta');
      // Disable hidden SDK multi-retries so quota/rate errors fail fast instead of hanging 2+ minutes
      const rawInteraction = await ai.interactions.create(
        {
          model: VIDEO_ANIMATION_MODEL,
          input: [
            {
              type: 'image',
              mime_type: resolvedMime,
              data: base64,
            },
            {
              type: 'text',
              text: animationPrompt,
            },
          ],
          background: true,
          store: true,
          stream: false,
          response_format: {
            type: 'video',
            aspect_ratio: '16:9',
            duration: `${resolvedDuration}s`,
            resolution: resolvedResolution,
          },
        } as Parameters<typeof ai.interactions.create>[0],
        { maxRetries: 0, timeout: 120000 }
      );

      const interaction = rawInteraction as {
        id?: string;
        status?: string;
        output_video?: { data?: string; uri?: string; mime_type?: string } | null;
      };

      const immediateVideo = extractVideoFromInteraction(interaction);
      if (immediateVideo?.data) {
        res.json({
          interactionId: interaction.id,
          status: 'completed',
          videoBase64: immediateVideo.data,
          mimeType: immediateVideo.mimeType || 'video/mp4',
          model: VIDEO_ANIMATION_MODEL,
        });
        return;
      }

      res.json({
        interactionId: interaction.id,
        status: interaction.status || 'in_progress',
        model: VIDEO_ANIMATION_MODEL,
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      console.error('[animate-scene] error:', mapped.status, mapped.message);
      res.status(mapped.status).json({ error: mapped.message, retryable: mapped.retryable });
    }
  });

  app.get('/api/media/video-status/:interactionId', async (req, res) => {
    try {
      const { interactionId } = req.params;
      if (!interactionId || !interactionId.trim()) {
        res.status(400).json({ error: 'Interaction ID is required.', retryable: false });
        return;
      }

      const ai = createGeminiClient('v1beta');
      const interaction = await ai.interactions.get(interactionId.trim(), undefined, {
        maxRetries: 1,
        timeout: 30000,
      });

      const status = interaction.status || 'in_progress';

      if (status === 'failed' || status === 'cancelled' || status === 'incomplete') {
        const errDetail =
          (interaction as { error?: { message?: string } }).error?.message ||
          (interaction as { output_text?: string | null }).output_text ||
          `Video animation ${status}.`;
        res.json({
          interactionId: interaction.id,
          status: 'failed',
          error: errDetail,
        });
        return;
      }

      if (status === 'completed') {
        const videoPart = extractVideoFromInteraction(interaction);
        if (videoPart?.data) {
          res.json({
            interactionId: interaction.id,
            status: 'completed',
            videoBase64: videoPart.data,
            mimeType: videoPart.mimeType || 'video/mp4',
          });
          return;
        }
        if (videoPart?.uri) {
          const downloaded = await fetchVideoUriAsBase64(videoPart.uri);
          res.json({
            interactionId: interaction.id,
            status: 'completed',
            videoBase64: downloaded.base64,
            mimeType: downloaded.mimeType,
          });
          return;
        }
        const modelNote = (interaction as { output_text?: string | null }).output_text;
        res.json({
          interactionId: interaction.id,
          status: 'failed',
          error: modelNote
            ? `Video generation declined: ${modelNote}`
            : 'Video interaction completed without returning video bytes.',
        });
        return;
      }

      res.json({
        interactionId: interaction.id,
        status,
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      console.error('[video-status] error:', mapped.status, mapped.message);
      res.status(mapped.status).json({ error: mapped.message, retryable: mapped.retryable });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Hikayah Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();

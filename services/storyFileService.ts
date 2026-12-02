import { Type } from '@google/genai';
import { parseStoryFile } from '../src/types/storyFile.ts';
import type { StoryFileV1 } from '../src/types/storyFile.ts';
import {
  STORYBOARD_MODEL,
  createGeminiClient,
  withRetry,
} from './storyboardService.ts';

const STORY_FILE_INSTRUCTION = `You convert a pasted story, outline, or parable into Story File v1 JSON.
Required: title, and at least one chapter with one beat whose text is taken from the source.
Leave a field out when the source does not say it. Do not invent faces. Set source to "user" when the detail is written in the source, and "ai" only when you had to supply it.
Visual reverence: never depict Prophets, Angels, or major Companions. Ordinary people are silhouettes, hands, posture, and wardrobe.
importance is only low, normal, or hero. Mark the hook, a reveal, or the climax as hero, and leave the rest normal.`;

const storyFileResponseSchema = {
  type: Type.OBJECT,
  required: ['title', 'chapters'],
  properties: {
    title: { type: Type.STRING },
    logline: { type: Type.STRING },
    genrePreset: { type: Type.STRING },
    language: { type: Type.STRING },
    targetMinutes: { type: Type.NUMBER },
    audience: { type: Type.STRING },
    tone: { type: Type.STRING },
    characters: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          name: { type: Type.STRING },
          role: { type: Type.STRING },
          age: { type: Type.STRING },
          build: { type: Type.STRING },
          face: { type: Type.STRING },
          hair: { type: Type.STRING },
          skin: { type: Type.STRING },
          wardrobe: { type: Type.ARRAY, items: { type: Type.STRING } },
          posture: { type: Type.STRING },
          voiceNotes: { type: Type.STRING },
          mustNotChange: { type: Type.ARRAY, items: { type: Type.STRING } },
          source: { type: Type.STRING, enum: ['user', 'ai'] },
        },
      },
    },
    places: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          name: { type: Type.STRING },
          description: { type: Type.STRING },
          timeOfDay: { type: Type.STRING },
          weather: { type: Type.STRING },
          keyObjects: { type: Type.ARRAY, items: { type: Type.STRING } },
          source: { type: Type.STRING, enum: ['user', 'ai'] },
        },
      },
    },
    chapters: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ['beats'],
        properties: {
          id: { type: Type.STRING },
          title: { type: Type.STRING },
          summary: { type: Type.STRING },
          beats: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['text'],
              properties: {
                text: { type: Type.STRING },
                characters: { type: Type.ARRAY, items: { type: Type.STRING } },
                place: { type: Type.STRING },
                emotion: { type: Type.STRING },
                camera: { type: Type.STRING },
                motion: { type: Type.STRING },
                importance: { type: Type.STRING, enum: ['low', 'normal', 'hero'] },
                source: { type: Type.STRING, enum: ['user', 'ai'] },
              },
            },
          },
        },
      },
    },
    rules: {
      type: Type.OBJECT,
      properties: {
        mustInclude: { type: Type.ARRAY, items: { type: Type.STRING } },
        mustAvoid: { type: Type.ARRAY, items: { type: Type.STRING } },
        sensitiveSubjects: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
    },
  },
};

export class StoryFileValidationError extends Error {
  issues: string[];

  constructor(issues: string[]) {
    super(issues.join('\n'));
    this.name = 'StoryFileValidationError';
    this.issues = issues;
  }
}

function extractJson(raw: string): unknown {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  return JSON.parse(trimmed);
}

async function requestStoryFile(contents: string): Promise<unknown> {
  const ai = createGeminiClient('v1beta');
  const response = await withRetry(() =>
    ai.models.generateContent({
      model: STORYBOARD_MODEL,
      contents,
      config: {
        systemInstruction: STORY_FILE_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: storyFileResponseSchema,
      },
    })
  );
  const text = (response.text ?? '').trim();
  if (!text) {
    throw new Error('Gemini returned an empty story file.');
  }
  return extractJson(text);
}

/**
 * One structured call on gemini-3.8-flash, then a single retry if the JSON
 * fails the story-file schema. The retry includes the field paths.
 */
export async function textToStoryFile(rawText: string): Promise<StoryFileV1> {
  const source = rawText.trim();
  let lastIssues: string[] = [];

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const contents =
      attempt === 1
        ? `Convert this story into Story File v1.\n\n${source}`
        : `The previous JSON failed validation. Fix only these fields and return the full story file again.\n${lastIssues.join('\n')}\n\nSource story:\n${source}`;
    const raw = await requestStoryFile(contents);
    const parsed = parseStoryFile(raw);
    if (parsed.ok) return parsed.file;
    lastIssues = parsed.issues;
  }

  throw new StoryFileValidationError(lastIssues);
}

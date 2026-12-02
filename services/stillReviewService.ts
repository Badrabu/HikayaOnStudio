import { shotCardSchema, stillReviewSchema, type ShotCard, type StillReview } from '../src/types/shotCard.ts';
import { STORYBOARD_MODEL, createGeminiClient, withRetry } from './storyboardService.ts';

function reviewText(response: { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }): string {
  return (response.candidates?.[0]?.content?.parts || [])
    .map((part) => part.text || '')
    .join('')
    .trim();
}

export async function reviewStill(
  image: { data: string; mimeType: string },
  card: ShotCard
): Promise<StillReview> {
  const parsedCard = shotCardSchema.parse(card);
  const ai = createGeminiClient();
  const instruction = `You check one illustration against a shot card for a parable video.
Pass only when the named wardrobe and setting are visible and none of the forbidden items are obvious.
Do not invent a pass. Return JSON with pass (boolean) and reasons (short strings).
Shot card: ${JSON.stringify(parsedCard)}`;

  let lastError = 'The still check did not return a usable pass or fail.';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await withRetry(() =>
      ai.models.generateContent({
        model: STORYBOARD_MODEL,
        contents: {
          parts: [
            { inlineData: { data: image.data, mimeType: image.mimeType } },
            {
              text:
                attempt === 0
                  ? instruction
                  : `${instruction}\nThe previous reply was not valid JSON. Reply with {"pass": true or false, "reasons": ["..."]} only.`,
            },
          ],
        },
        config: { responseMimeType: 'application/json' },
      })
    );
    try {
      const reviewed = stillReviewSchema.safeParse(JSON.parse(reviewText(response)));
      if (reviewed.success) return reviewed.data;
      lastError = reviewed.error.issues.map((issue) => issue.message).join(' ');
    } catch {
      lastError = 'The still check did not return JSON.';
    }
  }
  throw new Error(lastError);
}

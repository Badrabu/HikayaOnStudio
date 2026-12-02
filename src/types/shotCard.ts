import { z } from 'zod';

export const SHOT_SIZES = ['wide', 'medium', 'close_up', 'extreme_close_up', 'insert'] as const;

export const shotCardSchema = z.object({
  sceneNumber: z.number().int().positive(),
  subject: z.string().min(1),
  characterIds: z.array(z.string()),
  action: z.string().min(1),
  emotion: z.string().min(1),
  shotSize: z.enum(SHOT_SIZES),
  angle: z.string().min(1),
  lensMm: z.number().int().positive(),
  depthOfField: z.string().min(1),
  composition: z.string().min(1),
  lighting: z.string().min(1),
  colorPalette: z.string().min(1),
  timeOfDay: z.string().min(1),
  weather: z.string().min(1),
  environment: z.string().min(1),
  props: z.array(z.string()),
  wardrobe: z.array(z.string()),
  continuity: z.string().min(1),
  negative: z.array(z.string()),
  cameraMove: z.string().min(1),
  durationSec: z.number().int().min(3).max(6),
  hero: z.boolean(),
});

export type ShotCard = z.infer<typeof shotCardSchema>;

export const stillReviewSchema = z.object({
  pass: z.boolean(),
  reasons: z.array(z.string().min(1)).max(8),
});

export type StillReview = z.infer<typeof stillReviewSchema>;

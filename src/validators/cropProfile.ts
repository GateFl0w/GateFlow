import { z } from 'zod';

// Validate shelf life in hours across green, turning, and red ripeness stages.
export const shelfLifeByRipenessSchema = z.object({
  green: z.number().positive(),
  turning: z.number().positive(),
  red: z.number().positive(),
});

// Validate a [risk, lossFraction] tuple in [0, 1].
export const lossTablePointSchema = z.tuple([
  z.number().min(0).max(1),
  z.number().min(0).max(1),
]);

// Validate monotonic [risk, lossFraction] lookup points.
export const lossTableSchema = z
  .array(lossTablePointSchema)
  .min(2)
  .refine(
    (points) => {
      for (let i = 1; i < points.length; i++) {
        if (points[i][0] < points[i - 1][0]) return false;
      }
      return true;
    },
    { message: 'lossTable risk thresholds must be sorted in ascending order' }
  );

// Validate a complete crop profile JSON payload for seeding and reading.
export const cropProfileJsonSchema = z
  .object({
    name: z.string().min(1),
    displayName: z.string().min(1),
    shelfLifeByRipeness: shelfLifeByRipenessSchema,
    heatSensitivity: z.number().positive(),
    lossTable: lossTableSchema,
    tempMin: z.number(),
    tempMax: z.number(),
    humidityMin: z.number().min(0).max(100),
    humidityMax: z.number().min(0).max(100),
    ethyleneClass: z.enum(['EMITTER', 'SENSITIVE', 'NEUTRAL']),
    pricePerTonDzd: z.number().nonnegative(),
    isAssumed: z.boolean().default(true),
  })
  .refine((data) => data.tempMin <= data.tempMax, {
    message: 'tempMin must be <= tempMax',
  })
  .refine((data) => data.humidityMin <= data.humidityMax, {
    message: 'humidityMin must be <= humidityMax',
  });

export type ValidatedCropProfileJson = z.infer<typeof cropProfileJsonSchema>;

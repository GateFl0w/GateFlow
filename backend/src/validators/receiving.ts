import { z } from 'zod';

const adHocQueueItemSchema = z.object({
  id: z.string().min(1).optional(),
  batchCode: z.string().min(1).optional(),
  crop: z.string().min(1),
  tonnage: z.number().positive(),
  ripeness: z.enum(['GREEN', 'TURNING', 'RED']).default('TURNING'),
  remainingShelfLifeHours: z.number().positive().optional(),
  targetStorageDays: z.number().int().positive().default(2),
  isDispatched: z.boolean().default(true),
  queuePosition: z.number().int().positive().optional(),
});

const factoryOverrideSchema = z.object({
  siteId: z.string().min(1).optional(),
  nominalTonsPerHour: z.number().nonnegative(),
  fractionOfHourDown: z.number().min(0).max(1).default(0),
});

// Validate optional overrides on POST /api/receiving/plan.
export const receivingPlanRequestSchema = z
  .object({
    siteId: z.string().min(1).optional(),
    queue: z.array(adHocQueueItemSchema).optional(),
    factory: factoryOverrideSchema.optional(),
  })
  .default({});

export type ReceivingPlanRequestInput = z.infer<typeof receivingPlanRequestSchema>;

import { z } from 'zod';

// Validate POST /api/allocate request body.
export const allocateRequestSchema = z.object({
  crop: z.string().min(1),
  tons: z.number().positive(),
  originWilaya: z.string().min(1),
  plannedDays: z.number().int().positive().max(365),
  ripeness: z.enum(['GREEN', 'TURNING', 'RED']).default('TURNING'),
});

export type AllocateRequestInput = z.infer<typeof allocateRequestSchema>;

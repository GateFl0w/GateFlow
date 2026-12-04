import { z } from 'zod';

// Validate POST /api/decisions/approve payload.
export const approveDecisionSchema = z.object({
  loadId: z.string().min(1),
  option: z.enum(['PROCESS', 'COLD_ROOM', 'DELAY', 'DIVERT']),
  roomId: z.string().min(1).optional(),
  approvedBy: z.string().min(1),
  role: z
    .enum(['RECEIVING_MANAGER', 'GATE_OPERATOR', 'STORAGE_MANAGER', 'OPS_DIRECTOR'])
    .default('RECEIVING_MANAGER'),
  overrideReason: z.string().optional(),
  actuals: z
    .object({
      actualWaitHours: z.number().nonnegative().optional(),
      actualSpoilageLossDzd: z.number().nonnegative().optional(),
      notes: z.string().optional(),
    })
    .optional(),
});

export type ApproveDecisionInput = z.infer<typeof approveDecisionSchema>;

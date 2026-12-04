import { Request, Response } from 'express';
import { prisma } from '../db';
import { runReceivingPlan } from '../services/receivingService';
import { receivingPlanRequestSchema } from '../validators/receiving';

// Handle POST /api/receiving/plan with optional queue and factory overrides.
export async function postReceivingPlan(req: Request, res: Response): Promise<void> {
  const input = receivingPlanRequestSchema.parse(req.body ?? {});
  const plan = await runReceivingPlan(prisma, input);
  res.json(plan);
}

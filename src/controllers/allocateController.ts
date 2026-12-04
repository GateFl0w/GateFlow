import { Request, Response } from 'express';
import { prisma } from '../db';
import { runAllocationForRequest } from '../services/allocateService';
import { allocateRequestSchema } from '../validators/allocate';

// Handle POST /api/allocate by validating input and calling the allocation service.
export async function postAllocate(req: Request, res: Response): Promise<void> {
  const input = allocateRequestSchema.parse(req.body);
  const result = await runAllocationForRequest(prisma, input);
  res.json(result);
}

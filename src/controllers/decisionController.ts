import { Request, Response } from 'express';
import { prisma } from '../db';
import {
  approveDecision,
  getDecisionsWithMetrics,
  getPassportPdfBuffer,
} from '../services/decisionService';
import { approveDecisionSchema } from '../validators/decisions';

// Handle POST /api/decisions/approve.
export async function postApproveDecision(req: Request, res: Response): Promise<void> {
  const input = approveDecisionSchema.parse(req.body);
  const result = await approveDecision(prisma, input);
  res.status(201).json(result);
}

// Handle GET /api/decisions.
export async function getDecisions(_req: Request, res: Response): Promise<void> {
  const result = await getDecisionsWithMetrics(prisma);
  res.json(result);
}

// Handle GET /api/passport/:id.pdf.
export async function getPassportPdf(req: Request, res: Response): Promise<void> {
  const paramId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const rawId = paramId.replace(/\.pdf$/i, '');
  const { filename, buffer } = await getPassportPdfBuffer(prisma, rawId);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
  res.send(buffer);
}

import { Router } from 'express';
import {
  getDecisions,
  getPassportPdf,
  postApproveDecision,
} from '../controllers/decisionController';
import { asyncHandler } from '../utils/asyncHandler';

export const decisionsRouter = Router();

decisionsRouter.post('/decisions/approve', asyncHandler(postApproveDecision));
decisionsRouter.get('/decisions', asyncHandler(getDecisions));
decisionsRouter.get('/passport/:id.pdf', asyncHandler(getPassportPdf));

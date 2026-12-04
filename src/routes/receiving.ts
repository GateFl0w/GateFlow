import { Router } from 'express';
import { postReceivingPlan } from '../controllers/receivingController';
import { asyncHandler } from '../utils/asyncHandler';

export const receivingRouter = Router();

receivingRouter.post('/receiving/plan', asyncHandler(postReceivingPlan));

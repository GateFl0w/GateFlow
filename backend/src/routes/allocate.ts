import { Router } from 'express';
import { postAllocate } from '../controllers/allocateController';
import { asyncHandler } from '../utils/asyncHandler';

export const allocateRouter = Router();

allocateRouter.post('/allocate', asyncHandler(postAllocate));

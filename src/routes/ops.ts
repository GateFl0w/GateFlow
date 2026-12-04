import { Router } from 'express';
import {
  getBenchmark,
  getForecast,
  getLoads,
  getProfiles,
  getRegions,
  getRooms,
  patchRoom,
  postExtract,
  postLoad,
  postRoom,
} from '../controllers/opsController';
import { asyncHandler } from '../utils/asyncHandler';

export const opsRouter = Router();

opsRouter.get('/profiles', asyncHandler(getProfiles));
opsRouter.get('/regions', asyncHandler(getRegions));
opsRouter.get('/rooms', asyncHandler(getRooms));
opsRouter.post('/rooms', asyncHandler(postRoom));
opsRouter.patch('/rooms/:id', asyncHandler(patchRoom));
opsRouter.get('/loads', asyncHandler(getLoads));
opsRouter.post('/loads', asyncHandler(postLoad));
opsRouter.get('/forecast', asyncHandler(getForecast));
opsRouter.get('/benchmark', asyncHandler(getBenchmark));
opsRouter.post('/extract', asyncHandler(postExtract));

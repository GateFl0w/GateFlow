import { Router } from 'express';
import {
  getAssumptions,
  getBenchmark,
  getForecast,
  getLoads,
  getPassports,
  getProfiles,
  getRegions,
  getRooms,
  getSites,
  patchAssumptions,
  patchProfile,
  patchRoom,
  patchSite,
  deleteRoom,
  postApplyConsolidation,
  postExtract,
  postForecastAction,
  postGateEvent,
  postLoad,
  postRoom,
} from '../controllers/opsController';
import { asyncHandler } from '../utils/asyncHandler';

export const opsRouter = Router();

opsRouter.get('/profiles', asyncHandler(getProfiles));
opsRouter.patch('/profiles/:id', asyncHandler(patchProfile));
opsRouter.get('/assumptions', asyncHandler(getAssumptions));
opsRouter.patch('/assumptions', asyncHandler(patchAssumptions));
opsRouter.get('/sites', asyncHandler(getSites));
opsRouter.patch('/sites/:id', asyncHandler(patchSite));
opsRouter.get('/regions', asyncHandler(getRegions));
opsRouter.get('/rooms', asyncHandler(getRooms));
opsRouter.post('/rooms', asyncHandler(postRoom));
opsRouter.patch('/rooms/:id', asyncHandler(patchRoom));
opsRouter.delete('/rooms/:id', asyncHandler(deleteRoom));
opsRouter.get('/loads', asyncHandler(getLoads));
opsRouter.post('/loads', asyncHandler(postLoad));
opsRouter.post('/loads/:id/gate', asyncHandler(postGateEvent));
opsRouter.get('/passports', asyncHandler(getPassports));
opsRouter.get('/forecast', asyncHandler(getForecast));
opsRouter.post('/forecast/action', asyncHandler(postForecastAction));
opsRouter.post('/consolidations/apply', asyncHandler(postApplyConsolidation));
opsRouter.get('/benchmark', asyncHandler(getBenchmark));
opsRouter.post('/extract', asyncHandler(postExtract));

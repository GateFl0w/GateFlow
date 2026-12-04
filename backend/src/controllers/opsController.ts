import { Request, Response } from 'express';
import { prisma } from '../db';
import {
  applyConsolidationMove,
  createLoad,
  createRoom,
  deleteRoom as deleteRoomService,
  extractDraftFromText,
  getBenchmarkReport,
  getForecastReport,
  listAssumptions,
  listLoads,
  listPassports,
  listProfiles,
  listRegions,
  listRooms,
  listSites,
  recordForecastAction,
  recordGateEvent,
  updateAssumptions,
  updateCropProfile,
  updateRoom,
  updateSite,
} from '../services/opsService';
import {
  applyConsolidationSchema,
  benchmarkQuerySchema,
  createLoadSchema,
  createRoomSchema,
  extractRequestSchema,
  forecastActionSchema,
  gateEventSchema,
  updateAssumptionsSchema,
  updateProfileSchema,
  updateRoomSchema,
  updateSiteSchema,
} from '../validators/crud';

// Handle GET /api/profiles.
export async function getProfiles(_req: Request, res: Response): Promise<void> {
  res.json(await listProfiles(prisma));
}

// Handle GET /api/regions.
export async function getRegions(_req: Request, res: Response): Promise<void> {
  res.json(await listRegions(prisma));
}

// Handle GET /api/rooms.
export async function getRooms(_req: Request, res: Response): Promise<void> {
  res.json(await listRooms(prisma));
}

// Handle POST /api/rooms.
export async function postRoom(req: Request, res: Response): Promise<void> {
  const input = createRoomSchema.parse(req.body);
  res.status(201).json(await createRoom(prisma, input));
}

// Handle PATCH /api/rooms/:id.
export async function patchRoom(req: Request, res: Response): Promise<void> {
  const roomId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const input = updateRoomSchema.parse(req.body);
  res.json(await updateRoom(prisma, roomId, input));
}

// Handle DELETE /api/rooms/:id.
export async function deleteRoom(req: Request, res: Response): Promise<void> {
  const roomId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  res.json(await deleteRoomService(prisma, roomId));
}

// Handle GET /api/loads.
export async function getLoads(_req: Request, res: Response): Promise<void> {
  res.json(await listLoads(prisma));
}

// Handle POST /api/loads.
export async function postLoad(req: Request, res: Response): Promise<void> {
  const input = createLoadSchema.parse(req.body);
  res.status(201).json(await createLoad(prisma, input));
}

// Handle GET /api/forecast.
export async function getForecast(_req: Request, res: Response): Promise<void> {
  res.json(await getForecastReport(prisma));
}

// Handle GET /api/benchmark?seeds=50.
export async function getBenchmark(req: Request, res: Response): Promise<void> {
  const query = benchmarkQuerySchema.parse(req.query);
  res.json(await getBenchmarkReport(prisma, query.seeds, query.seed));
}

// Handle POST /api/extract.
export async function postExtract(req: Request, res: Response): Promise<void> {
  const input = extractRequestSchema.parse(req.body);
  res.json(await extractDraftFromText(prisma, input.text));
}

// Handle GET /api/sites.
export async function getSites(_req: Request, res: Response): Promise<void> {
  res.json(await listSites(prisma));
}

// Handle PATCH /api/sites/:id.
export async function patchSite(req: Request, res: Response): Promise<void> {
  const siteId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const input = updateSiteSchema.parse(req.body);
  res.json(await updateSite(prisma, siteId, input));
}

// Handle PATCH /api/profiles/:id.
export async function patchProfile(req: Request, res: Response): Promise<void> {
  const profileId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const input = updateProfileSchema.parse(req.body);
  res.json(await updateCropProfile(prisma, profileId, input));
}

// Handle GET /api/assumptions.
export async function getAssumptions(_req: Request, res: Response): Promise<void> {
  res.json(await listAssumptions(prisma));
}

// Handle PATCH /api/assumptions.
export async function patchAssumptions(req: Request, res: Response): Promise<void> {
  const input = updateAssumptionsSchema.parse(req.body);
  res.json(await updateAssumptions(prisma, input));
}

// Handle GET /api/passports.
export async function getPassports(_req: Request, res: Response): Promise<void> {
  res.json(await listPassports(prisma));
}

// Handle POST /api/loads/:id/gate.
export async function postGateEvent(req: Request, res: Response): Promise<void> {
  const loadId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const input = gateEventSchema.parse(req.body);
  res.json(await recordGateEvent(prisma, loadId, input));
}

// Handle POST /api/forecast/action.
export async function postForecastAction(req: Request, res: Response): Promise<void> {
  const input = forecastActionSchema.parse(req.body);
  res.status(201).json(await recordForecastAction(prisma, input));
}

// Handle POST /api/consolidations/apply.
export async function postApplyConsolidation(req: Request, res: Response): Promise<void> {
  const input = applyConsolidationSchema.parse(req.body);
  res.json(await applyConsolidationMove(prisma, input));
}

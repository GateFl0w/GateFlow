import { Request, Response } from 'express';
import { prisma } from '../db';
import {
  createLoad,
  createRoom,
  extractDraftFromText,
  getBenchmarkReport,
  getForecastReport,
  listLoads,
  listProfiles,
  listRegions,
  listRooms,
  updateRoom,
} from '../services/opsService';
import {
  benchmarkQuerySchema,
  createLoadSchema,
  createRoomSchema,
  extractRequestSchema,
  updateRoomSchema,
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

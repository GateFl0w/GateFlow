import { z } from 'zod';

// Validate POST /api/rooms payload.
export const createRoomSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  siteId: z.string().min(1),
  isRented: z.boolean().default(false),
  capacityTons: z.number().positive(),
  targetTempC: z.number(),
  targetHumidityPct: z.number().min(0).max(100),
  rentPerTonDayDzd: z.number().nonnegative().optional(),
  energyCostPerTonDayDzd: z.number().nonnegative().optional(),
});

// Validate PATCH /api/rooms/:id payload including optional manual temperature log.
export const updateRoomSchema = z.object({
  name: z.string().min(1).optional(),
  capacityTons: z.number().positive().optional(),
  targetTempC: z.number().optional(),
  targetHumidityPct: z.number().min(0).max(100).optional(),
  rentPerTonDayDzd: z.number().nonnegative().optional(),
  energyCostPerTonDayDzd: z.number().nonnegative().optional(),
  status: z.enum(['AVAILABLE', 'FULL', 'MAINTENANCE', 'OFFLINE']).optional(),
  logReading: z
    .object({
      tempC: z.number(),
      humidityPct: z.number().min(0).max(100),
      recordedByRole: z
        .enum(['RECEIVING_MANAGER', 'GATE_OPERATOR', 'STORAGE_MANAGER', 'OPS_DIRECTOR'])
        .default('STORAGE_MANAGER'),
      recordedByName: z.string().optional(),
      note: z.string().optional(),
    })
    .optional(),
});

// Validate POST /api/loads payload.
export const createLoadSchema = z.object({
  batchCode: z.string().min(1).optional(),
  originLabel: z.string().min(1),
  originRegionId: z.string().min(1),
  destinationSiteId: z.string().min(1),
  crop: z.string().min(1),
  tonnage: z.number().positive(),
  ripeness: z.enum(['GREEN', 'TURNING', 'RED']).default('TURNING'),
  remainingShelfLifeHours: z.number().positive().optional(),
  ambientTempC: z.number().optional(),
  targetStorageDays: z.number().int().positive().default(2),
  isDispatched: z.boolean().default(true),
  intakeSource: z.enum(['MANUAL', 'WHATSAPP_DRAFT', 'OCR_TICKET']).default('MANUAL'),
  rawIntakeText: z.string().optional(),
  intakeConfirmed: z.boolean().default(true),
});

// Validate GET /api/benchmark query parameters.
export const benchmarkQuerySchema = z.object({
  seeds: z.coerce.number().int().min(1).max(200).default(50),
  seed: z.coerce.number().int().default(20260601),
});

// Validate POST /api/extract payload.
export const extractRequestSchema = z.object({
  text: z.string().min(1),
});

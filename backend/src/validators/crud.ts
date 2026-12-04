import { z } from 'zod';

// Validate POST /api/rooms payload.
export const createRoomSchema = z.object({
  code: z.string().min(1),
  name: z.string().min(1),
  siteId: z.string().min(1).optional(),
  wilayaCode: z.number().int().positive().optional(),
  isRented: z.boolean().default(false),
  capacityTons: z.number().positive(),
  targetTempC: z.number(),
  targetHumidityPct: z.number().min(0).max(100),
  rentPerTonDayDzd: z.number().nonnegative().optional(),
  energyCostPerTonDayDzd: z.number().nonnegative().optional(),
}).refine((room) => Boolean(room.siteId) !== Boolean(room.wilayaCode), {
  message: 'Provide either siteId or wilayaCode',
});

// Validate PATCH /api/rooms/:id payload including optional manual temperature log.
export const updateRoomSchema = z.object({
  name: z.string().min(1).optional(),
  wilayaCode: z.number().int().positive().optional(),
  isRented: z.boolean().optional(),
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

// Validate POST /api/loads payload (supports either originRegionId or originWilaya name/code).
export const createLoadSchema = z
  .object({
    batchCode: z.string().min(1).optional(),
    originLabel: z.string().min(1).default('Manual intake'),
    originRegionId: z.string().min(1).optional(),
    originWilaya: z.string().min(1).optional(),
    destinationSiteId: z.string().min(1).optional(),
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
  })
  .refine((d) => Boolean(d.originRegionId || d.originWilaya), {
    message: 'Either originRegionId or originWilaya is required',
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

// Validate PATCH /api/sites/:id payload for factory capacity/breakdown and yard temperature.
export const updateSiteSchema = z.object({
  nominalTonsPerHour: z.number().positive().optional(),
  fractionOfHourDown: z.number().min(0).max(1).optional(),
  ambientTempC: z.number().min(-10).max(60).optional(),
  note: z.string().max(140).optional(),
});

// Validate PATCH /api/profiles/:id payload for editable crop profile settings.
export const updateProfileSchema = z.object({
  shelfLifeByRipeness: z
    .object({
      green: z.number().positive(),
      turning: z.number().positive(),
      red: z.number().positive(),
    })
    .optional(),
  heatSensitivity: z.number().positive().optional(),
  lossTable: z.array(z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)])).optional(),
  tempMin: z.number().optional(),
  tempMax: z.number().optional(),
  humidityMin: z.number().min(0).max(100).optional(),
  humidityMax: z.number().min(0).max(100).optional(),
  ethyleneClass: z.enum(['EMITTER', 'SENSITIVE', 'NEUTRAL']).optional(),
  pricePerTonDzd: z.number().nonnegative().optional(),
});

// Validate PATCH /api/assumptions payload.
export const updateAssumptionsSchema = z.object({
  updates: z.record(z.string(), z.number()),
});

// Validate POST /api/loads/:id/gate payload for gate operator progression.
export const gateEventSchema = z.object({
  step: z.enum(['arrived', 'weighed', 'unloading', 'finished']),
  actualTons: z.number().positive().optional(),
  rejectedTons: z.number().nonnegative().optional(),
});

// Validate POST /api/forecast/action payload for Radar pre-booking or plant routing.
export const forecastActionSchema = z.object({
  regionId: z.string().min(1),
  action: z.enum(['PRE_BOOK_ROOM', 'ROUTE_PROCESSING']),
  tons: z.number().positive(),
  targetName: z.string().min(1),
  week: z.string().optional(),
});

// Validate POST /api/consolidations/apply payload.
export const applyConsolidationSchema = z.object({
  fromRoomId: z.string().min(1),
  toRoomId: z.string().min(1),
  batchId: z.string().min(1),
});

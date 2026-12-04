import { z } from 'zod';
import {
  applyConsolidationSchema,
  createLoadSchema,
  createRoomSchema,
  forecastActionSchema,
  gateEventSchema,
  updateAssumptionsSchema,
  updateProfileSchema,
  updateRoomSchema,
  updateSiteSchema,
} from './crud';

export type CreateRoomInput = z.infer<typeof createRoomSchema>;
export type UpdateRoomInput = z.infer<typeof updateRoomSchema>;
export type CreateLoadInput = z.infer<typeof createLoadSchema>;
export type UpdateSiteInput = z.infer<typeof updateSiteSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type UpdateAssumptionsInput = z.infer<typeof updateAssumptionsSchema>;
export type GateEventInput = z.infer<typeof gateEventSchema>;
export type ForecastActionInput = z.infer<typeof forecastActionSchema>;
export type ApplyConsolidationInput = z.infer<typeof applyConsolidationSchema>;

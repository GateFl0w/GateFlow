import { z } from 'zod';
import { createLoadSchema, createRoomSchema, updateRoomSchema } from './crud';

export type CreateRoomInput = z.infer<typeof createRoomSchema>;
export type UpdateRoomInput = z.infer<typeof updateRoomSchema>;
export type CreateLoadInput = z.infer<typeof createLoadSchema>;

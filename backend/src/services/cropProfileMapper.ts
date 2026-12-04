import { CropProfile } from '@prisma/client';
import { CropProfileInput } from '../engine/types';
import { AppError } from '../utils/errors';
import { lossTableSchema, shelfLifeByRipenessSchema } from '../validators/cropProfile';

// Map a Prisma CropProfile row to an engine CropProfileInput while validating JSON fields with zod.
export function mapCropProfileToEngine(row: CropProfile): CropProfileInput {
  const shelfLifeParsed = shelfLifeByRipenessSchema.safeParse(row.shelfLifeByRipeness);
  if (!shelfLifeParsed.success) {
    throw new AppError(
      500,
      'INVALID_CROP_PROFILE',
      `Invalid shelfLifeByRipeness JSON on crop "${row.name}": ${shelfLifeParsed.error.message}`
    );
  }

  const lossTableParsed = lossTableSchema.safeParse(row.lossTable);
  if (!lossTableParsed.success) {
    throw new AppError(
      500,
      'INVALID_CROP_PROFILE',
      `Invalid lossTable JSON on crop "${row.name}": ${lossTableParsed.error.message}`
    );
  }

  return {
    id: row.id,
    name: row.name,
    displayName: row.displayName,
    shelfLifeByRipeness: shelfLifeParsed.data,
    heatSensitivity: row.heatSensitivity,
    lossTable: lossTableParsed.data,
    tempMin: row.tempMin,
    tempMax: row.tempMax,
    humidityMin: row.humidityMin,
    humidityMax: row.humidityMax,
    ethyleneClass: row.ethyleneClass,
    pricePerTonDzd: row.pricePerTonDzd,
    isAssumed: row.isAssumed,
  };
}

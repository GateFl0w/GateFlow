import { describe, expect, it } from 'vitest';
import {
  applyConsolidationSchema,
  createLoadSchema,
  forecastActionSchema,
  gateEventSchema,
  updateAssumptionsSchema,
  updateProfileSchema,
  updateSiteSchema,
} from '../src/validators/crud';

describe('Linking endpoint validators', () => {
  it('accepts originWilaya without originRegionId or destinationSiteId on createLoadSchema', () => {
    const parsed = createLoadSchema.safeParse({
      crop: 'tomato',
      tonnage: 24,
      originWilaya: 'Ain Defla',
      ripeness: 'RED',
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects createLoadSchema when neither originRegionId nor originWilaya is provided', () => {
    const parsed = createLoadSchema.safeParse({
      crop: 'tomato',
      tonnage: 24,
    });
    expect(parsed.success).toBe(false);
  });

  it('validates site, profile, assumptions, gate, forecast action, and consolidation payloads', () => {
    expect(updateSiteSchema.safeParse({ fractionOfHourDown: 0.4, ambientTempC: 36 }).success).toBe(
      true
    );
    expect(
      updateProfileSchema.safeParse({
        heatSensitivity: 1.1,
        ethyleneClass: 'EMITTER',
        pricePerTonDzd: 18000,
      }).success
    ).toBe(true);
    expect(
      updateAssumptionsSchema.safeParse({ updates: { divert_loss_fraction: 0.5 } }).success
    ).toBe(true);
    expect(
      gateEventSchema.safeParse({ step: 'weighed', actualTons: 25, rejectedTons: 1 }).success
    ).toBe(true);
    expect(
      forecastActionSchema.safeParse({
        regionId: 'Batna',
        action: 'PRE_BOOK_ROOM',
        tons: 50,
        targetName: 'Batna R1',
      }).success
    ).toBe(true);
    expect(
      applyConsolidationSchema.safeParse({
        fromRoomId: 'room-1',
        toRoomId: 'room-2',
        batchId: 'batch-1',
      }).success
    ).toBe(true);
  });
});

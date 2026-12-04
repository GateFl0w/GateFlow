import { describe, expect, it } from 'vitest';
import { generatePassportPdf, PASSPORT_LEGAL_NOTE } from '../src/engine/passport';

describe('passport PDF generator', () => {
  it('returns a non-empty PDF buffer containing the PDF header', async () => {
    const buffer = await generatePassportPdf({
      passportNumber: 'SF-PASS-2026-TEST01',
      decisionId: 'dec-123',
      cropName: 'tomato',
      tonnage: 18,
      originLabel: 'Coop Djendel (Synthetic)',
      entryTimestampIso: '2026-06-01T08:00:00.000Z',
      shelfLifeCeilingIso: '2026-06-03T08:00:00.000Z',
      plannedExitDateIso: '2026-06-02T08:00:00.000Z',
      chosenOption: 'COLD_ROOM',
      roomCode: 'CR-ADF-01',
      roomPosition: 'DOOR',
      decidedBy: 'Nadia M.',
    });

    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.length).toBeGreaterThan(500);
    expect(buffer.subarray(0, 4).toString('ascii')).toBe('%PDF');
    expect(PASSPORT_LEGAL_NOTE).toContain('Synthetic data.');
  });
});

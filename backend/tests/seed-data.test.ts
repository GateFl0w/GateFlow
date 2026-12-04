import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { cropProfileJsonSchema } from '../src/validators/cropProfile';

describe('Step 2 seed data validation', () => {
  it('validates data/crops.json contains 3 valid crop profiles (tomato, potato, apple)', () => {
    const file = path.resolve(process.cwd(), 'data', 'crops.json');
    const raw = fs.readFileSync(file, 'utf-8');
    const parsed = z.array(cropProfileJsonSchema).parse(JSON.parse(raw));

    expect(parsed).toHaveLength(3);
    expect(parsed.map((c) => c.name).sort()).toEqual(['apple', 'potato', 'tomato']);
    expect(parsed.every((c) => c.isAssumed)).toBe(true);
  });
});

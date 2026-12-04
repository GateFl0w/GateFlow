import type { CropProfile } from '../data/types';

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function interpolate(points: [number, number][], x: number): number {
  if (points.length === 0) return 0;
  const sorted = [...points].sort((a, b) => a[0] - b[0]);
  if (x <= sorted[0][0]) return sorted[0][1];
  const last = sorted[sorted.length - 1];
  if (x >= last[0]) return last[1];

  for (let i = 0; i < sorted.length - 1; i++) {
    const [x0, y0] = sorted[i];
    const [x1, y1] = sorted[i + 1];
    if (x >= x0 && x <= x1) {
      if (x1 === x0) return y0;
      const t = (x - x0) / (x1 - x0);
      return y0 + t * (y1 - y0);
    }
  }
  return last[1];
}

export function coldRoomHeatFactor(roomTempC: number, crop: CropProfile): number {
  if (roomTempC <= 12) return 0.3;
  const table: [number, number][] = [
    [12, 0.3],
    ...crop.heatFactor.filter(([t]) => t > 12),
  ];
  return interpolate(table, roomTempC);
}

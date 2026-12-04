import type { RadarBooking, Region } from '../data/types';

export interface RadarPoint {
  week: string;
  region: string;
  predictedTons: number;
  capacityTons: number;
  differenceTons: number;
  isDeficit: boolean;
  booked: boolean;
}

export interface ProcessingPlant {
  id: string;
  name: string;
  region: string;
  distanceKm: number;
  capacityTonsPerDay: number;
}

export const MOCK_PLANTS: ProcessingPlant[] = [
  { id: 'plant-1', name: 'Aures Agro Processing', region: 'Batna', distanceKm: 42, capacityTonsPerDay: 220 },
  { id: 'plant-2', name: 'Mitidja Cannery East', region: 'Ain Defla', distanceKm: 185, capacityTonsPerDay: 340 },
  { id: 'plant-3', name: 'West Coast Concentrates', region: 'Oran', distanceKm: 290, capacityTonsPerDay: 280 },
];

export interface ForecastEvalPoint {
  week: string;
  actual: number;
  ml: number;
  naive: number;
}

export const FORECAST_EVAL_SERIES: ForecastEvalPoint[] = [
  { week: 'W-11', actual: 780, ml: 810, naive: 690 },
  { week: 'W-10', actual: 820, ml: 795, naive: 740 },
  { week: 'W-9', actual: 860, ml: 890, naive: 790 },
  { week: 'W-8', actual: 910, ml: 870, naive: 810 },
  { week: 'W-7', actual: 950, ml: 980, naive: 860 },
  { week: 'W-6', actual: 920, ml: 940, naive: 1030 },
  { week: 'W-5', actual: 1010, ml: 970, naive: 890 },
  { week: 'W-4', actual: 1080, ml: 1120, naive: 940 },
  { week: 'W-3', actual: 1120, ml: 1085, naive: 1010 },
  { week: 'W-2', actual: 1060, ml: 1110, naive: 1210 },
  { week: 'W-1', actual: 1150, ml: 1115, naive: 1020 },
  { week: 'W0', actual: 1210, ml: 1180, naive: 1060 },
];

export const ML_MEAN_ERROR_PCT = 8.4;
export const NAIVE_MEAN_ERROR_PCT = 15.2;

const CROP_SHARE: Record<string, number> = {
  all: 1.0,
  tomato: 0.45,
  potato: 0.35,
  apple: 0.2,
};

export function buildRadarData(params: {
  regions: Region[];
  crop: string;
  regionFilter: string;
  horizonDays: 7 | 14 | 21;
  bookings: RadarBooking[];
}): {
  points: RadarPoint[];
  deficits: (RadarPoint & { recommendation: string; status: 'open' | 'booked' | 'routed' })[];
  weeks: string[];
} {
  const { regions, crop, regionFilter, horizonDays, bookings } = params;
  const maxWeeks = horizonDays === 7 ? 1 : horizonDays === 14 ? 2 : 3;
  const weeks = ['W+1', 'W+2', 'W+3'].slice(0, maxWeeks);
  const cropFactor = CROP_SHARE[crop] ?? 1.0;

  const filteredRegions =
    regionFilter === 'all' ? regions : regions.filter((r) => r.name === regionFilter);

  const points: RadarPoint[] = [];
  const deficits: (RadarPoint & { recommendation: string; status: 'open' | 'booked' | 'routed' })[] = [];

  for (const reg of filteredRegions) {
    for (const pred of reg.predicted) {
      if (!weeks.includes(pred.week)) continue;
      const matchingBookings = bookings.filter(
        (b) => b.region === reg.name && b.week === pred.week
      );
      const mitigatedTons = matchingBookings.reduce((sum, b) => sum + b.tons, 0);

      const scaledPred = Math.round(pred.tons * cropFactor);
      const scaledCap = Math.round(reg.capacityTons * cropFactor);
      const effectivePred = Math.max(0, scaledPred - mitigatedTons);
      const diff = effectivePred - scaledCap;
      const isDeficit = diff > 0;
      const booked = matchingBookings.length > 0;

      const point: RadarPoint = {
        week: pred.week,
        region: reg.name,
        predictedTons: effectivePred,
        capacityTons: scaledCap,
        differenceTons: diff,
        isDeficit,
        booked,
      };
      points.push(point);

      // Keep row visible in deficit table if originally deficit (so status becomes Booked/Routed)
      const rawDiff = scaledPred - scaledCap;
      if (rawDiff > 0) {
        const latestBooking = matchingBookings[matchingBookings.length - 1];
        const status: 'open' | 'booked' | 'routed' = latestBooking
          ? latestBooking.kind
          : 'open';
        deficits.push({
          ...point,
          predictedTons: scaledPred,
          differenceTons: rawDiff,
          recommendation:
            rawDiff <= 100
              ? `Pre-book ${rawDiff} t overflow storage in ${reg.name}`
              : `Pre-book or route ${rawDiff} t to nearest processing plant`,
          status,
        });
      }
    }
  }

  return { points, deficits, weeks };
}

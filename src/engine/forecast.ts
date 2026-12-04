import { linearRegression, linearRegressionLine } from 'simple-statistics';
import { createSeededRng, sampleNormal } from '../utils/rng';

export interface RegionForecastInput {
  regionId: string;
  regionCode: string;
  regionName: string;
  availableColdCapacityTons: number;
  primaryCropName: string;
}

export interface RegionForecastOutput {
  regionId: string;
  regionCode: string;
  regionName: string;
  primaryCropName: string;
  horizonDays: 21;
  syntheticPlantingDateIso: string;
  syntheticCurrentNdvi: number;
  syntheticWeatherTempAnomalyC: number;
  predictedTonsModel: number;
  predictedTonsBaseline: number;
  modelMae: number;
  baselineMae: number;
  modelBeatsBaseline: boolean;
  availableColdCapacityTons: number;
  deficitTons: number;
  hasDeficit: boolean;
  recommendation: 'PRE_BOOK_ROOM' | 'ROUTE_PROCESSING' | 'NONE';
  isSynthetic: true;
  assumption: true;
}

export interface ForecastReport {
  horizonDays: 21;
  regions: RegionForecastOutput[];
  isSynthetic: true;
  assumption: true;
}

// Generate synthetic 21-day regional harvest forecasts and compare regression vs naive baseline.
export function generateRegionalForecasts(
  regions: RegionForecastInput[],
  seed = 20260601
): ForecastReport {
  const outputs: RegionForecastOutput[] = regions.map((region, idx) => {
    const rng = createSeededRng(seed + idx * 1009);
    const baseScaleTons = Math.max(180, region.availableColdCapacityTons * (0.95 + rng() * 0.45));
    const totalWeeks = 24;
    const trainWeeks = 16;

    const series: Array<{
      week: number;
      ndviLag3: number;
      trueTons: number;
      lastSeasonTons: number;
    }> = [];

    for (let w = 0; w < totalWeeks; w++) {
      // Logistic S-curve NDVI peaking mid-season.
      const ndviLag3 = 0.22 + 0.62 / (1 + Math.exp(-(w - 8) / 2.4));
      const weatherTempAnomaly = sampleNormal(rng, 1.5, 1.1);
      const noise = sampleNormal(rng, 0, 12);
      const trueTons = Math.max(
        20,
        baseScaleTons * ndviLag3 + weatherTempAnomaly * 8 + noise
      );
      const lastSeasonTons = Math.max(
        20,
        baseScaleTons * ndviLag3 + sampleNormal(rng, 0, 32)
      );
      series.push({ week: w, ndviLag3, trueTons, lastSeasonTons });
    }

    const trainPairs: Array<[number, number]> = series
      .slice(0, trainWeeks)
      .map((pt) => [pt.ndviLag3, pt.trueTons]);
    const reg = linearRegression(trainPairs);
    const predict = linearRegressionLine(reg);

    // Evaluate MAE for both model and naive baseline on the held-out 8 weeks.
    const heldOut = series.slice(trainWeeks);
    const modelErrors = heldOut.map((pt) => Math.abs(predict(pt.ndviLag3) - pt.trueTons));
    const baselineErrors = heldOut.map((pt) => Math.abs(pt.lastSeasonTons - pt.trueTons));
    const modelMae = round2(modelErrors.reduce((a, b) => a + b, 0) / heldOut.length);
    const baselineMae = round2(baselineErrors.reduce((a, b) => a + b, 0) / heldOut.length);

    // Predict 3 weeks ahead using synthetic current NDVI.
    const currentNdvi = round2(0.58 + rng() * 0.24);
    const predictedTonsModel = round2(Math.max(0, predict(currentNdvi)));
    const predictedTonsBaseline = round2(heldOut[heldOut.length - 1].lastSeasonTons);
    const deficitTons = round2(
      Math.max(0, predictedTonsModel - region.availableColdCapacityTons)
    );
    const hasDeficit = deficitTons > 0;

    return {
      regionId: region.regionId,
      regionCode: region.regionCode,
      regionName: region.regionName,
      primaryCropName: region.primaryCropName,
      horizonDays: 21,
      syntheticPlantingDateIso: new Date(
        Date.UTC(2026, 2, 10 + idx * 7, 0, 0, 0)
      ).toISOString(),
      syntheticCurrentNdvi: currentNdvi,
      syntheticWeatherTempAnomalyC: round2(1.0 + rng() * 2.5),
      predictedTonsModel,
      predictedTonsBaseline,
      modelMae,
      baselineMae,
      modelBeatsBaseline: modelMae <= baselineMae,
      availableColdCapacityTons: round2(region.availableColdCapacityTons),
      deficitTons,
      hasDeficit,
      recommendation: !hasDeficit
        ? 'NONE'
        : deficitTons > 100
          ? 'ROUTE_PROCESSING'
          : 'PRE_BOOK_ROOM',
      isSynthetic: true,
      assumption: true,
    };
  });

  return {
    horizonDays: 21,
    regions: outputs,
    isSynthetic: true,
    assumption: true,
  };
}

// Round a number to two decimals.
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

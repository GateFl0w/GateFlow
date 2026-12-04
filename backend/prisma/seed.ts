import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  AllocationStatus,
  ApprovalStatus,
  BatchStatus,
  ConsolidationStatus,
  DecisionAction,
  DecisionLevel,
  IntakeSource,
  LineEventType,
  OperatorRole,
  PrismaClient,
  RipenessStage,
  RiskBand,
  RoomStatus,
  SiteType,
} from '@prisma/client';
import { REQUIRED_ASSUMPTION_KEYS } from '../src/services/assumptions';
import { cropProfileJsonSchema, ValidatedCropProfileJson } from '../src/validators/cropProfile';

const prisma = new PrismaClient();

// Load and zod-validate crop profiles from data/crops.json.
function loadValidatedCrops(): ValidatedCropProfileJson[] {
  const cropsFile = path.resolve(process.cwd(), 'data', 'crops.json');
  const raw = fs.readFileSync(cropsFile, 'utf-8');
  const parsedJson = JSON.parse(raw) as unknown;
  return z.array(cropProfileJsonSchema).min(1).parse(parsedJson);
}

// Seed all synthetic regions, sites, rooms, crops, batches, forecasts, and assumptions.
async function main(): Promise<void> {
  console.log('Seeding SiloFlow synthetic data (all DZD and NDVI values are assumptions)...');

  // Clear existing records in dependency order for idempotent re-seeding.
  await prisma.benchmarkBatchResult.deleteMany();
  await prisma.benchmarkRun.deleteMany();
  await prisma.radarAlert.deleteMany();
  await prisma.harvestForecast.deleteMany();
  await prisma.passport.deleteMany();
  await prisma.consolidationMove.deleteMany();
  await prisma.roomAllocation.deleteMany();
  await prisma.decisionOption.deleteMany();
  await prisma.decision.deleteMany();
  await prisma.lineEvent.deleteMany();
  await prisma.roomReading.deleteMany();
  await prisma.batch.deleteMany();
  await prisma.coldRoom.deleteMany();
  await prisma.transportRoute.deleteMany();
  await prisma.site.deleteMany();
  await prisma.region.deleteMany();
  await prisma.cropProfile.deleteMany();
  await prisma.assumptionConfig.deleteMany();

  // 1. Seed AssumptionConfig (all DZD rates and decision thresholds; never hard-coded in engine).
  await prisma.assumptionConfig.createMany({
    data: [
      {
        key: REQUIRED_ASSUMPTION_KEYS.DEFAULT_RENT,
        label: 'Default Rented Cold Room Rate',
        valueNumber: 950,
        unit: 'DZD / ton-day',
        isAssumed: true,
      },
      {
        key: REQUIRED_ASSUMPTION_KEYS.DEFAULT_ENERGY,
        label: 'Default Cold Room Energy Cost',
        valueNumber: 500,
        unit: 'DZD / ton-day',
        isAssumed: true,
      },
      {
        key: REQUIRED_ASSUMPTION_KEYS.DEFAULT_TRANSPORT,
        label: 'Default Fallback Transport Cost',
        valueNumber: 2500,
        unit: 'DZD / ton',
        isAssumed: true,
      },
      {
        key: REQUIRED_ASSUMPTION_KEYS.QUALITY_CUTOFF_RISK,
        label: 'Divert Quality Cutoff Risk Threshold',
        valueNumber: 0.85,
        unit: 'risk (0-1)',
        isAssumed: true,
      },
      {
        key: REQUIRED_ASSUMPTION_KEYS.LINE_STARVATION_COST,
        label: 'Line Starvation Penalty for Delaying Undispatched Load',
        valueNumber: 4500,
        unit: 'DZD / ton',
        isAssumed: true,
      },
      {
        key: REQUIRED_ASSUMPTION_KEYS.DIVERT_LOSS_FRACTION,
        label: 'Assumed Value Loss Fraction on Diverted Loads',
        valueNumber: 0.9,
        unit: 'fraction (0-1)',
        isAssumed: true,
      },
      {
        key: REQUIRED_ASSUMPTION_KEYS.UNPLACED_PENALTY,
        label: 'MILP Unplaced Tonnage Penalty',
        valueNumber: 500000,
        unit: 'DZD / ton',
        isAssumed: true,
      },
      {
        key: REQUIRED_ASSUMPTION_KEYS.MEDIUM_RISK_THRESHOLD,
        label: 'Medium Risk Band Threshold',
        valueNumber: 0.25,
        unit: 'risk (0-1)',
        isAssumed: true,
      },
      {
        key: REQUIRED_ASSUMPTION_KEYS.HIGH_RISK_THRESHOLD,
        label: 'High Risk Band Threshold',
        valueNumber: 0.55,
        unit: 'risk (0-1)',
        isAssumed: true,
      },
      {
        key: REQUIRED_ASSUMPTION_KEYS.CRITICAL_RISK_THRESHOLD,
        label: 'Critical Risk Band Threshold',
        valueNumber: 0.8,
        unit: 'risk (0-1)',
        isAssumed: true,
      },
    ],
  });

  // 2. Seed Crop Profiles from validated data/crops.json.
  const cropProfiles = loadValidatedCrops();
  const cropsByName: Record<string, { id: string; name: string }> = {};
  for (const crop of cropProfiles) {
    const created = await prisma.cropProfile.create({
      data: {
        name: crop.name,
        displayName: crop.displayName,
        shelfLifeByRipeness: crop.shelfLifeByRipeness,
        heatSensitivity: crop.heatSensitivity,
        lossTable: crop.lossTable,
        tempMin: crop.tempMin,
        tempMax: crop.tempMax,
        humidityMin: crop.humidityMin,
        humidityMax: crop.humidityMax,
        ethyleneClass: crop.ethyleneClass,
        pricePerTonDzd: crop.pricePerTonDzd,
        isAssumed: crop.isAssumed,
      },
    });
    cropsByName[created.name] = { id: created.id, name: created.name };
  }

  // 3. Seed 4 Regions: Batna, El Oued, Ain Defla, Oran.
  const regionBatna = await prisma.region.create({
    data: { code: 'DZ-05', name: 'Batna', isSynthetic: true },
  });
  const regionElOued = await prisma.region.create({
    data: { code: 'DZ-39', name: 'El Oued', isSynthetic: true },
  });
  const regionAinDefla = await prisma.region.create({
    data: { code: 'DZ-44', name: 'Ain Defla', isSynthetic: true },
  });
  const regionOran = await prisma.region.create({
    data: { code: 'DZ-31', name: 'Oran', isSynthetic: true },
  });

  // 4. Seed Sites across the 4 regions.
  const siteAinDeflaFactory = await prisma.site.create({
    data: {
      code: 'FAC-ADF-01',
      name: 'Ain Defla Cannery & Receiving Gate (Synthetic)',
      type: SiteType.FACTORY,
      regionId: regionAinDefla.id,
      nominalTonsPerHour: 14.0,
      fractionOfHourDown: 0.0,
      ambientTempC: 35.0,
      isRented: false,
      isSynthetic: true,
    },
  });

  const siteAinDeflaStorage = await prisma.site.create({
    data: {
      code: 'CS-ADF-R1',
      name: 'Ain Defla Rented Cold Hub (Synthetic)',
      type: SiteType.COLD_STORAGE,
      regionId: regionAinDefla.id,
      nominalTonsPerHour: 0,
      fractionOfHourDown: 0,
      ambientTempC: 33.5,
      isRented: true,
      isSynthetic: true,
    },
  });

  const siteBatnaStorage = await prisma.site.create({
    data: {
      code: 'CS-BAT-01',
      name: 'Batna Aures Cold Store (Synthetic)',
      type: SiteType.COLD_STORAGE,
      regionId: regionBatna.id,
      nominalTonsPerHour: 0,
      fractionOfHourDown: 0,
      ambientTempC: 28.0,
      isRented: false,
      isSynthetic: true,
    },
  });

  const siteElOuedStorage = await prisma.site.create({
    data: {
      code: 'CS-EOD-01',
      name: 'El Oued Souf Cold Hub (Synthetic)',
      type: SiteType.COLD_STORAGE,
      regionId: regionElOued.id,
      nominalTonsPerHour: 0,
      fractionOfHourDown: 0,
      ambientTempC: 39.0,
      isRented: false,
      isSynthetic: true,
    },
  });

  const siteOranPlant = await prisma.site.create({
    data: {
      code: 'PROC-ORN-01',
      name: 'Oran West Processing & Port Cold Hub (Synthetic)',
      type: SiteType.PROCESSING_PLANT,
      regionId: regionOran.id,
      nominalTonsPerHour: 18.0,
      fractionOfHourDown: 0.0,
      ambientTempC: 30.0,
      isRented: false,
      isSynthetic: true,
    },
  });

  // 5. Seed Transport Routes (assumed DZD/ton).
  await prisma.transportRoute.createMany({
    data: [
      {
        fromSiteId: siteAinDeflaFactory.id,
        toSiteId: siteAinDeflaStorage.id,
        distanceKm: 18,
        costPerTonDzd: 1200,
        transitHours: 0.6,
        isAssumed: true,
      },
      {
        fromSiteId: siteAinDeflaFactory.id,
        toSiteId: siteOranPlant.id,
        distanceKm: 285,
        costPerTonDzd: 4800,
        transitHours: 4.2,
        isAssumed: true,
      },
      {
        fromSiteId: siteAinDeflaFactory.id,
        toSiteId: siteBatnaStorage.id,
        distanceKm: 410,
        costPerTonDzd: 6400,
        transitHours: 5.8,
        isAssumed: true,
      },
      {
        fromSiteId: siteAinDeflaFactory.id,
        toSiteId: siteElOuedStorage.id,
        distanceKm: 620,
        costPerTonDzd: 8900,
        transitHours: 8.5,
        isAssumed: true,
      },
    ],
  });

  // 6. Seed 9 Cold Rooms across the 4 regions.
  const roomAdfBuffer = await prisma.coldRoom.create({
    data: {
      code: 'CR-ADF-01',
      name: 'Ain Defla Factory Buffer A (Tomato 13°C)',
      siteId: siteAinDeflaFactory.id,
      isRented: false,
      capacityTons: 60,
      usedTons: 20,
      targetTempC: 13.0,
      targetHumidityPct: 90.0,
      lastLoggedTempC: 13.2,
      lastLoggedHumidityPct: 89.5,
      lastLoggedAt: new Date(),
      rentPerTonDayDzd: 0,
      energyCostPerTonDayDzd: 420,
      status: RoomStatus.AVAILABLE,
      isSynthetic: true,
    },
  });

  const roomAdfRentedWarm = await prisma.coldRoom.create({
    data: {
      code: 'CR-ADF-R1',
      name: 'Ain Defla Rented Room 1 (Tomato 13.5°C)',
      siteId: siteAinDeflaStorage.id,
      isRented: true,
      capacityTons: 120,
      usedTons: 35,
      targetTempC: 13.5,
      targetHumidityPct: 89.0,
      lastLoggedTempC: 13.6,
      lastLoggedHumidityPct: 88.5,
      lastLoggedAt: new Date(),
      rentPerTonDayDzd: 950,
      energyCostPerTonDayDzd: 480,
      status: RoomStatus.AVAILABLE,
      isSynthetic: true,
    },
  });

  const roomAdfRentedPotato = await prisma.coldRoom.create({
    data: {
      code: 'CR-ADF-R2',
      name: 'Ain Defla Rented Room 2 (Potato 6°C)',
      siteId: siteAinDeflaStorage.id,
      isRented: true,
      capacityTons: 100,
      usedTons: 40,
      targetTempC: 6.0,
      targetHumidityPct: 92.0,
      lastLoggedTempC: 6.1,
      lastLoggedHumidityPct: 91.5,
      lastLoggedAt: new Date(),
      rentPerTonDayDzd: 900,
      energyCostPerTonDayDzd: 520,
      status: RoomStatus.AVAILABLE,
      isSynthetic: true,
    },
  });

  const roomBatnaApple = await prisma.coldRoom.create({
    data: {
      code: 'CR-BAT-01',
      name: 'Batna Cold Room 1 (Apple 2°C)',
      siteId: siteBatnaStorage.id,
      isRented: false,
      capacityTons: 150,
      usedTons: 65,
      targetTempC: 2.0,
      targetHumidityPct: 92.0,
      lastLoggedTempC: 2.1,
      lastLoggedHumidityPct: 92.0,
      lastLoggedAt: new Date(),
      rentPerTonDayDzd: 0,
      energyCostPerTonDayDzd: 600,
      status: RoomStatus.AVAILABLE,
      isSynthetic: true,
    },
  });

  const roomBatnaPotato = await prisma.coldRoom.create({
    data: {
      code: 'CR-BAT-02',
      name: 'Batna Cold Room 2 (Potato 6°C)',
      siteId: siteBatnaStorage.id,
      isRented: false,
      capacityTons: 140,
      usedTons: 0,
      targetTempC: 6.0,
      targetHumidityPct: 92.0,
      lastLoggedTempC: 6.0,
      lastLoggedHumidityPct: 91.0,
      lastLoggedAt: new Date(),
      rentPerTonDayDzd: 0,
      energyCostPerTonDayDzd: 540,
      status: RoomStatus.AVAILABLE,
      isSynthetic: true,
    },
  });

  const roomBatnaRentedWarm = await prisma.coldRoom.create({
    data: {
      code: 'CR-BAT-R1',
      name: 'Batna Rented Overflow (Tomato 12.5°C)',
      siteId: siteBatnaStorage.id,
      isRented: true,
      capacityTons: 90,
      usedTons: 15,
      targetTempC: 12.5,
      targetHumidityPct: 88.0,
      lastLoggedTempC: 12.8,
      lastLoggedHumidityPct: 88.0,
      lastLoggedAt: new Date(),
      rentPerTonDayDzd: 920,
      energyCostPerTonDayDzd: 490,
      status: RoomStatus.AVAILABLE,
      isSynthetic: true,
    },
  });

  const roomElOuedPotato = await prisma.coldRoom.create({
    data: {
      code: 'CR-EOD-01',
      name: 'El Oued Souf Room 1 (Potato 6.5°C)',
      siteId: siteElOuedStorage.id,
      isRented: false,
      capacityTons: 160,
      usedTons: 70,
      targetTempC: 6.5,
      targetHumidityPct: 91.0,
      lastLoggedTempC: 6.4,
      lastLoggedHumidityPct: 91.0,
      lastLoggedAt: new Date(),
      rentPerTonDayDzd: 0,
      energyCostPerTonDayDzd: 610,
      status: RoomStatus.AVAILABLE,
      isSynthetic: true,
    },
  });

  const roomElOuedRentedWarm = await prisma.coldRoom.create({
    data: {
      code: 'CR-EOD-R1',
      name: 'El Oued Rented Tomato Room (14°C)',
      siteId: siteElOuedStorage.id,
      isRented: true,
      capacityTons: 100,
      usedTons: 0,
      targetTempC: 14.0,
      targetHumidityPct: 88.0,
      lastLoggedTempC: 14.1,
      lastLoggedHumidityPct: 88.5,
      lastLoggedAt: new Date(),
      rentPerTonDayDzd: 980,
      energyCostPerTonDayDzd: 560,
      status: RoomStatus.AVAILABLE,
      isSynthetic: true,
    },
  });

  const roomOranApple = await prisma.coldRoom.create({
    data: {
      code: 'CR-ORN-01',
      name: 'Oran Port Cold Room 1 (Apple 2.5°C)',
      siteId: siteOranPlant.id,
      isRented: false,
      capacityTons: 130,
      usedTons: 45,
      targetTempC: 2.5,
      targetHumidityPct: 92.0,
      lastLoggedTempC: 2.4,
      lastLoggedHumidityPct: 92.5,
      lastLoggedAt: new Date(),
      rentPerTonDayDzd: 0,
      energyCostPerTonDayDzd: 580,
      status: RoomStatus.AVAILABLE,
      isSynthetic: true,
    },
  });

  await prisma.roomReading.createMany({
    data: [
      {
        roomId: roomAdfBuffer.id,
        tempC: 13.2,
        humidityPct: 89.5,
        recordedByRole: OperatorRole.STORAGE_MANAGER,
        recordedByName: 'Karim B. (Synthetic)',
        note: 'Manual handheld probe reading',
      },
      {
        roomId: roomBatnaApple.id,
        tempC: 2.1,
        humidityPct: 92.0,
        recordedByRole: OperatorRole.STORAGE_MANAGER,
        recordedByName: 'Amira K. (Synthetic)',
        note: 'Morning inspection',
      },
      {
        roomId: roomElOuedPotato.id,
        tempC: 6.4,
        humidityPct: 91.0,
        recordedByRole: OperatorRole.STORAGE_MANAGER,
        recordedByName: 'Youssef S. (Synthetic)',
        note: 'Desert hub morning check',
      },
    ],
  });

  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000);
  const hoursFromNow = (h: number) => new Date(now.getTime() + h * 3600 * 1000);

  // 7. Seed 6 active stored batches matching each room's usedTons.
  const storedSeeds = [
    {
      batchCode: 'GF-STO-001',
      originLabel: 'Coop Khemis Miliana (Synthetic)',
      originRegionId: regionAinDefla.id,
      destinationSiteId: siteAinDeflaFactory.id,
      cropId: cropsByName['tomato'].id,
      tonnage: 20,
      ripeness: RipenessStage.TURNING,
      remainingShelfLifeHours: 70,
      roomId: roomAdfBuffer.id,
      enteredHoursAgo: 10,
      exitInHours: 18,
      ceilingInHours: 60,
    },
    {
      batchCode: 'GF-STO-002',
      originLabel: 'Farm El Abadia (Synthetic)',
      originRegionId: regionAinDefla.id,
      destinationSiteId: siteAinDeflaStorage.id,
      cropId: cropsByName['tomato'].id,
      tonnage: 35,
      ripeness: RipenessStage.GREEN,
      remainingShelfLifeHours: 140,
      roomId: roomAdfRentedWarm.id,
      enteredHoursAgo: 18,
      exitInHours: 48,
      ceilingInHours: 122,
    },
    {
      batchCode: 'GF-STO-003',
      originLabel: 'Coop El Oued North (Synthetic)',
      originRegionId: regionElOued.id,
      destinationSiteId: siteAinDeflaStorage.id,
      cropId: cropsByName['potato'].id,
      tonnage: 40,
      ripeness: RipenessStage.GREEN,
      remainingShelfLifeHours: 650,
      roomId: roomAdfRentedPotato.id,
      enteredHoursAgo: 48,
      exitInHours: 240,
      ceilingInHours: 600,
    },
    {
      batchCode: 'GF-STO-004',
      originLabel: 'Orchard Ichmoul (Synthetic)',
      originRegionId: regionBatna.id,
      destinationSiteId: siteBatnaStorage.id,
      cropId: cropsByName['apple'].id,
      tonnage: 65,
      ripeness: RipenessStage.GREEN,
      remainingShelfLifeHours: 1200,
      roomId: roomBatnaApple.id,
      enteredHoursAgo: 72,
      exitInHours: 360,
      ceilingInHours: 1128,
    },
    {
      batchCode: 'GF-STO-005',
      originLabel: 'Farm Arris South (Synthetic)',
      originRegionId: regionBatna.id,
      destinationSiteId: siteBatnaStorage.id,
      cropId: cropsByName['tomato'].id,
      tonnage: 15,
      ripeness: RipenessStage.TURNING,
      remainingShelfLifeHours: 76,
      roomId: roomBatnaRentedWarm.id,
      enteredHoursAgo: 8,
      exitInHours: 24,
      ceilingInHours: 68,
    },
    {
      batchCode: 'GF-STO-006',
      originLabel: 'Coop Hassani Abdelkrim (Synthetic)',
      originRegionId: regionElOued.id,
      destinationSiteId: siteElOuedStorage.id,
      cropId: cropsByName['potato'].id,
      tonnage: 70,
      ripeness: RipenessStage.GREEN,
      remainingShelfLifeHours: 620,
      roomId: roomElOuedPotato.id,
      enteredHoursAgo: 96,
      exitInHours: 420,
      ceilingInHours: 524,
    },
    {
      batchCode: 'GF-STO-007',
      originLabel: 'Orchard Tafraoui (Synthetic)',
      originRegionId: regionOran.id,
      destinationSiteId: siteOranPlant.id,
      cropId: cropsByName['apple'].id,
      tonnage: 45,
      ripeness: RipenessStage.TURNING,
      remainingShelfLifeHours: 820,
      roomId: roomOranApple.id,
      enteredHoursAgo: 36,
      exitInHours: 180,
      ceilingInHours: 784,
    },
  ];

  const storedBatches: Array<{ id: string; batchCode: string; originLabel: string }> = [];
  for (const s of storedSeeds) {
    const batch = await prisma.batch.create({
      data: {
        batchCode: s.batchCode,
        originLabel: s.originLabel,
        originRegionId: s.originRegionId,
        destinationSiteId: s.destinationSiteId,
        cropId: s.cropId,
        tonnage: s.tonnage,
        ripeness: s.ripeness,
        remainingShelfLifeHours: s.remainingShelfLifeHours,
        ambientTempC: 30.0,
        targetStorageDays: Math.ceil(s.exitInHours / 24),
        intakeSource: IntakeSource.MANUAL,
        intakeConfirmed: true,
        status: BatchStatus.IN_COLD_ROOM,
        arrivedAt: hoursAgo(s.enteredHoursAgo),
        isSynthetic: true,
      },
    });
    storedBatches.push({ id: batch.id, batchCode: batch.batchCode, originLabel: batch.originLabel });

    await prisma.roomAllocation.create({
      data: {
        batchId: batch.id,
        roomId: s.roomId,
        tonsAllocated: s.tonnage,
        enteredAt: hoursAgo(s.enteredHoursAgo),
        shelfLifeCeilingAt: hoursFromNow(s.ceilingInHours),
        plannedExitAt: hoursFromNow(s.exitInHours),
        ethyleneConflictFlag: false,
        status: AllocationStatus.ACTIVE,
      },
    });
  }

  // 8. Seed a queue of 12 loads (10 IN_QUEUE at gate + 2 EN_ROUTE_FARM not yet dispatched).
  const queueSeeds = [
    {
      batchCode: 'GF-QUE-101',
      originLabel: 'Farm Djendel Parcel 2 (Synthetic)',
      originRegionId: regionAinDefla.id,
      destinationSiteId: siteAinDeflaFactory.id,
      cropName: 'tomato',
      tonnage: 18,
      ripeness: RipenessStage.RED,
      remainingShelfLifeHours: 22,
      ambientTempC: 36.5,
      targetStorageDays: 2,
      status: BatchStatus.IN_QUEUE,
      queuePosition: 1,
      arrivedHoursAgo: 4.5,
      intakeSource: IntakeSource.MANUAL,
      intakeConfirmed: true,
      rawIntakeText: null,
    },
    {
      batchCode: 'GF-QUE-102',
      originLabel: 'Coop El Attaf (Synthetic)',
      originRegionId: regionAinDefla.id,
      destinationSiteId: siteAinDeflaFactory.id,
      cropName: 'tomato',
      tonnage: 22,
      ripeness: RipenessStage.TURNING,
      remainingShelfLifeHours: 76,
      ambientTempC: 35.0,
      targetStorageDays: 3,
      status: BatchStatus.IN_QUEUE,
      queuePosition: 2,
      arrivedHoursAgo: 3.5,
      intakeSource: IntakeSource.WHATSAPP_DRAFT,
      intakeConfirmed: false,
      rawIntakeText: 'Salam 22t tomate turning men El Attaf camion 44-902',
    },
    {
      batchCode: 'GF-QUE-103',
      originLabel: 'Farm Rouina East (Synthetic)',
      originRegionId: regionAinDefla.id,
      destinationSiteId: siteAinDeflaFactory.id,
      cropName: 'tomato',
      tonnage: 24,
      ripeness: RipenessStage.RED,
      remainingShelfLifeHours: 18,
      ambientTempC: 37.0,
      targetStorageDays: 1,
      status: BatchStatus.IN_QUEUE,
      queuePosition: 3,
      arrivedHoursAgo: 3.0,
      intakeSource: IntakeSource.MANUAL,
      intakeConfirmed: true,
      rawIntakeText: null,
    },
    {
      batchCode: 'GF-QUE-104',
      originLabel: 'Coop Guemar South (Synthetic)',
      originRegionId: regionElOued.id,
      destinationSiteId: siteAinDeflaFactory.id,
      cropName: 'potato',
      tonnage: 28,
      ripeness: RipenessStage.GREEN,
      remainingShelfLifeHours: 680,
      ambientTempC: 34.0,
      targetStorageDays: 14,
      status: BatchStatus.IN_QUEUE,
      queuePosition: 4,
      arrivedHoursAgo: 2.5,
      intakeSource: IntakeSource.MANUAL,
      intakeConfirmed: true,
      rawIntakeText: null,
    },
    {
      batchCode: 'GF-QUE-105',
      originLabel: 'Farm Arib North (Synthetic)',
      originRegionId: regionAinDefla.id,
      destinationSiteId: siteAinDeflaFactory.id,
      cropName: 'tomato',
      tonnage: 16,
      ripeness: RipenessStage.GREEN,
      remainingShelfLifeHours: 150,
      ambientTempC: 33.5,
      targetStorageDays: 4,
      status: BatchStatus.IN_QUEUE,
      queuePosition: 5,
      arrivedHoursAgo: 2.0,
      intakeSource: IntakeSource.OCR_TICKET,
      intakeConfirmed: true,
      rawIntakeText: 'TICKET #8831 | Arib | Tomate 16.0T',
    },
    {
      batchCode: 'GF-QUE-106',
      originLabel: 'Orchard Menaa (Synthetic)',
      originRegionId: regionBatna.id,
      destinationSiteId: siteAinDeflaFactory.id,
      cropName: 'apple',
      tonnage: 20,
      ripeness: RipenessStage.TURNING,
      remainingShelfLifeHours: 880,
      ambientTempC: 31.0,
      targetStorageDays: 21,
      status: BatchStatus.IN_QUEUE,
      queuePosition: 6,
      arrivedHoursAgo: 1.5,
      intakeSource: IntakeSource.MANUAL,
      intakeConfirmed: true,
      rawIntakeText: null,
    },
    {
      batchCode: 'GF-QUE-107',
      originLabel: 'Coop Tiberkanine (Synthetic)',
      originRegionId: regionAinDefla.id,
      destinationSiteId: siteAinDeflaFactory.id,
      cropName: 'tomato',
      tonnage: 26,
      ripeness: RipenessStage.RED,
      remainingShelfLifeHours: 28,
      ambientTempC: 36.0,
      targetStorageDays: 2,
      status: BatchStatus.IN_QUEUE,
      queuePosition: 7,
      arrivedHoursAgo: 1.2,
      intakeSource: IntakeSource.MANUAL,
      intakeConfirmed: true,
      rawIntakeText: null,
    },
    {
      batchCode: 'GF-QUE-108',
      originLabel: 'Farm Reguiba (Synthetic)',
      originRegionId: regionElOued.id,
      destinationSiteId: siteAinDeflaFactory.id,
      cropName: 'potato',
      tonnage: 25,
      ripeness: RipenessStage.TURNING,
      remainingShelfLifeHours: 420,
      ambientTempC: 35.5,
      targetStorageDays: 10,
      status: BatchStatus.IN_QUEUE,
      queuePosition: 8,
      arrivedHoursAgo: 1.0,
      intakeSource: IntakeSource.MANUAL,
      intakeConfirmed: true,
      rawIntakeText: null,
    },
    {
      batchCode: 'GF-QUE-109',
      originLabel: 'Coop Boufatis (Synthetic)',
      originRegionId: regionOran.id,
      destinationSiteId: siteAinDeflaFactory.id,
      cropName: 'tomato',
      tonnage: 19,
      ripeness: RipenessStage.TURNING,
      remainingShelfLifeHours: 84,
      ambientTempC: 33.0,
      targetStorageDays: 3,
      status: BatchStatus.IN_QUEUE,
      queuePosition: 9,
      arrivedHoursAgo: 0.7,
      intakeSource: IntakeSource.MANUAL,
      intakeConfirmed: true,
      rawIntakeText: null,
    },
    {
      batchCode: 'GF-QUE-110',
      originLabel: 'Farm Tazoult (Synthetic)',
      originRegionId: regionBatna.id,
      destinationSiteId: siteAinDeflaFactory.id,
      cropName: 'apple',
      tonnage: 15,
      ripeness: RipenessStage.GREEN,
      remainingShelfLifeHours: 1320,
      ambientTempC: 29.0,
      targetStorageDays: 30,
      status: BatchStatus.IN_QUEUE,
      queuePosition: 10,
      arrivedHoursAgo: 0.3,
      intakeSource: IntakeSource.MANUAL,
      intakeConfirmed: true,
      rawIntakeText: null,
    },
    {
      batchCode: 'GF-QUE-111',
      originLabel: 'Farm Miliana West (Synthetic)',
      originRegionId: regionAinDefla.id,
      destinationSiteId: siteAinDeflaFactory.id,
      cropName: 'tomato',
      tonnage: 21,
      ripeness: RipenessStage.TURNING,
      remainingShelfLifeHours: 90,
      ambientTempC: 34.0,
      targetStorageDays: 2,
      status: BatchStatus.EN_ROUTE_FARM,
      queuePosition: 11,
      arrivedHoursAgo: null,
      intakeSource: IntakeSource.MANUAL,
      intakeConfirmed: true,
      rawIntakeText: null,
    },
    {
      batchCode: 'GF-QUE-112',
      originLabel: 'Coop Oued Souf (Synthetic)',
      originRegionId: regionElOued.id,
      destinationSiteId: siteAinDeflaFactory.id,
      cropName: 'potato',
      tonnage: 24,
      ripeness: RipenessStage.GREEN,
      remainingShelfLifeHours: 700,
      ambientTempC: 36.0,
      targetStorageDays: 14,
      status: BatchStatus.EN_ROUTE_FARM,
      queuePosition: 12,
      arrivedHoursAgo: null,
      intakeSource: IntakeSource.MANUAL,
      intakeConfirmed: true,
      rawIntakeText: null,
    },
  ];

  const queuedBatches: Array<{ id: string; batchCode: string }> = [];
  for (const q of queueSeeds) {
    const batch = await prisma.batch.create({
      data: {
        batchCode: q.batchCode,
        originLabel: q.originLabel,
        originRegionId: q.originRegionId,
        destinationSiteId: q.destinationSiteId,
        cropId: cropsByName[q.cropName].id,
        tonnage: q.tonnage,
        ripeness: q.ripeness,
        remainingShelfLifeHours: q.remainingShelfLifeHours,
        ambientTempC: q.ambientTempC,
        targetStorageDays: q.targetStorageDays,
        intakeSource: q.intakeSource,
        rawIntakeText: q.rawIntakeText,
        intakeConfirmed: q.intakeConfirmed,
        status: q.status,
        queuePosition: q.queuePosition,
        arrivedAt: q.arrivedHoursAgo !== null ? hoursAgo(q.arrivedHoursAgo) : null,
        expectedArrivalAt: q.arrivedHoursAgo === null ? hoursFromNow(3) : null,
        isSynthetic: true,
      },
    });
    queuedBatches.push({ id: batch.id, batchCode: batch.batchCode });
  }

  // 9. Seed sample Approved Decision + Passport + Consolidation Suggestion + LineEvent.
  const approvedBatch = storedBatches[0];
  const approvedDecision = await prisma.decision.create({
    data: {
      level: DecisionLevel.ALLOCATE,
      batchId: approvedBatch.id,
      siteId: siteAinDeflaFactory.id,
      regionId: regionAinDefla.id,
      computedWaitHours: 4.1,
      computedRisk: 0.23,
      riskBand: RiskBand.LOW,
      recommendedAction: DecisionAction.COLD_ROOM,
      recommendedRoomId: roomAdfBuffer.id,
      status: ApprovalStatus.APPROVED,
      chosenAction: DecisionAction.COLD_ROOM,
      chosenRoomId: roomAdfBuffer.id,
      decidedByRole: OperatorRole.RECEIVING_MANAGER,
      decidedByName: 'Nadia M. (Synthetic)',
      decidedAt: hoursAgo(10),
      actualOutcomeJson: { predictedWaitHours: 4.1, actualWaitHours: 3.8 },
      actualSpoilageLossDzd: 12000,
      isAssumedDzd: true,
      options: {
        create: [
          {
            rank: 1,
            action: DecisionAction.COLD_ROOM,
            targetRoomId: roomAdfBuffer.id,
            isFeasible: true,
            energyCostDzd: 16800,
            decayLossDzd: 12000,
            totalCostDzd: 28800,
            shelfLifeImpactHours: -4.0,
          },
        ],
      },
    },
  });

  await prisma.passport.create({
    data: {
      passportNumber: 'SF-PASS-2026-0001',
      batchId: approvedBatch.id,
      decisionId: approvedDecision.id,
      roomId: roomAdfBuffer.id,
      originLabel: approvedBatch.originLabel,
      cropName: 'tomato',
      tonnage: 20,
      entryTime: hoursAgo(10),
      shelfLifeCeiling: hoursFromNow(60),
      plannedExitDate: hoursFromNow(18),
      isTraceabilityOnly: true,
    },
  });

  await prisma.consolidationMove.create({
    data: {
      batchId: storedBatches[4].id,
      fromRoomId: roomBatnaRentedWarm.id,
      toRoomId: roomAdfRentedWarm.id,
      tonsMoved: 15,
      freesWholeRoom: true,
      estimatedEnergySavedDzd: 7350,
      status: ConsolidationStatus.SUGGESTED,
    },
  });

  await prisma.lineEvent.create({
    data: {
      siteId: siteAinDeflaFactory.id,
      eventType: LineEventType.CAPACITY_CHANGE,
      fractionDown: 0.0,
      note: 'Morning shift nominal capacity (14 t/h)',
      reportedByRole: OperatorRole.RECEIVING_MANAGER,
      startedAt: hoursAgo(6),
    },
  });

  // 10. Seed 21-day Harvest Forecasts across the 4 regions (all synthetic).
  const forecastSeeds = [
    {
      regionId: regionAinDefla.id,
      cropName: 'tomato',
      predictedTonsModel: 340,
      predictedTonsBaseline: 295,
      modelMae: 16.5,
      baselineMae: 33.2,
      availableCapacityTons: 280,
      deficitTons: 60,
      ndviSynthetic: 0.74,
      weatherSummary: 'Synthetic warm anomaly (+3°C)',
    },
    {
      regionId: regionElOued.id,
      cropName: 'potato',
      predictedTonsModel: 410,
      predictedTonsBaseline: 375,
      modelMae: 19.8,
      baselineMae: 38.4,
      availableCapacityTons: 260,
      deficitTons: 150,
      ndviSynthetic: 0.68,
      weatherSummary: 'Synthetic early Souf harvest wave',
    },
    {
      regionId: regionBatna.id,
      cropName: 'apple',
      predictedTonsModel: 220,
      predictedTonsBaseline: 215,
      modelMae: 12.1,
      baselineMae: 21.0,
      availableCapacityTons: 380,
      deficitTons: 0,
      ndviSynthetic: 0.62,
      weatherSummary: 'Synthetic mild highland weather',
    },
    {
      regionId: regionOran.id,
      cropName: 'tomato',
      predictedTonsModel: 195,
      predictedTonsBaseline: 185,
      modelMae: 14.3,
      baselineMae: 24.9,
      availableCapacityTons: 210,
      deficitTons: 0,
      ndviSynthetic: 0.66,
      weatherSummary: 'Synthetic coastal humidity peak',
    },
  ];

  for (const f of forecastSeeds) {
    const forecast = await prisma.harvestForecast.create({
      data: {
        regionId: f.regionId,
        cropId: cropsByName[f.cropName].id,
        weekStartDate: hoursFromNow(24 * 14),
        horizonDays: 21,
        predictedTonsModel: f.predictedTonsModel,
        predictedTonsBaseline: f.predictedTonsBaseline,
        modelMae: f.modelMae,
        baselineMae: f.baselineMae,
        availableCapacityTons: f.availableCapacityTons,
        deficitTons: f.deficitTons,
        ndviSynthetic: f.ndviSynthetic,
        weatherSummary: f.weatherSummary,
        isSynthetic: true,
      },
    });

    if (f.deficitTons > 0) {
      await prisma.radarAlert.create({
        data: {
          forecastId: forecast.id,
          regionId: f.regionId,
          severity: f.deficitTons > 100 ? RiskBand.CRITICAL : RiskBand.HIGH,
          deficitTons: f.deficitTons,
          recommendedAction:
            f.deficitTons > 100 ? DecisionAction.ROUTE_PROCESSING : DecisionAction.PRE_BOOK_ROOM,
          status: ApprovalStatus.PENDING,
        },
      });
    }
  }

  // 11. Seed an initial synthetic BenchmarkRun record.
  await prisma.benchmarkRun.create({
    data: {
      name: 'Synthetic Baseline Replay (30 batches)',
      scenarioCount: 30,
      baselineSpoilageDzd: 1420000,
      baselineEnergyDzd: 385000,
      baselineAvgWaitHours: 9.4,
      baselineContaminationCount: 4,
      baselineRejectedCount: 5,
      gateflowSpoilageDzd: 640000,
      gateflowEnergyDzd: 298000,
      gateflowAvgWaitHours: 4.1,
      gateflowContaminationCount: 0,
      gateflowRejectedCount: 1,
      savingsDzd: 867000,
      limitationsNotes: [
        'When factory intake is permanently over capacity across all regional rooms, scheduling shifts value to triage and early diversion.',
        'All DZD values and NDVI inputs are synthetic assumptions.',
      ],
      isAssumedDzd: true,
      isSynthetic: true,
    },
  });

  console.log(
    `Seeded ${cropProfiles.length} crops, 4 regions, 5 sites, 9 cold rooms, ${queuedBatches.length} queued/en-route loads, and ${storedBatches.length} stored batches.`
  );
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

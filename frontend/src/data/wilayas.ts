import wilayaData from 'geoalgeria/data/wilayas.json';
import wilayaPoints from 'geoalgeria/data/geojson/wilayas.geojson?raw';

type Position = [latitude: number, longitude: number];

export interface Wilaya {
  code: number;
  name: string;
  position?: Position;
}

interface WilayaPoint {
  properties: { code: number };
  geometry: { coordinates: [longitude: number, latitude: number] };
}

const { features } = JSON.parse(wilayaPoints) as { features: WilayaPoint[] };
const positions = new Map<number, Position>(
  features.map(({ properties, geometry }) => [
    properties.code,
    [geometry.coordinates[1], geometry.coordinates[0]],
  ]),
);

function withoutAccents(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '');
}

function nameKey(value: string): string {
  return withoutAccents(value).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

const wilayasByCode = new Map<number, Wilaya>();
const wilayasByName = new Map<string, Wilaya>();

for (const entry of wilayaData.wilayas) {
  const wilaya = {
    code: entry.code,
    name: withoutAccents(entry.name_en),
    position: positions.get(entry.code),
  };
  wilayasByCode.set(wilaya.code, wilaya);
  for (const name of [entry.name_en, entry.name_fr, entry.name_ar]) {
    wilayasByName.set(nameKey(name), wilaya);
  }
}

export const wilayas = [...wilayasByCode.values()].sort((a, b) => a.name.localeCompare(b.name));

export function getWilaya(value: string): Wilaya | undefined {
  const code = /^(?:DZ-)?(\d{1,2})$/i.exec(value.trim());
  return code ? wilayasByCode.get(Number(code[1])) : wilayasByName.get(nameKey(value));
}

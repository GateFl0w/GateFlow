import React, { useEffect, useMemo } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { MapPin, Snowflake } from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import type { Room } from '../../data/types';

/**
 * Real OpenStreetMap mini-map plotting the user's cold rooms by wilaya.
 * Marker size reflects room capacity, colour reflects remaining free space.
 * Clicking a marker opens the corresponding room drawer.
 */

// Approximate wilaya centres for marker placement.
const REGION_COORDS: Record<string, [lat: number, lon: number]> = {
  'Ain Defla': [36.26, 1.97],
  Algiers: [36.75, 3.06],
  Oran: [35.69, -0.63],
  Batna: [35.55, 6.17],
  'El Oued': [33.36, 6.86],
  Blida: [36.47, 2.83],
  'Tizi Ouzou': [36.71, 4.05],
  Bejaia: [36.75, 5.08],
  Setif: [36.19, 5.41],
  Constantine: [36.36, 6.61],
  Annaba: [36.9, 7.77],
  Skikda: [36.88, 6.91],
  Mostaganem: [35.93, 0.09],
  Relizane: [35.74, 0.56],
  Chlef: [36.17, 1.33],
  Tiaret: [35.37, 1.32],
  Tlemcen: [34.88, -1.32],
  'Sidi Bel Abbes': [35.19, -2.19],
  Mascara: [35.4, 0.14],
  Djelfa: [34.67, 3.26],
  Bouira: [36.37, 3.9],
  Medea: [36.26, 2.75],
  "M'Sila": [35.7, 4.54],
  Biskra: [34.85, 5.73],
  Ouargla: [31.95, 5.33],
  Ghardaia: [32.49, 3.67],
  Bechar: [31.61, -2.23],
  Adrar: [27.87, -0.29],
  Tindouf: [27.67, -8.15],
  Tamanrasset: [22.79, 5.53],
};

const DEFAULT_COORD: [number, number] = [33.6, 2.6]; // Roughly central Algeria

export interface AlgeriaMiniMapProps {
  rooms: Room[];
  selectedRoomId?: string | null;
  onSelectRoom: (room: Room) => void;
}

// Keeps the whole country (or at least every marker) in view.
const FitToMarkers: React.FC<{ points: [number, number][] }> = ({ points }) => {
  const map = useMap();
  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 8);
      return;
    }
    map.fitBounds(L.latLngBounds(points), { padding: [48, 48], maxZoom: 8 });
  }, [map, points]);
  return null;
};

export const AlgeriaMiniMap: React.FC<AlgeriaMiniMapProps> = ({
  rooms,
  selectedRoomId,
  onSelectRoom,
}) => {
  const markers = useMemo(() => {
    // Fan out rooms that share the same wilaya so markers don't stack.
    const perRegion: Record<string, number> = {};
    for (const r of rooms) perRegion[r.region] = (perRegion[r.region] ?? 0) + 1;

    const seen: Record<string, number> = {};
    return rooms.map((room) => {
      const coord = REGION_COORDS[room.region] ?? DEFAULT_COORD;
      const slot = seen[room.region] ?? 0;
      seen[room.region] = slot + 1;
      const spread = Math.max(perRegion[room.region] - 1, 0);
      const dLat = spread > 0 ? (slot - spread / 2) * 0.14 : 0;
      const dLon = slot % 2 === 0 ? 0 : 0.12 + slot * 0.05;
      const usedPct =
        room.capacityTons > 0
          ? Math.round(((room.capacityTons - room.freeTons) / room.capacityTons) * 100)
          : 0;
      const critical = usedPct >= 90;
      const diameter = Math.round(22 + Math.min(20, Math.sqrt(Math.max(1, room.capacityTons)) * 2));
      const isSelected = selectedRoomId === room.id;
      const icon = L.divIcon({
        className: 'gf-room-marker',
        html: `<div class="gf-room-pin ${critical ? 'gf-room-pin-critical' : ''} ${
          isSelected ? 'gf-room-pin-selected' : ''
        }" style="width:${diameter}px;height:${diameter}px">${
          room.contents.length > 0 ? `${usedPct}%` : '❄'
        }</div>`,
        iconSize: [diameter, diameter],
        iconAnchor: [diameter / 2, diameter / 2],
      });
      return {
        room,
        position: [coord[0] + dLat, coord[1] + dLon] as [number, number],
        icon,
        critical,
      };
    });
  }, [rooms, selectedRoomId]);

  const points = useMemo(() => markers.map((m) => m.position), [markers]);

  return (
    <div className="flex flex-col gap-2">
      <div
        className="rounded-btn overflow-hidden border border-surface-2"
        style={{ height: 360 }}
        dir="ltr"
      >
        <MapContainer
          center={[33.6, 2.6]}
          zoom={5}
          minZoom={4}
          maxZoom={12}
          scrollWheelZoom={false}
          style={{ height: '100%', width: '100%' }}
          attributionControl
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FitToMarkers points={points} />
          {markers.map((m) => (
            <Marker
              key={m.room.id}
              position={m.position}
              icon={m.icon}
              keyboard
              eventHandlers={{ click: () => onSelectRoom(m.room) }}
            >
              <Tooltip direction="top" offset={[0, -12]}>
                <strong>{m.room.name}</strong>
                <br />
                {m.room.region} · {m.room.capacityTons - m.room.freeTons} t used ·{' '}
                {m.room.freeTons} t free · {m.room.tempC} °C
              </Tooltip>
            </Marker>
          ))}
        </MapContainer>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-[12.5px] text-secondary px-1">
        <span className="inline-flex items-center gap-1.5">
          <Snowflake className="w-3.5 h-3.5" aria-hidden="true" />
          Marker size = capacity
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-ink inline-block" aria-hidden="true" />
          Space available
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-accent inline-block" aria-hidden="true" />
          ≥ 90% full
        </span>
        <span className="inline-flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
          Click a marker to open the room
        </span>
        <span className="text-muted">Wilaya positions are approximate</span>
      </div>
    </div>
  );
};

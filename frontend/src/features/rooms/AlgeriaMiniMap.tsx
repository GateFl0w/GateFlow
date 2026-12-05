import React, { useEffect, useMemo } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import type { Room } from '../../data/types';
import { getWilaya } from '../../data/wilayas';

const ALGERIA_CENTER: L.LatLngTuple = [33.6, 2.6];
const ALGERIA_ZOOM = 5;
const WILAYA_ZOOM = 8;

interface AlgeriaMiniMapProps {
  rooms: Room[];
  selectedRoomId?: string | null;
  onSelectRoom: (room: Room) => void;
}

interface WilayaRooms {
  code: number;
  name: string;
  position: L.LatLngTuple;
  rooms: Room[];
}

function groupRoomsByWilaya(rooms: Room[]) {
  const groups = new Map<number, WilayaRooms>();
  let unmappedCount = 0;
  for (const room of rooms) {
    const wilaya = getWilaya(room.regionCode ?? '') ?? getWilaya(room.region);
    if (!wilaya?.position) {
      unmappedCount += 1;
      continue;
    }

    const group = groups.get(wilaya.code);
    if (group) {
      group.rooms.push(room);
    } else {
      groups.set(wilaya.code, { ...wilaya, position: wilaya.position, rooms: [room] });
    }
  }
  return { groups: [...groups.values()], unmappedCount };
}

function roomUsedPercent(room: Room) {
  return room.capacityTons > 0
    ? Math.round(((room.capacityTons - room.freeTons) / room.capacityTons) * 100)
    : 0;
}

function FitToMarkers({ points }: { points: L.LatLngTuple[] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 0) {
      map.setView(ALGERIA_CENTER, ALGERIA_ZOOM);
    } else if (points.length === 1) {
      map.setView(points[0], WILAYA_ZOOM);
    } else {
      map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: WILAYA_ZOOM });
    }
  }, [map, points]);
  return null;
}

export const AlgeriaMiniMap: React.FC<AlgeriaMiniMapProps> = ({
  rooms,
  selectedRoomId,
  onSelectRoom,
}) => {
  const { groups, unmappedCount } = useMemo(() => groupRoomsByWilaya(rooms), [rooms]);
  const points = useMemo(() => groups.map((group) => group.position), [groups]);

  return (
    <div className="flex flex-col gap-2">
      <div
        className="gf-map-wrapper isolate rounded-btn overflow-hidden border border-surface-2 shadow-sm"
        style={{ height: 360 }}
        dir="ltr"
      >
        <MapContainer
          center={ALGERIA_CENTER}
          zoom={ALGERIA_ZOOM}
          minZoom={4}
          maxZoom={WILAYA_ZOOM}
          scrollWheelZoom={false}
          style={{ height: '100%', width: '100%' }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors · <a href="https://geoalgeria.com" target="_blank" rel="noreferrer">GeoAlgeria</a>'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FitToMarkers points={points} />
          {groups.map((group) => {
            const [firstRoom] = group.rooms;
            const shared = group.rooms.length > 1;
            const capacity = group.rooms.reduce((sum, room) => sum + room.capacityTons, 0);
            const free = group.rooms.reduce((sum, room) => sum + room.freeTons, 0);
            const critical = group.rooms.some((room) => roomUsedPercent(room) >= 90);
            const selected = group.rooms.some((room) => room.id === selectedRoomId);
            const diameter = Math.round(22 + Math.min(20, Math.sqrt(Math.max(1, capacity)) * 2));
            const title = shared ? `${group.name} · ${group.rooms.length} rooms` : firstRoom.name;
            const label = shared
              ? `${group.rooms.length}`
              : firstRoom.contents.length > 0
                ? `${roomUsedPercent(firstRoom)}%`
                : '❄';
            const icon = L.divIcon({
              className: 'gf-room-marker',
              html: `<div class="gf-room-pin ${critical ? 'gf-room-pin-critical' : ''} ${
                selected ? 'gf-room-pin-selected' : ''
              }" style="width:${diameter}px;height:${diameter}px">${label}</div>`,
              iconSize: [diameter, diameter],
              iconAnchor: [diameter / 2, diameter / 2],
            });

            return (
              <Marker
                key={`${group.code}-${title}`}
                position={group.position}
                icon={icon}
                title={title}
                eventHandlers={shared ? undefined : { click: () => onSelectRoom(firstRoom) }}
              >
                <Tooltip direction="top" offset={[0, -12]}>
                  <strong>{title}</strong>
                  <br />
                  {!shared && `${group.name} · `}{capacity - free} t used · {free} t free
                  {!shared && ` · ${firstRoom.tempC} °C`}
                </Tooltip>
                {shared && (
                  <Popup>
                    <strong>{group.name}</strong>
                    <ul className="mt-1 max-h-44 overflow-y-auto">
                      {group.rooms.map((room) => (
                        <li key={room.id}>
                          <button
                            type="button"
                            className="w-full rounded px-2 py-1.5 text-start hover:bg-surface-2 focus-visible:bg-surface-2"
                            onClick={() => onSelectRoom(room)}
                          >
                            {room.name} · {room.freeTons} t free
                          </button>
                        </li>
                      ))}
                    </ul>
                  </Popup>
                )}
              </Marker>
            );
          })}
        </MapContainer>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-secondary px-1">
        <span>Each marker shows an approximate wilaya location.</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-accent inline-block" aria-hidden="true" />
          At least one room is 90% full or more
        </span>
        {unmappedCount > 0 && (
          <span>{unmappedCount} {unmappedCount === 1 ? 'room has' : 'rooms have'} an unknown wilaya</span>
        )}
      </div>
    </div>
  );
};
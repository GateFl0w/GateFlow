import React, { useCallback, useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  CircleCheck,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { deleteRoom, getRooms, logRoomTemp, saveRoom, updateRoom } from '../../api/client';
import type { CropProfile, Room } from '../../data/types';
import { wilayas } from '../../data/wilayas';
import { useAppStore } from '../../store/useAppStore';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Drawer } from '../../components/ui/Drawer';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { Tabs } from '../../components/ui/Tabs';
import { AlgeriaMiniMap } from './AlgeriaMiniMap';

interface RoomFormState {
  name: string;
  region: string;
  rented: boolean;
  capacityTons: string;
  tempC: string;
  humidity: string;
  energyCostPerDay: string;
  rentPerTonDay: string;
  transportPerTon: string;
}

function emptyForm(): RoomFormState {
  return {
    name: '',
    region: '',
    rented: false,
    capacityTons: '100',
    tempC: '6',
    humidity: '88',
    energyCostPerDay: '7000',
    rentPerTonDay: '1100',
    transportPerTon: '500',
  };
}

function formFromRoom(room: Room): RoomFormState {
  return {
    name: room.name,
    region: room.region,
    rented: room.rented,
    capacityTons: String(room.capacityTons),
    tempC: String(room.tempC),
    humidity: String(room.humidity),
    energyCostPerDay: String(room.energyCostPerDay),
    rentPerTonDay: String(room.rentPerTonDay || 1100),
    transportPerTon: String(room.transportPerTon),
  };
}

// Shelf-life bar driven by the batch's own entry/exit dates instead of index guesses.
function batchRemainingLifePct(entryDate: string, plannedExit: string): number | null {
  const entry = Date.parse(entryDate);
  const exit = Date.parse(plannedExit);
  if (Number.isNaN(entry) || Number.isNaN(exit) || exit <= entry) return null;
  const pct = ((exit - Date.now()) / (exit - entry)) * 100;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

export const RoomsPage: React.FC = () => {
  const { t } = useTranslation();
  const prefersReduced = useReducedMotion();
  const pushToast = useAppStore((s) => s.pushToast);

  const [rooms, setRooms] = useState<Room[]>([]);
  const [crops, setCrops] = useState<CropProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [ownershipFilter, setOwnershipFilter] = useState<'all' | 'rented' | 'owned'>('all');
  const [regionFilter, setRegionFilter] = useState('all');
  const [mapRoomId, setMapRoomId] = useState<string | null>(null);

  // Drawer for room details
  const [openRoom, setOpenRoom] = useState<Room | null>(null);
  const [plannedDaysAdjust, setPlannedDaysAdjust] = useState(3);

  // Log temperature modal
  const [tempRoom, setTempRoom] = useState<Room | null>(null);
  const [tempInput, setTempInput] = useState('');
  const [humInput, setHumInput] = useState('');
  const [tempError, setTempError] = useState('');
  const [savingTemp, setSavingTemp] = useState(false);

  // Add / edit room modal
  const [roomModal, setRoomModal] = useState<{ mode: 'add' | 'edit'; room?: Room } | null>(null);
  const [form, setForm] = useState<RoomFormState>(emptyForm);
  const [formError, setFormError] = useState('');
  const [savingRoom, setSavingRoom] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<Room | null>(null);
  const [deletingRoom, setDeletingRoom] = useState(false);

  const loadData = useCallback(async (isInitial = false) => {
    if (isInitial) setLoading(true);
    setError('');
    try {
      const start = Date.now();
      const res = await getRooms();
      if (isInitial) {
        const elapsed = Date.now() - start;
        if (elapsed < 400) await new Promise((r) => setTimeout(r, 400 - elapsed));
      }
      setRooms(res.rooms);
      setCrops(res.crops);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load cold rooms.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(true);
  }, [loadData]);

  const checkRoomRange = (room: Room): boolean => {
    if (room.contents.length === 0) return true;
    const crop = crops.find((c) => c.id === room.contents[0].crop);
    if (!crop) return true;
    return (
      room.tempC >= crop.tempMin - 1 &&
      room.tempC <= crop.tempMax + 1 &&
      room.humidity >= crop.humidityMin &&
      room.humidity <= crop.humidityMax
    );
  };

  const handleOpenLogTemp = (room: Room) => {
    setTempRoom(room);
    setTempInput(String(room.tempC));
    setHumInput(String(room.humidity));
    setTempError('');
  };

  const handleSaveTemp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tempRoom) return;
    const tVal = Number(tempInput);
    const hVal = Number(humInput);
    if (Number.isNaN(tVal) || tVal < -10 || tVal > 50 || Number.isNaN(hVal) || hVal < 0 || hVal > 100) {
      setTempError('Enter valid temperature (-10 to 50 °C) and humidity (0 to 100%).');
      return;
    }
    setSavingTemp(true);
    try {
      await logRoomTemp(tempRoom.id, tVal, hVal);
      pushToast({ message: `Recorded ${tVal} °C / ${hVal}% for ${tempRoom.name}` });
      setTempRoom(null);
      await loadData(false);
    } catch (err) {
      pushToast({
        message: err instanceof Error ? err.message : 'Failed to record temperature.',
      });
    } finally {
      setSavingTemp(false);
    }
  };

  const openAddRoom = () => {
    setForm(emptyForm());
    setFormError('');
    setRoomModal({ mode: 'add' });
  };

  const openEditRoom = (room: Room) => {
    setForm(formFromRoom(room));
    setFormError('');
    setRoomModal({ mode: 'edit', room });
  };

  const validateForm = (): string[] => {
    const issues: string[] = [];
    if (!form.name.trim()) issues.push('Room name is required.');
    if (!form.region.trim()) issues.push('Wilaya is required.');
    const cap = Number(form.capacityTons);
    if (Number.isNaN(cap) || cap < 1) issues.push('Capacity must be at least 1 ton.');
    const temp = Number(form.tempC);
    if (Number.isNaN(temp) || temp < -10 || temp > 50) {
      issues.push('Temperature must be between -10 and 50 °C.');
    }
    const hum = Number(form.humidity);
    if (Number.isNaN(hum) || hum < 0 || hum > 100) {
      issues.push('Humidity must be between 0 and 100%.');
    }
    if (Number.isNaN(Number(form.energyCostPerDay)) || Number(form.energyCostPerDay) < 0) {
      issues.push('Energy cost must be a non-negative number.');
    }
    if (form.rented && (Number.isNaN(Number(form.rentPerTonDay)) || Number(form.rentPerTonDay) < 0)) {
      issues.push('Rent must be a non-negative number.');
    }
    if (Number.isNaN(Number(form.transportPerTon)) || Number(form.transportPerTon) < 0) {
      issues.push('Transport cost must be a non-negative number.');
    }
    return issues;
  };

  const handleSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const issues = validateForm();
    if (issues.length > 0) {
      setFormError(issues[0]);
      return;
    }
    setSavingRoom(true);
    setFormError('');
    try {
      if (roomModal?.mode === 'edit' && roomModal.room) {
        await updateRoom(roomModal.room.id, {
          name: form.name.trim(),
          ...(form.region.trim() !== roomModal.room.region.trim()
            ? { region: form.region.trim() }
            : {}),
          rented: form.rented,
          capacityTons: Math.round(Number(form.capacityTons)),
          tempC: Number(form.tempC),
          humidity: Number(form.humidity),
          energyCostPerDay: Math.max(0, Number(form.energyCostPerDay) || 0),
          rentPerTonDay: Math.max(0, Number(form.rentPerTonDay) || 0),
          transportPerTon: Math.max(0, Number(form.transportPerTon) || 0),
        });
        pushToast({ message: `Cold room ${form.name.trim()} updated` });
      } else {
        await saveRoom({
          name: form.name.trim(),
          region: form.region.trim(),
          rented: form.rented,
          capacityTons: Math.round(Number(form.capacityTons)),
          tempC: Number(form.tempC),
          humidity: Number(form.humidity),
          energyCostPerDay: Math.max(0, Number(form.energyCostPerDay) || 0),
          rentPerTonDay: form.rented ? Math.max(0, Number(form.rentPerTonDay) || 0) : 0,
          transportPerTon: Math.max(0, Number(form.transportPerTon) || 0),
        });
        pushToast({ message: `Cold room ${form.name.trim()} added` });
      }
      setRoomModal(null);
      await loadData(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save the cold room.');
    } finally {
      setSavingRoom(false);
    }
  };

  const handleDeleteRoom = async () => {
    if (!deleteTarget) return;
    setDeletingRoom(true);
    try {
      await deleteRoom(deleteTarget.id);
      pushToast({ message: `Cold room ${deleteTarget.name} deleted` });
      setDeleteTarget(null);
      if (openRoom?.id === deleteTarget.id) setOpenRoom(null);
      if (mapRoomId === deleteTarget.id) setMapRoomId(null);
      await loadData(false);
    } catch (err) {
      pushToast({
        message: err instanceof Error ? err.message : 'Failed to delete the cold room.',
      });
    } finally {
      setDeletingRoom(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col gap-5">
        <Card panel className="flex flex-col gap-2">
          <Skeleton className="h-5 w-56" />
          <Skeleton className="h-64 w-full" />
        </Card>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Card key={i} className="flex flex-col gap-3">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-10 w-36" />
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <Card panel className="flex flex-col items-start gap-3">
        <div className="text-card-title text-accent">{error}</div>
        <Button variant="primary" onClick={() => void loadData(true)}>
          {t('actions.retry')}
        </Button>
      </Card>
    );
  }

  const regionsList = Array.from(new Set(rooms.map((r) => r.region)));
  const filteredRooms = rooms.filter((r) => {
    if (ownershipFilter === 'rented' && !r.rented) return false;
    if (ownershipFilter === 'owned' && r.rented) return false;
    if (regionFilter !== 'all' && r.region !== regionFilter) return false;
    return true;
  });
  const totalCapacityTons = rooms.reduce((a, r) => a + r.capacityTons, 0);
  const totalFreeTons = rooms.reduce((a, r) => a + r.freeTons, 0);

  return (
    <div className="flex flex-col gap-5">
      {/* Mini map of Algeria */}
      <Card panel>
        <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
          <h2 className="text-section-title text-ink m-0 inline-flex items-center gap-2">
            <MapPin className="w-4 h-4" aria-hidden="true" />
            Cold rooms across Algeria
          </h2>
          <span className="inline-flex items-center rounded-chip bg-surface-2 px-3 py-1 text-[12.5px] font-medium text-ink tabular-nums" dir="ltr">
            {rooms.length} rooms · {totalFreeTons.toLocaleString('en-US')} t free of{' '}
            {totalCapacityTons.toLocaleString('en-US')} t
          </span>
        </div>
        {rooms.length === 0 ? (
          <p className="text-secondary m-0">
            No cold rooms yet. Add your first room and it will appear on the map.
          </p>
        ) : (
          <AlgeriaMiniMap
            rooms={rooms}
            selectedRoomId={mapRoomId}
            onSelectRoom={(room) => {
              setMapRoomId(room.id);
              setPlannedDaysAdjust(3);
              setOpenRoom(room);
            }}
          />
        )}
      </Card>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Tabs
            activeId={ownershipFilter}
            onChange={(id) => setOwnershipFilter(id as 'all' | 'rented' | 'owned')}
            items={[
              { id: 'all', label: 'All' },
              { id: 'rented', label: 'Rented' },
              { id: 'owned', label: 'Owned' },
            ]}
          />
          <Select
            label="Region filter"
            hideLabel
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All regions' },
              ...regionsList.map((reg) => ({ value: reg, label: reg })),
            ]}
          />
        </div>

        <Button variant="primary" onClick={openAddRoom}>
          <Plus className="w-4 h-4" aria-hidden="true" />
          {t('actions.addRoom')}
        </Button>
      </div>

      {/* Room Grid */}
      <div
        className="grid gap-4"
        style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}
      >
        {filteredRooms.map((room, idx) => {
          const usedTons = Math.max(0, room.capacityTons - room.freeTons);
          const usedPct = Math.round((usedTons / Math.max(1, room.capacityTons)) * 100);
          const freePct = 100 - usedPct;
          const inRange = checkRoomRange(room);

          return (
            <motion.div
              key={room.id}
              initial={prefersReduced ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: prefersReduced ? 0 : 0.26,
                delay: prefersReduced ? 0 : Math.min(idx, 9) * 0.05,
                ease: [0.2, 0.8, 0.2, 1],
              }}
            >
              <Card className="flex flex-col gap-3 h-full justify-between transition-shadow duration-200 hover:shadow-lg">
                <div className="flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-card-title text-ink">{room.name}</div>
                      <div className="text-secondary inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                        {room.region}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Badge variant={room.rented ? 'medium' : 'surface'}>
                        {room.rented ? 'Rented' : 'Owned'}
                      </Badge>
                      <button
                        type="button"
                        aria-label={`Edit ${room.name}`}
                        title={`Edit ${room.name}`}
                        onClick={() => openEditRoom(room)}
                        className="w-9 h-9 inline-flex items-center justify-center rounded-btn text-ink hover:bg-surface-2 transition-colors cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${room.name}`}
                        title={`Delete ${room.name}`}
                        onClick={() => setDeleteTarget(room)}
                        className="w-9 h-9 inline-flex items-center justify-center rounded-btn text-accent hover:bg-accent-tint transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Capacity bar */}
                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between text-[13px] tabular-nums" dir="ltr">
                      <span className="font-medium text-ink">
                        {usedTons} t used · {room.freeTons} t free
                      </span>
                      <span className="text-muted">{usedPct}%</span>
                    </div>
                    <div className="h-2 bg-surface-2 rounded-chip overflow-hidden">
                      <motion.div
                        className={`h-full rounded-chip transition-colors duration-200 ${
                          freePct < 10 ? 'bg-accent' : 'bg-ink'
                        }`}
                        initial={prefersReduced ? { width: `${usedPct}%` } : { width: 0 }}
                        animate={{ width: `${usedPct}%` }}
                        transition={{ duration: prefersReduced ? 0 : 0.6 }}
                      />
                    </div>
                  </div>

                  {/* Temperature & humidity */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[14px]">
                    <span className="tabular-nums font-medium" dir="ltr">
                      {room.tempC} °C · {room.humidity}% RH
                    </span>
                    <Badge variant={inRange ? 'ok' : 'accent'}>
                      {inRange ? (
                        <CircleCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <TriangleAlert className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      {inRange ? 'Within range' : 'Outside range'}
                    </Badge>
                  </div>

                  {/* Cost line */}
                  <div className="text-secondary tabular-nums" dir="ltr">
                    {room.rented
                      ? `Rent ${room.rentPerTonDay.toLocaleString('en-US')} DZD/t/day (${t('common.assumed')})`
                      : `Energy ${room.energyCostPerDay.toLocaleString('en-US')} DZD/day (${t('common.assumed')})`}
                  </div>

                  {/* Contents */}
                  <div className="flex flex-wrap gap-1.5">
                    {room.contents.length === 0 ? (
                      <Badge variant="surface">Empty</Badge>
                    ) : (
                      room.contents.map((item, i) => (
                        <Badge key={i} variant="ink">
                          {item.crop} · {item.tons} t
                        </Badge>
                      ))
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-surface-2">
                  <Button
                    variant="primary"
                    className="flex-1"
                    onClick={() => {
                      setPlannedDaysAdjust(3);
                      setMapRoomId(room.id);
                      setOpenRoom(room);
                    }}
                  >
                    {t('actions.open')}
                  </Button>
                  <Button
                    variant="secondary"
                    className="flex-1"
                    onClick={() => handleOpenLogTemp(room)}
                  >
                    {t('actions.logTemp')}
                  </Button>
                </div>
              </Card>
            </motion.div>
          );
        })}
      </div>

      {filteredRooms.length === 0 ? (
        <Card panel className="flex flex-col items-start gap-2">
          <div className="text-card-title text-ink">No rooms match this filter</div>
          <p className="text-secondary m-0">
            Try another region or ownership filter, or add a new cold room.
          </p>
        </Card>
      ) : null}

      {/* Room Detail Drawer */}
      <Drawer
        open={Boolean(openRoom)}
        onClose={() => setOpenRoom(null)}
        title={openRoom ? `${openRoom.name} (${openRoom.region})` : ''}
      >
        {openRoom ? (
          <div className="flex flex-col gap-4">
            <div className="text-secondary">
              Recorded: {openRoom.tempC} °C · {openRoom.humidity}% RH · {openRoom.freeTons} t free of{' '}
              {openRoom.capacityTons} t
            </div>

            {openRoom.rented ? (
              <Card className="bg-paper/60">
                <div className="text-card-title text-ink mb-2">Accumulated rent estimate</div>
                <Input
                  label="Planned holding days"
                  type="number"
                  min={1}
                  max={60}
                  value={plannedDaysAdjust}
                  onChange={(e) =>
                    setPlannedDaysAdjust(Math.max(1, Math.min(60, Number(e.target.value) || 1)))
                  }
                />
                <div className="mt-2 text-[16px] font-bold text-ink tabular-nums" dir="ltr">
                  {(
                    (openRoom.capacityTons - openRoom.freeTons) *
                    openRoom.rentPerTonDay *
                    plannedDaysAdjust
                  ).toLocaleString('en-US')}{' '}
                  DZD <span className="text-[12px] font-normal text-muted">(assumed)</span>
                </div>
              </Card>
            ) : null}

            <div className="flex flex-col gap-3">
              <div className="text-card-title text-ink">Stored batches</div>
              {openRoom.contents.length === 0 ? (
                <p className="text-secondary m-0">No batches currently stored in this room.</p>
              ) : (
                openRoom.contents.map((batch, idx) => {
                  const lifePct = batchRemainingLifePct(batch.entryDate, batch.plannedExit);
                  const barPct = lifePct ?? 100;
                  return (
                    <Card key={idx} className="flex flex-col gap-2 bg-paper/60">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-ink capitalize">
                          {batch.crop} · {batch.tons} t
                        </span>
                        <span className="text-secondary tabular-nums" dir="ltr">
                          Exit: {batch.plannedExit}
                        </span>
                      </div>
                      <div className="text-secondary tabular-nums" dir="ltr">
                        Entry: {batch.entryDate} ·{' '}
                        {lifePct === null
                          ? 'Schedule unknown'
                          : lifePct <= 0
                            ? 'Past planned exit'
                            : `${Math.max(1, lifePct)}% of holding window left`}
                      </div>
                      <div className="h-2 bg-surface-2 rounded-chip overflow-hidden">
                        <div
                          className={`h-full rounded-chip ${
                            lifePct !== null && lifePct < 35 ? 'bg-accent' : 'bg-ok'
                          } ${lifePct === null ? 'opacity-30' : ''}`}
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                    </Card>
                  );
                })
              )}
            </div>
          </div>
        ) : null}
      </Drawer>

      {/* Log temperature Modal */}
      <Modal
        open={Boolean(tempRoom)}
        onClose={() => setTempRoom(null)}
        title={tempRoom ? `Log temperature · ${tempRoom.name}` : ''}
      >
        <form onSubmit={handleSaveTemp} className="flex flex-col gap-3" noValidate>
          <p className="text-secondary m-0">
            Records a value you measured. GateFlow does not control refrigeration.
          </p>
          {tempError ? (
            <div className="text-[13px] font-semibold text-accent" aria-live="polite">
              {tempError}
            </div>
          ) : null}
          <Input
            label="Measured temperature (°C)"
            type="number"
            step="0.5"
            value={tempInput}
            onChange={(e) => setTempInput(e.target.value)}
          />
          <Input
            label="Measured humidity (%)"
            type="number"
            min={0}
            max={100}
            value={humInput}
            onChange={(e) => setHumInput(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setTempRoom(null)}>
              {t('actions.cancel')}
            </Button>
            <Button type="submit" variant="primary" loading={savingTemp}>
              {t('actions.save')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit room Modal */}
      <Modal
        open={Boolean(roomModal)}
        onClose={() => {
          if (!savingRoom) setRoomModal(null);
        }}
        title={roomModal?.mode === 'edit' ? `Edit cold room · ${roomModal.room?.name}` : t('actions.addRoom')}
      >
        <form onSubmit={handleSaveRoom} className="flex flex-col gap-3" noValidate>
          {formError ? (
            <div className="text-[13px] font-semibold text-accent" aria-live="polite">
              {formError}
            </div>
          ) : null}
          <Input
            label="Room name"
            placeholder="e.g. Cold room AD-R3"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />
          <div>
            <Input
              label="Wilaya"
              placeholder="e.g. Ain Defla"
              list="gf-region-options"
              aria-describedby="gf-region-hint"
              value={form.region}
              onChange={(e) => setForm((f) => ({ ...f, region: e.target.value }))}
            />
            <datalist id="gf-region-options">
              {wilayas.map((wilaya) => (
                <option key={wilaya.code} value={wilaya.name} />
              ))}
            </datalist>
            <p id="gf-region-hint" className="text-[12px] text-muted mt-1 mb-0">
              Enter a wilaya name or code. The map uses a shared point for each wilaya.
            </p>
          </div>
          <label className="flex items-center gap-2 min-h-[44px] cursor-pointer text-[14px] font-medium">
            <input
              type="checkbox"
              checked={form.rented}
              onChange={(e) => setForm((f) => ({ ...f, rented: e.target.checked }))}
              className="w-4 h-4"
            />
            Rented third-party room
          </label>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Capacity (tons)"
              type="number"
              min={1}
              value={form.capacityTons}
              onChange={(e) => setForm((f) => ({ ...f, capacityTons: e.target.value }))}
            />
            <Input
              label="Transport (DZD/t)"
              type="number"
              min={0}
              value={form.transportPerTon}
              onChange={(e) => setForm((f) => ({ ...f, transportPerTon: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Target temperature (°C)"
              type="number"
              step="0.5"
              min={-10}
              max={50}
              value={form.tempC}
              onChange={(e) => setForm((f) => ({ ...f, tempC: e.target.value }))}
            />
            <Input
              label="Target humidity (%)"
              type="number"
              min={0}
              max={100}
              value={form.humidity}
              onChange={(e) => setForm((f) => ({ ...f, humidity: e.target.value }))}
            />
          </div>
          <Input
            label={form.rented ? 'Rent (DZD/t/day)' : 'Energy (DZD/day)'}
            type="number"
            min={0}
            value={form.rented ? form.rentPerTonDay : form.energyCostPerDay}
            onChange={(e) =>
              form.rented
                ? setForm((f) => ({ ...f, rentPerTonDay: e.target.value }))
                : setForm((f) => ({ ...f, energyCostPerDay: e.target.value }))
            }
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setRoomModal(null)}>
              {t('actions.cancel')}
            </Button>
            <Button type="submit" variant="primary" loading={savingRoom}>
              {roomModal?.mode === 'edit' ? t('actions.save') : t('actions.addRoom')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete cold room"
      >
        {deleteTarget ? (
          <div className="flex flex-col gap-3">
            <p className="text-body m-0">
              Delete <strong>{deleteTarget.name}</strong> ({deleteTarget.region},{' '}
              {deleteTarget.capacityTons} t)?
            </p>
            {deleteTarget.contents.length > 0 ? (
              <div className="p-3 rounded-btn bg-accent-tint border border-accent flex items-start gap-2">
                <TriangleAlert className="w-4 h-4 text-accent shrink-0 mt-0.5" aria-hidden="true" />
                <span className="text-[13.5px] text-ink">
                  This room still holds {deleteTarget.contents.reduce((a, c) => a + c.tons, 0)} t of
                  stored batches. Those batch records will be removed with the room.
                </span>
              </div>
            ) : null}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
                {t('actions.cancel')}
              </Button>
              <Button variant="primary" loading={deletingRoom} onClick={() => void handleDeleteRoom()}>
                Delete room
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
};

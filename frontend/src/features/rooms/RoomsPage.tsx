import React, { useCallback, useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { CircleCheck, Plus, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getRooms, logRoomTemp, saveRoom } from '../../api/client';
import type { CropProfile, Room } from '../../data/types';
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

  // Drawer for room details
  const [openRoom, setOpenRoom] = useState<Room | null>(null);
  const [plannedDaysAdjust, setPlannedDaysAdjust] = useState(3);

  // Log temperature modal
  const [tempRoom, setTempRoom] = useState<Room | null>(null);
  const [tempInput, setTempInput] = useState('');
  const [humInput, setHumInput] = useState('');
  const [tempError, setTempError] = useState('');
  const [savingTemp, setSavingTemp] = useState(false);

  // Add room modal
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRegion, setNewRegion] = useState('Ain Defla');
  const [newRented, setNewRented] = useState(false);
  const [newCap, setNewCap] = useState('100');
  const [newEnergy, setNewEnergy] = useState('7000');
  const [newRent, setNewRent] = useState('1100');
  const [newTransport, setNewTransport] = useState('500');
  const [addError, setAddError] = useState('');
  const [savingRoom, setSavingRoom] = useState(false);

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
    } finally {
      setSavingTemp(false);
    }
  };

  const handleAddRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const cap = Number(newCap);
    if (!newName.trim() || Number.isNaN(cap) || cap < 1) {
      setAddError('Provide a room name and capacity >= 1 ton.');
      return;
    }
    setSavingRoom(true);
    setAddError('');
    try {
      await saveRoom({
        name: newName.trim(),
        region: newRegion,
        rented: newRented,
        capacityTons: Math.round(cap),
        tempC: 6,
        humidity: 88,
        energyCostPerDay: Math.max(0, Number(newEnergy) || 0),
        rentPerTonDay: newRented ? Math.max(0, Number(newRent) || 0) : 0,
        transportPerTon: Math.max(0, Number(newTransport) || 0),
      });
      pushToast({ message: `Cold room ${newName.trim()} added` });
      setAddOpen(false);
      setNewName('');
      await loadData(false);
    } finally {
      setSavingRoom(false);
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <Card key={i} className="flex flex-col gap-3">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-10 w-36" />
          </Card>
        ))}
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

  return (
    <div className="flex flex-col gap-5">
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

        <Button variant="primary" onClick={() => setAddOpen(true)}>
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
              <Card className="flex flex-col gap-3 h-full justify-between">
                <div className="flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-card-title text-ink">{room.name}</div>
                      <div className="text-secondary">{room.region}</div>
                    </div>
                    <Badge variant={room.rented ? 'medium' : 'surface'}>
                      {room.rented ? 'Rented' : 'Owned'}
                    </Badge>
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
                    onClick={() => {
                      setPlannedDaysAdjust(3);
                      setOpenRoom(room);
                    }}
                  >
                    {t('actions.open')}
                  </Button>
                  <Button variant="secondary" onClick={() => handleOpenLogTemp(room)}>
                    {t('actions.logTemp')}
                  </Button>
                </div>
              </Card>
            </motion.div>
          );
        })}
      </div>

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
                    setPlannedDaysAdjust(Math.max(1, Number(e.target.value) || 1))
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
                  const remainingLifePct = Math.max(15, 85 - idx * 20 - plannedDaysAdjust * 4);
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
                        Entry: {batch.entryDate} · Suggested exit within {Math.max(1, plannedDaysAdjust)} d
                      </div>
                      <div className="h-2 bg-surface-2 rounded-chip overflow-hidden">
                        <div
                          className={`h-full rounded-chip ${
                            remainingLifePct < 35 ? 'bg-accent' : 'bg-ok'
                          }`}
                          style={{ width: `${remainingLifePct}%` }}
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

      {/* Add room Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title={t('actions.addRoom')}
      >
        <form onSubmit={handleAddRoom} className="flex flex-col gap-3" noValidate>
          {addError ? (
            <div className="text-[13px] font-semibold text-accent" aria-live="polite">
              {addError}
            </div>
          ) : null}
          <Input
            label="Room name"
            placeholder="e.g. Cold room AD-R3"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          <Select
            label="Region"
            value={newRegion}
            onChange={(e) => setNewRegion(e.target.value)}
            options={[
              { value: 'Ain Defla', label: 'Ain Defla' },
              { value: 'Batna', label: 'Batna' },
              { value: 'Oran', label: 'Oran' },
              { value: 'El Oued', label: 'El Oued' },
            ]}
          />
          <label className="flex items-center gap-2 min-h-[44px] cursor-pointer text-[14px] font-medium">
            <input
              type="checkbox"
              checked={newRented}
              onChange={(e) => setNewRented(e.target.checked)}
              className="w-4 h-4"
            />
            Rented third-party room
          </label>
          <Input
            label="Capacity (tons)"
            type="number"
            min={1}
            value={newCap}
            onChange={(e) => setNewCap(e.target.value)}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label={newRented ? 'Rent (DZD/t/day)' : 'Energy (DZD/day)'}
              type="number"
              min={0}
              value={newRented ? newRent : newEnergy}
              onChange={(e) =>
                newRented ? setNewRent(e.target.value) : setNewEnergy(e.target.value)
              }
            />
            <Input
              label="Transport (DZD/t)"
              type="number"
              min={0}
              value={newTransport}
              onChange={(e) => setNewTransport(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setAddOpen(false)}>
              {t('actions.cancel')}
            </Button>
            <Button type="submit" variant="primary" loading={savingRoom}>
              {t('actions.save')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

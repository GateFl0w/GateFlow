import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { CheckCircle2, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { bookRooms, decide, getHome, routeToPlant } from '../../api/client';
import { MOCK_PLANTS, type ProcessingPlant } from '../../engine/forecast';
import { DriverMessageWindow, type DriverMessage } from '../receiving/DriverMessageWindow';
import { useAppStore } from '../../store/useAppStore';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { RiskBadge } from '../../components/ui/RiskBadge';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { Stat } from '../../components/ui/Stat';

type HomeData = Awaited<ReturnType<typeof getHome>>;

export const HomePage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const prefersReduced = useReducedMotion();
  const setAddLoadModalOpen = useAppStore((s) => s.setAddLoadModalOpen);
  const pushToast = useAppStore((s) => s.pushToast);
  const loadsCount = useAppStore((s) => s.loads.length);
  const passportsCount = useAppStore((s) => s.passports.length);
  const radarBookingsCount = useAppStore((s) => s.radarBookings.length);

  const [data, setData] = useState<HomeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [approvingId, setApprovingId] = useState<string | null>(null);

  // Pre-book / Route modals
  const [bookTarget, setBookTarget] = useState<{ region: string; week: string; over: number } | null>(null);
  const [bookRoomName, setBookRoomName] = useState('');
  const [bookTons, setBookTons] = useState('');
  const [routeTarget, setRouteTarget] = useState<{ region: string; week: string; over: number } | null>(null);
  const [selectedPlantId, setSelectedPlantId] = useState(MOCK_PLANTS[0].id);
  const [modalSaving, setModalSaving] = useState(false);
  const [driverMessage, setDriverMessage] = useState<DriverMessage | null>(null);
  const closeDriverMessage = useCallback(() => setDriverMessage(null), []);

  const fetchHome = useCallback(async (isInitial = false) => {
    if (isInitial) setLoading(true);
    setError('');
    try {
      const start = Date.now();
      const res = await getHome();
      if (isInitial) {
        const elapsed = Date.now() - start;
        if (elapsed < 400) {
          await new Promise((r) => setTimeout(r, 400 - elapsed));
        }
      }
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load home overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchHome(data === null);
  }, [loadsCount, passportsCount, radarBookingsCount]);

  const handleApprove = async (decisionId: string) => {
    setApprovingId(decisionId);
    try {
      const res = await decide(decisionId, 'approve');
      pushToast({
        message: `Approved ${res.passport.loadId} · Passport ${res.passport.id} created`,
        actionLabel: t('actions.viewPassport'),
        actionHref: `/passports/${res.passport.id}`,
      });
      const target = data?.pendingDecisions.find((d) => d.id === decisionId);
      const roomName = res.passport.roomId
        ? (data?.rooms ?? []).find((r) => r.id === res.passport.roomId)?.name ??
          res.passport.roomId
        : undefined;
      setDriverMessage({
        loadId: res.passport.loadId,
        crop: res.passport.crop,
        tons: res.passport.tons,
        action: target?.action ?? 'PROCESS',
        roomName,
      });
      await fetchHome(false);
    } catch (err) {
      pushToast({
        message: err instanceof Error ? err.message : 'Approval failed. Please try again.',
      });
    } finally {
      setApprovingId(null);
    }
  };

  const openBookModal = (region: string, week: string, over: number) => {
    const candidate =
      data?.rooms.find((r) => r.region === region) ?? data?.rooms[0];
    setBookRoomName(candidate?.name ?? '');
    setBookTons(String(over));
    setBookTarget({ region, week, over });
  };

  const confirmBook = async () => {
    if (!bookTarget) return;
    if (!bookRoomName) {
      pushToast({ message: 'Select a cold room to pre-book first.' });
      return;
    }
    setModalSaving(true);
    try {
      const tons = Math.max(1, Number(bookTons) || bookTarget.over);
      await bookRooms(bookTarget.region, bookTarget.week, tons, bookRoomName);
      pushToast({ message: `Booked ${tons} t in ${bookRoomName} (simulated)` });
      setBookTarget(null);
      await fetchHome(false);
    } catch (err) {
      pushToast({
        message: err instanceof Error ? err.message : 'Failed to record the booking.',
      });
    } finally {
      setModalSaving(false);
    }
  };

  const confirmRoute = async () => {
    if (!routeTarget) return;
    setModalSaving(true);
    try {
      const plant: ProcessingPlant =
        MOCK_PLANTS.find((p) => p.id === selectedPlantId) ?? MOCK_PLANTS[0];
      await routeToPlant(routeTarget.region, routeTarget.week, routeTarget.over, plant.name);
      pushToast({ message: `Routed ${routeTarget.over} t to ${plant.name} (simulated)` });
      setRouteTarget(null);
      await fetchHome(false);
    } catch (err) {
      pushToast({
        message: err instanceof Error ? err.message : 'Failed to record the routing decision.',
      });
    } finally {
      setModalSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Card key={i} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-8 w-32" />
              <Skeleton className="h-4 w-28" />
            </Card>
          ))}
        </div>
        <Card className="flex flex-col gap-3">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </Card>
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card panel className="flex flex-col items-start gap-3">
        <div className="text-card-title text-accent">{error || 'Failed to load data.'}</div>
        <Button variant="primary" onClick={() => void fetchHome(true)}>
          {t('actions.retry')}
        </Button>
      </Card>
    );
  }

  const isBreakdown = data.fractionDown > 0;

  return (
    <div className="flex flex-col gap-5 relative">
      {/* Mobile page header action */}
      <div className="flex md:hidden justify-end">
        <Button variant="primary" onClick={() => setAddLoadModalOpen(true)}>
          <Plus className="w-4 h-4" aria-hidden="true" />
          {t('actions.newLoad')}
        </Button>
      </div>

      {/* Stat row (4 cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat
          label="Factory capacity"
          value={data.effectiveCapacity}
          suffix="t/h"
          subLine={
            isBreakdown
              ? `Breakdown · nominal ${data.nominalTph}`
              : `Normal · nominal ${data.nominalTph}`
          }
          subLineAccent={isBreakdown}
        />
        <Stat
          label="At-risk loads"
          value={data.atRiskCount}
          subLine="Risk >= 0.60"
        />
        <Stat
          label="Free cold space"
          value={data.freeSpacePct}
          suffix="%"
          subLine="Across all rooms"
        />
        <Stat
          label="Estimated saving today"
          value={data.estimatedSavingDzd}
          suffix="DZD"
          subLine={t('common.assumedValues')}
        />
      </div>

      {/* Decisions waiting for you */}
      <section aria-labelledby="home-decisions-heading">
        <Card panel>
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 id="home-decisions-heading" className="text-section-title text-ink m-0">
              Decisions waiting for you
            </h2>
            <Button variant="ghost" onClick={() => navigate('/receiving')}>
              View all
            </Button>
          </div>

          {data.pendingDecisions.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="Nothing waiting. All decisions are approved."
              help="New trucks added to the queue will appear here for review."
            />
          ) : (
            <div className="flex flex-col gap-3">
              {data.pendingDecisions.map((dec, idx) => {
                const load = data.loadsById[dec.loadId];
                if (!load) return null;
                const risk = data.loadRisks[dec.loadId] ?? 0;
                const roomNote = dec.roomId ? ` (${dec.roomId})` : '';

                return (
                  <motion.div
                    key={dec.id}
                    initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: prefersReduced ? 0 : 0.26,
                      delay: prefersReduced ? 0 : Math.min(idx, 9) * 0.05,
                      ease: [0.2, 0.8, 0.2, 1],
                    }}
                    className="p-3 rounded-btn bg-paper/60 border border-surface-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-semibold text-ink tabular-nums" dir="ltr">
                        {load.id} · {load.crop.charAt(0).toUpperCase() + load.crop.slice(1)} · {load.tons} t
                      </span>
                      <RiskBadge risk={risk} />
                      <Badge variant="surface">
                        {t(`decisions.${dec.action}`)}
                        {roomNote}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        variant="primary"
                        loading={approvingId === dec.id}
                        onClick={() => void handleApprove(dec.id)}
                      >
                        {t('actions.approve')}
                      </Button>
                      <Button
                        variant="secondary"
                        onClick={() => navigate(`/receiving?load=${load.id}`)}
                      >
                        {t('actions.open')}
                      </Button>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </Card>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Next-week alerts */}
        <section aria-labelledby="home-alerts-heading">
          <Card panel className="h-full">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 id="home-alerts-heading" className="text-section-title text-ink m-0">
                Next-week alerts
              </h2>
              <Button variant="ghost" onClick={() => navigate('/radar')}>
                Open Radar
              </Button>
            </div>
            {data.deficits.length === 0 ? (
              <p className="text-secondary m-0">No forecast deficits open.</p>
            ) : (
              <div className="flex flex-col gap-3">
                {data.deficits.map((def) => (
                  <div
                    key={`${def.region}-${def.week}`}
                    className="p-3 rounded-btn bg-paper/60 border border-surface-2 flex flex-col gap-2"
                  >
                    <div className="font-semibold text-ink">
                      {def.region} · {def.week} ·{' '}
                      <span className="text-accent" dir="ltr">
                        +{def.differenceTons} t over capacity
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="primary"
                        onClick={() => openBookModal(def.region, def.week, def.differenceTons)}
                      >
                        {t('actions.preBookRooms')}
                      </Button>
                      <Button
                        variant="secondary"
                        onClick={() => setRouteTarget({ region: def.region, week: def.week, over: def.differenceTons })}
                      >
                        {t('actions.routeToPlant')}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </section>

        {/* Room capacity bars */}
        <section aria-labelledby="home-rooms-heading">
          <Card panel className="h-full">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 id="home-rooms-heading" className="text-section-title text-ink m-0">
                Room capacity
              </h2>
              <Button variant="ghost" onClick={() => navigate('/rooms')}>
                All rooms
              </Button>
            </div>
            <div className="flex flex-col gap-3">
              {data.rooms.map((room) => {
                const usedTons = Math.max(0, room.capacityTons - room.freeTons);
                const usedPct = Math.round((usedTons / Math.max(1, room.capacityTons)) * 100);
                const freePct = 100 - usedPct;
                const fillClass = freePct < 10 ? 'bg-accent' : 'bg-ink';

                return (
                  <div key={room.id} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[14px]">
                      <span className="font-medium text-ink">
                        {room.id} · {usedPct}% used
                      </span>
                      <span className="text-secondary tabular-nums" dir="ltr">
                        {room.freeTons} t free / {room.capacityTons} t
                      </span>
                    </div>
                    <div className="h-2.5 bg-surface-2 rounded-chip overflow-hidden">
                      <motion.div
                        className={`h-full rounded-chip transition-colors duration-200 ${fillClass}`}
                        initial={prefersReduced ? { width: `${usedPct}%` } : { width: 0 }}
                        animate={{ width: `${usedPct}%` }}
                        transition={
                          prefersReduced
                            ? { duration: 0 }
                            : { duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }
                        }
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        </section>
      </div>

      {/* Floating + New load button on desktop */}
      <div className="hidden md:block fixed bottom-6 end-6 z-20">
        <Button
          variant="primary"
          onClick={() => setAddLoadModalOpen(true)}
          className="shadow-md"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          {t('actions.newLoad')}
        </Button>
      </div>

      {/* Pre-book rooms modal */}
      <Modal
        open={Boolean(bookTarget)}
        onClose={() => setBookTarget(null)}
        title={t('actions.preBookRooms')}
      >
        {bookTarget ? (
          <div className="flex flex-col gap-3">
            <p className="text-body m-0">
              {bookTarget.region} · {bookTarget.week} · Deficit +{bookTarget.over} t
            </p>
            <Select
              label="Candidate cold room"
              value={bookRoomName}
              placeholder="Select a room to pre-book"
              onChange={(e) => setBookRoomName(e.target.value)}
              options={data.rooms.map((r) => ({
                value: r.name,
                label: `${r.name} (${r.region} · ${r.freeTons} t free)`,
              }))}
            />
            <Input
              label="Tons to pre-book"
              type="number"
              min={1}
              value={bookTons}
              onChange={(e) => setBookTons(e.target.value)}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setBookTarget(null)}>
                {t('actions.cancel')}
              </Button>
              <Button variant="primary" loading={modalSaving} onClick={() => void confirmBook()}>
                {t('actions.confirmBooking')}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Route to plant modal */}
      <Modal
        open={Boolean(routeTarget)}
        onClose={() => setRouteTarget(null)}
        title={t('actions.routeToPlant')}
      >
        {routeTarget ? (
          <div className="flex flex-col gap-3">
            <p className="text-body m-0">
              Route {routeTarget.over} t overflow from {routeTarget.region} ({routeTarget.week}):
            </p>
            <div className="flex flex-col gap-2">
              {MOCK_PLANTS.map((plant) => (
                <label
                  key={plant.id}
                  className={`p-3 rounded-btn border cursor-pointer flex items-center justify-between gap-2 ${
                    selectedPlantId === plant.id
                      ? 'border-ink bg-paper/70'
                      : 'border-surface-2 bg-surface'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="home-plant"
                      checked={selectedPlantId === plant.id}
                      onChange={() => setSelectedPlantId(plant.id)}
                    />
                    <div>
                      <div className="font-semibold text-ink">{plant.name}</div>
                      <div className="text-secondary">
                        {plant.region} · {plant.distanceKm} km
                      </div>
                    </div>
                  </div>
                  <span className="text-[13px] font-medium tabular-nums" dir="ltr">
                    {plant.capacityTonsPerDay} t/day
                  </span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setRouteTarget(null)}>
                {t('actions.cancel')}
              </Button>
              <Button variant="primary" loading={modalSaving} onClick={() => void confirmRoute()}>
                {t('actions.confirmRouting')}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Small window previewing the dispatch message sent to the driver */}
      <AnimatePresence>
        {driverMessage ? (
          <DriverMessageWindow
            key={driverMessage.loadId + driverMessage.action}
            message={driverMessage}
            onClose={closeDriverMessage}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
};

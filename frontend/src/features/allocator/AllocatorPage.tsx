import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ChevronDown, ChevronUp, PackageX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { allocate, applyConsolidation, approveAllocation } from '../../api/client';
import type { AllocatorBatch, AllocatorRoomResult, ConsolidationMove, Ripeness } from '../../data/types';
import type { AllocationOutput } from '../../engine/allocator';
import { useAppStore } from '../../store/useAppStore';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { Tabs } from '../../components/ui/Tabs';

export const AllocatorPage: React.FC = () => {
  const { t } = useTranslation();
  const prefersReduced = useReducedMotion();
  const crops = useAppStore((s) => s.crops);
  const pushToast = useAppStore((s) => s.pushToast);

  const [cropId, setCropId] = useState('apple');
  const [tons, setTons] = useState('30');
  const [originWilaya, setOriginWilaya] = useState('Oran');
  const [ripeness, setRipeness] = useState<Ripeness>('green');
  const [durationDays, setDurationDays] = useState('14');
  const [arrivalDate, setArrivalDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [initialLoading, setInitialLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [result, setResult] = useState<AllocationOutput | null>(null);
  const [lastBatch, setLastBatch] = useState<AllocatorBatch | null>(null);
  const [expandedRoomId, setExpandedRoomId] = useState<string | null>(null);
  const [rejectedOpen, setRejectedOpen] = useState(false);
  const [approvingRoomId, setApprovingRoomId] = useState<string | null>(null);
  const [confirmMove, setConfirmMove] = useState<ConsolidationMove | null>(null);
  const [applyingMove, setApplyingMove] = useState(false);

  const selectedCrop = crops.find((c) => c.id === cropId) ?? crops[0];
  const hasRipenessVariants = selectedCrop
    ? selectedCrop.shelfLifeHours.green !== selectedCrop.shelfLifeHours.turning ||
      selectedCrop.shelfLifeHours.turning !== selectedCrop.shelfLifeHours.red
    : false;

  const runSearch = async (batch: AllocatorBatch, skeletonMinMs = 600) => {
    setSearching(true);
    setSearchError('');
    try {
      const start = Date.now();
      const res = await allocate(batch);
      const elapsed = Date.now() - start;
      if (elapsed < skeletonMinMs) {
        await new Promise((r) => setTimeout(r, skeletonMinMs - elapsed));
      }
      setResult(res);
      setLastBatch(batch);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Unable to search cold rooms.');
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      setInitialLoading(false);
      void runSearch(
        {
          crop: cropId,
          tons: Number(tons),
          originWilaya,
          ripeness,
          durationDays: Number(durationDays),
          arrivalDate,
        },
        400
      );
    }, 400);
    return () => clearTimeout(timer);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    const tonsNum = Number(tons);
    const daysNum = Number(durationDays);

    if (!tons || Number.isNaN(tonsNum) || tonsNum < 1) {
      nextErrors.tons = 'Enter at least 1 ton.';
    }
    if (!durationDays || Number.isNaN(daysNum) || daysNum < 1 || daysNum > 120) {
      nextErrors.durationDays = 'Duration must be between 1 and 120 days.';
    }
    if (!arrivalDate) {
      nextErrors.arrivalDate = 'Select an arrival date.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    await runSearch(
      {
        crop: cropId,
        tons: Math.round(tonsNum),
        originWilaya,
        ripeness: hasRipenessVariants ? ripeness : 'green',
        durationDays: Math.round(daysNum),
        arrivalDate,
      },
      600
    );
  };

  const handleApproveRoom = async (roomRes: AllocatorRoomResult) => {
    if (!lastBatch) return;
    setApprovingRoomId(roomRes.room.id);
    try {
      const passport = await approveAllocation(lastBatch, roomRes);
      pushToast({
        message: `Allocated ${lastBatch.tons} t to ${roomRes.room.name} · Passport ${passport.id} created`,
        actionLabel: t('actions.viewPassport'),
        actionHref: `/passports/${passport.id}`,
      });
      await runSearch(lastBatch, 200);
    } catch (err) {
      pushToast({
        message: err instanceof Error ? err.message : 'Failed to approve the allocation.',
      });
    } finally {
      setApprovingRoomId(null);
    }
  };

  const handleApplyMove = async () => {
    if (!confirmMove) return;
    setApplyingMove(true);
    try {
      await applyConsolidation(confirmMove);
      pushToast({
        message: `Moved ${confirmMove.tons} t from ${confirmMove.fromRoomId} to ${confirmMove.toRoomId} (simulated)`,
      });
      setConfirmMove(null);
      if (lastBatch) await runSearch(lastBatch, 200);
    } catch (err) {
      pushToast({
        message: err instanceof Error ? err.message : 'Failed to apply the consolidation move.',
      });
    } finally {
      setApplyingMove(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <p className="text-body text-muted m-0">Where should this batch go?</p>

      <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-5 items-start">
        {/* Form Card */}
        <Card panel>
          <h2 className="text-section-title text-ink m-0 mb-3">Batch parameters</h2>
          <form onSubmit={handleSubmit} className="flex flex-col gap-3" noValidate>
            <Select
              label="Crop"
              value={cropId}
              onChange={(e) => setCropId(e.target.value)}
              options={crops.map((c) => ({ value: c.id, label: c.name }))}
            />

            <Input
              label="Tons"
              type="number"
              min={1}
              value={tons}
              error={errors.tons}
              onChange={(e) => {
                setTons(e.target.value);
                setErrors((p) => ({ ...p, tons: '' }));
              }}
            />

            <Select
              label="Origin wilaya"
              value={originWilaya}
              onChange={(e) => setOriginWilaya(e.target.value)}
              options={[
                { value: 'Batna', label: 'Batna' },
                { value: 'El Oued', label: 'El Oued' },
                { value: 'Ain Defla', label: 'Ain Defla' },
                { value: 'Oran', label: 'Oran' },
              ]}
            />

            {hasRipenessVariants ? (
              <div className="flex flex-col gap-1">
                <span className="text-[13px] font-medium text-ink">Ripeness</span>
                <Tabs
                  activeId={ripeness}
                  onChange={(id) => setRipeness(id as Ripeness)}
                  items={[
                    { id: 'green', label: 'Green' },
                    { id: 'turning', label: 'Turning' },
                    { id: 'red', label: 'Red' },
                  ]}
                />
              </div>
            ) : null}

            <Input
              label="Storage duration (days, 1–120)"
              type="number"
              min={1}
              max={120}
              value={durationDays}
              error={errors.durationDays}
              onChange={(e) => {
                setDurationDays(e.target.value);
                setErrors((p) => ({ ...p, durationDays: '' }));
              }}
            />

            <Input
              label="Arrival date"
              type="date"
              value={arrivalDate}
              error={errors.arrivalDate}
              onChange={(e) => {
                setArrivalDate(e.target.value);
                setErrors((p) => ({ ...p, arrivalDate: '' }));
              }}
            />

            <Button type="submit" variant="primary" loading={searching} className="mt-1">
              {t('actions.findBestRooms')}
            </Button>
          </form>
        </Card>

        {/* Results Column */}
        <div className="flex flex-col gap-4">
          <Card panel>
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
              <h2 className="text-section-title text-ink m-0">Recommended rooms</h2>
              <span className="text-secondary">
                Cost minimisation (mock of the MILP solver). Values are assumptions.
              </span>
            </div>

            {searchError && !searching && !initialLoading ? (
              <div className="text-[13px] font-semibold text-accent mb-2" aria-live="polite">
                {searchError}
              </div>
            ) : null}

            {initialLoading || searching ? (
              <div className="flex flex-col gap-3">
                {[1, 2, 3].map((i) => (
                  <Card key={i} className="flex flex-col gap-2">
                    <Skeleton className="h-5 w-48" />
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-10 w-40" />
                  </Card>
                ))}
              </div>
            ) : !result || result.recommended.length === 0 ? (
              <EmptyState
                icon={PackageX}
                title="No eligible cold room for this batch."
                help={
                  result?.rejected.map((r) => `${r.room.id}: ${r.reason}`).join(' · ') ??
                  'Adjust batch size or crop parameters.'
                }
              />
            ) : (
              <div className="flex flex-col gap-3">
                {result.recommended.map((item, idx) => {
                  const isFirst = idx === 0;
                  const isExpanded = expandedRoomId === item.room.id;

                  return (
                    <motion.div
                      key={item.room.id}
                      initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: prefersReduced ? 0 : 0.26,
                        delay: prefersReduced ? 0 : Math.min(idx, 9) * 0.05,
                        ease: [0.2, 0.8, 0.2, 1],
                      }}
                    >
                      <Card selected={isFirst} className="flex flex-col gap-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-ink text-paper text-[13px] font-semibold">
                              #{item.rank}
                            </span>
                            <span className="text-card-title text-ink">{item.room.name}</span>
                            <Badge variant="surface">{item.room.region}</Badge>
                            <Badge variant={item.fit === 'compatible' ? 'ok' : 'medium'}>
                              {item.fitNote}
                            </Badge>
                            {isFirst ? (
                              <Badge variant="ink">Lowest estimated cost</Badge>
                            ) : null}
                          </div>

                          <div className="text-end">
                            <div className="text-[18px] font-bold text-ink tabular-nums" dir="ltr">
                              {item.totalCost.toLocaleString('en-US')} DZD
                            </div>
                            <div className="text-[12px] text-muted">{t('common.assumed')}</div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[13px] bg-paper/60 rounded-btn p-2.5">
                          <div>
                            <div className="text-muted">Transport</div>
                            <div className="font-semibold tabular-nums" dir="ltr">
                              {item.transportCost.toLocaleString('en-US')} DZD
                            </div>
                          </div>
                          <div>
                            <div className="text-muted">Energy &amp; rent</div>
                            <div className="font-semibold tabular-nums" dir="ltr">
                              {item.energyCost.toLocaleString('en-US')} DZD
                            </div>
                          </div>
                          <div>
                            <div className="text-muted">Expected decay loss</div>
                            <div className="font-semibold tabular-nums" dir="ltr">
                              {item.decayLossCost.toLocaleString('en-US')} DZD
                            </div>
                          </div>
                          <div>
                            <div className="text-muted">Shelf-life impact</div>
                            <div className="font-semibold tabular-nums" dir="ltr">
                              {item.shelfLifeImpactDays === 0
                                ? '+0 days'
                                : `${item.shelfLifeImpactDays} days`}
                            </div>
                          </div>
                        </div>

                        <p className="text-[14px] text-ink m-0">{item.reason}</p>

                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="primary"
                            loading={approvingRoomId === item.room.id}
                            onClick={() => void handleApproveRoom(item)}
                          >
                            {t('actions.approveThisRoom')}
                          </Button>
                          <Button
                            variant="secondary"
                            aria-expanded={isExpanded}
                            onClick={() =>
                              setExpandedRoomId(isExpanded ? null : item.room.id)
                            }
                          >
                            {t('actions.details')}
                            {isExpanded ? (
                              <ChevronUp className="w-4 h-4" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="w-4 h-4" aria-hidden="true" />
                            )}
                          </Button>
                        </div>

                        {isExpanded ? (
                          <div className="pt-2 border-t border-surface-2 text-[13px] text-ink flex flex-col gap-1">
                            <div>
                              Room capacity: {item.room.freeTons} t free / {item.room.capacityTons} t total
                              · Temp {item.room.tempC} °C · Humidity {item.room.humidity}%
                            </div>
                            <div>
                              Room contents:{' '}
                              {item.room.contents.length === 0
                                ? 'Empty'
                                : item.room.contents
                                    .map((c) => `${c.crop} (${c.tons} t)`)
                                    .join(', ')}
                            </div>
                            <div className="text-muted">
                              All cost figures are synthetic assumptions for hackathon evaluation.
                            </div>
                          </div>
                        ) : null}
                      </Card>
                    </motion.div>
                  );
                })}
              </div>
            )}

            {/* Collapsible Rejected rooms */}
            {result && result.rejected.length > 0 ? (
              <div className="mt-4 pt-3 border-t border-surface-2">
                <button
                  type="button"
                  onClick={() => setRejectedOpen((o) => !o)}
                  aria-expanded={rejectedOpen}
                  className="min-h-[44px] w-full flex items-center justify-between text-[14px] font-semibold text-ink hover:bg-paper/60 px-2 rounded-btn"
                >
                  <span>Rejected rooms ({result.rejected.length})</span>
                  {rejectedOpen ? (
                    <ChevronUp className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
                {rejectedOpen ? (
                  <ul className="mt-2 list-none p-0 m-0 flex flex-col gap-2">
                    {result.rejected.map((rej) => (
                      <li
                        key={rej.room.id}
                        className="p-2.5 rounded-btn bg-paper/60 border border-surface-2 text-[13px] flex flex-wrap justify-between gap-2"
                      >
                        <span className="font-semibold text-ink">
                          {rej.room.name} ({rej.room.region})
                        </span>
                        <span className="text-muted">{rej.reason}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}
          </Card>

          {/* Consolidation moves */}
          <Card panel>
            <h2 className="text-section-title text-ink m-0 mb-2">Consolidation moves</h2>
            {!result || result.consolidations.length === 0 ? (
              <p className="text-secondary m-0">No partial-lot consolidation moves available.</p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {result.consolidations.map((move) => (
                  <div
                    key={move.id}
                    className="p-3 rounded-btn bg-paper/60 border border-surface-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-semibold text-ink">{move.reason}</div>
                      <div className="text-secondary tabular-nums" dir="ltr">
                        Estimated saving: {move.estimatedSavingDzd.toLocaleString('en-US')} DZD (assumed)
                      </div>
                    </div>
                    <Button variant="secondary" onClick={() => setConfirmMove(move)}>
                      {t('actions.apply')}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Confirm consolidation modal */}
      <Modal
        open={Boolean(confirmMove)}
        onClose={() => setConfirmMove(null)}
        title="Confirm consolidation move"
      >
        {confirmMove ? (
          <div className="flex flex-col gap-3">
            <p className="text-body m-0">{confirmMove.reason}.</p>
            <p className="text-secondary m-0">
              Moves are simulated. Estimated energy saving:{' '}
              <span className="font-semibold text-ink" dir="ltr">
                {confirmMove.estimatedSavingDzd.toLocaleString('en-US')} DZD
              </span>
              .
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setConfirmMove(null)}>
                {t('actions.cancel')}
              </Button>
              <Button variant="primary" loading={applyingMove} onClick={() => void handleApplyMove()}>
                {t('actions.confirm')}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
};

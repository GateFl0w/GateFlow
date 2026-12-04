import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { bookRooms, getRadar, routeToPlant } from '../../api/client';
import { MOCK_PLANTS, type ProcessingPlant } from '../../engine/forecast';
import { useAppStore } from '../../store/useAppStore';
import { RadarChart } from '../../components/charts/RadarChart';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { Tabs } from '../../components/ui/Tabs';

type RadarData = Awaited<ReturnType<typeof getRadar>>;

export const RadarPage: React.FC = () => {
  const { t } = useTranslation();
  const pushToast = useAppStore((s) => s.pushToast);
  const bookingsCount = useAppStore((s) => s.radarBookings.length);

  const [crop, setCrop] = useState('all');
  const [regionFilter, setRegionFilter] = useState('all');
  const [horizon, setHorizon] = useState<7 | 14 | 21>(21);
  const [data, setData] = useState<RadarData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Modals
  const [bookModal, setBookModal] = useState<{ region: string; week: string; over: number } | null>(null);
  const [selectedRoomName, setSelectedRoomName] = useState('');
  const [bookTons, setBookTons] = useState('');
  const [routeModal, setRouteModal] = useState<{ region: string; week: string; over: number } | null>(null);
  const [selectedPlantId, setSelectedPlantId] = useState(MOCK_PLANTS[0].id);
  const [submitting, setSubmitting] = useState(false);

  const fetchRadar = useCallback(
    async (isInitial = false) => {
      if (isInitial) setLoading(true);
      setError('');
      try {
        const start = Date.now();
        const res = await getRadar(crop, horizon, regionFilter);
        if (isInitial) {
          const elapsed = Date.now() - start;
          if (elapsed < 400) await new Promise((r) => setTimeout(r, 400 - elapsed));
        }
        setData(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load radar forecast.');
      } finally {
        setLoading(false);
      }
    },
    [crop, horizon, regionFilter]
  );

  useEffect(() => {
    void fetchRadar(data === null);
  }, [fetchRadar, bookingsCount]);

  const openBookModal = (region: string, week: string, over: number) => {
    const candidate = data?.rooms.find((r) => r.region === region) ?? data?.rooms[0];
    setSelectedRoomName(candidate?.name ?? '');
    setBookTons(String(over));
    setBookModal({ region, week, over });
  };

  const handleConfirmBook = async () => {
    if (!bookModal) return;
    if (!selectedRoomName) {
      pushToast({ message: 'Select a cold room to pre-book first.' });
      return;
    }
    setSubmitting(true);
    try {
      const tons = Math.max(1, Number(bookTons) || bookModal.over);
      await bookRooms(bookModal.region, bookModal.week, tons, selectedRoomName);
      pushToast({ message: `Booked ${tons} t in ${selectedRoomName} (simulated)` });
      setBookModal(null);
      await fetchRadar(false);
    } catch (err) {
      pushToast({
        message: err instanceof Error ? err.message : 'Failed to record the booking.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmRoute = async () => {
    if (!routeModal) return;
    setSubmitting(true);
    try {
      const plant: ProcessingPlant =
        MOCK_PLANTS.find((p) => p.id === selectedPlantId) ?? MOCK_PLANTS[0];
      await routeToPlant(routeModal.region, routeModal.week, routeModal.over, plant.name);
      pushToast({ message: `Routed ${routeModal.over} t to ${plant.name} (simulated)` });
      setRouteModal(null);
      await fetchRadar(false);
    } catch (err) {
      pushToast({
        message: err instanceof Error ? err.message : 'Failed to record the routing decision.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-[340px] w-full" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card panel className="flex flex-col items-start gap-3">
        <div className="text-card-title text-accent">{error || 'Unable to load Radar.'}</div>
        <Button variant="primary" onClick={() => void fetchRadar(true)}>
          {t('actions.retry')}
        </Button>
      </Card>
    );
  }

  const openDeficits = data.points.filter((p) => p.isDeficit);
  const summaryText =
    openDeficits.length > 0
      ? `Capacity deficits flagged: ${Array.from(
          new Set(openDeficits.map((d) => `${d.region} (${d.week})`))
        ).join(', ')}.`
      : 'All filtered regions remain within cold storage capacity over this horizon.';

  return (
    <div className="flex flex-col gap-5">
      <p className="text-body text-muted m-0">
        Will we run out of cold space in 21 days?
      </p>

      {/* Filters bar */}
      <Card className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <Select
            label="Crop"
            value={crop}
            onChange={(e) => setCrop(e.target.value)}
            options={[
              { value: 'all', label: 'All crops' },
              { value: 'tomato', label: 'Tomato' },
              { value: 'potato', label: 'Potato' },
              { value: 'apple', label: 'Apple' },
            ]}
          />
          <Select
            label="Region"
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All regions' },
              ...data.regions.map((r) => ({ value: r.name, label: r.name })),
            ]}
          />
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-[13px] font-medium text-ink">Horizon</span>
          <Tabs
            activeId={String(horizon)}
            onChange={(id) => setHorizon(Number(id) as 7 | 14 | 21)}
            items={[
              { id: '7', label: '7 days' },
              { id: '14', label: '14 days' },
              { id: '21', label: '21 days' },
            ]}
          />
        </div>
      </Card>

      {/* Main Radar Chart */}
      <Card panel>
        <h2 className="text-section-title text-ink m-0 mb-3">
          Predicted harvest waves vs cold capacity
        </h2>
        <RadarChart points={data.points} weeks={data.weeks} summaryText={summaryText} />
      </Card>

      {/* Model vs Naive Baseline Card */}
      <Card panel>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-center">
          <div className="flex flex-col gap-2">
            <h2 className="text-section-title text-ink m-0">
              Forecast model vs naive baseline
            </h2>
            <div className="flex items-center gap-6 mt-1">
              <div>
                <div className="text-secondary">ML model mean error</div>
                <div className="text-big-number text-ink tabular-nums" dir="ltr">
                  {data.mlMeanErrorPct}%
                </div>
              </div>
              <div>
                <div className="text-secondary">Naive baseline</div>
                <div className="text-big-number text-muted tabular-nums" dir="ltr">
                  {data.naiveMeanErrorPct}%
                </div>
              </div>
            </div>
            <p className="text-secondary m-0">
              Synthetic evaluation, 12 past weeks. NDVI, weather and planting data are synthetic.
            </p>
          </div>

          <div className="lg:col-span-2 h-[150px]" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.evalSeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <XAxis dataKey="week" tick={{ fontSize: 11, fill: '#22333b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#22333b' }} />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="actual"
                  name="Actual (synthetic)"
                  stroke="#22333b"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="ml"
                  name="ML model"
                  stroke="#7a1f2e"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="naive"
                  name="Naive baseline"
                  stroke="#4a5a62"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </Card>

      {/* Deficit Table */}
      <Card panel>
        <h2 className="text-section-title text-ink m-0 mb-3">Predicted capacity deficits</h2>
        {data.deficits.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title="No deficit predicted for this selection."
            help="Try expanding the horizon to 21 days or selecting All regions."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-[14px] border-collapse">
              <thead>
                <tr className="border-b border-surface-2 text-muted">
                  <th scope="col" className="p-2.5 text-start font-semibold">
                    Region
                  </th>
                  <th scope="col" className="p-2.5 text-start font-semibold">
                    Week
                  </th>
                  <th scope="col" className="p-2.5 text-end font-semibold">
                    Predicted t
                  </th>
                  <th scope="col" className="p-2.5 text-end font-semibold">
                    Capacity t
                  </th>
                  <th scope="col" className="p-2.5 text-end font-semibold">
                    Over t
                  </th>
                  <th scope="col" className="p-2.5 text-start font-semibold">
                    Recommendation
                  </th>
                  <th scope="col" className="p-2.5 text-end font-semibold">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.deficits.map((row) => (
                  <tr key={`${row.region}-${row.week}`} className="border-b border-surface-2">
                    <td className="p-2.5 font-semibold">{row.region}</td>
                    <td className="p-2.5">{row.week}</td>
                    <td className="p-2.5 text-end tabular-nums" dir="ltr">
                      {row.predictedTons.toLocaleString('en-US')}
                    </td>
                    <td className="p-2.5 text-end tabular-nums" dir="ltr">
                      {row.capacityTons.toLocaleString('en-US')}
                    </td>
                    <td className="p-2.5 text-end tabular-nums font-semibold text-accent" dir="ltr">
                      +{row.differenceTons}
                    </td>
                    <td className="p-2.5">
                      <div className="flex items-center gap-2">
                        {row.status === 'booked' ? (
                          <Badge variant="ok">Booked</Badge>
                        ) : row.status === 'routed' ? (
                          <Badge variant="ok">Routed</Badge>
                        ) : null}
                        <span>{row.recommendation}</span>
                      </div>
                    </td>
                    <td className="p-2.5">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="primary"
                          onClick={() => openBookModal(row.region, row.week, row.differenceTons)}
                        >
                          {t('actions.preBookRooms')}
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() =>
                            setRouteModal({
                              region: row.region,
                              week: row.week,
                              over: row.differenceTons,
                            })
                          }
                        >
                          {t('actions.routeToPlant')}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Pre-book modal */}
      <Modal
        open={Boolean(bookModal)}
        onClose={() => setBookModal(null)}
        title={t('actions.preBookRooms')}
      >
        {bookModal ? (
          <div className="flex flex-col gap-3">
            <p className="text-body m-0">
              {bookModal.region} · {bookModal.week} · Deficit +{bookModal.over} t
            </p>
            <Select
              label="Candidate room"
              value={selectedRoomName}
              placeholder="Select a room to pre-book"
              onChange={(e) => setSelectedRoomName(e.target.value)}
              options={data.rooms.map((r) => ({
                value: r.name,
                label: `${r.name} (${r.region} · ${r.freeTons} t free)`,
              }))}
            />
            <Input
              label="Tons to book"
              type="number"
              min={1}
              value={bookTons}
              onChange={(e) => setBookTons(e.target.value)}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setBookModal(null)}>
                {t('actions.cancel')}
              </Button>
              <Button variant="primary" loading={submitting} onClick={() => void handleConfirmBook()}>
                {t('actions.confirmBooking')}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Route to plant modal */}
      <Modal
        open={Boolean(routeModal)}
        onClose={() => setRouteModal(null)}
        title={t('actions.routeToPlant')}
      >
        {routeModal ? (
          <div className="flex flex-col gap-3">
            <p className="text-body m-0">
              Route {routeModal.over} t from {routeModal.region} ({routeModal.week}) to a processing plant:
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
                      name="radar-plant"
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
              <Button variant="secondary" onClick={() => setRouteModal(null)}>
                {t('actions.cancel')}
              </Button>
              <Button variant="primary" loading={submitting} onClick={() => void handleConfirmRoute()}>
                {t('actions.confirmRouting')}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
};

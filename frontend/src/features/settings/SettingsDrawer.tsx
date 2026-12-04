import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { resetDefaultProfiles, resetDemo, saveSettings } from '../../api/client';
import type { AppSettings, CropProfile, EthyleneClass } from '../../data/types';
import { useAppStore } from '../../store/useAppStore';
import { Button } from '../../components/ui/Button';
import { Drawer } from '../../components/ui/Drawer';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Tabs } from '../../components/ui/Tabs';

export const SettingsDrawer: React.FC = () => {
  const { t } = useTranslation();
  const open = useAppStore((s) => s.settingsDrawerOpen);
  const setOpen = useAppStore((s) => s.setSettingsDrawerOpen);
  const storeCrops = useAppStore((s) => s.crops);
  const storeSettings = useAppStore((s) => s.settings);
  const pushToast = useAppStore((s) => s.pushToast);

  const [tab, setTab] = useState<'profiles' | 'loss' | 'assumptions'>('profiles');
  const [selectedCropId, setSelectedCropId] = useState('tomato');
  const [draftCrops, setDraftCrops] = useState<CropProfile[]>(() => structuredClone(storeCrops));
  const [draftSettings, setDraftSettings] = useState<AppSettings>(() => ({ ...storeSettings }));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  // Sync drafts from the store only when the drawer opens. Store updates that
  // happen while the drawer is open (board recompute, etc.) must not overwrite
  // the user's unsaved edits.
  const prevOpenRef = React.useRef(false);
  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setDraftCrops(structuredClone(storeCrops));
      setDraftSettings({ ...storeSettings });
      setDirty(false);
    }
    prevOpenRef.current = open;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const activeCrop = draftCrops.find((c) => c.id === selectedCropId) ?? draftCrops[0];

  const updateActiveCrop = (updater: (crop: CropProfile) => CropProfile) => {
    if (!activeCrop) return;
    setDirty(true);
    setDraftCrops((prev) =>
      prev.map((c) => (c.id === activeCrop.id ? updater(c) : c))
    );
  };

  const handleSave = async () => {
    if (!activeCrop) return;
    if (activeCrop.tempMin > activeCrop.tempMax) {
      pushToast({ message: `${activeCrop.name}: temp min must be ≤ temp max.` });
      return;
    }
    if (activeCrop.humidityMin > activeCrop.humidityMax) {
      pushToast({ message: `${activeCrop.name}: humidity min must be ≤ humidity max.` });
      return;
    }
    setSaving(true);
    try {
      // Keep loss tables monotonic in risk so the planner's interpolation behaves.
      const normalizedCrops = draftCrops.map((c) => ({
        ...c,
        lossTable: [...c.lossTable].sort((a, b) => a[0] - b[0]),
      }));
      await saveSettings(normalizedCrops, draftSettings);
      setDraftCrops(normalizedCrops);
      setDirty(false);
      pushToast({ message: 'Settings saved and board recomputed.' });
      setOpen(false);
    } catch (err) {
      pushToast({
        message: err instanceof Error ? err.message : 'Failed to save settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    setSaving(true);
    try {
      const res = await resetDefaultProfiles();
      setDraftCrops(structuredClone(res.crops));
      setDraftSettings({ ...res.settings });
      setDirty(false);
      pushToast({ message: 'Crop profiles and assumptions reset to defaults.' });
    } catch (err) {
      pushToast({
        message: err instanceof Error ? err.message : 'Failed to reset to defaults.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleResetDemo = async () => {
    setSaving(true);
    try {
      await resetDemo();
      setDirty(false);
      setOpen(false);
      pushToast({ message: 'Demo state reset to initial seed data.' });
    } catch (err) {
      pushToast({
        message: err instanceof Error ? err.message : 'Failed to reset the demo state.',
      });
    } finally {
      setSaving(false);
    }
  };

  if (!activeCrop) return null;

  const lossChartData = activeCrop.lossTable.map(([risk, lossPct]) => ({
    risk,
    lossPct,
  }));

  return (
    <Drawer
      open={open}
      onClose={() => setOpen(false)}
      title={t('nav.settings')}
      isDirty={dirty}
    >
      <div className="flex flex-col gap-4">
        <Tabs
          activeId={tab}
          onChange={(id) => setTab(id as 'profiles' | 'loss' | 'assumptions')}
          items={[
            { id: 'profiles', label: 'Crop profiles' },
            { id: 'loss', label: 'Loss table' },
            { id: 'assumptions', label: 'Assumptions' },
          ]}
        />

        {tab === 'profiles' ? (
          <div className="flex flex-col gap-3">
            <Select
              label="Crop"
              value={activeCrop.id}
              onChange={(e) => setSelectedCropId(e.target.value)}
              options={draftCrops.map((c) => ({ value: c.id, label: c.name }))}
            />

            <div className="grid grid-cols-3 gap-2">
              <Input
                label="Green (h)"
                type="number"
                min={1}
                value={activeCrop.shelfLifeHours.green}
                onChange={(e) => {
                  const val = Math.max(1, Number(e.target.value) || 1);
                  updateActiveCrop((c) => ({
                    ...c,
                    shelfLifeHours: { ...c.shelfLifeHours, green: val },
                  }));
                }}
              />
              <Input
                label="Turning (h)"
                type="number"
                min={1}
                value={activeCrop.shelfLifeHours.turning}
                onChange={(e) => {
                  const val = Math.max(1, Number(e.target.value) || 1);
                  updateActiveCrop((c) => ({
                    ...c,
                    shelfLifeHours: { ...c.shelfLifeHours, turning: val },
                  }));
                }}
              />
              <Input
                label="Red (h)"
                type="number"
                min={1}
                value={activeCrop.shelfLifeHours.red}
                onChange={(e) => {
                  const val = Math.max(1, Number(e.target.value) || 1);
                  updateActiveCrop((c) => ({
                    ...c,
                    shelfLifeHours: { ...c.shelfLifeHours, red: val },
                  }));
                }}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Input
                label="Heat sensitivity"
                type="number"
                step="0.1"
                min={0.1}
                value={activeCrop.heatSensitivity}
                onChange={(e) => {
                  const val = Math.max(0.1, Number(e.target.value) || 0.1);
                  updateActiveCrop((c) => ({ ...c, heatSensitivity: val }));
                }}
              />
              <Input
                label="Price / ton (DZD)"
                type="number"
                min={1000}
                step={500}
                value={activeCrop.pricePerTon}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value) || 0);
                  updateActiveCrop((c) => ({ ...c, pricePerTon: val }));
                }}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Input
                label="Temp min (°C)"
                type="number"
                value={activeCrop.tempMin}
                onChange={(e) => {
                  const val = Number(e.target.value) || 0;
                  updateActiveCrop((c) => ({ ...c, tempMin: val }));
                }}
              />
              <Input
                label="Temp max (°C)"
                type="number"
                value={activeCrop.tempMax}
                onChange={(e) => {
                  const val = Number(e.target.value) || 0;
                  updateActiveCrop((c) => ({ ...c, tempMax: val }));
                }}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Input
                label="Humidity min (%)"
                type="number"
                min={0}
                max={100}
                value={activeCrop.humidityMin}
                onChange={(e) => {
                  const val = Number(e.target.value) || 0;
                  updateActiveCrop((c) => ({ ...c, humidityMin: val }));
                }}
              />
              <Input
                label="Humidity max (%)"
                type="number"
                min={0}
                max={100}
                value={activeCrop.humidityMax}
                onChange={(e) => {
                  const val = Number(e.target.value) || 0;
                  updateActiveCrop((c) => ({ ...c, humidityMax: val }));
                }}
              />
            </div>

            <Select
              label="Ethylene class"
              value={activeCrop.ethylene}
              onChange={(e) =>
                updateActiveCrop((c) => ({ ...c, ethylene: e.target.value as EthyleneClass }))
              }
              options={[
                { value: 'emitter', label: 'Emitter' },
                { value: 'sensitive', label: 'Sensitive' },
                { value: 'neutral', label: 'Neutral' },
              ]}
            />
          </div>
        ) : null}

        {tab === 'loss' ? (
          <div className="flex flex-col gap-3">
            <Select
              label="Crop curve"
              value={activeCrop.id}
              onChange={(e) => setSelectedCropId(e.target.value)}
              options={draftCrops.map((c) => ({ value: c.id, label: c.name }))}
            />

            <div className="h-[150px] border border-surface-2 rounded-btn p-2 bg-paper/40" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={lossChartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <XAxis dataKey="risk" tick={{ fontSize: 11, fill: '#22333b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#22333b' }} unit="%" />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="lossPct"
                    stroke="#7a1f2e"
                    strokeWidth={2}
                    dot={{ r: 3, fill: '#7a1f2e' }}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>

            <div className="border border-surface-2 rounded-btn overflow-hidden">
              <table className="w-full text-[14px] border-collapse">
                <thead>
                  <tr className="bg-surface-2/60">
                    <th scope="col" className="p-2 text-start font-semibold">
                      Risk (0–1)
                    </th>
                    <th scope="col" className="p-2 text-start font-semibold">
                      Loss (%)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {activeCrop.lossTable.map(([riskVal, lossPct], idx) => (
                    <tr key={idx} className="border-t border-surface-2">
                      <td className="p-1.5">
                        <input
                          type="number"
                          step="0.1"
                          min={0}
                          max={1}
                          aria-label={`Risk threshold row ${idx + 1}`}
                          value={riskVal}
                          onChange={(e) => {
                            const nextRisk = Math.max(0, Math.min(1, Number(e.target.value) || 0));
                            updateActiveCrop((c) => ({
                              ...c,
                              lossTable: c.lossTable.map((row, i) =>
                                i === idx ? [nextRisk, row[1]] : row
                              ),
                            }));
                          }}
                          className="w-full min-h-[38px] px-2 rounded bg-paper/40 border border-surface-2 tabular-nums"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          aria-label={`Loss percent row ${idx + 1}`}
                          value={lossPct}
                          onChange={(e) => {
                            const nextLoss = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                            updateActiveCrop((c) => ({
                              ...c,
                              lossTable: c.lossTable.map((row, i) =>
                                i === idx ? [row[0], nextLoss] : row
                              ),
                            }));
                          }}
                          className="w-full min-h-[38px] px-2 rounded bg-paper/40 border border-surface-2 tabular-nums"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {tab === 'assumptions' ? (
          <div className="flex flex-col gap-3">
            <div className="p-3 rounded-btn bg-accent-tint border border-accent/30 text-[13px] font-semibold text-ink">
              All DZD values are assumptions until a real site confirms them.
            </div>
            <Input
              label="Yard temperature (°C)"
              type="number"
              min={0}
              max={55}
              value={draftSettings.yardTempC}
              onChange={(e) => {
                setDirty(true);
                setDraftSettings((s) => ({ ...s, yardTempC: Number(e.target.value) || 0 }));
              }}
            />
            <Input
              label="Nominal factory capacity (t/h)"
              type="number"
              min={10}
              max={500}
              value={draftSettings.nominalTph}
              onChange={(e) => {
                setDirty(true);
                setDraftSettings((s) => ({
                  ...s,
                  nominalTph: Math.max(1, Number(e.target.value) || 1),
                }));
              }}
            />
            <Input
              label="Transport cost (DZD/t/km)"
              type="number"
              min={1}
              value={draftSettings.transportPerTonKm}
              onChange={(e) => {
                setDirty(true);
                setDraftSettings((s) => ({
                  ...s,
                  transportPerTonKm: Math.max(0, Number(e.target.value) || 0),
                }));
              }}
            />
            <Input
              label="DIVERT factor (0 to 1)"
              type="number"
              step="0.05"
              min={0.1}
              max={1}
              value={draftSettings.divertFactor}
              onChange={(e) => {
                setDirty(true);
                setDraftSettings((s) => ({
                  ...s,
                  divertFactor: Math.max(0.1, Math.min(1, Number(e.target.value) || 0.5)),
                }));
              }}
            />
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-surface-2">
          <Button variant="primary" loading={saving} onClick={handleSave}>
            {t('actions.save')}
          </Button>
          <Button variant="secondary" disabled={saving} onClick={handleResetDefaults}>
            {t('actions.resetDefaults')}
          </Button>
          <Button variant="ghost" disabled={saving} onClick={handleResetDemo}>
            {t('actions.resetDemo')}
          </Button>
        </div>
      </div>
    </Drawer>
  );
};

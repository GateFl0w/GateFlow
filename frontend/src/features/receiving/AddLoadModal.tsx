import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { addLoad } from '../../api/client';
import type { Ripeness } from '../../data/types';
import { useAppStore } from '../../store/useAppStore';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Select } from '../../components/ui/Select';

export interface AddLoadModalProps {
  initialDraft?: {
    crop?: string;
    tons?: number;
    ripeness?: Ripeness;
    originWilaya?: string;
    expectedArrivalHours?: number;
  } | null;
  onAdded?: () => void;
}

export const AddLoadModal: React.FC<AddLoadModalProps> = ({ initialDraft, onAdded }) => {
  const { t } = useTranslation();
  const open = useAppStore((s) => s.addLoadModalOpen);
  const setOpen = useAppStore((s) => s.setAddLoadModalOpen);
  const crops = useAppStore((s) => s.crops);
  const pushToast = useAppStore((s) => s.pushToast);

  const [crop, setCrop] = useState('tomato');
  const [tons, setTons] = useState('24');
  const [ripeness, setRipeness] = useState<Ripeness>('turning');
  const [hoursSinceHarvest, setHoursSinceHarvest] = useState('4');
  const [originWilaya, setOriginWilaya] = useState('Ain Defla');
  const [expectedArrivalHours, setExpectedArrivalHours] = useState('0');
  const [customId, setCustomId] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState('');
  const [dirty, setDirty] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setCrop(initialDraft?.crop ?? 'tomato');
      setTons(String(initialDraft?.tons ?? 24));
      setRipeness(initialDraft?.ripeness ?? 'turning');
      setHoursSinceHarvest('4');
      setOriginWilaya(initialDraft?.originWilaya ?? 'Ain Defla');
      setExpectedArrivalHours(String(initialDraft?.expectedArrivalHours ?? 0));
      setCustomId('');
      setErrors({});
      setServerError('');
      setDirty(false);
    }
  }, [open, initialDraft]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    const tonsNum = Number(tons);
    const hoursNum = Number(hoursSinceHarvest);
    const arrivalNum = Number(expectedArrivalHours);

    if (!tons || Number.isNaN(tonsNum) || tonsNum < 1) {
      nextErrors.tons = 'Enter at least 1 ton.';
    }
    if (hoursSinceHarvest === '' || Number.isNaN(hoursNum) || hoursNum < 0) {
      nextErrors.hours = 'Hours since harvest cannot be negative.';
    }
    if (expectedArrivalHours === '' || Number.isNaN(arrivalNum) || arrivalNum < 0) {
      nextErrors.arrival = 'Expected arrival cannot be negative.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    setServerError('');
    try {
      const res = await addLoad({
        id: customId.trim() || undefined,
        crop,
        tons: Math.round(tonsNum),
        originWilaya,
        ripeness,
        hoursSinceHarvest: hoursNum,
        expectedArrivalHours: arrivalNum,
      });
      setDirty(false);
      setOpen(false);
      pushToast({ message: `Load ${res.load.id} added` });
      onAdded?.();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to add load.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => setOpen(false)}
      title="New incoming load"
      isDirty={dirty}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-3" noValidate>
        {serverError ? (
          <div
            role="alert"
            className="p-3 rounded-btn bg-accent-tint border border-accent text-[13px] font-semibold text-accent"
          >
            {serverError}
          </div>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            label="Crop"
            value={crop}
            onChange={(e) => {
              setDirty(true);
              setCrop(e.target.value);
            }}
            options={crops.map((c) => ({ value: c.id, label: c.name }))}
          />
          <Input
            label="Tons"
            type="number"
            min={1}
            value={tons}
            error={errors.tons}
            onChange={(e) => {
              setDirty(true);
              setTons(e.target.value);
              setErrors((prev) => ({ ...prev, tons: '' }));
            }}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            label="Ripeness"
            value={ripeness}
            onChange={(e) => {
              setDirty(true);
              setRipeness(e.target.value as Ripeness);
            }}
            options={[
              { value: 'green', label: 'Green' },
              { value: 'turning', label: 'Turning' },
              { value: 'red', label: 'Red' },
            ]}
          />
          <Input
            label="Hours since harvest"
            type="number"
            min={0}
            step="0.5"
            value={hoursSinceHarvest}
            error={errors.hours}
            onChange={(e) => {
              setDirty(true);
              setHoursSinceHarvest(e.target.value);
              setErrors((prev) => ({ ...prev, hours: '' }));
            }}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            label="Origin wilaya"
            value={originWilaya}
            onChange={(e) => {
              setDirty(true);
              setOriginWilaya(e.target.value);
            }}
            options={[
              { value: 'Ain Defla', label: 'Ain Defla' },
              { value: 'Batna', label: 'Batna' },
              { value: 'El Oued', label: 'El Oued' },
              { value: 'Oran', label: 'Oran' },
            ]}
          />
          <Input
            label="Expected arrival (h, 0 = at gate)"
            type="number"
            min={0}
            step="0.5"
            value={expectedArrivalHours}
            error={errors.arrival}
            onChange={(e) => {
              setDirty(true);
              setExpectedArrivalHours(e.target.value);
              setErrors((prev) => ({ ...prev, arrival: '' }));
            }}
          />
        </div>

        <Input
          label="Load ID (optional, auto-assigned if blank)"
          placeholder="e.g. L-107"
          value={customId}
          onChange={(e) => {
            setDirty(true);
            setCustomId(e.target.value);
          }}
        />

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={() => setOpen(false)}>
            {t('actions.cancel')}
          </Button>
          <Button type="submit" variant="primary" loading={submitting}>
            {t('actions.addToQueue')}
          </Button>
        </div>
      </form>
    </Modal>
  );
};

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { addLoad, parseWhatsApp } from '../../api/client';
import type { Ripeness } from '../../data/types';
import { useAppStore } from '../../store/useAppStore';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';

export interface WhatsAppParserPanelProps {
  onLoadConfirmed: () => void;
}

export const WhatsAppParserPanel: React.FC<WhatsAppParserPanelProps> = ({ onLoadConfirmed }) => {
  const { t } = useTranslation();
  const pushToast = useAppStore((s) => s.pushToast);
  const crops = useAppStore((s) => s.crops);

  const [message, setMessage] = useState(
    'Salam, 28 t red tomato from Ain Defla ready in 2 hours'
  );
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);

  const [draft, setDraft] = useState<{
    crop: string;
    tons: number;
    ripeness: Ripeness;
    expectedArrivalHours: number;
    originWilaya: string;
    readyPhrase: string;
  } | null>(null);

  const handleRead = async () => {
    if (!message.trim()) return;
    setParsing(true);
    try {
      const parsed = await parseWhatsApp(message);
      setDraft(parsed);
      setEditing(false);
    } catch (err) {
      pushToast({
        message: err instanceof Error ? err.message : 'Failed to read the message.',
      });
    } finally {
      setParsing(false);
    }
  };

  const handleConfirm = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const res = await addLoad({
        crop: draft.crop,
        tons: draft.tons,
        ripeness: draft.ripeness,
        originWilaya: draft.originWilaya,
        hoursSinceHarvest: 2,
        expectedArrivalHours: draft.expectedArrivalHours,
      });
      pushToast({ message: `Load ${res.load.id} added from message draft` });
      setDraft(null);
      setEditing(false);
      onLoadConfirmed();
    } catch (err) {
      pushToast({
        message: err instanceof Error ? err.message : 'Failed to add the load from the draft.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor="whatsapp-paste-input" className="text-[13px] font-medium text-ink">
          Paste a message (English, French, or Arabic digits)
        </label>
        <textarea
          id="whatsapp-paste-input"
          rows={3}
          placeholder="Paste a message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="w-full p-3 rounded-btn bg-paper/50 border border-surface-2 text-ink text-[15px]"
        />
      </div>

      <div>
        <Button variant="secondary" loading={parsing} onClick={() => void handleRead()}>
          {t('actions.readMessage')}
        </Button>
      </div>

      {draft ? (
        <Card className="bg-paper/70 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <Badge variant="medium">Draft. A person must confirm.</Badge>
            <span className="text-secondary">Nothing is saved until Confirm.</span>
          </div>

          {!editing ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[14px]">
              <div>
                <div className="text-secondary">Crop</div>
                <div className="font-semibold capitalize">{draft.crop}</div>
              </div>
              <div>
                <div className="text-secondary">Tons</div>
                <div className="font-semibold tabular-nums" dir="ltr">
                  {draft.tons} t
                </div>
              </div>
              <div>
                <div className="text-secondary">Ripeness</div>
                <div className="font-semibold capitalize">{draft.ripeness}</div>
              </div>
              <div>
                <div className="text-secondary">Ready time</div>
                <div className="font-semibold">{draft.readyPhrase}</div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Crop"
                value={draft.crop}
                onChange={(e) => setDraft({ ...draft, crop: e.target.value })}
                options={crops.map((c) => ({
                  value: c.id,
                  label: c.name.charAt(0).toUpperCase() + c.name.slice(1),
                }))}
              />
              <Input
                label="Tons"
                type="number"
                min={1}
                value={draft.tons}
                onChange={(e) =>
                  setDraft({ ...draft, tons: Math.max(1, Number(e.target.value) || 1) })
                }
              />
              <Select
                label="Ripeness"
                value={draft.ripeness}
                onChange={(e) => setDraft({ ...draft, ripeness: e.target.value as Ripeness })}
                options={[
                  { value: 'green', label: 'Green' },
                  { value: 'turning', label: 'Turning' },
                  { value: 'red', label: 'Red' },
                ]}
              />
              <Input
                label="Arrival in (h)"
                type="number"
                min={0}
                value={draft.expectedArrivalHours}
                onChange={(e) => {
                  const h = Math.max(0, Number(e.target.value) || 0);
                  setDraft({
                    ...draft,
                    expectedArrivalHours: h,
                    readyPhrase: h > 0 ? `Expected in ${h} h` : 'Ready now / at gate',
                  });
                }}
              />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" loading={saving} onClick={() => void handleConfirm()}>
              {t('actions.confirm')}
            </Button>
            <Button variant="secondary" onClick={() => setEditing((v) => !v)}>
              {editing ? 'Done editing' : t('actions.edit')}
            </Button>
          </div>
        </Card>
      ) : null}
    </div>
  );
};

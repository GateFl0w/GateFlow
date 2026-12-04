import React, { useEffect, useState } from 'react';
import { FileCheck2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { getPassports } from '../../api/client';
import type { Passport } from '../../data/types';
import { useAppStore } from '../../store/useAppStore';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input } from '../../components/ui/Input';
import { Skeleton } from '../../components/ui/Skeleton';
import { downloadPassportPdf } from './passportPdf';

export const PassportsListPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const pushToast = useAppStore((s) => s.pushToast);

  const [passports, setPassports] = useState<Passport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');

  const loadPassports = async () => {
    setLoading(true);
    setError('');
    try {
      const start = Date.now();
      const res = await getPassports();
      const elapsed = Date.now() - start;
      if (elapsed < 400) await new Promise((r) => setTimeout(r, 400 - elapsed));
      setPassports(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load passports.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPassports();
  }, []);

  if (loading) {
    return (
      <Card panel className="flex flex-col gap-3">
        <Skeleton className="h-11 w-64" />
        <Skeleton className="h-44 w-full" />
      </Card>
    );
  }

  if (error) {
    return (
      <Card panel className="flex flex-col items-start gap-3">
        <div className="text-card-title text-accent">{error}</div>
        <Button variant="primary" onClick={() => void loadPassports()}>
          {t('actions.retry')}
        </Button>
      </Card>
    );
  }

  if (passports.length === 0) {
    return (
      <EmptyState
        icon={FileCheck2}
        title="Passports appear here when you approve a decision."
        help="Approve a truck on the Receiving Board or allocate a batch to generate a digital cold-chain passport."
        actionLabel="Go to Receiving Board"
        onAction={() => navigate('/receiving')}
      />
    );
  }

  const q = query.trim().toLowerCase();
  const filtered = passports.filter(
    (p) =>
      !q ||
      p.id.toLowerCase().includes(q) ||
      p.crop.toLowerCase().includes(q) ||
      p.origin.toLowerCase().includes(q) ||
      (p.roomId ?? '').toLowerCase().includes(q)
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="max-w-sm">
        <Input
          label={t('common.search')}
          placeholder="Search by ID, crop, origin, room..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <Card panel>
        <div className="overflow-x-auto">
          <table className="w-full text-start text-[14px] border-collapse">
            <thead>
              <tr className="border-b border-surface-2 text-muted">
                <th scope="col" className="p-2.5 text-start font-semibold">
                  ID
                </th>
                <th scope="col" className="p-2.5 text-start font-semibold">
                  Crop
                </th>
                <th scope="col" className="p-2.5 text-end font-semibold">
                  Tons
                </th>
                <th scope="col" className="p-2.5 text-start font-semibold">
                  Origin
                </th>
                <th scope="col" className="p-2.5 text-start font-semibold">
                  Entry time
                </th>
                <th scope="col" className="p-2.5 text-start font-semibold">
                  Shelf-life ceiling
                </th>
                <th scope="col" className="p-2.5 text-start font-semibold">
                  Planned exit
                </th>
                <th scope="col" className="p-2.5 text-start font-semibold">
                  Room
                </th>
                <th scope="col" className="p-2.5 text-end font-semibold">
                  Action
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id} className="border-b border-surface-2">
                  <td className="p-2.5 font-semibold tabular-nums" dir="ltr">
                    {p.id}
                  </td>
                  <td className="p-2.5">{p.crop}</td>
                  <td className="p-2.5 text-end tabular-nums" dir="ltr">
                    {p.tons} t
                  </td>
                  <td className="p-2.5">{p.origin}</td>
                  <td className="p-2.5 tabular-nums" dir="ltr">
                    {p.entryTime}
                  </td>
                  <td className="p-2.5 tabular-nums" dir="ltr">
                    {p.shelfLifeCeiling}
                  </td>
                  <td className="p-2.5 tabular-nums" dir="ltr">
                    {p.plannedExit}
                  </td>
                  <td className="p-2.5">{p.roomId ?? 'Direct line'}</td>
                  <td className="p-2.5">
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        variant="secondary"
                        onClick={() => navigate(`/passports/${p.id}`)}
                      >
                        {t('actions.view')}
                      </Button>
                      <Button
                        variant="primary"
                        onClick={() => {
                          try {
                            void downloadPassportPdf(p);
                          } catch (err) {
                            pushToast({
                              message:
                                err instanceof Error
                                  ? err.message
                                  : 'Failed to generate the PDF.',
                            });
                          }
                        }}
                      >
                        {t('actions.downloadPdf')}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};

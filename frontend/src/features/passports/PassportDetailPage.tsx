import React, { useEffect, useState } from 'react';
import { Copy, Download, FileWarning, QrCode } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { getPassports } from '../../api/client';
import type { Passport } from '../../data/types';
import { useAppStore } from '../../store/useAppStore';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Skeleton } from '../../components/ui/Skeleton';
import { downloadPassportPdf } from './passportPdf';

export const PassportDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const storePassports = useAppStore((s) => s.passports);
  const setStorePassports = useAppStore.setState;
  const pushToast = useAppStore((s) => s.pushToast);

  const [fetched, setFetched] = useState<Passport | null>(null);
  const [fetchFailed, setFetchFailed] = useState(false);
  const [loading, setLoading] = useState(false);

  const passport = storePassports.find((p) => p.id === id) ?? fetched;

  // The passports list loads through getPassports() without syncing the store,
  // so a direct link or page reload would otherwise show "not found" for a
  // passport that exists in the backend. Fetch it on demand instead.
  useEffect(() => {
    if (!id || passport) return;
    let active = true;
    setLoading(true);
    getPassports()
      .then((all) => {
        if (!active) return;
        const match = all.find((p) => p.id === id) ?? null;
        setFetched(match);
        if (match) {
          setStorePassports((s) =>
            s.passports.some((p) => p.id === match.id)
              ? { passports: s.passports }
              : { passports: [match, ...s.passports] }
          );
        }
      })
      .catch(() => {
        if (active) setFetchFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, passport]);

  if (loading && !passport) {
    return (
      <div className="flex flex-col gap-4 max-w-[760px] mx-auto">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (!passport) {
    return (
      <EmptyState
        icon={FileWarning}
        title="Passport not found"
        help={
          fetchFailed
            ? 'The passport service is unreachable right now. Please try again later.'
            : 'This synthetic passport does not exist in the current in-memory session.'
        }
        actionLabel="Back to Passports"
        onAction={() => navigate('/passports')}
      />
    );
  }

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      pushToast({ message: `Copied link for ${passport.id}` });
    } catch {
      pushToast({ message: window.location.href });
    }
  };

  const handleDownloadPdf = () => {
    try {
      void downloadPassportPdf(passport);
    } catch (err) {
      pushToast({
        message: err instanceof Error ? err.message : 'Failed to generate the PDF.',
      });
    }
  };

  const fields: [string, string][] = [
    ['Crop', passport.crop],
    ['Tons', `${passport.tons} t`],
    ['Origin', passport.origin],
    ['Entry time', passport.entryTime],
    ['Shelf-life ceiling', passport.shelfLifeCeiling],
    ['Planned exit', passport.plannedExit],
    ['Room', passport.roomId ?? 'Direct processing / line'],
    ['Decision by', passport.decidedBy ?? 'Receiving manager'],
  ];

  return (
    <div className="flex flex-col gap-4 max-w-[760px] mx-auto">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Button variant="secondary" onClick={() => navigate('/passports')}>
          All passports
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => void handleCopyLink()}>
            <Copy className="w-4 h-4" aria-hidden="true" />
            {t('actions.copyLink')}
          </Button>
          <Button variant="primary" onClick={handleDownloadPdf}>
            <Download className="w-4 h-4" aria-hidden="true" />
            {t('actions.downloadPdf')}
          </Button>
        </div>
      </div>

      {/* Printable A4-style white sheet on --paper */}
      <article className="bg-white text-ink rounded-card border border-surface-2 p-6 sm:p-10 flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-surface-2">
          <div className="flex items-center gap-2.5">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="3" y="4" width="3" height="16" rx="1.5" fill="currentColor" />
              <rect x="18" y="4" width="3" height="16" rx="1.5" fill="currentColor" />
              <path
                d="M6 14C9.5 14 9.5 9.5 12 9.5C14.5 9.5 14.5 14 18 14"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
            <span className="text-[22px] font-bold">GateFlow</span>
          </div>
          <span className="text-[13px] font-semibold text-accent">
            {t('syntheticBadge')}
          </span>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[24px] font-bold m-0">Cold-chain passport</h2>
          <span className="text-[18px] font-bold tabular-nums" dir="ltr">
            {passport.id}
          </span>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 m-0">
          {fields.map(([label, val]) => (
            <div key={label} className="border-b border-surface-2 pb-2">
              <dt className="text-secondary">{label}</dt>
              <dd className="m-0 mt-0.5 text-[16px] font-semibold text-ink tabular-nums" dir="ltr">
                {val}
              </dd>
            </div>
          ))}
        </dl>

        <div className="flex items-center gap-4 pt-2">
          <div className="w-24 h-24 border-2 border-ink rounded-btn flex flex-col items-center justify-center gap-1 text-ink shrink-0">
            <QrCode className="w-12 h-12" aria-hidden="true" />
            <span className="text-[10px] font-semibold">DEMO</span>
          </div>
          <div>
            <div className="text-card-title text-ink">Verification (demo)</div>
            <div className="text-secondary">
              Load {passport.loadId} · Synthetic passport record
            </div>
          </div>
        </div>

        <footer className="pt-4 border-t border-surface-2 text-[13px] text-muted">
          Traceability record. Synthetic. Not a legal certificate.
        </footer>
      </article>
    </div>
  );
};

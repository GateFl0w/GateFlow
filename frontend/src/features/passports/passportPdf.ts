import { jsPDF } from 'jspdf';
import { getApiConnectionStatus } from '../../api/client';
import type { Passport } from '../../data/types';

export async function downloadPassportPdf(passport: Passport): Promise<void> {
  // When linked to the live Express backend, use the backend's pdfkit endpoint first
  if (getApiConnectionStatus() === 'backend') {
    try {
      const baseUrl = import.meta.env.VITE_API_URL || '';
      const res = await fetch(`${baseUrl}/api/passport/${encodeURIComponent(passport.id)}.pdf`);
      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${passport.id}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
        return;
      }
    } catch {
      // Fall back to client-side jsPDF generation
    }
  }

  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const left = 56;
  let y = 64;

  // Wordmark
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(34, 51, 59);
  doc.text('GateFlow', left, y);

  // Synthetic badge
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(122, 31, 46);
  doc.text('Synthetic data · DZD values are assumptions', 340, y);

  y += 32;
  doc.setDrawColor(216, 205, 191);
  doc.line(left, y, 540, y);
  y += 30;

  // Title & ID
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(34, 51, 59);
  doc.text('Cold-chain passport', left, y);
  doc.setFontSize(14);
  doc.text(passport.id, 440, y);

  y += 34;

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

  doc.setFontSize(11);
  for (let i = 0; i < fields.length; i += 2) {
    const [k1, v1] = fields[i];
    const pair2 = fields[i + 1];

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(74, 90, 98);
    doc.text(k1, left, y);
    if (pair2) doc.text(pair2[0], 310, y);

    y += 16;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(34, 51, 59);
    doc.text(v1, left, y);
    if (pair2) doc.text(pair2[1], 310, y);

    y += 28;
  }

  // Verification QR placeholder box
  y += 10;
  doc.setDrawColor(34, 51, 59);
  doc.rect(left, y, 90, 90);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('QR (Demo)', left + 22, y + 48);
  doc.setFontSize(11);
  doc.text('Verification (demo)', left + 108, y + 40);
  doc.setFontSize(9);
  doc.setTextColor(74, 90, 98);
  doc.text(`Load ${passport.loadId} · Synthetic identifier`, left + 108, y + 58);

  // Footer
  doc.setDrawColor(216, 205, 191);
  doc.line(left, 750, 540, 750);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(74, 90, 98);
  doc.text('Traceability record. Synthetic. Not a legal certificate.', left, 772);

  doc.save(`${passport.id}.pdf`);
}

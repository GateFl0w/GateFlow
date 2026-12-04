import PDFDocument from 'pdfkit';

export interface PassportPdfInput {
  passportNumber: string;
  decisionId: string;
  cropName: string;
  tonnage: number;
  originLabel: string;
  entryTimestampIso: string;
  shelfLifeCeilingIso: string;
  plannedExitDateIso: string;
  chosenOption: string;
  roomCode?: string | null;
  roomPosition?: string | null;
  decidedBy?: string | null;
}

export const PASSPORT_LEGAL_NOTE =
  'Synthetic data. Verify legal requirements against official sources.';

// Build a traceability passport PDF buffer using pdfkit.
export async function generatePassportPdf(input: PassportPdfInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    doc.fontSize(20).fillColor('#22333b').text('SiloFlow Digital Cold-Chain Passport');
    doc.moveDown(0.3);
    doc
      .fontSize(10)
      .fillColor('#555555')
      .text('Traceability Record Only — Not a Legal or Food-Safety Certificate');
    doc.moveDown(1);

    const rows: Array<[string, string]> = [
      ['Passport Number', input.passportNumber],
      ['Decision ID', input.decisionId],
      ['Crop', input.cropName],
      ['Tonnage', `${input.tonnage} t`],
      ['Origin', input.originLabel],
      ['Entry Timestamp', input.entryTimestampIso],
      ['Shelf-Life Ceiling (Profile)', input.shelfLifeCeilingIso],
      ['Planned Exit Date', input.plannedExitDateIso],
      ['Chosen Option', input.chosenOption],
    ];

    if (input.roomCode) {
      rows.push(['Assigned Cold Room', input.roomCode]);
    }
    if (input.roomPosition) {
      rows.push(['Derived FIFO/FEFO Position', input.roomPosition]);
    }
    if (input.decidedBy) {
      rows.push(['Approved By', input.decidedBy]);
    }

    doc.fontSize(11).fillColor('#111111');
    for (const [label, value] of rows) {
      doc.font('Helvetica-Bold').text(`${label}: `, { continued: true });
      doc.font('Helvetica').text(value);
      doc.moveDown(0.35);
    }

    doc.moveDown(1.2);
    doc
      .fontSize(10)
      .fillColor('#8a1c1c')
      .font('Helvetica-Bold')
      .text(PASSPORT_LEGAL_NOTE);

    doc.end();
  });
}

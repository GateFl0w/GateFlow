export interface ExtractionResult {
  crop: string | null;
  tons: number | null;
  timeText: string | null;
  truckId: string | null;
  confidence: number;
  needsHumanConfirm: true;
}

export interface ExtractComparison {
  structured: ExtractionResult;
  keywordBaseline: ExtractionResult;
  rawText: string;
}

const CROP_SYNONYMS: Record<string, string[]> = {
  tomato: ['tomato', 'tomate', 'tomates', 'طماطم', 'توماتيش', 'maticha'],
  potato: ['potato', 'patate', 'pomme de terre', 'بطاطا', 'batata'],
  apple: ['apple', 'pomme', 'pommes', 'تفاح', 'teffah'],
};

// Parse Arabic/French/Darija WhatsApp or weighbridge ticket text with a keyword baseline.
export function extractLoadDraft(rawText: string, knownCropNames: string[]): ExtractComparison {
  const lower = rawText.toLowerCase();

  // Structured parser: synonym table + tonnage/time/truck regexes.
  const crop = matchCrop(lower, knownCropNames);
  const tonsMatch = rawText.match(/(\d+(?:[.,]\d+)?)\s*(?:t|tonnes?|tons?|طن)\b/i);
  const tons = tonsMatch ? Number(tonsMatch[1].replace(',', '.')) : null;

  const timeMatch = rawText.match(/\b(\d{1,2}[:h]\d{2})\b/i);
  const timeText = timeMatch ? timeMatch[1].replace('h', ':') : null;

  const truckMatch = rawText.match(
    /(?:camion|truck|matricule|شاحنة|#|no\.?)\s*[:#-]?\s*([A-Z0-9-]{3,15})/i
  );
  const truckId = truckMatch ? truckMatch[1] : null;

  const filled = [crop, tons, timeText, truckId].filter((v) => v !== null).length;
  const structured: ExtractionResult = {
    crop,
    tons: tons !== null && Number.isFinite(tons) ? tons : null,
    timeText,
    truckId,
    confidence: Math.round((filled / 4) * 100) / 100,
    needsHumanConfirm: true,
  };

  // Naive keyword baseline: exact English crop name + bare number before "t".
  const baseCrop = knownCropNames.find((c) => lower.includes(c.toLowerCase())) ?? null;
  const baseTonsMatch = rawText.match(/\b(\d+)\s*t\b/i);
  const baseTons = baseTonsMatch ? Number(baseTonsMatch[1]) : null;
  const baseFilled = [baseCrop, baseTons].filter((v) => v !== null).length;

  const keywordBaseline: ExtractionResult = {
    crop: baseCrop,
    tons: baseTons,
    timeText: null,
    truckId: null,
    confidence: Math.round((baseFilled / 4) * 100) / 100,
    needsHumanConfirm: true,
  };

  return { structured, keywordBaseline, rawText };
}

// Match a crop profile name using multilingual French/Arabic/Darija tokens.
function matchCrop(lowerText: string, knownCropNames: string[]): string | null {
  for (const name of knownCropNames) {
    const key = name.toLowerCase();
    const synonyms = CROP_SYNONYMS[key] ?? [key];
    if (synonyms.some((token) => lowerText.includes(token))) {
      return name;
    }
  }
  return null;
}

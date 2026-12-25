import type { RawVisionPayload } from '../../../netlify/functions/_lib/vaultVisionServer';
import {
  KNOWN_REFINERY_STATIONS,
  getMaterialEntry,
  matchMaterialName,
  snapToValidMaterialQuality,
} from '../data/materialsCatalog';
import type {
  ParsedFabricatorSlot,
  ParsedRefineryCard,
  ParsedRefineryRow,
  VaultScanResult,
} from '../types/vault';

/**
 * Generates a deterministic fingerprint for a completed refinery work order so
 * re-pasting the same screen (or overlapping horizontal scroll) never double-counts it.
 */
export function buildRefineryCardFingerprint(
  station: string | undefined,
  rows: ParsedRefineryRow[],
  reportedTotalCscu?: number,
): string {
  const st = (station || 'any').trim().toLowerCase();
  const sortedRows = [...rows]
    .sort(
      (a, b) =>
        a.material.localeCompare(b.material) || a.quality - b.quality || a.quantity - b.quantity,
    )
    .map((r) => `${r.material.toLowerCase()}:${r.quality}:${r.quantity}`)
    .join('|');
  const tot = reportedTotalCscu ? `#${reportedTotalCscu}` : '';
  return `${st}::${sortedRows}${tot}`;
}

function normalizeStationName(raw?: string): string | undefined {
  const cleaned = (raw || '').trim();
  if (!cleaned) return undefined;
  const upper = cleaned.toUpperCase();
  for (const known of KNOWN_REFINERY_STATIONS) {
    if (upper === known.toUpperCase() || upper.includes(known.toUpperCase())) {
      return known;
    }
  }
  return cleaned;
}

/**
 * Normalizes a structured Gemini Vision payload into canonical OrgForge Material Vault types,
 * computing row sums, scroll flags, and duplicate-order fingerprints.
 */
export function normalizeVisionPayload(
  payload: RawVisionPayload,
  meta: {
    knownFingerprints: Set<string>;
    modelUsed: string;
    escalated: boolean;
    elapsedMs: number;
  },
): VaultScanResult {
  if (payload.mode === 'fabricator' && payload.craft) {
    const slots: ParsedFabricatorSlot[] = [];
    for (const s of payload.craft.slots ?? []) {
      const entry = matchMaterialName(s.material) ?? getMaterialEntry(s.material);
      const amount = Math.max(0, Math.round(Number(s.amount) || 0));
      if (!entry.name || amount <= 0) continue;
      const avgQuality = Math.min(1000, Math.max(0, Math.round(Number(s.avgQuality) || 0)));
      const unit = s.unit === 'units' || entry.unit === 'units' ? 'units' : 'cSCU';
      slots.push({
        slotName: (s.slotName || 'COMPONENT').trim().toUpperCase(),
        material: entry.name,
        category: entry.category,
        unit,
        avgQuality,
        amount,
      });
    }

    if (slots.length === 0) {
      return {
        mode: 'unknown',
        reason:
          'Detected Fabrication Kiosk, but no filled material slots were found. Fill your material slots before screenshotting.',
        modelUsed: meta.modelUsed,
        escalated: meta.escalated,
        elapsedMs: meta.elapsedMs,
      };
    }

    return {
      mode: 'fabricator',
      craft: {
        itemName: (payload.craft.itemName || 'Fabricated Item').trim(),
        quantity: Math.max(1, Math.min(999, Math.round(Number(payload.craft.quantity) || 1))),
        slots,
      },
      modelUsed: meta.modelUsed,
      escalated: meta.escalated,
      elapsedMs: meta.elapsedMs,
    };
  }

  if (payload.mode === 'refinery') {
    const station = normalizeStationName(payload.station);
    const confirmDeliveryDetected = Boolean(payload.confirmDeliveryDetected);
    const cards: ParsedRefineryCard[] = [];
    let skippedProcessingCount = 0;
    let skippedSetupCount = 0;

    for (const rawCard of payload.cards ?? []) {
      if (rawCard.status === 'processing') {
        skippedProcessingCount += 1;
        continue;
      }
      if (rawCard.status === 'setup') {
        skippedSetupCount += 1;
        continue;
      }

      const rows: ParsedRefineryRow[] = [];
      for (const r of rawCard.rows ?? []) {
        if (/inert/i.test(r.material)) continue;
        const entry = matchMaterialName(r.material) ?? getMaterialEntry(r.material);
        const rawQuality = Math.min(1000, Math.max(0, Math.round(Number(r.quality) || 0)));
        const quality =
          entry.category === 'salvage'
            ? rawQuality
            : snapToValidMaterialQuality(entry.name, rawQuality);
        const quantity = Math.min(99_999, Math.max(0, Math.round(Number(r.quantity) || 0)));
        if (!entry.name || quantity <= 0) continue;
        rows.push({
          material: entry.name,
          category: entry.category,
          unit: entry.unit,
          quality,
          quantity,
        });
      }

      if (rows.length === 0) continue;

      const rowsSumCscu = rows.reduce((sum, r) => sum + r.quantity, 0);
      const reportedTotalCscu =
        typeof rawCard.reportedTotalCscu === 'number' && rawCard.reportedTotalCscu > 0
          ? Math.round(rawCard.reportedTotalCscu)
          : undefined;

      // SC fractional cSCU rounding is at most ~1-2 cSCU per row (max ~12-20 cSCU total).
      // Any larger shortfall on a full (>= 7 row) card means rows are scrolled off the top or bottom!
      const roundingTol = Math.max(12, rows.length * 2);
      const looksScrolled =
        !confirmDeliveryDetected &&
        rows.length >= 7 &&
        ((Boolean(rawCard.looksScrolled) &&
          (!reportedTotalCscu || reportedTotalCscu - rowsSumCscu > roundingTol)) ||
          (typeof reportedTotalCscu === 'number' &&
            reportedTotalCscu - rowsSumCscu > roundingTol));

      const workOrderNumber =
        typeof rawCard.workOrderNumber === 'number' && rawCard.workOrderNumber > 0
          ? Math.round(rawCard.workOrderNumber)
          : undefined;

      const fingerprint = buildRefineryCardFingerprint(station, rows, reportedTotalCscu);
      cards.push({
        id: `wo-${workOrderNumber ?? 'x'}-${Math.random().toString(36).slice(2, 7)}`,
        workOrderNumber,
        status: 'completed',
        station,
        rows,
        reportedTotalCscu,
        rowsSumCscu,
        looksScrolled,
        alreadyIngested: meta.knownFingerprints.has(fingerprint),
        fingerprint,
      });
    }

    return {
      mode: 'refinery',
      station,
      cards,
      skippedProcessingCount,
      skippedSetupCount,
      hasMoreCardsRight: Boolean(payload.hasMoreCompletedCardsRight) && skippedProcessingCount === 0,
      confirmDeliveryDetected,
      modelUsed: meta.modelUsed,
      escalated: meta.escalated,
      elapsedMs: meta.elapsedMs,
    };
  }

  return {
    mode: 'unknown',
    reason:
      payload.reason ||
      'Could not recognize a completed Refinery Work Order or Fabrication Kiosk screen. Paste a PrintScreen or Win+Shift+S snip of either terminal.',
    modelUsed: meta.modelUsed,
    escalated: meta.escalated,
    elapsedMs: meta.elapsedMs,
  };
}

function rowKey(r: ParsedRefineryRow): string {
  return `${r.material.toLowerCase()}|${r.quality}|${r.quantity}`;
}

/**
 * Inside a single Star Citizen refinery work order, every (material, quality) pair is unique —
 * matching on (material, quality) deduplicates overlapping scrolled rows even if a 6px digit
 * in the YIELD column (e.g. 0 vs 8: 101 vs 181) jittered between screenshots, while always
 * preserving distinct quality lots of the same ore (e.g. Iron 325q vs Iron 521q).
 */
function matQualityKey(r: ParsedRefineryRow): string {
  return `${r.material.toLowerCase()}|${r.quality}`;
}

/**
 * Aligns two vertically scrolled halves of the same refinery work order by (material, quality)
 * overlap (in either scroll direction). When an overlapping row has two slightly different yield
 * readings between screenshots (e.g. 101 vs 181), uses the card's reportedTotalCscu checksum to
 * pick the exact combination closest to the real total!
 */
function stitchScrolledRows(
  rowsA: ParsedRefineryRow[],
  rowsB: ParsedRefineryRow[],
  reportedTotalCscu?: number,
): ParsedRefineryRow[] {
  const findOverlap = (first: ParsedRefineryRow[], second: ParsedRefineryRow[]) => {
    const maxK = Math.min(first.length, second.length);
    for (let k = maxK; k >= 1; k -= 1) {
      let ok = true;
      for (let i = 0; i < k; i += 1) {
        if (matQualityKey(first[first.length - k + i]) !== matQualityKey(second[i])) {
          ok = false;
          break;
        }
      }
      if (ok) return k;
    }
    return 0;
  };

  const ab = findOverlap(rowsA, rowsB);
  const ba = findOverlap(rowsB, rowsA);

  let merged: ParsedRefineryRow[];
  const disagreeingIndices: Array<{ idx: number; qtyA: number; qtyB: number }> = [];

  if (ab >= 1 && ab >= ba) {
    const head = rowsA.slice(0, rowsA.length - ab);
    const overlap: ParsedRefineryRow[] = [];
    for (let i = 0; i < ab; i += 1) {
      const a = rowsA[rowsA.length - ab + i];
      const b = rowsB[i];
      if (a.quantity !== b.quantity) {
        disagreeingIndices.push({ idx: head.length + i, qtyA: a.quantity, qtyB: b.quantity });
      }
      overlap.push({ ...a });
    }
    merged = [...head, ...overlap, ...rowsB.slice(ab)];
  } else if (ba >= 1) {
    const head = rowsB.slice(0, rowsB.length - ba);
    const overlap: ParsedRefineryRow[] = [];
    for (let i = 0; i < ba; i += 1) {
      const b = rowsB[rowsB.length - ba + i];
      const a = rowsA[i];
      if (a.quantity !== b.quantity) {
        disagreeingIndices.push({ idx: head.length + i, qtyA: b.quantity, qtyB: a.quantity });
      }
      overlap.push({ ...b });
    }
    merged = [...head, ...overlap, ...rowsA.slice(ba)];
  } else {
    const byKey = new Map<string, number>();
    merged = [];
    for (const r of rowsA) {
      byKey.set(matQualityKey(r), merged.length);
      merged.push({ ...r });
    }
    for (const r of rowsB) {
      const k = matQualityKey(r);
      const existingIdx = byKey.get(k);
      if (existingIdx !== undefined) {
        if (merged[existingIdx].quantity !== r.quantity) {
          disagreeingIndices.push({
            idx: existingIdx,
            qtyA: merged[existingIdx].quantity,
            qtyB: r.quantity,
          });
        }
      } else {
        byKey.set(k, merged.length);
        merged.push({ ...r });
      }
    }
  }

  // Checksum tie-breaker: if 1-5 overlapping rows disagreed on yield (e.g. 0 vs 8),
  // pick the combination whose total cSCU lands closest to reportedTotalCscu!
  if (
    typeof reportedTotalCscu === 'number' &&
    reportedTotalCscu > 0 &&
    disagreeingIndices.length > 0 &&
    disagreeingIndices.length <= 5
  ) {
    const baseSum = merged.reduce((s, r) => s + r.quantity, 0);
    let bestMask = 0;
    let bestErr = Math.abs(reportedTotalCscu - baseSum);
    const combos = 1 << disagreeingIndices.length;
    for (let mask = 0; mask < combos; mask += 1) {
      let candidateSum = baseSum;
      for (let bit = 0; bit < disagreeingIndices.length; bit += 1) {
        if (mask & (1 << bit)) {
          candidateSum += disagreeingIndices[bit].qtyB - disagreeingIndices[bit].qtyA;
        }
      }
      // Prefer totals <= reportedTotalCscu (SC fractional rounding makes footer >= sum)
      const diff = reportedTotalCscu - candidateSum;
      const err = diff >= 0 ? diff : Math.abs(diff) + 10;
      if (err < bestErr) {
        bestErr = err;
        bestMask = mask;
      }
    }
    for (let bit = 0; bit < disagreeingIndices.length; bit += 1) {
      if (bestMask & (1 << bit)) {
        merged[disagreeingIndices[bit].idx] = {
          ...merged[disagreeingIndices[bit].idx],
          quantity: disagreeingIndices[bit].qtyB,
        };
      }
    }
  }

  return merged;
}

/**
 * Merges incoming refinery cards into an active ingest popup session:
 * - Vertical scroll stitch: same work order number + same total (or overlapping rows) merges rows.
 * - Horizontal scroll dedup: exact duplicate card is skipped; newly revealed orders are appended.
 */
export function mergeRefineryCards(
  existingCards: ParsedRefineryCard[],
  incomingCards: ParsedRefineryCard[],
): {
  merged: ParsedRefineryCard[];
  stitchedCount: number;
  addedCount: number;
  dedupedCount: number;
} {
  const merged = existingCards.map((c) => ({ ...c, rows: [...c.rows] }));
  let stitchedCount = 0;
  let addedCount = 0;
  let dedupedCount = 0;

  for (const inc of incomingCards) {
    if (inc.status !== 'completed' || inc.rows.length === 0) continue;

    // 1. Exact duplicate card (e.g. Work Order 3 overlapping in horizontal scroll)
    const exactMatch = merged.find(
      (c) =>
        c.fingerprint === inc.fingerprint ||
        (c.workOrderNumber !== undefined &&
          c.workOrderNumber === inc.workOrderNumber &&
          c.rows.length === inc.rows.length &&
          c.rows.every((r, idx) => rowKey(r) === rowKey(inc.rows[idx]))),
    );
    if (exactMatch) {
      dedupedCount += 1;
      continue;
    }

    // 2. Vertical scroll stitch candidate
    const incKeys = new Set(inc.rows.map(rowKey));
    const stitchTarget = merged.find((c) => {
      const sameWo =
        c.workOrderNumber !== undefined &&
        inc.workOrderNumber !== undefined &&
        c.workOrderNumber === inc.workOrderNumber;
      const sameTotal =
        c.reportedTotalCscu !== undefined &&
        inc.reportedTotalCscu !== undefined &&
        Math.abs(c.reportedTotalCscu - inc.reportedTotalCscu) <= 5;
      const overlapCount = c.rows.filter((r) => incKeys.has(rowKey(r))).length;
      return (sameWo && (sameTotal || overlapCount >= 1)) || (sameTotal && overlapCount >= 2);
    });

    if (stitchTarget) {
      const targetTotal = stitchTarget.reportedTotalCscu ?? inc.reportedTotalCscu;
      stitchTarget.rows = stitchScrolledRows(stitchTarget.rows, inc.rows, targetTotal);
      stitchTarget.rowsSumCscu = stitchTarget.rows.reduce((s, r) => s + r.quantity, 0);
      if (!stitchTarget.reportedTotalCscu && inc.reportedTotalCscu) {
        stitchTarget.reportedTotalCscu = inc.reportedTotalCscu;
      }
      const stitchTol = Math.max(12, stitchTarget.rows.length * 2);
      stitchTarget.looksScrolled =
        stitchTarget.rows.length >= 7 &&
        typeof stitchTarget.reportedTotalCscu === 'number' &&
        stitchTarget.reportedTotalCscu > 0 &&
        stitchTarget.reportedTotalCscu - stitchTarget.rowsSumCscu > stitchTol;
      stitchTarget.fingerprint = buildRefineryCardFingerprint(
        stitchTarget.station,
        stitchTarget.rows,
        stitchTarget.reportedTotalCscu,
      );
      stitchedCount += 1;
      continue;
    }

    // 3. New distinct completed work order
    merged.push({ ...inc, rows: [...inc.rows] });
    addedCount += 1;
  }

  return { merged, stitchedCount, addedCount, dedupedCount };
}

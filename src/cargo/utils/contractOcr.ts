import type {
  CargoVisionScanOutput,
  RawCargoVisionPayload,
} from '../../../netlify/functions/_lib/cargoVisionServer';
import type { CargoContract, CargoLeg } from '../types/cargo';
import { matchCargoLocation } from './locationMatcher';

export interface OcrProgressUpdate {
  stage: 'loading' | 'pass1' | 'pass2' | 'parsing';
  percent: number;
  message: string;
}

export interface ContractOcrResult {
  contract: CargoContract;
  rawText: string;
  confidence: number;
  elapsedMs: number;
  modelUsed?: string;
  escalated?: boolean;
}

const MAX_DIMENSION_PX = 2560;
const MAX_RAW_BYTES_FOR_DIRECT_UPLOAD = 2_400_000;

/** Kept as a no-op for backwards compatibility after replacing Tesseract with Gemini Vision */
export async function terminateOcrWorker(): Promise<void> {
  // No local worker to terminate
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      if (idx === -1) reject(new Error('Failed to encode screenshot.'));
      else resolve(result.slice(idx + 1));
    };
    reader.onerror = () => reject(new Error('Failed to read screenshot.'));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

async function prepareCargoImageForVision(
  blob: Blob,
): Promise<{ imageBase64: string; mimeType: 'image/jpeg' | 'image/png' | 'image/webp' }> {
  const type = blob.type.toLowerCase();
  if (
    blob.size <= MAX_RAW_BYTES_FOR_DIRECT_UPLOAD &&
    (type === 'image/png' || type === 'image/jpeg' || type === 'image/webp')
  ) {
    const imageBase64 = await blobToBase64(blob);
    return { imageBase64, mimeType: type };
  }

  const img = await loadImageElement(blob);
  const scale =
    img.naturalWidth > MAX_DIMENSION_PX ? MAX_DIMENSION_PX / img.naturalWidth : 1;
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize image canvas.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Failed to encode screenshot.');
  }
  return {
    imageBase64: dataUrl.slice(commaIdx + 1),
    mimeType: 'image/jpeg',
  };
}

/**
 * Normalizes a Gemini Vision payload into a CargoContract with fuzzy-matched
 * Stanton/Pyro/Nyx starmap locations and confidence scores.
 */
export function normalizeCargoVisionPayload(payload: RawCargoVisionPayload): CargoContract {
  const rawLegs = Array.isArray(payload.legs) ? payload.legs : [];
  const maxContainerScu =
    typeof payload.maxContainerScu === 'number' &&
    Number.isFinite(payload.maxContainerScu) &&
    payload.maxContainerScu > 0
      ? payload.maxContainerScu
      : null;
  const isHandCarryBox = Boolean(payload.isHandCarryBox);

  const legs: CargoLeg[] = [];
  for (let i = 0; i < rawLegs.length; i++) {
    const r = rawLegs[i];
    const commodity = String(r?.commodity ?? '')
      .replace(/^\[\s*!\s*\]\s*/, '')
      .trim();
    if (!commodity) continue;

    const originRaw = String(r?.origin ?? '').trim();
    const destRaw = String(r?.destination ?? '').trim();
    const originMatch = originRaw ? matchCargoLocation(originRaw) : null;
    const destMatch = destRaw ? matchCargoLocation(destRaw) : null;

    let scu =
      typeof r?.scu === 'number' && Number.isFinite(r.scu) && r.scu > 0 ? r.scu : 0;
    if (scu <= 0) {
      if (maxContainerScu && maxContainerScu > 0) scu = maxContainerScu;
      else if (isHandCarryBox) scu = 0.125;
    }

    const deliveredScu =
      typeof r?.deliveredScu === 'number' && Number.isFinite(r.deliveredScu) && r.deliveredScu >= 0
        ? r.deliveredScu
        : 0;

    legs.push({
      id: `leg-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      commodity,
      flagged: Boolean(r?.flagged) || /^\[\s*!\s*\]/.test(String(r?.commodity ?? '')),
      originId: originMatch?.location.id ?? null,
      originRaw,
      originConfidence: originMatch?.score ?? 0,
      destId: destMatch?.location.id ?? null,
      destRaw,
      destConfidence: destMatch?.score ?? 0,
      scu,
      deliveredScu,
    });
  }

  // If all legs with a known origin share the same origin, backfill any scrolled leg missing origin
  const knownOriginIds = [...new Set(legs.map((l) => l.originId).filter(Boolean))];
  if (knownOriginIds.length === 1) {
    const donor = legs.find((l) => l.originId);
    if (donor) {
      for (const leg of legs) {
        if (!leg.originId) {
          leg.originId = donor.originId;
          leg.originRaw = donor.originRaw;
          leg.originConfidence = donor.originConfidence;
        }
      }
    }
  }

  const contractor = payload.contractor?.trim() || undefined;
  const title =
    payload.title?.trim() ||
    (contractor ? `${contractor} Haul` : 'Imported Hauling Contract');
  const rewardAuec =
    typeof payload.rewardAuec === 'number' &&
    Number.isFinite(payload.rewardAuec) &&
    payload.rewardAuec > 0
      ? Math.round(payload.rewardAuec)
      : null;

  return {
    id: `ctr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    contractor,
    rewardAuec,
    maxContainerScu,
    source: 'ocr',
    legs,
    createdAt: new Date().toISOString(),
  };
}

const DELIVER_VERB = '(?:D[aeo]l[il1]ver|Drop\\s*off|Transport|Bring)';
const COLLECT_VERB = '(?:C[ao0]ll[aeo]ct|Pick\\s*up|Retrieve|Acquire|Load)';
const START_VERB_RE = new RegExp(`\\b(${DELIVER_VERB}|${COLLECT_VERB})\\b`, 'i');
const LINE_START_VERB_RE = new RegExp(`^(?:${DELIVER_VERB}|${COLLECT_VERB})\\b`, 'i');
const DELIVER_STANDARD_RE = new RegExp(
  `^${DELIVER_VERB}\\s+(.+?)\\s+to\\s+(.+?)[:;.]?\\s*([0-9Oo]+)\\s*\\/\\s*(\\d+)\\s*SCU`,
  'i',
);
const DELIVER_OF_RE = new RegExp(
  `^${DELIVER_VERB}\\s+(?:([0-9Oo]+)\\s*\\/\\s*)?(\\d+)\\s*SCU\\s+of\\s+(.+?)\\s+to\\s+(.+?)\\s*\\.?$`,
  'i',
);
const DELIVER_PAREN_RE = new RegExp(
  `^${DELIVER_VERB}\\s+(.+?)\\s*\\(\\s*(?:([0-9Oo]+)\\s*\\/\\s*)?(\\d+)\\s*SCU\\s*\\)\\s+to\\s+(.+?)\\s*\\.?$`,
  'i',
);
const DELIVER_PARTIAL_RE = new RegExp(`^${DELIVER_VERB}\\s+(.+?)\\s+to\\s+(.+?)\\s*(?:[:;]|$)`, 'i');
const COLLECT_RE = new RegExp(
  `^${COLLECT_VERB}\\s+(?:(?:[0-9Oo]+\\s*\\/\\s*)?\\d+\\s*SCU\\s+of\\s+)?(.+?)\\s+from\\s+(.+?)\\s*\\.?$`,
  'i',
);

export function parseObjectivesLines(rawLines: string[]): CargoLeg[] {
  const cleanedLines: string[] = [];
  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (/\b(ACCEPT\s+OFFER|WALLET\s+LANDING|HOME\s+HEALTH)\b/i.test(trimmed)) break;
    if (/^PRIMARY\s+OBJECTIVES$/i.test(trimmed)) continue;

    // Strip leading diamond bullets or 1-3 char OCR artifacts before action verb
    const verbMatch = trimmed.match(START_VERB_RE);
    const cleaned =
      verbMatch && verbMatch.index !== undefined && verbMatch.index <= 7
        ? trimmed.slice(verbMatch.index).trim()
        : trimmed.replace(/^[^A-Za-z0-9[]+/, '').trim();
    if (cleaned) cleanedLines.push(cleaned);
  }

  // Re-join wrapped objective lines
  const merged: string[] = [];
  for (const line of cleanedLines) {
    if (LINE_START_VERB_RE.test(line)) {
      merged.push(line);
    } else if (merged.length > 0) {
      merged[merged.length - 1] += ' ' + line;
    }
  }

  const legs: CargoLeg[] = [];
  let idx = 0;

  for (const line of merged) {
    // Format A (standard hauling): "Deliver <Commodity> to <Dest>: 0/32 SCU"
    const delMatch = line.match(DELIVER_STANDARD_RE);
    if (delMatch) {
      const rawComm = delMatch[1].trim();
      const flagged = /^[\[(][!1|I][\])1|]/.test(rawComm);
      const commodity = rawComm.replace(/^[\[(][!1|I][\])1|]\s*/, '').trim();
      const rawDest = delMatch[2].trim();
      const deliveredScu = Number(delMatch[3].replace(/[Oo]/g, '0')) || 0;
      const totalScu = Number(delMatch[4]) || 0;
      const destMatch = matchCargoLocation(rawDest);

      legs.push({
        id: `leg-${Date.now()}-${idx++}`,
        commodity,
        flagged,
        originId: null,
        originRaw: '',
        originConfidence: 0,
        destId: destMatch?.location.id ?? null,
        destRaw: rawDest,
        destConfidence: destMatch?.score ?? 0,
        scu: totalScu,
        deliveredScu,
      });
      continue;
    }

    // Format B (ICC / Special Delivery): "Deliver 0/1 SCU of <Commodity> to <Dest>."
    const altDelMatch = line.match(DELIVER_OF_RE);
    if (altDelMatch) {
      const deliveredScu = altDelMatch[1]
        ? Number(altDelMatch[1].replace(/[Oo]/g, '0')) || 0
        : 0;
      const totalScu = Number(altDelMatch[2]) || 0;
      const rawComm = altDelMatch[3].trim();
      const flagged = /^[\[(][!1|I][\])1|]/.test(rawComm);
      const commodity = rawComm.replace(/^[\[(][!1|I][\])1|]\s*/, '').trim();
      const rawDest = altDelMatch[4].replace(/[.:,;]+$/, '').trim();
      const destMatch = matchCargoLocation(rawDest);

      legs.push({
        id: `leg-${Date.now()}-${idx++}`,
        commodity,
        flagged,
        originId: null,
        originRaw: '',
        originConfidence: 0,
        destId: destMatch?.location.id ?? null,
        destRaw: rawDest,
        destConfidence: destMatch?.score ?? 0,
        scu: totalScu,
        deliveredScu,
      });
      continue;
    }

    // Format C (parenthetical SCU): "Deliver <Commodity> (0/12 SCU) to <Dest>"
    const parenDelMatch = line.match(DELIVER_PAREN_RE);
    if (parenDelMatch) {
      const rawComm = parenDelMatch[1].trim();
      const flagged = /^[\[(][!1|I][\])1|]/.test(rawComm);
      const commodity = rawComm.replace(/^[\[(][!1|I][\])1|]\s*/, '').trim();
      const deliveredScu = parenDelMatch[2]
        ? Number(parenDelMatch[2].replace(/[Oo]/g, '0')) || 0
        : 0;
      const totalScu = Number(parenDelMatch[3]) || 0;
      const rawDest = parenDelMatch[4].replace(/[.:,;]+$/, '').trim();
      const destMatch = matchCargoLocation(rawDest);

      legs.push({
        id: `leg-${Date.now()}-${idx++}`,
        commodity,
        flagged,
        originId: null,
        originRaw: '',
        originConfidence: 0,
        destId: destMatch?.location.id ?? null,
        destRaw: rawDest,
        destConfidence: destMatch?.score ?? 0,
        scu: totalScu,
        deliveredScu,
      });
      continue;
    }

    // Partial deliver line (e.g. if SCU count was garbled, still capture commodity & destination so user just types SCU!)
    const partialDel = line.match(DELIVER_PARTIAL_RE);
    if (partialDel) {
      const rawComm = partialDel[1].trim();
      const flagged = /^[\[(][!1|I][\])1|]/.test(rawComm);
      const commodity = rawComm.replace(/^[\[(][!1|I][\])1|]\s*/, '').trim();
      const rawDest = partialDel[2].replace(/[.:,;]+$/, '').trim();
      const destMatch = matchCargoLocation(rawDest);
      legs.push({
        id: `leg-${Date.now()}-${idx++}`,
        commodity,
        flagged,
        originId: null,
        originRaw: '',
        originConfidence: 0,
        destId: destMatch?.location.id ?? null,
        destRaw: rawDest,
        destConfidence: destMatch?.score ?? 0,
        scu: 0, // highlighted amber in UI for quick 1-tap fill
      });
      continue;
    }

    const colMatch = line.match(COLLECT_RE);
    if (colMatch && legs.length > 0) {
      const rawOrigin = colMatch[2].replace(/[.:,;]+$/, '').trim();
      const originMatch = matchCargoLocation(rawOrigin);
      const target = [...legs].reverse().find((l) => !l.originRaw) ?? legs[legs.length - 1];
      target.originRaw = rawOrigin;
      target.originId = originMatch?.location.id ?? null;
      target.originConfidence = originMatch?.score ?? 0;
    }
  }

  // If all resolved origins in this contract are the same hub, fill any missing origin automatically
  const knownOriginIds = [...new Set(legs.map((l) => l.originId).filter(Boolean))];
  if (knownOriginIds.length === 1) {
    const donor = legs.find((l) => l.originId);
    if (donor) {
      for (const leg of legs) {
        if (!leg.originId) {
          leg.originId = donor.originId;
          leg.originRaw = donor.originRaw;
          leg.originConfidence = donor.originConfidence;
        }
      }
    }
  }

  return legs;
}

export function extractContractMeta(fullText: string): {
  title: string;
  contractor?: string;
  rewardAuec: number | null;
  maxContainerScu: number | null;
  isHandCarryBox: boolean;
} {
  const rewardMatch = fullText.match(/Reward[\s\S]{0,60}?([0-9]{1,3}(?:,[0-9]{3})+)/i);
  const rewardAuec = rewardMatch ? Number(rewardMatch[1].replace(/,/g, '')) : null;

  // Supports both integer ("1 SCU", "16 SCU") and decimal (".25 SCU", "0.25 SCU", "0.125 SCU") box sizes
  const maxBoxMatch = fullText.match(
    /(?:at least|up to|lift up to|largest container used is|handle|carry up to|can carry|carry|can fit|fit|used is|store|room for)\s+((?:\d+)?\.\d+|\d+)\s*SCU/i,
  );
  const maxContainerScu = maxBoxMatch ? Number(maxBoxMatch[1]) : null;

  // Hand-carry box / package / blackbox recovery missions (1/8 SCU = 0.125 SCU when no explicit SCU given)
  const isHandCarryBox =
    /\b(package\s+recovery|packages\s+to\s+recover|pick\s+up\s+the\s+package|retrieve\s+(?:a\s+)?package|package\s+will\s+need\s+to\s+be\s+delivered|deliver\s+package|transport\s+multiple\s+boxes|black\s*box|flight\s+recorder|landing\s+pad\s+locker)\b/i.test(
      fullText,
    );

  const contractorMatch = fullText.match(/Contracted\s+By\s+([A-Za-z0-9\s.'-]{3,40})/i);
  const contractor = contractorMatch ? contractorMatch[1].trim().split('\n')[0].trim() : undefined;

  // Try to grab a readable contract title and strip any right-column bleed ("Contract Availability", "Contracted By", etc.)
  const titleMatch = fullText.match(
    /(?:ICC|Med\.|Small|Large|Direct|Rookie|Junior|Member|Experienced|Senior|Master|Ling Family|Red Wind|Covalex|COURIER|ENTRY\s+LVL|Blackbox)[^\n]{5,75}/i,
  );
  const cleanedTitle = titleMatch
    ? titleMatch[0]
        .replace(/\b(?:Contract\s*Avail|Contracted\s*By|Reward|contract\s+vel)[\s\S]*$/i, '')
        .replace(/[|:\-\s]+$/, '')
        .replace(/\s+/g, ' ')
        .trim()
    : '';
  const title = cleanedTitle.length >= 6
    ? cleanedTitle
    : contractor
      ? `${contractor} Haul`
      : 'Imported Hauling Contract';

  return { title, contractor, rewardAuec, maxContainerScu, isHandCarryBox };
}

/**
 * Scans a Star Citizen MobiGlas contract screenshot using `/api/cargo-scan`
 * (Gemini 3.5 Flash-Lite with automatic escalation to Gemini 3.5 Flash).
 */
export async function scanContractScreenshot(
  imageBlob: Blob,
  onProgress?: (u: OcrProgressUpdate) => void,
): Promise<ContractOcrResult> {
  const t0 = performance.now();
  onProgress?.({ stage: 'loading', percent: 15, message: 'Preparing screenshot...' });
  const { imageBase64, mimeType } = await prepareCargoImageForVision(imageBlob);

  onProgress?.({
    stage: 'pass1',
    percent: 45,
    message: 'Analyzing contract with Gemini Vision (Flash-Lite → Flash auto-verify)...',
  });

  const res = await fetch('/api/cargo-scan', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64, mimeType }),
  });

  const body = (await res.json().catch(() => ({}))) as Partial<CargoVisionScanOutput> & {
    error?: string;
  };

  if (!res.ok) {
    throw new Error(body.error || `Contract scan failed (HTTP ${res.status}).`);
  }

  if (!body.payload) {
    throw new Error('Vision scanner returned an empty response.');
  }

  onProgress?.({ stage: 'parsing', percent: 90, message: 'Matching Stanton / Pyro / Nyx locations...' });
  const contract = normalizeCargoVisionPayload(body.payload);

  // Compute an overall match confidence score (0-100) from resolved origin/dest matches
  const matchScores: number[] = [];
  for (const leg of contract.legs) {
    if (leg.originRaw) matchScores.push(leg.originConfidence);
    if (leg.destRaw) matchScores.push(leg.destConfidence);
  }
  const avgConfidence =
    matchScores.length > 0
      ? Math.round((matchScores.reduce((s, v) => s + v, 0) / matchScores.length) * 100)
      : contract.legs.length > 0
        ? 95
        : 0;

  onProgress?.({ stage: 'parsing', percent: 100, message: 'Done' });

  const modelLabel = body.modelUsed || 'gemini-3.5-flash-lite';
  const rawText = JSON.stringify(
    {
      model: modelLabel,
      escalated: Boolean(body.escalated),
      ...body.payload,
    },
    null,
    2,
  );

  return {
    contract,
    rawText,
    confidence: avgConfidence,
    elapsedMs: Number(body.elapsedMs) || Math.round(performance.now() - t0),
    modelUsed: modelLabel,
    escalated: Boolean(body.escalated),
  };
}

function legSignature(leg: CargoLeg): string {
  const comm = leg.commodity.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const orig = leg.originId ?? leg.originRaw.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const dest = leg.destId ?? leg.destRaw.toLowerCase().replace(/[^a-z0-9]+/g, '');
  return `${comm}|${orig}|${dest}|${leg.scu}`;
}

function normTitleTokens(title: string): Set<string> {
  return new Set(
    title
      .toLowerCase()
      .replace(/[^a-z0-9\s]+/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3),
  );
}

function titleOverlapRatio(a: string, b: string): number {
  const ta = normTitleTokens(a);
  const tb = normTitleTokens(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let shared = 0;
  for (const t of ta) {
    if (tb.has(t)) shared++;
  }
  return shared / Math.min(ta.size, tb.size);
}

export interface ContractMergeResult {
  contracts: CargoContract[];
  merged: boolean;
  mergedIntoTitle: string | null;
  addedLegs: number;
  skippedDuplicates: number;
}

/**
 * Detects if a newly scanned screenshot is a scrolled continuation of an existing contract
 * (matching reward + title/overlapping legs) and merges only the new unique legs into it
 * without double-counting the reward.
 */
export function mergeIncomingContract(
  existing: CargoContract[],
  incoming: CargoContract,
): ContractMergeResult {
  const incomingSigs = new Set(incoming.legs.map(legSignature));

  for (let i = 0; i < existing.length; i++) {
    const target = existing[i];
    const targetSigs = new Set(target.legs.map(legSignature));

    let overlapCount = 0;
    for (const sig of incomingSigs) {
      if (targetSigs.has(sig)) overlapCount++;
    }

    const sameReward =
      target.rewardAuec !== null &&
      incoming.rewardAuec !== null &&
      target.rewardAuec === incoming.rewardAuec;
    const titleSim = titleOverlapRatio(target.title, incoming.title);

    // Only treat as a scrolled continuation of the same contract if at least 1 leg actually overlaps.
    // Two distinct contracts often share a generic title ("Med. Distance Covalex Delivery Stanton")
    // and fixed tier reward (49,750 aUEC) while having completely different objectives.
    const isSameContract =
      overlapCount >= 1 && (sameReward || (overlapCount >= 2 && titleSim >= 0.5));

    if (isSameContract) {
      const newLegs = incoming.legs.filter((l) => !targetSigs.has(legSignature(l)));
      const skippedDuplicates = incoming.legs.length - newLegs.length;
      const updated: CargoContract = {
        ...target,
        maxContainerScu: target.maxContainerScu ?? incoming.maxContainerScu,
        legs: [...target.legs, ...newLegs],
      };
      const next = [...existing];
      next[i] = updated;
      return {
        contracts: next,
        merged: true,
        mergedIntoTitle: target.title,
        addedLegs: newLegs.length,
        skippedDuplicates,
      };
    }
  }

  return {
    contracts: [incoming, ...existing],
    merged: false,
    mergedIntoTitle: null,
    addedLegs: incoming.legs.length,
    skippedDuplicates: 0,
  };
}

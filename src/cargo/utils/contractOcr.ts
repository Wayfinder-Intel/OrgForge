import type { PSM as TesseractPSM, Worker } from 'tesseract.js';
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
}

const OCR_IDLE_TIMEOUT_MS = 60_000;

let cachedWorkerPromise: Promise<{ worker: Worker; PSM: typeof TesseractPSM }> | null = null;
let activeProgressCb: ((u: OcrProgressUpdate) => void) | null = null;
let idleTerminateTimer: ReturnType<typeof setTimeout> | null = null;
let scanQueue: Promise<unknown> = Promise.resolve();

function clearIdleTimer() {
  if (idleTerminateTimer !== null) {
    clearTimeout(idleTerminateTimer);
    idleTerminateTimer = null;
  }
}

function scheduleIdleTerminate() {
  clearIdleTimer();
  idleTerminateTimer = setTimeout(() => {
    idleTerminateTimer = null;
    void terminateOcrWorker();
  }, OCR_IDLE_TIMEOUT_MS);
}

export async function terminateOcrWorker(): Promise<void> {
  clearIdleTimer();
  const pending = cachedWorkerPromise;
  cachedWorkerPromise = null;
  if (!pending) return;
  try {
    const { worker } = await pending;
    await worker.terminate();
  } catch {
    // Ignore errors from a worker that failed to initialize or already terminated
  }
}

async function getOcrWorker(): Promise<{ worker: Worker; PSM: typeof TesseractPSM }> {
  if (!cachedWorkerPromise) {
    activeProgressCb?.({
      stage: 'loading',
      percent: 10,
      message: 'Initializing local Tesseract OCR engine (first run downloads ~4MB lang pack)...',
    });
    cachedWorkerPromise = (async () => {
      const { createWorker, PSM } = await import('tesseract.js');
      const worker = await createWorker('eng', 1, {
        logger: (m) => {
          if (m.status === 'loading language traineddata' || m.status === 'recognizing text') {
            activeProgressCb?.({
              stage: m.status === 'recognizing text' ? 'pass1' : 'loading',
              percent: Math.min(95, Math.round((m.progress || 0) * 100)),
              message:
                m.status === 'recognizing text'
                  ? 'Reading contract text...'
                  : 'Loading OCR language model...',
            });
          }
        },
      });
      return { worker, PSM };
    })().catch((err) => {
      cachedWorkerPromise = null;
      throw err;
    });
  }
  return cachedWorkerPromise;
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

/**
 * Renders a region of the image onto an offscreen canvas, converts to high-contrast
 * black-on-white grayscale (which Tesseract 5 LSTM reads best on dark MobiGlas panels).
 */
function preprocessRegionToCanvas(
  img: HTMLImageElement,
  region?: { x: number; y: number; w: number; h: number },
  scale = 1,
): HTMLCanvasElement {
  const sx = region ? Math.max(0, Math.floor(region.x)) : 0;
  const sy = region ? Math.max(0, Math.floor(region.y)) : 0;
  const sw = region ? Math.min(img.naturalWidth - sx, Math.ceil(region.w)) : img.naturalWidth;
  const sh = region ? Math.min(img.naturalHeight - sy, Math.ceil(region.h)) : img.naturalHeight;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;

  // Compute min/max luminance for normalization
  let minL = 255;
  let maxL = 0;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (lum < minL) minL = lum;
    if (lum > maxL) maxL = lum;
  }
  const range = Math.max(1, maxL - minL);

  // Normalize, invert (white MobiGlas text -> crisp black text on white), gentle contrast boost
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const norm = ((lum - minL) / range) * 255;
    const inv = 255 - norm;
    const boosted = Math.max(0, Math.min(255, inv * 1.35 - 35));
    d[i] = boosted;
    d[i + 1] = boosted;
    d[i + 2] = boosted;
    d[i + 3] = 255;
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

interface OcrWordBox {
  text: string;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

function flattenWords(blocks: unknown): OcrWordBox[] {
  const out: OcrWordBox[] = [];
  if (!Array.isArray(blocks)) return out;
  for (const block of blocks) {
    const paragraphs = (block as { paragraphs?: unknown[] })?.paragraphs ?? [];
    for (const para of paragraphs) {
      const lines = (para as { lines?: unknown[] })?.lines ?? [];
      for (const line of lines) {
        const words = (line as { words?: OcrWordBox[] })?.words ?? [];
        for (const word of words) {
          if (word?.text?.trim() && word.bbox) out.push(word);
        }
      }
    }
  }
  return out;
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

async function runContractOcrScan(
  imageBlob: Blob,
  onProgress?: (u: OcrProgressUpdate) => void,
): Promise<ContractOcrResult> {
  const t0 = performance.now();
  clearIdleTimer();
  activeProgressCb = onProgress ?? null;

  let pass1Canvas: HTMLCanvasElement | null = null;
  let pass2Canvas: HTMLCanvasElement | null = null;

  try {
    const img = await loadImageElement(imageBlob);
    const { worker, PSM } = await getOcrWorker();

    onProgress?.({ stage: 'pass1', percent: 25, message: 'Pass 1/2: Locating contract details & objectives...' });
    const pass1Scale = img.naturalWidth < 1600 ? 1.4 : 1;
    pass1Canvas = preprocessRegionToCanvas(img, undefined, pass1Scale);

    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
    const pass1 = await worker.recognize(pass1Canvas, {}, { blocks: true });
    const fullText = pass1.data.text || '';
    const meta = extractContractMeta(fullText);

    // Locate PRIMARY OBJECTIVES header in pass 1
    const words = flattenWords(pass1.data.blocks);
    let objHeader: { x0: number; y1: number } | null = null;
    let acceptY: number | null = null;

    for (let i = 0; i < words.length; i++) {
      const t = words[i].text.trim().toUpperCase();
      const next = words[i + 1]?.text?.trim().toUpperCase() ?? '';
      if (t === 'PRIMARY' && next.startsWith('OBJECT')) {
        objHeader = {
          x0: words[i].bbox.x0 / pass1Scale,
          y1: words[i].bbox.y1 / pass1Scale,
        };
      }
      if (t === 'ACCEPT' && next.startsWith('OFFER')) {
        acceptY = words[i].bbox.y0 / pass1Scale;
      }
    }

    let legs: CargoLeg[] = [];
    let combinedRawText = fullText;
    let finalConfidence = pass1.data.confidence || 0;

    if (objHeader) {
      onProgress?.({ stage: 'pass2', percent: 65, message: 'Pass 2/2: Reading Primary Objectives column...' });
      const cropX = Math.max(0, objHeader.x0 - 32);
      const cropY = Math.max(0, objHeader.y1 - 4);
      const cropW = img.naturalWidth - cropX;
      const cropH = (acceptY ? Math.max(120, acceptY - cropY - 8) : img.naturalHeight - cropY);

      pass2Canvas = preprocessRegionToCanvas(
        img,
        { x: cropX, y: cropY, w: cropW, h: cropH },
        1.75,
      );
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
      const pass2 = await worker.recognize(pass2Canvas);
      const objText = pass2.data.text || '';
      combinedRawText = `${fullText}\n\n--- PRIMARY OBJECTIVES (PASS 2) ---\n${objText}`;
      finalConfidence = Math.round(((pass1.data.confidence || 0) + (pass2.data.confidence || 0)) / 2);
      legs = parseObjectivesLines(objText.split(/\r?\n/));
    }

    // Fallback to pass 1 full text if pass 2 found nothing
    if (legs.length === 0) {
      legs = parseObjectivesLines(fullText.split(/\r?\n/));
    }

    // Delivery & Courier contracts omit SCU counts on PRIMARY OBJECTIVES and state box size
    // in DETAILS (e.g. "can carry 1 SCU cargo containers", "lift up to .25 SCU boxes"), or are
    // hand-carry package/blackbox missions (1/8 SCU = 0.125 SCU).
    if (meta.maxContainerScu && meta.maxContainerScu > 0) {
      for (const leg of legs) {
        if (leg.scu <= 0) {
          leg.scu = meta.maxContainerScu;
        }
      }
    } else if (meta.isHandCarryBox) {
      for (const leg of legs) {
        if (leg.scu <= 0) {
          leg.scu = 0.125;
        }
      }
    }

    onProgress?.({ stage: 'parsing', percent: 100, message: 'Done' });

    const contract: CargoContract = {
      id: `ctr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: meta.title,
      contractor: meta.contractor,
      rewardAuec: meta.rewardAuec,
      maxContainerScu: meta.maxContainerScu,
      source: 'ocr',
      legs,
      createdAt: new Date().toISOString(),
    };

    return {
      contract,
      rawText: combinedRawText,
      confidence: finalConfidence,
      elapsedMs: Math.round(performance.now() - t0),
    };
  } finally {
    if (pass1Canvas) {
      pass1Canvas.width = 0;
      pass1Canvas.height = 0;
    }
    if (pass2Canvas) {
      pass2Canvas.width = 0;
      pass2Canvas.height = 0;
    }
    activeProgressCb = null;
    if (cachedWorkerPromise) {
      scheduleIdleTerminate();
    }
  }
}

/**
 * Runs 2-pass client-side OCR on a Star Citizen contract screenshot:
 * Pass 1: Full screenshot -> Reward, Max Crate SCU, Title, and "PRIMARY OBJECTIVES" bounding box.
 * Pass 2: Cropped single-column PSM-6 pass on the PRIMARY OBJECTIVES panel for crisp wrapped lines.
 * Serialized through a promise queue mutex so concurrent calls never collide on worker state.
 */
export function scanContractScreenshot(
  imageBlob: Blob,
  onProgress?: (u: OcrProgressUpdate) => void,
): Promise<ContractOcrResult> {
  const next = scanQueue.then(() => runContractOcrScan(imageBlob, onProgress));
  scanQueue = next.catch(() => {});
  return next;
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

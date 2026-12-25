/**
 * Server-side Gemini Vision scanner for OrgForge Material Vault.
 * Runs Gemini 2.5 Flash-Lite first (~0.8-1.5s, low cost), and automatically escalates
 * to Gemini 2.5 Flash on hard cases (Levski 6px bold font, checksum mismatches, overlays,
 * or unknown classifications).
 *
 * Shared by both `netlify/functions/vault-scan.ts` (production) and `vite.config.ts` (local dev).
 */

export interface VisionRefineryRow {
  material: string;
  quality: number;
  quantity: number;
}

export interface VisionRefineryCard {
  workOrderNumber?: number;
  status: 'completed' | 'processing' | 'setup';
  rows: VisionRefineryRow[];
  reportedTotalCscu?: number;
  looksScrolled?: boolean;
}

export interface VisionFabricatorSlot {
  slotName: string;
  material: string;
  avgQuality: number;
  amount: number;
  unit: 'cSCU' | 'units';
}

export interface RawVisionPayload {
  mode: 'refinery' | 'fabricator' | 'unknown';
  station?: string;
  cards?: VisionRefineryCard[];
  hasMoreCompletedCardsRight?: boolean;
  confirmDeliveryDetected?: boolean;
  craft?: {
    itemName: string;
    quantity: number;
    slots: VisionFabricatorSlot[];
  };
  reason?: string;
}

export interface VisionScanOutput {
  payload: RawVisionPayload;
  modelUsed: string;
  escalated: boolean;
  elapsedMs: number;
}

const DEFAULT_LITE_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_FLASH_MODEL = 'gemini-3.5-flash';

const VAULT_VISION_PROMPT = `You are an expert Star Citizen 4.x terminal reader for OrgForge Material Vault.
Analyze this Star Citizen screenshot and extract structured JSON according to the schema.

CLASSIFY THE SCREENSHOT INTO ONE OF THREE MODES:

1. mode = "refinery" (Refinement Center / Refinery Work Order — full screen OR cropped single card):
   - station: Top-left refinery station name if visible (e.g. "Pyro Gateway", "Levski", "Ruin Station", "Checkmate", "Obituary", "MIC-L1", "CRU-L1", "HUR-L1", "ARC-L1"). Omit if cropped out.
   - IGNORE the left-hand "STATION PROFILE / MATERIAL SPECIALIZATIONS" sidebar (it has % yield bonuses, not work orders).
   - IGNORE any blue HUD waypoint markers bleeding over the screen (e.g. "SMALL HANGAR").
   - For EACH full work order card visible on screen (left to right):
     * workOrderNumber: integer after "WORK ORDER" if visible.
     * status:
       - "completed" ONLY if headed "COMPLETED" or "WORK ORDER COMPLETE" (2 numeric columns: QUALITY and YIELD).
       - "processing" if headed "PROCESSING" or showing "TIME REMAINING" / "TO DO" / "DONE" / "STOP & COLLECT".
       - "setup" if headed "SETUP" or showing "GET QUOTE" / "MATERIALS SELECTED" / "IN MANIFEST".
     * rows (ONLY populate for "completed" cards; leave empty [] for "processing" or "setup"):
       - Each row under "MATERIALS YIELDED (CSCU)" has: material (canonical name e.g. "Titanium", "Pressurized Ice", "Construction Materials", "Stileron", "Torite", "Iron", "Aluminum", "Bexalite", "Corundum", "Borase", "Lindinium", "Savrilium", "Riccite", "Ouratite", "Aslarite", "Taranite", "Laranite", "Agricium", "Hephaestanite", "Tungsten", "Copper", "Quartz", "Silicon", "Tin", "Gold", "Beryl", "Quantainium"), quality (integer 0-1000; salvage "Construction Materials" has quality 0), quantity (exact integer in the YIELD column, cSCU).
       - Read EVERY single digit carefully, especially on dark-green Levski terminals where 0, 6, 8, 3, and 1 are bold and small. Look closely at the center of 0 vs 8 and 6 vs 8.
       - IMPORTANT: In Star Citizen, the card footer "YIELD" total is often 1-10 cSCU higher than the sum of visible rows because of hidden fractional cSCU rounding. NEVER alter a row's printed yield to force the sum to equal reportedTotalCscu — always transcribe the exact digits printed on each row.
       - Never skip duplicate materials (e.g. two separate IRON rows at different qualities MUST both be listed).
       - Ignore "INERT MATERIALS".
     * reportedTotalCscu: the integer next to "YIELD ... cSCU" at the bottom of the card if visible (do NOT include letters from "cSCU").
     * looksScrolled: true ONLY if the card has a scrollbar or visibly cut-off list where sum(rows.quantity) is well below reportedTotalCscu.
   - hasMoreCompletedCardsRight: true ONLY if a clipped COMPLETED card (with olive/yellow-green "WORK ORDER COMPLETE" bar) is peeking off the right edge. False if the rightmost visible card is PROCESSING or empty space.
   - confirmDeliveryDetected: true if an in-game "Confirm Delivery" dialog popup is covering part of the screen.

2. mode = "fabricator" (Fabrication Kiosk // Fabricate):
   - craft.itemName: exact item name on the right panel (e.g. "Helix II Mining Laser", "NDB-30 Repeater", "Aril Core", "S71 Purgatory Camo Rifle").
   - craft.quantity: integer in the Quantity selector (default 1).
   - craft.slots: every filled material slot in the center column:
     * slotName: slot header (e.g. "FRAME", "EMITTER", "BUS BARS", "SHELL", "PLATING", "BARREL", "RADIATOR").
     * material: canonical material name (ore or gem like "Sadaryx", "Feynmaline", "Iron", "Copper", "Titanium").
     * avgQuality: integer before "Avg. Q" (0-1000).
     * amount: integer consumed (the number before "/" in e.g. "64/64 CSCU" or "13/13 UNITS").
     * unit: "units" if labeled UNITS, otherwise "cSCU".

3. mode = "unknown":
   - Use if the image is neither a Refinery terminal nor a Fabrication Kiosk (e.g. personal inventory, freight manager, blank screen). Provide a brief helpful reason.

RETURN ONLY VALID JSON matching one of these exact shapes (no markdown fences, no commentary):
- Refinery:
  {"mode":"refinery","station":"Pyro Gateway","hasMoreCompletedCardsRight":false,"confirmDeliveryDetected":false,"cards":[{"workOrderNumber":1,"status":"completed","reportedTotalCscu":199,"looksScrolled":false,"rows":[{"material":"Torite","quality":661,"quantity":122}]}]}
- Fabricator:
  {"mode":"fabricator","craft":{"itemName":"Helix II Mining Laser","quantity":1,"slots":[{"slotName":"FRAME","material":"Iron","avgQuality":664,"amount":64,"unit":"cSCU"}]}}
- Unknown:
  {"mode":"unknown","reason":"Brief explanation"}`;

/**
 * Pure decision helper: determines whether a Flash-Lite result should automatically
 * escalate to full Flash for maximum accuracy.
 */
export function shouldEscalateToFlash(payload: RawVisionPayload): boolean {
  if (payload.mode === 'unknown') return true;

  if (payload.mode === 'fabricator') {
    const slots = payload.craft?.slots ?? [];
    return slots.length === 0;
  }

  // Refinery mode
  if (payload.confirmDeliveryDetected) return true;
  // Levski uses tiny 6px bold glowing digits where 0/6/8 are easy for Flash-Lite to confuse
  if (payload.station?.trim().toLowerCase() === 'levski') return true;

  const cards = payload.cards ?? [];
  if (cards.length === 0) return true;

  for (const card of cards) {
    if (card.status !== 'completed') continue;
    if (card.rows.length === 0) return true;
    if (typeof card.reportedTotalCscu === 'number' && card.reportedTotalCscu > 0) {
      const sum = card.rows.reduce((s, r) => s + (Number(r.quantity) || 0), 0);
      const diff = Math.abs(card.reportedTotalCscu - sum);
      const tol = Math.max(12, Math.round(card.reportedTotalCscu * 0.06));
      // If rows don't match the card total (and it's not a legitimately full scrolled list), escalate!
      if (diff > tol && !(card.looksScrolled && card.rows.length >= 7)) {
        return true;
      }
    }
  }

  return false;
}

async function callGeminiVisionModel(
  apiKey: string,
  model: string,
  mimeType: string,
  imageBase64: string,
  thinkingLevel: 'MINIMAL' | 'LOW' = 'MINIMAL',
): Promise<RawVisionPayload> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            { text: VAULT_VISION_PROMPT },
            {
              inlineData: {
                mimeType,
                data: imageBase64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json',
        thinkingConfig: {
          thinkingLevel,
        },
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini API (${model}) returned HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const rawJson = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawJson) {
    throw new Error(`Gemini API (${model}) returned an empty response.`);
  }

  const cleaned = rawJson
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  return JSON.parse(cleaned) as RawVisionPayload;
}

/**
 * Executes the two-tier Vision pipeline:
 * 1. Gemini 2.5 Flash-Lite (fast, ~$0.00028/scan)
 * 2. Automatic escalation to Gemini 2.5 Flash if Levski, checksum mismatch, overlay, or error.
 */
export async function scanVaultImageWithGemini(
  imageBase64: string,
  mimeType: string,
  options?: {
    apiKey?: string;
    liteModel?: string;
    flashModel?: string;
  },
): Promise<VisionScanOutput> {
  const apiKey = (options?.apiKey || process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add GEMINI_API_KEY to Netlify environment variables (or .env.local for local dev).',
    );
  }

  const liteModel = (
    options?.liteModel ||
    process.env.GEMINI_VAULT_LITE_MODEL ||
    DEFAULT_LITE_MODEL
  ).trim();
  const flashModel = (
    options?.flashModel ||
    process.env.GEMINI_VAULT_FLASH_MODEL ||
    DEFAULT_FLASH_MODEL
  ).trim();

  const startedAt = Date.now();
  let litePayload: RawVisionPayload | null = null;

  try {
    litePayload = await callGeminiVisionModel(apiKey, liteModel, mimeType, imageBase64);
  } catch (err) {
    console.warn(`[vault-scan] ${liteModel} failed, escalating to ${flashModel}:`, err);
  }

  if (litePayload && !shouldEscalateToFlash(litePayload)) {
    return {
      payload: litePayload,
      modelUsed: liteModel,
      escalated: false,
      elapsedMs: Date.now() - startedAt,
    };
  }

  // Escalate to full Flash (MINIMAL thinking keeps latency snappy ~4-8s while giving stronger vision)
  try {
    const flashPayload = await callGeminiVisionModel(apiKey, flashModel, mimeType, imageBase64, 'MINIMAL');
    return {
      payload: flashPayload,
      modelUsed: flashModel,
      escalated: true,
      elapsedMs: Date.now() - startedAt,
    };
  } catch (flashErr) {
    // If Flash fails transiently (e.g. quota/rate limit) and Flash-Lite succeeded, return Flash-Lite's result
    if (litePayload) {
      console.warn(`[vault-scan] ${flashModel} escalation failed, returning ${liteModel} result:`, flashErr);
      return {
        payload: litePayload,
        modelUsed: liteModel,
        escalated: false,
        elapsedMs: Date.now() - startedAt,
      };
    }
    throw flashErr;
  }
}

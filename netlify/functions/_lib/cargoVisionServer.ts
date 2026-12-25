/**
 * Server-side Gemini Vision scanner for Star Citizen Cargo Route Planner screenshots.
 *
 * Uses Gemini 3.5 Flash-Lite by default (~$0.0003/scan) and automatically escalates
 * to Gemini 3.5 Flash (MINIMAL thinking) if objectives are empty or incomplete.
 */

export interface RawCargoVisionLeg {
  commodity: string;
  flagged?: boolean;
  origin: string;
  destination: string;
  scu?: number | null;
  deliveredScu?: number | null;
}

export interface RawCargoVisionPayload {
  title?: string;
  contractor?: string;
  rewardAuec?: number | null;
  maxContainerScu?: number | null;
  isHandCarryBox?: boolean;
  legs?: RawCargoVisionLeg[];
  notes?: string;
}

export interface CargoVisionScanOutput {
  payload: RawCargoVisionPayload;
  modelUsed: string;
  escalated: boolean;
  elapsedMs: number;
}

const DEFAULT_LITE_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_FLASH_MODEL = 'gemini-3.5-flash';

const CARGO_VISION_SYSTEM_PROMPT = `You are a precision OCR data extractor for Star Citizen MobiGlas "Contracts Manager" screenshots (Hauling, Delivery, Covalex, Red Wind, Courier, Package/Blackbox Recovery).

TASK:
Read the visible contract details and PRIMARY OBJECTIVES in the screenshot and return ONLY valid JSON matching this exact shape:
{
  "title": "Med. Distance Covalex Delivery Stanton",
  "contractor": "Covalex Independent Contractors",
  "rewardAuec": 70250,
  "maxContainerScu": 16,
  "isHandCarryBox": false,
  "legs": [
    {
      "commodity": "Revenant Tree Pollen",
      "flagged": true,
      "origin": "Jackson's Swap",
      "destination": "Shallow Fields Station at Crusader's L4 Lagrange point",
      "scu": 48,
      "deliveredScu": 0
    }
  ]
}

STRICT EXTRACTION RULES:
1. "title": Exact contract title from the top header (e.g. "Rookie | Interstellar Large Haul | from ArcCorp Mining Area 048").
2. "contractor": Contractor/issuer name if shown (e.g. "Covalex Independent Contractors", "Red Wind Linehaul"), otherwise omit or "".
3. "rewardAuec": Integer payout in aUEC (strip commas/symbols like "¤", "aUEC"). Null if not visible.
4. "maxContainerScu": Largest container size mentioned in the contract description (e.g. "up to 16 SCU containers" -> 16, "can carry 1 SCU cargo containers" -> 1, "up to .25 SCU boxes" -> 0.25). Null if not mentioned.
5. "isHandCarryBox": true ONLY for small hand-carry package/box/blackbox courier missions (e.g. "PACKAGES TO RECOVER", "Blackbox Recovery", "1x Corundum" without SCU grid containers). Otherwise false.
6. "legs": Pair every "Deliver ..." objective with its matching "Collect ..." / "Pick up ..." / "Retrieve ..." objective for the same commodity!
   - "commodity": Clean commodity/item name WITHOUT leading "[!]" or quantity prefixes.
   - "flagged": true if the commodity has a "[!]" StarStrings contraband/high-risk marker, otherwise false.
   - "origin": Full pickup location string from the "Collect ... from <ORIGIN>" line (e.g. "Jackson's Swap", "Modern Express Station at ArcCorp's L3 Lagrange point", "ArcCorp Mining Area 048"). Preserve Lagrange codes (CRU-L4, ARC-L2, HUR-L1, MIC-L5) and exact station/outpost names!
   - "destination": Full drop-off location string from the "Deliver ... to <DESTINATION>" line.
   - "scu": Total SCU required for that leg (e.g. "0/48 SCU" -> 48; "12/32 SCU" -> 32; "0/1 SCU" -> 1). If no SCU is listed on the objective line, use maxContainerScu if known, or 0.125 if isHandCarryBox is true, or null.
   - "deliveredScu": Already delivered SCU (e.g. "0/48 SCU" -> 0; "12/32 SCU" -> 12).
   - IMPORTANT: A contract can have multiple legs with the SAME commodity going to DIFFERENT destinations (or from different origins) — keep each Deliver/Collect pair as its own leg.
   - If the contract is scrolled and you see a Deliver line without its Collect line (or vice versa), still include the leg with "" for the missing side so the user can merge a second scrolled screenshot.
   - Do NOT invent objectives that are not visible in the screenshot. If this is not a Star Citizen contract screenshot, return {"title": "", "legs": []}.`;

export function shouldEscalateCargoToFlash(payload: RawCargoVisionPayload): boolean {
  const legs = Array.isArray(payload.legs) ? payload.legs : [];
  if (legs.length === 0) return true;
  if (!payload.title || !payload.title.trim()) return true;
  // Escalate if any leg is missing commodity or both origin and destination
  for (const leg of legs) {
    if (!leg.commodity?.trim()) return true;
    if (!leg.origin?.trim() && !leg.destination?.trim()) return true;
  }
  return false;
}

async function callGeminiCargoModel(
  apiKey: string,
  model: string,
  mimeType: string,
  imageBase64: string,
  thinkingLevel: 'MINIMAL' | 'LOW' = 'MINIMAL',
): Promise<RawCargoVisionPayload> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: CARGO_VISION_SYSTEM_PROMPT }],
      },
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: 'Extract the Star Citizen contract metadata and every visible Deliver/Collect hauling leg from this screenshot as JSON.',
            },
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

  return JSON.parse(cleaned) as RawCargoVisionPayload;
}

/**
 * Two-tier Gemini Vision pipeline for Cargo Route Planner:
 * 1. Gemini 3.5 Flash-Lite (fast, low cost)
 * 2. Automatic escalation to Gemini 3.5 Flash (MINIMAL thinking) if legs are empty/incomplete or Lite errors.
 */
export async function scanCargoContractWithGemini(
  imageBase64: string,
  mimeType: string,
  options?: {
    apiKey?: string;
    liteModel?: string;
    flashModel?: string;
  },
): Promise<CargoVisionScanOutput> {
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
  let litePayload: RawCargoVisionPayload | null = null;

  try {
    litePayload = await callGeminiCargoModel(apiKey, liteModel, mimeType, imageBase64, 'MINIMAL');
  } catch (err) {
    console.warn(`[cargo-scan] ${liteModel} failed, escalating to ${flashModel}:`, err);
  }

  if (litePayload && !shouldEscalateCargoToFlash(litePayload)) {
    return {
      payload: litePayload,
      modelUsed: liteModel,
      escalated: false,
      elapsedMs: Date.now() - startedAt,
    };
  }

  try {
    const flashPayload = await callGeminiCargoModel(
      apiKey,
      flashModel,
      mimeType,
      imageBase64,
      'MINIMAL',
    );
    return {
      payload: flashPayload,
      modelUsed: flashModel,
      escalated: true,
      elapsedMs: Date.now() - startedAt,
    };
  } catch (flashErr) {
    if (litePayload) {
      console.warn(
        `[cargo-scan] ${flashModel} escalation failed, returning ${liteModel} result:`,
        flashErr,
      );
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

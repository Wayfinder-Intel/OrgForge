import { jsonResponse, readSessionFromRequest } from './_lib/session';
import { scanCargoContractWithGemini } from './_lib/cargoVisionServer';
import { findOrCreateDiscordUser, getWixServerClient } from './_lib/wixServer';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
/** Cap incoming base64 payload at ~4 MB (~3 MB raw image) */
const MAX_BASE64_LENGTH = 4_200_000;
/** Rolling per-user scan quota per 24h window (in-memory per warm function instance) */
const DAILY_SCAN_LIMIT = Number(process.env.CARGO_DAILY_SCAN_LIMIT || 100);
const WINDOW_MS = 24 * 60 * 60 * 1000;

const scanTimestampsByUser = new Map<string, number[]>();

function checkAndRecordRateLimit(discordId: string): { allowed: boolean; remaining: number } {
  const now = Date.now();
  const cutoff = now - WINDOW_MS;
  const recent = (scanTimestampsByUser.get(discordId) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= DAILY_SCAN_LIMIT) {
    scanTimestampsByUser.set(discordId, recent);
    return { allowed: false, remaining: 0 };
  }
  recent.push(now);
  scanTimestampsByUser.set(discordId, recent);
  return { allowed: true, remaining: Math.max(0, DAILY_SCAN_LIMIT - recent.length) };
}

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const session = readSessionFromRequest(req);
    if (!session) {
      return jsonResponse(
        { error: 'Sign in with Discord to scan contract screenshots in Cargo Route Planner.' },
        401,
      );
    }

    const wixClient = getWixServerClient();
    const { user } = await findOrCreateDiscordUser(
      wixClient,
      session.discordId,
      session.username,
      session.avatarUrl,
    );
    if (user.banned) {
      return jsonResponse({ error: 'Account suspended.' }, 403);
    }

    const rate = checkAndRecordRateLimit(user.discordId);
    if (!rate.allowed) {
      return jsonResponse(
        {
          error: `Daily contract scan limit reached (${DAILY_SCAN_LIMIT}/24h). Try again later or add contracts manually.`,
        },
        429,
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      imageBase64?: unknown;
      mimeType?: unknown;
    };

    const mimeType = String(body.mimeType ?? '').trim().toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return jsonResponse({ error: 'Unsupported image format. Use PNG, JPEG, or WebP.' }, 400);
    }

    const rawBase64 = String(body.imageBase64 ?? '').trim();
    if (!rawBase64 || rawBase64.length > MAX_BASE64_LENGTH) {
      return jsonResponse(
        { error: 'Screenshot is empty or too large (max ~3 MB after compression).' },
        400,
      );
    }

    const result = await scanCargoContractWithGemini(rawBase64, mimeType);
    return jsonResponse({
      ...result,
      remainingDailyScans: rate.remaining,
    });
  } catch (err) {
    console.error('[api/cargo-scan] Error:', err);
    const rawMsg = err instanceof Error ? err.message : '';
    let msg = 'Contract screenshot scan failed. Please try again.';
    if (rawMsg.includes('GEMINI_API_KEY')) {
      msg = 'Screenshot scanning is not configured on this server (missing GEMINI_API_KEY).';
    } else if (rawMsg.includes('HTTP 429')) {
      msg = 'Gemini API rate limit / quota reached (HTTP 429). Wait a moment or check Google AI Studio billing.';
    } else if (rawMsg.includes('HTTP 400') || rawMsg.includes('HTTP 401') || rawMsg.includes('HTTP 403')) {
      msg = `Gemini API rejected the request (${rawMsg.slice(0, 140)}). Check GEMINI_API_KEY in Netlify.`;
    } else if (rawMsg.includes('HTTP 404') || rawMsg.includes('HTTP 500') || rawMsg.includes('HTTP 503')) {
      msg = `Gemini Vision service error (${rawMsg.slice(0, 120)}). Please try again.`;
    } else if (rawMsg) {
      msg = `Contract scan failed: ${rawMsg.slice(0, 140)}`;
    }
    return jsonResponse({ error: msg }, 500);
  }
}

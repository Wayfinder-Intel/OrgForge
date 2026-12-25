import type {
  MaterialCategory,
  MaterialUnit,
  VaultHistoryDelta,
  VaultHistoryEntry,
  VaultHistoryKind,
  VaultLot,
  VaultState,
} from '../../src/vault/types/vault';
import { jsonResponse, readSessionFromRequest } from './_lib/session';
import {
  COLLECTIONS,
  findOrCreateDiscordUser,
  getWixServerClient,
  parseJsonArray,
} from './_lib/wixServer';

const VALID_CATEGORIES = new Set<MaterialCategory>(['ore', 'gem', 'salvage']);
const VALID_UNITS = new Set<MaterialUnit>(['cSCU', 'units']);
const VALID_HISTORY_KINDS = new Set<VaultHistoryKind>([
  'refinery',
  'manual_add',
  'craft',
  'manual_deduct',
  'adjustment',
]);

function sanitizeVaultLots(raw: unknown): VaultLot[] {
  if (!Array.isArray(raw)) return [];
  const out: VaultLot[] = [];
  for (const item of raw.slice(0, 500)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const material = String(obj.material ?? '').trim().slice(0, 60);
    if (!material) continue;
    const category: MaterialCategory = VALID_CATEGORIES.has(obj.category as MaterialCategory)
      ? (obj.category as MaterialCategory)
      : 'ore';
    const unit: MaterialUnit = VALID_UNITS.has(obj.unit as MaterialUnit)
      ? (obj.unit as MaterialUnit)
      : category === 'gem'
        ? 'units'
        : 'cSCU';
    const quality = Math.min(1000, Math.max(0, Math.round(Number(obj.quality) || 0)));
    const quantity = Math.min(999_999, Math.max(0, Math.round(Number(obj.quantity) || 0)));
    if (quantity <= 0) continue;
    const location = String(obj.location ?? '').trim().slice(0, 60) || undefined;
    const id =
      String(obj.id ?? '').trim().slice(0, 64) ||
      `vlt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const updatedAt = String(obj.updatedAt ?? '').trim().slice(0, 40) || new Date().toISOString();
    out.push({ id, material, category, unit, quality, quantity, location, updatedAt });
  }
  return out;
}

function sanitizeVaultHistory(raw: unknown): VaultHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: VaultHistoryEntry[] = [];
  for (const item of raw.slice(0, 150)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const kind: VaultHistoryKind = VALID_HISTORY_KINDS.has(obj.kind as VaultHistoryKind)
      ? (obj.kind as VaultHistoryKind)
      : 'adjustment';
    const summary = String(obj.summary ?? '').trim().slice(0, 180);
    if (!summary) continue;
    const id =
      String(obj.id ?? '').trim().slice(0, 64) ||
      `vh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const station = String(obj.station ?? '').trim().slice(0, 60) || undefined;
    const itemName = String(obj.itemName ?? '').trim().slice(0, 100) || undefined;
    const fingerprint = String(obj.fingerprint ?? '').trim().slice(0, 240) || undefined;
    const createdAt = String(obj.createdAt ?? '').trim().slice(0, 40) || new Date().toISOString();

    const rawDeltas = Array.isArray(obj.deltas) ? obj.deltas : [];
    const deltas: VaultHistoryDelta[] = [];
    for (const d of rawDeltas.slice(0, 40)) {
      if (!d || typeof d !== 'object') continue;
      const dobj = d as Record<string, unknown>;
      const mat = String(dobj.material ?? '').trim().slice(0, 60);
      if (!mat) continue;
      const unit: MaterialUnit = VALID_UNITS.has(dobj.unit as MaterialUnit)
        ? (dobj.unit as MaterialUnit)
        : 'cSCU';
      const quality = Math.min(1000, Math.max(0, Math.round(Number(dobj.quality) || 0)));
      const delta = Math.max(-999_999, Math.min(999_999, Math.round(Number(dobj.delta) || 0)));
      if (delta === 0) continue;
      deltas.push({ material: mat, unit, quality, delta });
    }

    out.push({ id, kind, summary, station, itemName, deltas, fingerprint, createdAt });
  }
  return out;
}

function mapUserDocToVault(doc: Record<string, unknown>): VaultState {
  return {
    lots: sanitizeVaultLots(parseJsonArray<VaultLot>(doc.vaultLots, [])),
    history: sanitizeVaultHistory(parseJsonArray<VaultHistoryEntry>(doc.vaultHistory, [])),
    updatedAt: String(doc.vaultUpdatedAt ?? doc._updatedDate ?? new Date().toISOString()),
  };
}

export default async function handler(req: Request): Promise<Response> {
  try {
    const session = readSessionFromRequest(req);
    const wixClient = getWixServerClient();

    if (req.method === 'GET') {
      if (!session) {
        return jsonResponse({ myVault: null });
      }

      const { doc: userDoc, user } = await findOrCreateDiscordUser(
        wixClient,
        session.discordId,
        session.username,
        session.avatarUrl,
      );

      if (user.banned) {
        return jsonResponse({ error: 'Account suspended.' }, 403);
      }

      return jsonResponse({ myVault: mapUserDocToVault(userDoc) });
    }

    if (req.method === 'POST') {
      if (!session) {
        return jsonResponse({ error: 'Sign in with Discord to sync your Material Vault.' }, 401);
      }

      const { doc: userDoc, user } = await findOrCreateDiscordUser(
        wixClient,
        session.discordId,
        session.username,
        session.avatarUrl,
      );

      if (user.banned) {
        return jsonResponse({ error: 'Account suspended.' }, 403);
      }

      const body = (await req.json().catch(() => ({}))) as {
        action?: string;
        lots?: unknown;
        history?: unknown;
      };

      if (body.action === 'saveMyVault') {
        const cleanLots = sanitizeVaultLots(body.lots);
        const cleanHistory = sanitizeVaultHistory(body.history);
        const nowIso = new Date().toISOString();

        const updatedDoc = await wixClient.items.update(COLLECTIONS.users, {
          ...userDoc,
          _id: userDoc._id,
          vaultLots: JSON.stringify(cleanLots),
          vaultHistory: JSON.stringify(cleanHistory),
          vaultUpdatedAt: nowIso,
        });

        return jsonResponse({ myVault: mapUserDocToVault(updatedDoc as Record<string, unknown>) });
      }

      return jsonResponse({ error: `Unknown vault action: ${String(body.action || '')}` }, 400);
    }

    return jsonResponse({ error: 'Method not allowed' }, 405);
  } catch (err) {
    console.error('[api/vault] Error:', err);
    return jsonResponse({ error: 'Vault request failed.' }, 500);
  }
}

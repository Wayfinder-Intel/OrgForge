import type { HangarOwnership, HangarShipEntry, PilotHangar } from '../../src/hangar/types/hangar';
import { jsonResponse, readSessionFromRequest } from './_lib/session';
import { loadShipTemplates } from './_lib/ships';
import {
  COLLECTIONS,
  findOrCreateDiscordUser,
  getWixServerClient,
  mapOrgUser,
  parseJsonArray,
  queryAll,
} from './_lib/wixServer';

function sanitizeShips(raw: unknown): HangarShipEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: HangarShipEntry[] = [];
  for (const item of raw.slice(0, 250)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const shipTemplateId = String(obj.shipTemplateId ?? '').trim();
    if (!shipTemplateId) continue;
    const ownership: HangarOwnership = obj.ownership === 'pledge' ? 'pledge' : 'auec';
    const id =
      String(obj.id ?? '').trim() ||
      `hng-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const notes = String(obj.notes ?? '').trim().slice(0, 140) || undefined;
    const callsign = String(obj.callsign ?? '').trim().slice(0, 48) || undefined;
    const rawErkul = String(obj.erkulUrl ?? '').trim();
    let erkulUrl: string | undefined;
    if (rawErkul) {
      const candidate = /^https?:\/\//i.test(rawErkul) ? rawErkul : `https://${rawErkul}`;
      try {
        const parsed = new URL(candidate);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          erkulUrl = parsed.toString().slice(0, 300);
        }
      } catch {
        // Ignore invalid URLs
      }
    }
    const addedAt = String(obj.addedAt ?? '').trim() || new Date().toISOString();
    out.push({ id, shipTemplateId, ownership, notes, callsign, erkulUrl, addedAt });
  }
  return out;
}

function mapUserDocToHangar(doc: Record<string, unknown>): PilotHangar {
  const user = mapOrgUser(doc);
  return {
    discordId: user.discordId,
    username: user.username,
    avatarUrl: user.avatarUrl,
    ships: sanitizeShips(parseJsonArray<HangarShipEntry>(doc.hangarShips, [])),
    updatedAt: String(doc.hangarUpdatedAt ?? doc._updatedDate ?? new Date().toISOString()),
  };
}

export default async function handler(req: Request): Promise<Response> {
  try {
    const session = readSessionFromRequest(req);
    const wixClient = getWixServerClient();

    if (req.method === 'GET') {
      const url = new URL(req.url);
      const requestedOrgId = (url.searchParams.get('orgId') || '').trim();
      const shipTemplates = await loadShipTemplates(wixClient);

      if (!session) {
        return jsonResponse({ shipTemplates, orgHangars: [], myHangar: null });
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

      const activeOrgId =
        requestedOrgId && user.orgIds.includes(requestedOrgId)
          ? requestedOrgId
          : user.activeOrgId || user.orgIds[0] || '';

      const myHangar = mapUserDocToHangar(userDoc);

      if (!activeOrgId) {
        return jsonResponse({ shipTemplates, orgHangars: [myHangar], myHangar });
      }

      const allUserDocs = await queryAll(wixClient, COLLECTIONS.users);
      const orgHangars = allUserDocs
        .filter((d) => {
          if (Boolean(d.banned)) return false;
          const orgIds = parseJsonArray<string>(d.orgIds, []);
          return orgIds.includes(activeOrgId);
        })
        .map(mapUserDocToHangar);

      return jsonResponse({ shipTemplates, orgHangars, myHangar });
    }

    if (req.method === 'POST') {
      if (!session) {
        return jsonResponse({ error: 'Sign in with Discord to save your Hangar.' }, 401);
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
        ships?: unknown;
      };

      if (body.action === 'saveMyHangar') {
        const cleanShips = sanitizeShips(body.ships);
        const nowIso = new Date().toISOString();

        const updatedDoc = await wixClient.items.update(COLLECTIONS.users, {
          ...userDoc,
          _id: userDoc._id,
          hangarShips: JSON.stringify(cleanShips),
          hangarUpdatedAt: nowIso,
        });

        const myHangar = mapUserDocToHangar(updatedDoc as Record<string, unknown>);
        return jsonResponse({ myHangar });
      }

      return jsonResponse({ error: `Unknown hangar action: ${String(body.action || '')}` }, 400);
    }

    return jsonResponse({ error: 'Method not allowed' }, 405);
  } catch (err) {
    console.error('[api/hangar] Error:', err);
    return jsonResponse({ error: 'Hangar request failed.' }, 500);
  }
}

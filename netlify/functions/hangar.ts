import type { HangarOwnership, HangarShipEntry, PilotHangar } from '../../src/hangar/types/hangar';
import { SEED_SHIP_TEMPLATES } from '../../src/planner/data/seedData';
import type { ShipPin, ShipRoleTag, ShipTemplate } from '../../src/planner/types/planner';
import { jsonResponse, readSessionFromRequest } from './_lib/session';
import {
  COLLECTIONS,
  findOrCreateDiscordUser,
  getWixServerClient,
  mapOrgUser,
  parseJsonArray,
  queryAll,
} from './_lib/wixServer';

const PLANNER_SHIPS_COLLECTION = process.env.WIX_COLLECTION_PLANNER_SHIPS || 'PlannerShips';
const ARCHITECTS_CONFIG_SHIP_ID = '__config_architects__';

function mapWixShipDoc(doc: Record<string, unknown>): (ShipTemplate & { _deleted?: boolean }) | null {
  const shipId = String(doc.shipId ?? '').trim();
  if (!shipId || shipId === ARCHITECTS_CONFIG_SHIP_ID) return null;
  return {
    id: shipId,
    name: String(doc.name ?? 'Unknown Ship'),
    manufacturer: String(doc.manufacturer ?? 'Unknown'),
    roleTags: parseJsonArray<ShipRoleTag>(doc.roleTags, ['Fighter']),
    wireframeUrl: String(doc.wireframeUrl ?? ''),
    pins: parseJsonArray<ShipPin>(doc.pins, []),
    verified: Boolean(doc.verified),
    defaultCarrierCapacity:
      doc.defaultCarrierCapacity !== undefined && doc.defaultCarrierCapacity !== null
        ? Number(doc.defaultCarrierCapacity) || undefined
        : undefined,
    sourceFile: doc.sourceFile ? String(doc.sourceFile) : undefined,
    updatedAt: String(doc.updatedAt ?? doc._updatedDate ?? new Date().toISOString()),
    _deleted: Boolean(doc.deleted),
  };
}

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

async function loadVerifiedShips(
  wixClient: ReturnType<typeof getWixServerClient>,
): Promise<ShipTemplate[]> {
  try {
    const rawShipDocs = await queryAll(wixClient, PLANNER_SHIPS_COLLECTION);
    const shipMap = new Map<string, ShipTemplate>();
    for (const seed of SEED_SHIP_TEMPLATES) {
      shipMap.set(seed.id, seed);
    }
    for (const doc of rawShipDocs) {
      const mapped = mapWixShipDoc(doc);
      if (!mapped) continue;
      if (mapped._deleted) {
        shipMap.delete(mapped.id);
      } else {
        const { _deleted: _unused, ...clean } = mapped;
        shipMap.set(clean.id, clean);
      }
    }
    return Array.from(shipMap.values());
  } catch {
    return SEED_SHIP_TEMPLATES;
  }
}

export default async function handler(req: Request): Promise<Response> {
  const session = readSessionFromRequest(req);
  const wixClient = getWixServerClient();

  try {
    if (req.method === 'GET') {
      const url = new URL(req.url);
      const requestedOrgId = (url.searchParams.get('orgId') || '').trim();
      const shipTemplates = await loadVerifiedShips(wixClient);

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
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Hangar request failed.' },
      500,
    );
  }
}

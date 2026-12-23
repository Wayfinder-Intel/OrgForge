import { SEED_SHIP_TEMPLATES } from '../../../src/planner/data/seedData';
import type { ShipPin, ShipRoleTag, ShipTemplate } from '../../../src/planner/types/planner';
import { COLLECTIONS, parseJsonArray, queryAll, type getWixServerClient } from './wixServer';

export const PLANNER_SHIPS_COLLECTION = COLLECTIONS.plannerShips;
export const ARCHITECTS_CONFIG_SHIP_ID = '__config_architects__';

export function mapWixShipDoc(
  doc: Record<string, unknown>,
): (ShipTemplate & { _deleted?: boolean }) | null {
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

export function mergeShipCatalog(shipDocs: (Record<string, unknown> & { _id: string })[]): {
  shipTemplates: ShipTemplate[];
  architectUserIds: string[];
} {
  let architectUserIds: string[] = [];
  const overrides = new Map<string, ShipTemplate & { _deleted?: boolean }>();

  for (const doc of shipDocs) {
    if (String(doc.shipId ?? '') === ARCHITECTS_CONFIG_SHIP_ID) {
      architectUserIds = parseJsonArray<string>(doc.architectUserIds, []);
      continue;
    }
    const mapped = mapWixShipDoc(doc);
    if (mapped) overrides.set(mapped.id, mapped);
  }

  const merged: ShipTemplate[] = [];
  const seen = new Set<string>();

  for (const seed of SEED_SHIP_TEMPLATES) {
    seen.add(seed.id);
    const ov = overrides.get(seed.id);
    if (ov?._deleted) continue;
    if (ov) {
      const { _deleted: _unused, ...clean } = ov;
      merged.push(clean);
    } else {
      merged.push(seed);
    }
  }

  for (const [id, ov] of overrides.entries()) {
    if (seen.has(id) || ov._deleted) continue;
    const { _deleted: _unused, ...clean } = ov;
    merged.push(clean);
  }

  return { shipTemplates: merged, architectUserIds };
}

export async function loadShipTemplates(
  wixClient: ReturnType<typeof getWixServerClient>,
): Promise<ShipTemplate[]> {
  try {
    const rawShipDocs = await queryAll(wixClient, PLANNER_SHIPS_COLLECTION);
    return mergeShipCatalog(rawShipDocs).shipTemplates;
  } catch {
    return SEED_SHIP_TEMPLATES;
  }
}

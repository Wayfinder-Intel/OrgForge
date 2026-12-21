import {
  CARGO_LOCATIONS,
  JUMP_POINTS,
  PLANET_ORBITAL_ANCHORS,
  type CargoLocation,
  type JumpPointLink,
  type StarSystem,
} from '../data/cargoLocations';

export const SCUNPACKED_STARMAP_POSITIONS_URL =
  'https://raw.githubusercontent.com/StarCitizenWiki/scunpacked-data/master/starmap_positions.json';

const STARMAP_CACHE_KEY = 'orgforge_starmap_sync_v1';

export interface StarmapSyncResult {
  locationCount: number;
  jumpPointCount: number;
  syncedAt: string;
  sourceUrl: string;
}

interface RawStarmapEntity {
  uuid?: string;
  name?: string;
  type?: string;
  system?: string;
  parent_uuid?: string | null;
  x?: number;
  y?: number;
  z?: number;
}

interface RawStarmapPayload {
  entities?: RawStarmapEntity[];
  connections?: Array<{
    entry_uuid?: string;
    exit_uuid?: string;
    entry_system?: string;
    exit_system?: string;
  }>;
}

const HAUL_TYPES = new Set([
  'LandingZone',
  'Outpost',
  'Manmade',
  'Manmade_VisibleOnInteraction',
]);

function isStarSystem(s: string | undefined): s is StarSystem {
  return s === 'stanton' || s === 'pyro' || s === 'nyx';
}

export function parseStarmapPositionsPayload(payload: RawStarmapPayload): {
  locations: CargoLocation[];
  jumpPoints: JumpPointLink[];
} {
  const entities = Array.isArray(payload.entities) ? payload.entities : [];
  const byId = new Map<string, RawStarmapEntity>();
  for (const e of entities) {
    if (e.uuid) byId.set(e.uuid, e);
  }

  function findParentBody(e: RawStarmapEntity): RawStarmapEntity | null {
    let cur = e.parent_uuid ? byId.get(e.parent_uuid) : undefined;
    let guard = 0;
    while (cur && guard++ < 8) {
      if (cur.type === 'Moon' || cur.type === 'Planet') return cur;
      cur = cur.parent_uuid ? byId.get(cur.parent_uuid) : undefined;
    }
    return null;
  }

  // Keep planetary orbital anchors + any static Nyx I sites not yet in upstream
  const seen = new Set<string>();
  const locations: CargoLocation[] = [];

  for (const anchor of PLANET_ORBITAL_ANCHORS) {
    seen.add(`${anchor.system}|${anchor.name}`.toLowerCase());
    locations.push(anchor);
  }

  for (const e of entities) {
    if (!e.uuid || !e.name || !e.type || !isStarSystem(e.system)) continue;
    if (!HAUL_TYPES.has(e.type) || /\bclinic\b/i.test(e.name)) continue;
    const key = `${e.system}|${e.name}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const body = findParentBody(e);
    const isSurface = e.type === 'LandingZone' || e.type === 'Outpost';
    const kind =
      e.type === 'LandingZone' ? 'city' : e.type === 'Outpost' ? 'outpost' : 'station';

    locations.push({
      id: e.uuid,
      name: e.name,
      system: e.system,
      kind,
      surface: isSurface,
      parentBody: body?.name,
      x: Math.round(((Number(e.x) || 0) / 1e6) * 1000) / 1000,
      y: Math.round(((Number(e.y) || 0) / 1e6) * 1000) / 1000,
      z: Math.round(((Number(e.z) || 0) / 1e6) * 1000) / 1000,
    });
  }

  // Preserve bundled Nyx I fallback sites ONLY when upstream starmap_positions.json
  // does not yet include them — once upstream adds coordinates for a site, upstream wins automatically.
  for (const staticLoc of CARGO_LOCATIONS) {
    if (!staticLoc.id.startsWith('nyx1-site-')) continue;
    const key = `${staticLoc.system}|${staticLoc.name}`.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      locations.push(staticLoc);
    }
  }

  const jumpPoints: JumpPointLink[] = [];
  for (const c of payload.connections ?? []) {
    if (!isStarSystem(c.entry_system) || !isStarSystem(c.exit_system)) continue;
    const a = c.entry_uuid ? byId.get(c.entry_uuid) : undefined;
    const b = c.exit_uuid ? byId.get(c.exit_uuid) : undefined;
    jumpPoints.push({
      fromSystem: c.entry_system,
      toSystem: c.exit_system,
      entryName: a?.name ?? `${c.entry_system} Jump Point`,
      exitName: b?.name ?? `${c.exit_system} Jump Point`,
      entry: {
        x: Math.round(((Number(a?.x) || 0) / 1e6) * 1000) / 1000,
        y: Math.round(((Number(a?.y) || 0) / 1e6) * 1000) / 1000,
        z: Math.round(((Number(a?.z) || 0) / 1e6) * 1000) / 1000,
      },
      exit: {
        x: Math.round(((Number(b?.x) || 0) / 1e6) * 1000) / 1000,
        y: Math.round(((Number(b?.y) || 0) / 1e6) * 1000) / 1000,
        z: Math.round(((Number(b?.z) || 0) / 1e6) * 1000) / 1000,
      },
    });
  }

  return { locations, jumpPoints };
}

/**
 * Fetches fresh starmap locations & jump points from StarCitizenWiki/scunpacked-data,
 * caches them locally, and refreshes the live in-memory CARGO_LOCATIONS / JUMP_POINTS arrays.
 */
export async function syncCargoStarmapFromScunpacked(
  url = SCUNPACKED_STARMAP_POSITIONS_URL,
): Promise<StarmapSyncResult> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  const payload = (await res.json()) as RawStarmapPayload;
  const { locations, jumpPoints } = parseStarmapPositionsPayload(payload);
  if (locations.length === 0) {
    throw new Error('Remote starmap_positions.json returned 0 haulable locations.');
  }

  // Update in-memory arrays in place so locationMatcher & routePlanner see fresh data immediately
  CARGO_LOCATIONS.splice(0, CARGO_LOCATIONS.length, ...locations);
  if (jumpPoints.length > 0) {
    JUMP_POINTS.splice(0, JUMP_POINTS.length, ...jumpPoints);
  }

  const syncedAt = new Date().toISOString();
  try {
    localStorage.setItem(
      STARMAP_CACHE_KEY,
      JSON.stringify({ syncedAt, sourceUrl: url, locations, jumpPoints }),
    );
  } catch {
    // Ignore localStorage quota errors
  }

  return {
    locationCount: locations.length,
    jumpPointCount: jumpPoints.length,
    syncedAt,
    sourceUrl: url,
  };
}

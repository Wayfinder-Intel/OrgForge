import type { HangarShipEntry } from '../../hangar/types/hangar';
import type { ShipTemplate } from '../../planner/types/planner';
import type { CargoShipSpec } from '../types/cargo';

/**
 * Curated Star Citizen cargo hull capacities & max single-box SCU ratings.
 * Used both as the standalone "All Cargo Ships" picker and to enrich My Hangar hulls.
 */
export const CARGO_SHIP_CATALOG: CargoShipSpec[] = [
  { id: 'hull-c', name: 'Hull C', manufacturer: 'MISC', scu: 4608, maxBoxScu: 32, orbitalOnly: true },
  { id: 'ironclad', name: 'Ironclad', manufacturer: 'Drake', scu: 1536, maxBoxScu: 32 },
  { id: 'c2-hercules', name: 'C2 Hercules', manufacturer: 'Crusader', scu: 696, maxBoxScu: 32 },
  { id: 'polaris', name: 'Polaris', manufacturer: 'RSI', scu: 576, maxBoxScu: 32 },
  { id: 'caterpillar', name: 'Caterpillar', manufacturer: 'Drake', scu: 576, maxBoxScu: 24 },
  { id: 'm2-hercules', name: 'M2 Hercules', manufacturer: 'Crusader', scu: 522, maxBoxScu: 32 },
  { id: 'carrack', name: 'Carrack', manufacturer: 'Anvil', scu: 456, maxBoxScu: 16 },
  { id: 'hull-b', name: 'Hull B', manufacturer: 'MISC', scu: 384, maxBoxScu: 32 },
  { id: 'starlancer-max', name: 'Starlancer MAX', manufacturer: 'MISC', scu: 224, maxBoxScu: 32 },
  { id: 'argo-raft', name: 'RAFT', manufacturer: 'ARGO', scu: 192, maxBoxScu: 32 },
  { id: 'constellation-taurus', name: 'Constellation Taurus', manufacturer: 'RSI', scu: 174, maxBoxScu: 32 },
  { id: 'zeus-mk-ii-cl', name: 'Zeus Mk II CL', manufacturer: 'RSI', scu: 128, maxBoxScu: 32 },
  { id: 'freelancer-max', name: 'Freelancer MAX', manufacturer: 'MISC', scu: 120, maxBoxScu: 16 },
  { id: 'mercury-star-runner', name: 'Mercury Star Runner', manufacturer: 'Crusader', scu: 114, maxBoxScu: 16 },
  { id: 'constellation-andromeda', name: 'Constellation Andromeda', manufacturer: 'RSI', scu: 96, maxBoxScu: 16 },
  { id: 'corsair', name: 'Corsair', manufacturer: 'Drake', scu: 72, maxBoxScu: 16 },
  { id: 'c1-spirit', name: 'C1 Spirit', manufacturer: 'Crusader', scu: 64, maxBoxScu: 32 },
  { id: 'hull-a', name: 'Hull A', manufacturer: 'MISC', scu: 64, maxBoxScu: 16 },
  { id: 'freelancer', name: 'Freelancer', manufacturer: 'MISC', scu: 66, maxBoxScu: 8 },
  { id: 'cutlass-black', name: 'Cutlass Black', manufacturer: 'Drake', scu: 46, maxBoxScu: 16 },
  { id: 'valkyrie', name: 'Valkyrie', manufacturer: 'Anvil', scu: 30, maxBoxScu: 8 },
  { id: 'nomad', name: 'Nomad', manufacturer: 'Consolidated Outland', scu: 24, maxBoxScu: 8 },
  { id: 'avenger-titan', name: 'Avenger Titan', manufacturer: 'Aegis', scu: 8, maxBoxScu: 4 },
  { id: 'cutter', name: 'Cutter', manufacturer: 'Drake', scu: 4, maxBoxScu: 2 },
];

function normShipName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function lookupCargoSpecForShipName(name: string): CargoShipSpec | null {
  const target = normShipName(name);
  if (!target) return null;

  // Exact match
  for (const spec of CARGO_SHIP_CATALOG) {
    if (normShipName(spec.name) === target) return spec;
  }
  // Substring match (e.g. "ARGO RAFT" -> "RAFT", "Crusader C2 Hercules" -> "C2 Hercules")
  for (const spec of CARGO_SHIP_CATALOG) {
    const n = normShipName(spec.name);
    if (target.includes(n) || n.includes(target)) return spec;
  }
  // Short-code aliases
  if (/\bc2\b/.test(target)) return CARGO_SHIP_CATALOG.find((s) => s.id === 'c2-hercules') ?? null;
  if (/\bm2\b/.test(target)) return CARGO_SHIP_CATALOG.find((s) => s.id === 'm2-hercules') ?? null;
  if (/\bc1\b/.test(target)) return CARGO_SHIP_CATALOG.find((s) => s.id === 'c1-spirit') ?? null;
  if (/\braft\b/.test(target)) return CARGO_SHIP_CATALOG.find((s) => s.id === 'argo-raft') ?? null;
  if (/\btaurus\b/.test(target)) return CARGO_SHIP_CATALOG.find((s) => s.id === 'constellation-taurus') ?? null;
  if (/\bconstellation\b/.test(target)) return CARGO_SHIP_CATALOG.find((s) => s.id === 'constellation-andromeda') ?? null;
  if (/\bmsr\b/.test(target)) return CARGO_SHIP_CATALOG.find((s) => s.id === 'mercury-star-runner') ?? null;
  return null;
}

/**
 * Converts a user's My Hangar entries into selectable CargoShipSpec items,
 * filtering to ships that have known cargo capacity (or Freighter role tag).
 */
export function buildHangarCargoShips(
  entries: HangarShipEntry[],
  templates: ShipTemplate[],
): CargoShipSpec[] {
  const tplById = new Map(templates.map((t) => [t.id, t]));
  const result: CargoShipSpec[] = [];

  for (const entry of entries) {
    const tpl = tplById.get(entry.shipTemplateId);
    if (!tpl) continue;
    const spec = lookupCargoSpecForShipName(tpl.name);
    const isFreighter = tpl.roleTags.includes('Freighter');
    if (!spec && !isFreighter) continue;

    result.push({
      id: `hangar-${entry.id}`,
      name: tpl.name,
      manufacturer: tpl.manufacturer,
      scu: spec?.scu ?? 96,
      maxBoxScu: spec?.maxBoxScu ?? 16,
      orbitalOnly: spec?.orbitalOnly,
      fromHangar: true,
      hangarEntryId: entry.id,
      callsign: entry.callsign,
      notes: entry.notes,
      wireframeUrl: tpl.wireframeUrl,
    });
  }

  // Sort largest SCU first
  return result.sort((a, b) => b.scu - a.scu);
}

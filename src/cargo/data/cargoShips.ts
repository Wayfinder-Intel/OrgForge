import type { HangarShipEntry } from '../../hangar/types/hangar';
import type { ShipTemplate } from '../../planner/types/planner';
import type { CargoShipSpec } from '../types/cargo';

interface CatalogShipEntry extends CargoShipSpec {
  /** Extra normalized name aliases (exact or substring) for matching Hangar templates */
  aliases?: string[];
}

/**
 * Star Citizen cargo-grid hull capacities & max single-box SCU ratings.
 * Covers everything from 1-2 SCU small ships/couriers up to capital freighters.
 * Used both as the standalone "All Ships" picker and to enrich My Hangar hulls.
 */
const RAW_CARGO_SHIP_CATALOG: CatalogShipEntry[] = [
  // Capital & Heavy Freighters
  { id: 'hull-c', name: 'Hull C', manufacturer: 'MISC', scu: 4608, maxBoxScu: 32, orbitalOnly: true },
  { id: 'ironclad', name: 'Ironclad', manufacturer: 'Drake', scu: 1536, maxBoxScu: 32 },
  { id: 'idris', name: 'Idris', manufacturer: 'Aegis', scu: 1376, maxBoxScu: 32 },
  { id: 'ironclad-assault', name: 'Ironclad Assault', manufacturer: 'Drake', scu: 1152, maxBoxScu: 32 },
  { id: 'c2-hercules', name: 'C2 Hercules', manufacturer: 'Crusader', scu: 696, maxBoxScu: 32, aliases: ['c2'] },
  { id: 'polaris', name: 'Polaris', manufacturer: 'RSI', scu: 576, maxBoxScu: 32 },
  { id: 'caterpillar', name: 'Caterpillar', manufacturer: 'Drake', scu: 576, maxBoxScu: 24 },
  { id: 'm2-hercules', name: 'M2 Hercules', manufacturer: 'Crusader', scu: 522, maxBoxScu: 32, aliases: ['m2'] },
  { id: 'carrack', name: 'Carrack', manufacturer: 'Anvil', scu: 456, maxBoxScu: 16 },
  { id: 'reclaimer', name: 'Reclaimer', manufacturer: 'Aegis', scu: 420, maxBoxScu: 16 },
  { id: 'liberator', name: 'Liberator', manufacturer: 'Anvil', scu: 400, maxBoxScu: 32 },
  { id: '890-jump', name: '890 Jump', manufacturer: 'Origin', scu: 388, maxBoxScu: 16 },
  { id: 'hull-b', name: 'Hull B', manufacturer: 'MISC', scu: 384, maxBoxScu: 32 },
  { id: 'railen', name: 'Railen', manufacturer: 'Gatac', scu: 320, maxBoxScu: 16 },
  { id: 'starfarer-gemini', name: 'Starfarer Gemini', manufacturer: 'MISC', scu: 291, maxBoxScu: 16 },
  { id: 'starfarer', name: 'Starfarer', manufacturer: 'MISC', scu: 291, maxBoxScu: 16 },
  { id: 'hermes', name: 'Hermes', manufacturer: 'RSI', scu: 288, maxBoxScu: 32 },
  { id: 'starlancer-max', name: 'Starlancer MAX', manufacturer: 'MISC', scu: 224, maxBoxScu: 32, aliases: ['starlancer'] },
  { id: 'a2-hercules', name: 'A2 Hercules', manufacturer: 'Crusader', scu: 216, maxBoxScu: 32, aliases: ['a2'] },
  { id: 'argo-raft', name: 'RAFT', manufacturer: 'ARGO', scu: 192, maxBoxScu: 32 },
  { id: 'asgard', name: 'Asgard', manufacturer: 'Anvil', scu: 180, maxBoxScu: 32 },
  { id: 'constellation-taurus', name: 'Constellation Taurus', manufacturer: 'RSI', scu: 174, maxBoxScu: 32, aliases: ['taurus'] },

  // Medium Freighters & Multi-Role
  { id: 'zeus-mk-ii-cl', name: 'Zeus Mk II CL', manufacturer: 'RSI', scu: 128, maxBoxScu: 32 },
  { id: 'freelancer-max', name: 'Freelancer MAX', manufacturer: 'MISC', scu: 120, maxBoxScu: 16 },
  { id: 'mercury-star-runner', name: 'Mercury Star Runner', manufacturer: 'Crusader', scu: 114, maxBoxScu: 16, aliases: ['msr'] },
  {
    id: 'constellation-andromeda',
    name: 'Constellation Andromeda',
    manufacturer: 'RSI',
    scu: 96,
    maxBoxScu: 16,
    aliases: ['constellation mk iv', 'constellation mk v', 'constellation'],
  },
  { id: 'perseus', name: 'Perseus', manufacturer: 'RSI', scu: 96, maxBoxScu: 16 },
  { id: 'starlancer-tac', name: 'Starlancer TAC', manufacturer: 'MISC', scu: 96, maxBoxScu: 16 },
  { id: 'retaliator', name: 'Retaliator', manufacturer: 'Aegis', scu: 74, maxBoxScu: 8 },
  { id: 'corsair', name: 'Corsair', manufacturer: 'Drake', scu: 72, maxBoxScu: 16 },
  { id: 'freelancer', name: 'Freelancer', manufacturer: 'MISC', scu: 66, maxBoxScu: 8 },
  { id: 'c1-spirit', name: 'C1 Spirit', manufacturer: 'Crusader', scu: 64, maxBoxScu: 32, aliases: ['spirit c1', 'c1'] },
  { id: 'hull-a', name: 'Hull A', manufacturer: 'MISC', scu: 64, maxBoxScu: 16 },
  { id: 'cutlass-black', name: 'Cutlass Black', manufacturer: 'Drake', scu: 46, maxBoxScu: 16 },
  { id: '400i', name: '400i', manufacturer: 'Origin', scu: 42, maxBoxScu: 8 },
  { id: '600i', name: '600i', manufacturer: 'Origin', scu: 40, maxBoxScu: 8 },
  { id: 'hammerhead', name: 'Hammerhead', manufacturer: 'Aegis', scu: 40, maxBoxScu: 8 },
  { id: 'freelancer-mis', name: 'Freelancer MIS', manufacturer: 'MISC', scu: 36, maxBoxScu: 8 },
  { id: 'zeus-mk-ii-es', name: 'Zeus Mk II ES', manufacturer: 'RSI', scu: 32, maxBoxScu: 8 },
  { id: 'prowler-utility', name: 'Prowler Utility', manufacturer: 'Esperia', scu: 32, maxBoxScu: 8 },
  { id: 'shiv', name: 'Shiv', manufacturer: 'Greycat', scu: 32, maxBoxScu: 8 },
  { id: 'apollo-medivac', name: 'Apollo Medivac', manufacturer: 'RSI', scu: 32, maxBoxScu: 4 },
  { id: 'apollo-triage', name: 'Apollo Triage', manufacturer: 'RSI', scu: 32, maxBoxScu: 4 },
  { id: 'valkyrie', name: 'Valkyrie', manufacturer: 'Anvil', scu: 30, maxBoxScu: 8 },
  { id: 'nomad', name: 'Nomad', manufacturer: 'Consolidated Outland', scu: 24, maxBoxScu: 8 },
  { id: 'zeus-mk-ii-mr', name: 'Zeus Mk II MR', manufacturer: 'RSI', scu: 16, maxBoxScu: 8 },

  // Light Haulers, Starters & Small Cargo-Grid Ships (1–4 SCU max container)
  { id: '315p', name: '315p', manufacturer: 'Origin', scu: 12, maxBoxScu: 4 },
  { id: 'clipper', name: 'Clipper', manufacturer: 'Drake', scu: 12, maxBoxScu: 4 },
  { id: 'vulture', name: 'Vulture', manufacturer: 'Drake', scu: 12, maxBoxScu: 4 },
  { id: 'fortune', name: 'Fortune', manufacturer: 'MISC', scu: 12, maxBoxScu: 4 },
  { id: 'cutlass-red', name: 'Cutlass Red', manufacturer: 'Drake', scu: 12, maxBoxScu: 4 },
  { id: 'cutlass-blue', name: 'Cutlass Blue', manufacturer: 'Drake', scu: 12, maxBoxScu: 4 },
  { id: 'avenger-titan', name: 'Avenger Titan', manufacturer: 'Aegis', scu: 8, maxBoxScu: 4 },
  { id: '300i', name: '300i', manufacturer: 'Origin', scu: 8, maxBoxScu: 4 },
  { id: 'intrepid', name: 'Intrepid', manufacturer: 'Crusader', scu: 8, maxBoxScu: 2 },
  { id: 'syulen', name: 'Syulen', manufacturer: 'Gatac', scu: 6, maxBoxScu: 1 },
  { id: 'salvation', name: 'Salvation', manufacturer: 'RSI', scu: 6, maxBoxScu: 2 },
  { id: '135c', name: '135c', manufacturer: 'Origin', scu: 6, maxBoxScu: 2 },
  { id: 'reliant-kore', name: 'Reliant Kore', manufacturer: 'MISC', scu: 6, maxBoxScu: 2 },
  { id: 'aurora-cl', name: 'Aurora CL', manufacturer: 'RSI', scu: 6, maxBoxScu: 2 },
  { id: 'cutter', name: 'Cutter', manufacturer: 'Drake', scu: 4, maxBoxScu: 2 },
  { id: 'cutter-scout', name: 'Cutter Scout', manufacturer: 'Drake', scu: 4, maxBoxScu: 2 },
  { id: '325a', name: '325a', manufacturer: 'Origin', scu: 4, maxBoxScu: 2 },
  { id: 'c8x-pisces', name: 'C8X Pisces Expedition', manufacturer: 'Anvil', scu: 4, maxBoxScu: 2, aliases: ['c8x pisces', 'c8x'] },
  { id: 'paladin', name: 'Paladin', manufacturer: 'Anvil', scu: 4, maxBoxScu: 2 },
  { id: 'mustang-alpha', name: 'Mustang Alpha', manufacturer: 'Consolidated Outland', scu: 4, maxBoxScu: 2 },
  { id: 'ursa-rover', name: 'Ursa Rover', manufacturer: 'RSI', scu: 4, maxBoxScu: 2 },
  { id: 'aurora-mr', name: 'Aurora MR', manufacturer: 'RSI', scu: 3, maxBoxScu: 1, aliases: ['aurora ln', 'aurora es'] },
  { id: 'm80', name: 'M80', manufacturer: 'Origin', scu: 2, maxBoxScu: 1 },
  { id: 'redeemer', name: 'Redeemer', manufacturer: 'Aegis', scu: 2, maxBoxScu: 1 },
  { id: '100i', name: '100i', manufacturer: 'Origin', scu: 2, maxBoxScu: 1 },
  { id: 'cyclone', name: 'Cyclone', manufacturer: 'Tumbril', scu: 1, maxBoxScu: 1 },
];

export const CARGO_SHIP_CATALOG: CargoShipSpec[] = RAW_CARGO_SHIP_CATALOG.map(
  ({ aliases: _aliases, ...spec }) => spec,
);

function normShipName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Match needle as a whole-word token sequence inside haystack */
function containsPhrase(haystack: string, needle: string): boolean {
  if (!needle) return false;
  return new RegExp(`(?:^| )${escapeRegex(needle)}(?:$| )`).test(haystack);
}

// Pre-build lookup patterns sorted longest-first so specific variants
// ("Ironclad Assault", "Starlancer TAC", "Prowler Utility", "Cutter Scout")
// always match before base chassis names ("Ironclad", "Starlancer", "Cutter").
const MATCH_INDEX: { pattern: string; spec: CargoShipSpec }[] = RAW_CARGO_SHIP_CATALOG.flatMap(
  (entry) => {
    const { aliases = [], ...spec } = entry;
    const patterns = [normShipName(spec.name), ...aliases.map(normShipName)].filter(Boolean);
    return patterns.map((pattern) => ({ pattern, spec }));
  },
).sort((a, b) => b.pattern.length - a.pattern.length);

/** Variants whose cargo grid was stripped for combat/medical/turret modules */
const NO_CARGO_GRID_VARIANTS = new Set([
  'cyclone tr',
  'cyclone aa',
  'cyclone mt',
  'cyclone rc',
  'cutlass steel',
  'avenger stalker',
  'avenger warlock',
  'spirit a1',
  'a1 spirit',
  'c8r pisces rescue',
  'c8r pisces',
]);

export function lookupCargoSpecForShipName(name: string): CargoShipSpec | null {
  const target = normShipName(name);
  if (!target) return null;

  for (const excluded of NO_CARGO_GRID_VARIANTS) {
    if (containsPhrase(target, excluded)) return null;
  }

  // 1. Exact normalized match
  for (const item of MATCH_INDEX) {
    if (item.pattern === target) return item.spec;
  }

  // 2. Whole-word phrase containment (longest / most specific variant wins)
  // e.g. "Origin 315p" -> "315p", "Crusader Spirit C1" -> "spirit c1",
  // "Drake Ironclad Assault" -> "ironclad assault" (not "ironclad"),
  // while "Esperia Prowler" does NOT match "prowler utility".
  for (const item of MATCH_INDEX) {
    if (containsPhrase(target, item.pattern)) return item.spec;
  }

  return null;
}

/**
 * Converts a user's My Hangar entries into selectable CargoShipSpec items,
 * including every ship with a known cargo grid (even 1-2 SCU small ships/couriers)
 * as well as any hull tagged Freighter.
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

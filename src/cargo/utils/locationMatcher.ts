import {
  CARGO_LOCATIONS,
  SPACEPORT_ALIASES,
  type CargoLocation,
} from '../data/cargoLocations';

export interface LocationMatchResult {
  location: CargoLocation;
  score: number;
  matchedVia: 'exact' | 'alias' | 'substring' | 'fuzzy';
}

export function normalizeLocationName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripLocationQualifier(raw: string): { cleaned: string; stripped: string } {
  const cleaned = raw
    .replace(/[.:,;]+$/g, '')
    .replace(/^(?:the|a|an)\s+/i, '')
    .replace(/^(?:marked\s+drop\s*off\s+point\s+at|freight\s+elevator\s+at|landing\s+pad\s+locker\s+(?:in|at))\s+/i, '')
    .replace(/^(?:the|a|an)\s+/i, '')
    .trim();
  const stripped = cleaned
    .replace(/\s+at\s+(?:the\s+)?[a-z0-9'’\s-]+lagrange\s*(?:point)?.*$/i, '')
    .replace(/\s+(?:in|on|above|around|near)\s+[a-z0-9'’\s-]+$/i, '')
    .replace(/\s+outpost$/i, '')
    .trim();
  return { cleaned, stripped };
}

/** Primary planetary orbital nodes for imprecise "wreck site near <Planet>" objectives */
const BODY_ANCHOR_NAMES: Record<string, string> = {
  arccorp: 'ArcCorp',
  hurston: 'Hurston',
  crusader: 'Crusader',
  microtech: 'microTech',
  'pyro i': 'Pyro I',
  monox: 'Monox',
  'pyro ii': 'Monox',
  bloom: 'Bloom',
  'pyro iii': 'Bloom',
  'pyro iv': 'Pyro IV',
  'pyro v': 'Pyro V',
  terminus: 'Terminus',
  'pyro vi': 'Terminus',
  'nyx i': 'Nyx I',
  'nyx ii': 'Nyx II',
  'nyx iii': 'Nyx III',
};

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const maxLen = Math.max(m, n);
  if (Math.abs(m - n) / maxLen > 0.35) return maxLen;
  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }
  return prev[n];
}

const INDEXED_LOCATIONS = CARGO_LOCATIONS.map((loc) => {
  const norm = normalizeLocationName(loc.name);
  const noCode = norm.replace(/^(hur|cru|arc|mic|pyr)-l\d+\s+/i, '');
  return { loc, norm, noCode };
});

const LOCATION_BY_ID = new Map<string, CargoLocation>(
  CARGO_LOCATIONS.map((l) => [l.id, l]),
);

const LOCATION_BY_LOWER_NAME = new Map<string, CargoLocation>();
const LOCATION_BY_SYSTEM_AND_LOWER_NAME = new Map<string, CargoLocation>();
for (const loc of CARGO_LOCATIONS) {
  const lower = loc.name.toLowerCase();
  if (!LOCATION_BY_LOWER_NAME.has(lower)) {
    LOCATION_BY_LOWER_NAME.set(lower, loc);
  }
  const sysKey = `${loc.system}:${lower}`;
  if (!LOCATION_BY_SYSTEM_AND_LOWER_NAME.has(sysKey)) {
    LOCATION_BY_SYSTEM_AND_LOWER_NAME.set(sysKey, loc);
  }
}

export function getLocationById(id: string | null | undefined): CargoLocation | null {
  if (!id) return null;
  return LOCATION_BY_ID.get(id) ?? null;
}

/** Jump point station aliases keyed by normalized contract text -> { name, system } */
const JUMP_POINT_ALIASES: Record<string, { name: string; system: 'stanton' | 'pyro' | 'nyx' }> = {
  'nyx pyro jump point': { name: 'Pyro Gateway', system: 'nyx' },
  'nyx - pyro jump point': { name: 'Pyro Gateway', system: 'nyx' },
  'nyx stanton jump point': { name: 'Stanton Gateway', system: 'nyx' },
  'nyx - stanton jump point': { name: 'Stanton Gateway', system: 'nyx' },
  'nyx castra jump point': { name: 'Stanton Gateway', system: 'nyx' },
  'nyx - castra jump point': { name: 'Stanton Gateway', system: 'nyx' },
  'pyro stanton jump point': { name: 'Stanton Gateway', system: 'pyro' },
  'pyro - stanton jump point': { name: 'Stanton Gateway', system: 'pyro' },
  'pyro nyx jump point': { name: 'Nyx Gateway', system: 'pyro' },
  'pyro - nyx jump point': { name: 'Nyx Gateway', system: 'pyro' },
  'stanton pyro jump point': { name: 'Pyro Gateway', system: 'stanton' },
  'stanton - pyro jump point': { name: 'Pyro Gateway', system: 'stanton' },
  'stanton nyx jump point': { name: 'Nyx Gateway', system: 'stanton' },
  'stanton - nyx jump point': { name: 'Nyx Gateway', system: 'stanton' },
};

export function matchCargoLocation(raw: string): LocationMatchResult | null {
  if (!raw || !raw.trim()) return null;

  const normRaw = normalizeLocationName(raw);
  // 0a. Jump Point station aliases (e.g. "Nyx - Pyro Jump Point" -> Pyro Gateway in Nyx)
  for (const [alias, target] of Object.entries(JUMP_POINT_ALIASES)) {
    if (normRaw === alias || normRaw.includes(alias)) {
      const lowerName = target.name.toLowerCase();
      const found =
        LOCATION_BY_SYSTEM_AND_LOWER_NAME.get(`${target.system}:${lowerName}`) ??
        LOCATION_BY_LOWER_NAME.get(lowerName);
      if (found) return { location: found, score: 1, matchedVia: 'alias' };
    }
  }

  // 0b. Imprecise POI fallback: "wreck site near ArcCorp", "derelict near Cellin", etc.
  const nearBodyMatch = raw.match(
    /(?:wreck\s*site|derelict|crash\s*site|downed\s*ship|site)\s+(?:near|around|above|on|at|in)\s+([a-z0-9\s'-]+)/i,
  );
  if (nearBodyMatch) {
    const bodyKey = normalizeLocationName(nearBodyMatch[1]);
    const anchorName = BODY_ANCHOR_NAMES[bodyKey];
    if (anchorName) {
      const anchor = LOCATION_BY_LOWER_NAME.get(anchorName.toLowerCase());
      if (anchor) return { location: anchor, score: 0.9, matchedVia: 'alias' };
    }
    // Otherwise match any location orbiting/on that planet or moon (prefer orbital/city)
    const bodyMatches = CARGO_LOCATIONS.filter(
      (l) => l.parentBody && normalizeLocationName(l.parentBody) === bodyKey,
    );
    if (bodyMatches.length > 0) {
      const preferred =
        bodyMatches.find((l) => !l.surface) ??
        bodyMatches.find((l) => l.kind === 'city') ??
        bodyMatches[0];
      return { location: preferred, score: 0.85, matchedVia: 'alias' };
    }
  }

  const { cleaned, stripped } = stripLocationQualifier(raw);
  const normStripped = normalizeLocationName(stripped);
  const normCleaned = normalizeLocationName(cleaned);

  // 1. Spaceport -> LandingZone aliases (e.g., "Teasa Spaceport in Lorville" -> Lorville)
  for (const [alias, target] of Object.entries(SPACEPORT_ALIASES)) {
    if (normCleaned.includes(alias) || normStripped.includes(alias)) {
      const found = LOCATION_BY_LOWER_NAME.get(target.toLowerCase());
      if (found) return { location: found, score: 1, matchedVia: 'alias' };
    }
  }

  let best: LocationMatchResult | null = null;

  for (const entry of INDEXED_LOCATIONS) {
    if (entry.norm === normStripped || entry.norm === normCleaned) {
      return { location: entry.loc, score: 1, matchedVia: 'exact' };
    }

    if (normStripped.length >= 5 && entry.norm.endsWith(normStripped)) {
      if (!best || 0.96 > best.score) {
        best = { location: entry.loc, score: 0.96, matchedVia: 'substring' };
      }
      continue;
    }

    if (normStripped.length >= 6 && entry.norm.includes(normStripped)) {
      if (!best || 0.92 > best.score) {
        best = { location: entry.loc, score: 0.92, matchedVia: 'substring' };
      }
      continue;
    }

    if (entry.norm.length >= 5 && normCleaned.includes(entry.norm)) {
      const score = 0.88 + (entry.norm.length / Math.max(normCleaned.length, 1)) * 0.05;
      if (!best || score > best.score) {
        best = { location: entry.loc, score: Number(score.toFixed(3)), matchedVia: 'substring' };
      }
      continue;
    }

    if (best && best.score >= 0.9) continue;

    const d1 = levenshtein(normStripped, entry.norm);
    const s1 = 1 - d1 / Math.max(normStripped.length, entry.norm.length, 1);
    const d2 = levenshtein(normStripped, entry.noCode);
    const s2 = 1 - d2 / Math.max(normStripped.length, entry.noCode.length, 1);
    const sim = Math.max(s1, s2);
    if (sim >= 0.65 && (!best || sim > best.score)) {
      best = { location: entry.loc, score: Number(sim.toFixed(3)), matchedVia: 'fuzzy' };
    }
  }

  // Fallback for any newly generated Nyx I procedural corporate sites (e.g. "Shubin Extraction Facility FFO-531" or "Covalex Center X1YZ23")
  if (!best) {
    if (
      /\bshubin\b[\s\S]*\b[a-z]{3}\s*-\s*\d{3}\b/i.test(raw) ||
      /\bcovalex\s+(?:hub|center|central|main\s+site|complex)\s+[a-z0-9]{6}\b/i.test(raw)
    ) {
      const nyxI = LOCATION_BY_ID.get('planet-nyx-i');
      if (nyxI) return { location: nyxI, score: 0.78, matchedVia: 'alias' };
    }
  }

  return best;
}

export function searchCargoLocations(query: string, limit = 12): CargoLocation[] {
  const q = normalizeLocationName(query);
  if (!q) return CARGO_LOCATIONS.slice(0, limit);

  const scored: Array<{ loc: CargoLocation; score: number }> = [];
  for (const entry of INDEXED_LOCATIONS) {
    const body = entry.loc.parentBody ? normalizeLocationName(entry.loc.parentBody) : '';
    const sys = entry.loc.system;
    let score = 0;
    if (entry.norm === q) score = 100;
    else if (entry.norm.startsWith(q) || entry.noCode.startsWith(q)) score = 90;
    else if (entry.norm.includes(q)) score = 75;
    else if (body && body.includes(q)) score = 60;
    else if (sys.startsWith(q)) score = 45;
    if (score > 0) {
      // Slightly prefer cities/stations over tiny outposts on ties
      if (entry.loc.kind === 'city') score += 3;
      else if (entry.loc.kind === 'station') score += 2;
      scored.push({ loc: entry.loc, score });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || a.loc.name.localeCompare(b.loc.name))
    .slice(0, limit)
    .map((s) => s.loc);
}

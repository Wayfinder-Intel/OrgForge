import type { MaterialCategory, MaterialUnit } from '../types/vault';

export interface MaterialCatalogEntry {
  name: string;
  category: MaterialCategory;
  unit: MaterialUnit;
  aliases?: string[];
  /**
   * Predefined discrete spawn qualities (F, E, D, C, B, A, S, Perfect) from Star Citizen 4.8–5.0
   * (source: https://starcitizen.tools/Ore_quality).
   */
  validQualities?: readonly number[];
}

export const QUALITY_TIER_LABELS = ['F', 'E', 'D', 'C', 'B', 'A', 'S', 'MAX'] as const;

/**
 * Canonical Star Citizen 4.x/5.0 refined ores, ROC/FPS gems, and salvage materials.
 * Discrete quality tables sourced from https://starcitizen.tools/Ore_quality.
 */
export const MATERIALS_CATALOG: MaterialCatalogEntry[] = [
  // --- Frontier & Rare Ores ---
  { name: 'Quantainium', category: 'ore', unit: 'cSCU', aliases: ['quantanium', 'quant'], validQualities: [344, 514, 669, 762, 852, 901, 974, 1000] },
  { name: 'Stileron', category: 'ore', unit: 'cSCU', validQualities: [330, 517, 681, 747, 874, 947, 972, 1000] },
  { name: 'Riccite', category: 'ore', unit: 'cSCU', validQualities: [325, 525, 671, 743, 870, 942, 965, 1000] },
  { name: 'Savrilium', category: 'ore', unit: 'cSCU', validQualities: [322, 580, 636, 776, 878, 905, 967, 1000] },
  { name: 'Lindinium', category: 'ore', unit: 'cSCU', validQualities: [305, 585, 618, 729, 853, 930, 954, 1000] },
  { name: 'Torite', category: 'ore', unit: 'cSCU', validQualities: [262, 528, 661, 785, 873, 944, 951, 1000] },
  { name: 'Ouratite', category: 'ore', unit: 'cSCU', validQualities: [310, 523, 647, 779, 860, 912, 960, 1000] },
  { name: 'Aslarite', category: 'ore', unit: 'cSCU', validQualities: [287, 575, 602, 741, 854, 927, 963, 1000] },
  { name: 'Saldynium', category: 'ore', unit: 'cSCU', validQualities: [301, 575, 674, 757, 861, 938, 955, 1000] },

  // --- High-Value Ship Ores ---
  { name: 'Taranite', category: 'ore', unit: 'cSCU', validQualities: [310, 525, 646, 718, 853, 925, 957, 1000] },
  { name: 'Bexalite', category: 'ore', unit: 'cSCU', validQualities: [302, 597, 632, 756, 875, 941, 959, 1000] },
  { name: 'Gold', category: 'ore', unit: 'cSCU', validQualities: [264, 553, 644, 786, 864, 916, 959, 1000] },
  { name: 'Agricium', category: 'ore', unit: 'cSCU', validQualities: [346, 588, 667, 796, 852, 943, 971, 1000] },
  { name: 'Laranite', category: 'ore', unit: 'cSCU', validQualities: [298, 510, 698, 707, 858, 910, 975, 1000] },

  // --- Mid-Tier & Industrial Ores ---
  { name: 'Beryl', category: 'ore', unit: 'cSCU', validQualities: [287, 575, 602, 741, 854, 927, 963, 1000] },
  { name: 'Borase', category: 'ore', unit: 'cSCU', validQualities: [359, 584, 676, 743, 892, 903, 976, 1000] },
  { name: 'Hephaestanite', category: 'ore', unit: 'cSCU', aliases: ['hephaestinite'], validQualities: [330, 572, 692, 758, 896, 916, 975, 1000] },
  { name: 'Titanium', category: 'ore', unit: 'cSCU', validQualities: [295, 516, 622, 784, 866, 916, 959, 1000] },
  { name: 'Tungsten', category: 'ore', unit: 'cSCU', validQualities: [363, 530, 662, 787, 858, 902, 964, 1000] },
  { name: 'Copper', category: 'ore', unit: 'cSCU', validQualities: [359, 593, 652, 742, 855, 917, 958, 1000] },
  { name: 'Corundum', category: 'ore', unit: 'cSCU', validQualities: [309, 504, 665, 793, 886, 904, 971, 1000] },
  { name: 'Iron', category: 'ore', unit: 'cSCU', validQualities: [325, 521, 664, 710, 874, 907, 970, 1000] },
  { name: 'Quartz', category: 'ore', unit: 'cSCU', validQualities: [330, 522, 641, 710, 899, 914, 969, 1000] },
  { name: 'Tin', category: 'ore', unit: 'cSCU', validQualities: [340, 537, 664, 704, 880, 940, 964, 1000] },
  { name: 'Silicon', category: 'ore', unit: 'cSCU', validQualities: [310, 510, 672, 782, 889, 926, 968, 1000] },
  { name: 'Aluminum', category: 'ore', unit: 'cSCU', aliases: ['aluminium'], validQualities: [318, 511, 614, 783, 896, 919, 953, 1000] },
  { name: 'Pressurized Ice', category: 'ore', unit: 'cSCU', aliases: ['pressurised ice', 'ice'], validQualities: [322, 561, 659, 714, 873, 922, 966, 1000] },
  { name: 'Diamond', category: 'ore', unit: 'cSCU' },
  { name: 'Astatine', category: 'ore', unit: 'cSCU' },
  { name: 'Fluorine', category: 'ore', unit: 'cSCU' },
  { name: 'Chlorine', category: 'ore', unit: 'cSCU' },
  { name: 'Iodine', category: 'ore', unit: 'cSCU' },
  { name: 'Hydrogen', category: 'ore', unit: 'cSCU' },
  { name: 'Potassium', category: 'ore', unit: 'cSCU' },

  // --- ROC & Hand-Mineable Gems ---
  { name: 'Hadanite', category: 'gem', unit: 'units', validQualities: [274, 526, 665, 762, 867, 916, 959, 1000] },
  { name: 'Feynmaline', category: 'gem', unit: 'units', validQualities: [371, 561, 682, 769, 880, 906, 965, 1000] },
  { name: 'Aphorite', category: 'gem', unit: 'units', validQualities: [348, 523, 686, 717, 861, 916, 975, 1000] },
  { name: 'Dolivine', category: 'gem', unit: 'units', validQualities: [304, 577, 621, 743, 886, 901, 957, 1000] },
  { name: 'Janalite', category: 'gem', unit: 'units', validQualities: [269, 596, 632, 732, 898, 926, 964, 1000] },
  { name: 'Beradom', category: 'gem', unit: 'units', validQualities: [287, 578, 656, 723, 881, 937, 969, 1000] },
  { name: 'Glacosite', category: 'gem', unit: 'units', validQualities: [360, 567, 678, 724, 857, 916, 972, 1000] },
  { name: 'Carinite', category: 'gem', unit: 'units', validQualities: [273, 554, 647, 716, 880, 909, 959, 1000] },
  { name: 'Sadaryx', category: 'gem', unit: 'units', validQualities: [258, 510, 688, 797, 865, 940, 971, 1000] },
  { name: 'Jaclium', category: 'gem', unit: 'units' },

  // --- Salvage ---
  {
    name: 'Construction Materials',
    category: 'salvage',
    unit: 'cSCU',
    aliases: ['cmat', 'construction mat', 'construction material'],
  },
  {
    name: 'RMC',
    category: 'salvage',
    unit: 'cSCU',
    aliases: ['recycled material composite', 'recycled materials'],
  },
];

const NORMALIZED_LOOKUP = new Map<string, MaterialCatalogEntry>();
for (const entry of MATERIALS_CATALOG) {
  NORMALIZED_LOOKUP.set(normalizeMaterialKey(entry.name), entry);
  for (const alias of entry.aliases ?? []) {
    NORMALIZED_LOOKUP.set(normalizeMaterialKey(alias), entry);
  }
}

export function normalizeMaterialKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\((ore|raw|refined|gem|crystals?)\)/gi, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
  }
  return prev[b.length];
}

/**
 * Matches noisy OCR text (e.g. "STILER0N", "o HEPHAESTAN1TE", "PRESSURIZED ICE")
 * against the canonical SC 4.x material dictionary.
 */
export function matchMaterialName(rawText: string): MaterialCatalogEntry | null {
  const cleaned = rawText
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/\|/g, 'i')
    .replace(/[^a-zA-Z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned || cleaned.length < 3) return null;

  const key = normalizeMaterialKey(cleaned);
  if (!key || key.includes('inert')) return null;

  // 1. Direct lookup
  const exact = NORMALIZED_LOOKUP.get(key);
  if (exact) return exact;

  // 2. Strip leading 1-2 char icon OCR noise (e.g. "a titanium", "o iron", "es stileron")
  const words = key.split(' ');
  const candidates = new Set<string>([key]);
  if (words.length >= 2) {
    candidates.add(words.slice(1).join(' '));
    candidates.add(words.slice(-2).join(' '));
    candidates.add(words[words.length - 1]);
  }
  if (words.length >= 3) {
    candidates.add(words.slice(1).join(' '));
    candidates.add(words.slice(2).join(' '));
  }

  for (const cand of candidates) {
    if (cand.length < 3) continue;
    const hit = NORMALIZED_LOOKUP.get(cand);
    if (hit) return hit;
  }

  // 3. Fuzzy Levenshtein match against all canonical names & aliases
  let best: { entry: MaterialCatalogEntry; dist: number } | null = null;
  for (const cand of candidates) {
    if (cand.length < 3) continue;
    for (const [targetKey, entry] of NORMALIZED_LOOKUP.entries()) {
      const maxDist = targetKey.length <= 4 ? 0 : targetKey.length <= 7 ? 1 : 2;
      if (Math.abs(cand.length - targetKey.length) > maxDist) continue;
      const dist = levenshtein(cand, targetKey);
      if (dist <= maxDist && (!best || dist < best.dist)) {
        best = { entry, dist };
      }
    }
  }

  return best?.entry ?? null;
}

export function getMaterialEntry(name: string): MaterialCatalogEntry {
  const matched = matchMaterialName(name);
  if (matched) return matched;
  return {
    name: name.trim(),
    category: 'ore',
    unit: 'cSCU',
  };
}

function digitDiffCount(a: number, b: number): number {
  const sa = String(a);
  const sb = String(b);
  if (sa.length !== sb.length) return 99;
  let diff = 0;
  for (let i = 0; i < sa.length; i += 1) {
    if (sa[i] !== sb[i]) diff += 1;
  }
  return diff;
}

/**
 * Snaps a raw Vision-parsed refinery ore quality (e.g. Torite 282 -> 262, Aluminum 310 -> 318,
 * Bexalite 382 -> 302, Borase 504 -> 584) to the exact predefined spawn quality for that material
 * when it is a 1-digit visual confusion or within ±25 points.
 * Never snaps salvage (quality 0) or blended Fabricator Avg. Q values.
 */
export function snapToValidMaterialQuality(materialName: string, rawQuality: number): number {
  const q = Math.min(1000, Math.max(0, Math.round(rawQuality)));
  const entry = getMaterialEntry(materialName);
  if (!entry.validQualities || entry.validQualities.length === 0 || q === 0) {
    return q;
  }
  if (entry.validQualities.includes(q)) {
    return q;
  }

  // 1. Prefer an exact 1-digit visual confusion (e.g. 282 -> 262, 310 -> 318, 832 -> 632, 382 -> 302)
  const oneDigitMatches = entry.validQualities.filter((vq) => digitDiffCount(q, vq) === 1);
  if (oneDigitMatches.length === 1) {
    return oneDigitMatches[0];
  }
  if (oneDigitMatches.length > 1) {
    return oneDigitMatches.sort((a, b) => Math.abs(a - q) - Math.abs(b - q))[0];
  }

  // 2. Otherwise snap if within ±25 points of a known quality tier
  let best = q;
  let bestDist = Infinity;
  for (const vq of entry.validQualities) {
    const d = Math.abs(vq - q);
    if (d <= 25 && d < bestDist) {
      bestDist = d;
      best = vq;
    }
  }
  return best;
}

export function formatVaultQuantity(quantity: number, unit: MaterialUnit): string {
  const safe = Math.max(0, Math.round(quantity));
  if (unit === 'units') {
    return `${safe} ${safe === 1 ? 'unit' : 'units'}`;
  }
  if (safe >= 100) {
    const scu = (safe / 100).toFixed(2).replace(/\.?0+$/, '');
    return `${safe} cSCU (${scu} SCU)`;
  }
  return `${safe} cSCU`;
}

export function formatShortQuantity(quantity: number, unit: MaterialUnit): string {
  const safe = Math.max(0, Math.round(quantity));
  return unit === 'units' ? `${safe} u` : `${safe} cSCU`;
}

export const KNOWN_REFINERY_STATIONS = [
  'Pyro Gateway',
  'Stanton Gateway',
  'Nyx Gateway',
  'Levski',
  'Ruin Station',
  'Checkmate',
  'Obituary',
  'ARC-L1',
  'ARC-L2',
  'ARC-L4',
  'CRU-L1',
  'HUR-L1',
  'HUR-L2',
  'MIC-L1',
  'MIC-L2',
  'MIC-L5',
  'Seraphim Station',
  'Everus Harbor',
  'Baijini Point',
  'Port Tressler',
  'New Babbage',
  'Lorville',
  'Area18',
  'Orison',
];

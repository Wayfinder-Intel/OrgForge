import type { BlueprintItem, RecipeSlot } from '../types/ops';
import { lookupComponentClass } from '../data/componentClasses';
import { getFallbackBlueprintCopy } from './blueprintCopy';

function slugifyBlueprintId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `bp-${slug || Math.random().toString(36).slice(2, 8)}`;
}

function normalizeRecipeSlots(raw: unknown): RecipeSlot[] {
  if (!Array.isArray(raw)) return [];
  const slots: RecipeSlot[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const material = String(obj.material ?? obj.resource ?? obj.name ?? '').trim();
    if (!material) continue;

    const rawUnit = String(obj.unit ?? '').toLowerCase();
    const rawType = String(obj.materialType ?? obj.type ?? '').toLowerCase();
    const isGem = rawType === 'gem' || rawUnit === 'units' || rawUnit === 'unit';
    const rawQuality = String(obj.qualityBucket ?? obj.quality ?? 'high').toLowerCase();
    const qualityBucket =
      rawQuality === 'low' || rawQuality.includes('500') || rawQuality.includes('struct')
        ? 'low'
        : 'high';

    slots.push({
      slotName: String(obj.slotName ?? obj.slot ?? (qualityBucket === 'low' ? 'Frame' : 'Core')),
      qualityBucket,
      material,
      materialType: isGem ? 'gem' : 'ore',
      amount: Math.max(0.01, Number(obj.amount ?? obj.quantity ?? obj.scu ?? 0.2) || 0.2),
      unit: isGem ? 'units' : 'SCU',
      isEstimate: obj.isEstimate === true ? true : undefined,
    });
  }
  return slots;
}

export const SCUNPACKED_BLUEPRINTS_URL =
  'https://raw.githubusercontent.com/StarCitizenWiki/scunpacked-data/master/blueprints.json';

function prettifyClassName(raw: string): string {
  return raw
    .replace(/^(bp_|blueprint_|shld_|qdrv_|powr_|cool_|weap_|mlsr_)/i, '')
    .replace(/[_]+/g, ' ')
    .trim();
}

export interface CatalogImportOptions {
  onlyObtainable?: boolean;
}

export interface CatalogImportSummary {
  items: BlueprintItem[];
  totalInFeed: number;
  skippedUnobtainable: number;
}

const LOW_Q_SLOT_REGEX = /\b(frame|shell|case|casing|housing|chassis|body|plating|receiver)\b/i;

function mapScunpackedCategory(
  outputType: string,
  outputSubtype: string,
  itemName: string,
): string {
  const t = outputType.toLowerCase();
  const st = outputSubtype.toLowerCase();
  const n = itemName.toLowerCase();

  if (t === 'shield') return 'Shield Generator';
  if (t === 'quantumdrive') return 'Quantum Drive';
  if (t === 'powerplant') return 'Power Plant';
  if (t === 'cooler') return 'Cooler';
  if (t === 'radar') return 'Radar';
  if (t === 'weaponmining') return 'Mining Laser';
  if (t === 'weapongun') {
    if (n.includes('gatling')) return 'Ballistic Gatling';
    if (n.includes('repeater')) return n.includes('neutron') ? 'Neutron Repeater' : 'Laser Repeater';
    if (n.includes('ballistic') || n.includes('sword')) return 'Ballistic Cannon';
    if (n.includes('cannon')) return 'Laser Cannon';
    return 'Ship Weapon';
  }
  if (t === 'weaponpersonal') {
    return st === 'small' ? 'Sidearms' : 'Primary Weapons';
  }
  if (t.startsWith('char_armor_backpack')) return 'Backpacks';
  if (t.startsWith('char_armor_')) return 'Armor';
  if (t === 'weaponattachment' && st === 'magazine') return 'Magazines';
  return outputType || 'Component';
}

function collectScunpackedSlots(
  node: unknown,
  inheritedSlotName: string,
  out: RecipeSlot[],
): void {
  if (!node || typeof node !== 'object') return;
  const obj = node as Record<string, unknown>;
  const kind = String(obj.Kind ?? '').toLowerCase();
  const nodeName = String(obj.Name ?? obj.Key ?? '').trim();
  const nextSlotName =
    kind === 'group' && nodeName ? nodeName : inheritedSlotName || nodeName || 'Component';

  const scu = Number(obj.QuantityScu);
  const qty = Number(obj.Quantity);
  const minQuality = Number(obj.MinQuality);

  if (kind === 'resource' || (Number.isFinite(scu) && scu > 0) || (Number.isFinite(qty) && qty > 0)) {
    const matName = String(obj.Name ?? '').trim();
    if (matName) {
      // Note: scunpacked-data sets MinQuality: 0 or 1 on most slots (minimum accepted by machine).
      // Only treat MinQuality as a hard threshold if it is >= 500; otherwise classify by slot role
      // (Case/Shell/Frame/Housing = Low-Q integrity slot; performance slots = High-Q).
      const qualityBucket: 'low' | 'high' =
        Number.isFinite(minQuality) && minQuality >= 800
          ? 'high'
          : LOW_Q_SLOT_REGEX.test(nextSlotName)
            ? 'low'
            : 'high';

      if (Number.isFinite(scu) && scu > 0) {
        out.push({
          slotName: nextSlotName,
          qualityBucket,
          material: matName,
          materialType: 'ore',
          amount: Math.round(scu * 1000) / 1000,
          unit: 'SCU',
        });
        return;
      }
      if (Number.isFinite(qty) && qty > 0) {
        out.push({
          slotName: nextSlotName,
          qualityBucket,
          material: matName,
          materialType: 'gem',
          amount: qty,
          unit: 'units',
        });
        return;
      }
    }
  }

  if (Array.isArray(obj.Children)) {
    for (const child of obj.Children) {
      collectScunpackedSlots(child, nextSlotName, out);
    }
  }
}

function normalizeScunpackedTiers(tiers: unknown): RecipeSlot[] {
  if (!Array.isArray(tiers) || tiers.length === 0) return [];
  const firstTier = tiers[0];
  if (!firstTier || typeof firstTier !== 'object') return [];
  const tierObj = firstTier as Record<string, unknown>;

  // Live scunpacked-data format: recursive walk over Tiers[0].Requirements.Children
  const req = tierObj.Requirements as Record<string, unknown> | undefined;
  if (req && Array.isArray(req.Children)) {
    const slots: RecipeSlot[] = [];
    for (const child of req.Children) {
      collectScunpackedSlots(child, '', slots);
    }
    if (slots.length > 0) return slots;
  }

  // Fallback format: tiers[0].inputs
  const inputs = tierObj.inputs;
  if (!Array.isArray(inputs)) return [];

  const slots: RecipeSlot[] = [];
  for (const input of inputs) {
    if (!input || typeof input !== 'object') continue;
    const obj = input as Record<string, unknown>;
    const rawMat = String(
      obj.material ?? obj.name ?? obj.Name ?? obj.class_name ?? obj.ClassName ?? '',
    ).trim();
    if (!rawMat) continue;
    const material = prettifyClassName(rawMat);
    const minQ = Number(obj.quality_min ?? obj.minQuality ?? 800);
    const qualityBucket: 'low' | 'high' = minQ < 800 ? 'low' : 'high';
    const amount = Math.max(0.01, Number(obj.quantity ?? obj.amount ?? 0.2) || 0.2);

    slots.push({
      slotName: String(obj.slotName ?? obj.slot ?? (qualityBucket === 'low' ? 'Frame' : 'Core')),
      qualityBucket,
      material,
      materialType: Number.isInteger(amount) && amount >= 2 ? 'gem' : 'ore',
      amount,
      unit: Number.isInteger(amount) && amount >= 2 ? 'units' : 'SCU',
      isEstimate: true,
    });
  }
  return slots;
}

function isRecordObtainable(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return true;
  const obj = raw as Record<string, unknown>;
  const avail = obj.Availability ?? obj.availability;
  if (!avail || typeof avail !== 'object') return true;
  const a = avail as Record<string, unknown>;
  const isDefault = Boolean(a.Default ?? a.default);
  const pools = a.RewardPools ?? a.rewardPools;
  const hasPools = Array.isArray(pools) && pools.length > 0;
  return isDefault || hasPools;
}

function coerceBlueprintRecord(raw: unknown): BlueprintItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const nestedOutput =
    obj.output && typeof obj.output === 'object'
      ? (obj.output as Record<string, unknown>)
      : obj.Output && typeof obj.Output === 'object'
        ? (obj.Output as Record<string, unknown>)
        : null;

  const rawName = String(
    obj.name ??
      obj.Name ??
      obj.displayName ??
      obj.DisplayName ??
      obj.title ??
      obj.blueprintName ??
      nestedOutput?.name ??
      nestedOutput?.Name ??
      nestedOutput?.displayName ??
      obj.class_name ??
      obj.ClassName ??
      nestedOutput?.class_name ??
      nestedOutput?.ClassName ??
      nestedOutput?.Class ??
      '',
  ).trim();
  if (!rawName) return null;

  const name = rawName.includes('_') ? prettifyClassName(rawName) : rawName;
  const id =
    String(obj.id ?? obj.blueprintId ?? obj.uuid ?? obj.UUID ?? '').trim() ||
    slugifyBlueprintId(name);
  const aliasesRaw = Array.isArray(obj.aliases)
    ? obj.aliases.map((a) => String(a).trim()).filter(Boolean)
    : [name];
  if (rawName !== name) aliasesRaw.push(rawName);
  const classNameAlias = String(
    obj.class_name ?? obj.ClassName ?? nestedOutput?.Class ?? obj.Key ?? '',
  ).trim();
  if (classNameAlias) aliasesRaw.push(classNameAlias);

  const recommendedRaw = Array.isArray(obj.recommendedFor)
    ? obj.recommendedFor.map((r) => String(r).trim()).filter(Boolean)
    : typeof obj.recommendedFor === 'string'
      ? obj.recommendedFor
          .split(/[;,]/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

  const directRecipe = normalizeRecipeSlots(obj.recipe ?? obj.materials ?? obj.ingredients);
  const tierRecipe =
    directRecipe.length === 0 ? normalizeScunpackedTiers(obj.tiers ?? obj.Tiers) : [];
  const recipe = directRecipe.length > 0 ? directRecipe : tierRecipe;

  const outputType = String(nestedOutput?.Type ?? nestedOutput?.type ?? '').trim();
  const outputSubtype = String(nestedOutput?.Subtype ?? nestedOutput?.subtype ?? '').trim();
  const category = outputType
    ? mapScunpackedCategory(outputType, outputSubtype, name)
    : String(
        obj.category ?? obj.Category ?? obj.subType ?? obj.SubType ?? obj.type ?? obj.Type ?? 'Component',
      ).trim();

  // Derive sourceHint from scunpacked Availability.RewardPools if present
  let derivedSource = obj.sourceHint ? String(obj.sourceHint).trim() : undefined;
  const avail = (obj.Availability ?? obj.availability) as Record<string, unknown> | undefined;
  if (!derivedSource && avail) {
    if (avail.Default === true) {
      derivedSource = 'Default unlocked blueprint';
    } else if (Array.isArray(avail.RewardPools) && avail.RewardPools.length > 0) {
      const poolNames = avail.RewardPools.slice(0, 2)
        .map((p) => {
          const key = String((p as Record<string, unknown>)?.Key ?? '');
          return key.replace(/^BP_REWARDS_/i, '').replace(/[_]+/g, ' ').trim();
        })
        .filter(Boolean);
      if (poolNames.length > 0) {
        derivedSource = `Mission pool: ${poolNames.join(', ')}`;
      }
    }
  }

  const outputClass = String(nestedOutput?.Class ?? '').trim();
  const classSizeMatch = outputClass.match(/_s0?(\d+)(?:_|$)/i);
  const derivedSize =
    obj.size ??
    obj.Size ??
    (classSizeMatch
      ? `S${classSizeMatch[1]}`
      : outputSubtype && !/^(UNDEFINED|Gun|Power|Cargo|Fuel|Personal)$/i.test(outputSubtype)
        ? outputSubtype
        : '');
  const size = String(derivedSize).trim();
  const isShipComponentType = /^(Shield|PowerPlant|Cooler|QuantumDrive|Radar)$/i.test(outputType);
  const rawGradeVal = String(obj.grade ?? obj.Grade ?? (isShipComponentType ? nestedOutput?.Grade ?? '' : '')).trim();
  const gradeLetterMap: Record<string, string> = { '1': 'A', '2': 'B', '3': 'C', '4': 'D' };
  const componentClass = isShipComponentType ? lookupComponentClass(name) : undefined;
  const gradeLetter = isShipComponentType ? gradeLetterMap[rawGradeVal] : undefined;
  const grade =
    gradeLetter && componentClass
      ? `${componentClass} ${gradeLetter}`
      : gradeLetter
        ? `Grade ${gradeLetter}`
        : rawGradeVal;
  const rawDesc = String(obj.description ?? obj.Description ?? '').trim();
  const fallbackCopy =
    !rawDesc || recommendedRaw.length === 0
      ? getFallbackBlueprintCopy(name, category, size, grade)
      : null;

  return {
    id,
    name,
    aliases: Array.from(new Set([name, ...aliasesRaw])),
    category,
    size,
    grade,
    description: rawDesc || fallbackCopy?.description || '',
    recommendedFor:
      recommendedRaw.length > 0 ? recommendedRaw : (fallbackCopy?.recommendedFor ?? []),
    sourceHint: derivedSource,
    recipe,
  };
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseCatalogImportWithStats(
  rawText: string,
  fileName?: string,
  options: CatalogImportOptions = {},
): CatalogImportSummary {
  const trimmed = rawText.trim();
  if (!trimmed) return { items: [], totalInFeed: 0, skippedUnobtainable: 0 };

  const looksJson =
    fileName?.toLowerCase().endsWith('.json') ||
    trimmed.startsWith('[') ||
    trimmed.startsWith('{');

  if (looksJson) {
    const parsed = JSON.parse(trimmed) as unknown;
    let records: unknown[] = [];
    if (Array.isArray(parsed)) {
      records = parsed;
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      const directArray = obj.blueprints ?? obj.items ?? obj.data;
      if (Array.isArray(directArray)) {
        records = directArray;
      } else {
        records = Object.values(obj).filter((v) => v && typeof v === 'object');
      }
    }
    if (records.length === 0) {
      throw new Error('JSON did not contain any recognizable blueprint records.');
    }

    let skippedUnobtainable = 0;
    const items: BlueprintItem[] = [];
    for (const rec of records) {
      if (options.onlyObtainable && !isRecordObtainable(rec)) {
        skippedUnobtainable += 1;
        continue;
      }
      const coerced = coerceBlueprintRecord(rec);
      if (coerced) items.push(coerced);
    }

    return {
      items,
      totalInFeed: records.length,
      skippedUnobtainable,
    };
  }

  // CSV fallback
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    throw new Error('CSV must include a header row and at least one blueprint row.');
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const items: BlueprintItem[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i]);
    const rowObj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      rowObj[h] = cols[idx] ?? '';
    });
    const bp = coerceBlueprintRecord({
      id: rowObj.id || rowObj.blueprintid,
      name: rowObj.name || rowObj.item || rowObj.title,
      category: rowObj.category || rowObj.type,
      size: rowObj.size,
      grade: rowObj.grade,
      description: rowObj.description,
      recommendedFor: rowObj.recommendedfor || rowObj.recommended,
      sourceHint: rowObj.sourcehint || rowObj.source,
    });
    if (bp) items.push(bp);
  }
  return { items, totalInFeed: items.length, skippedUnobtainable: 0 };
}

export function parseCatalogImportText(
  rawText: string,
  fileName?: string,
  options: CatalogImportOptions = {},
): BlueprintItem[] {
  return parseCatalogImportWithStats(rawText, fileName, options).items;
}

/**
 * Sample 4.x patch-day expansion pack for testing Admin Patch-Day Sync immediately.
 */
export const PATCH_EXPANSION_PACK: BlueprintItem[] = [
  {
    id: 'bp-fr76',
    name: 'FR-76',
    aliases: ['FR-76', 'FR76', 'FR-76 Shield'],
    category: 'Shield Generator',
    size: 'Size 2',
    grade: 'Mil A',
    description: 'Military Grade A S2 shield generator with fast regeneration for medium hulls.',
    recommendedFor: ['Cutlass Black', 'Vanguard', 'F8C Lightning', 'Medium combat ships'],
    sourceHint: 'High-tier Foxwell / security contracts',
    recipe: [
      { slotName: 'Shell', qualityBucket: 'low', material: 'Stileron', materialType: 'ore', amount: 0.28, unit: 'SCU', isEstimate: true },
      { slotName: 'Field Array', qualityBucket: 'high', material: 'Stileron', materialType: 'ore', amount: 0.36, unit: 'SCU', isEstimate: true },
      { slotName: 'Frequency Controller', qualityBucket: 'high', material: 'Feynmaline', materialType: 'gem', amount: 28, unit: 'units', isEstimate: true },
    ],
  },
  {
    id: 'bp-js400',
    name: 'JS-400',
    aliases: ['JS-400', 'JS400', 'JS-400 Power Plant'],
    category: 'Power Plant',
    size: 'Size 2',
    grade: 'Mil A',
    description: 'Military Grade A S2 power plant delivering high output for medium combat ships.',
    recommendedFor: ['Vanguard', 'Scorpius', 'Cutlass Black', 'Heavy energy loadouts'],
    sourceHint: 'Military / security contract pools',
    recipe: [
      { slotName: 'Casing', qualityBucket: 'low', material: 'Stileron', materialType: 'ore', amount: 0.42, unit: 'SCU', isEstimate: true },
      { slotName: 'Stator Cores', qualityBucket: 'high', material: 'Savrilium', materialType: 'ore', amount: 0.32, unit: 'SCU', isEstimate: true },
      { slotName: 'Voltage Regulator', qualityBucket: 'high', material: 'Beryl', materialType: 'ore', amount: 0.2, unit: 'SCU', isEstimate: true },
    ],
  },
  {
    id: 'bp-xl1',
    name: 'XL-1',
    aliases: ['XL-1', 'XL1', 'XL-1 Quantum Drive'],
    category: 'Quantum Drive',
    size: 'Size 2',
    grade: 'Mil A',
    description: 'Fastest military Size 2 quantum drive for rapid medium-ship fleet deployment.',
    recommendedFor: ['Cutlass Black', 'Vanguard', 'Corsair', 'Rapid response multi-crew'],
    sourceHint: 'High-rank Covalex / security contracts',
    recipe: [
      { slotName: 'Case', qualityBucket: 'low', material: 'Borase', materialType: 'ore', amount: 0.45, unit: 'SCU', isEstimate: true },
      { slotName: 'Containment Matrix', qualityBucket: 'high', material: 'Stileron', materialType: 'ore', amount: 0.24, unit: 'SCU', isEstimate: true },
      { slotName: 'Injector Nozzles', qualityBucket: 'high', material: 'Tungsten', materialType: 'ore', amount: 0.22, unit: 'SCU', isEstimate: true },
    ],
  },
  {
    id: 'bp-crossfield',
    name: 'Crossfield',
    aliases: ['Crossfield', 'Crossfield Quantum Drive'],
    category: 'Quantum Drive',
    size: 'Size 2',
    grade: 'Mil B',
    description: 'Balanced military S2 quantum drive trading minor speed for better range.',
    recommendedFor: ['Freelancer', 'Zeus', 'C1 Spirit', 'Org logistics & escort'],
    sourceHint: 'Covalex hauling contract pools',
    recipe: [
      { slotName: 'Case', qualityBucket: 'low', material: 'Borase', materialType: 'ore', amount: 0.4, unit: 'SCU', isEstimate: true },
      { slotName: 'Containment Matrix', qualityBucket: 'high', material: 'Stileron', materialType: 'ore', amount: 0.2, unit: 'SCU', isEstimate: true },
      { slotName: 'Injector Nozzles', qualityBucket: 'high', material: 'Tungsten', materialType: 'ore', amount: 0.18, unit: 'SCU', isEstimate: true },
    ],
  },
  {
    id: 'bp-cf-repeaters',
    name: 'CF-Series Laser Repeaters',
    aliases: ['CF-Series', 'CF-227', 'CF-337', 'CF-447', 'CF-557', 'Badger', 'Panther', 'Rhino', 'Galdereen'],
    category: 'Ship Weapon',
    size: 'S1–S5',
    grade: 'Mil / Std',
    description: 'High projectile-velocity laser repeaters ideal for tracking agile fighters.',
    recommendedFor: ['Gladius', 'Arrow', 'Hornet', 'PvP dogfighting'],
    sourceHint: 'Security & bounty contract pools',
    recipe: [
      { slotName: 'Frame', qualityBucket: 'low', material: 'Agricium', materialType: 'ore', amount: 0.22, unit: 'SCU', isEstimate: true },
      { slotName: 'Emitter', qualityBucket: 'high', material: 'Hadanite', materialType: 'gem', amount: 10, unit: 'units', isEstimate: true },
      { slotName: 'Focusing Lens', qualityBucket: 'high', material: 'Copper', materialType: 'ore', amount: 0.12, unit: 'SCU', isEstimate: true },
    ],
  },
  {
    id: 'bp-attrition-repeaters',
    name: 'Attrition Laser Repeaters',
    aliases: ['Attrition', 'Attrition-1', 'Attrition-2', 'Attrition-3', 'Attrition-4', 'Attrition-5'],
    category: 'Ship Weapon',
    size: 'S1–S5',
    grade: 'Combat',
    description: 'High-DPS sustained laser repeaters excelling against larger PvE targets.',
    recommendedFor: ['Corsair', 'Constellation', 'F8C', 'VHRT / ERT PvE bounties'],
    sourceHint: 'Hurston / mercenary contract pools',
    recipe: [
      { slotName: 'Frame', qualityBucket: 'low', material: 'Agricium', materialType: 'ore', amount: 0.24, unit: 'SCU', isEstimate: true },
      { slotName: 'Emitter', qualityBucket: 'high', material: 'Dolivine', materialType: 'gem', amount: 12, unit: 'units', isEstimate: true },
      { slotName: 'Thermal Bus', qualityBucket: 'high', material: 'Copper', materialType: 'ore', amount: 0.14, unit: 'SCU', isEstimate: true },
    ],
  },
  {
    id: 'bp-helix-2',
    name: 'Helix II',
    aliases: ['Helix II', 'Helix-2', 'Helix S2'],
    category: 'Mining Laser',
    size: 'Size 2',
    grade: 'Industrial A',
    description: 'Heavy S2 mining head built to crack massive multi-crew MOLE deposits.',
    recommendedFor: ['ARGO MOLE', 'Multi-crew Quantanium ops', 'High-mass boulders'],
    sourceHint: 'High-tier Shubin Interstellar contracts',
    recipe: [
      { slotName: 'Frame', qualityBucket: 'low', material: 'Iron', materialType: 'ore', amount: 0.55, unit: 'SCU', isEstimate: true },
      { slotName: 'Emitter', qualityBucket: 'high', material: 'Sadaryx', materialType: 'gem', amount: 18, unit: 'units', isEstimate: true },
      { slotName: 'Power Conduits', qualityBucket: 'high', material: 'Savrilium', materialType: 'ore', amount: 0.26, unit: 'SCU', isEstimate: true },
    ],
  },
  {
    id: 'bp-a03-sniper',
    name: 'A03 Sniper Rifle',
    aliases: ['A03', 'A03 Sniper Rifle', 'A03 Canuto', 'A03 Lodestone'],
    category: 'FPS Weapon',
    size: 'Personal',
    grade: 'Precision',
    description: 'Semi-auto precision sniper rifle for overwatch and bunker/outpost clearing.',
    recommendedFor: ['Ground ops', 'Distribution centers', 'Bunker overwatch'],
    sourceHint: 'Mercenary & FPS contract reward pools',
    recipe: [
      { slotName: 'Receiver', qualityBucket: 'low', material: 'Iron', materialType: 'ore', amount: 0.08, unit: 'SCU', isEstimate: true },
      { slotName: 'Precision Barrel', qualityBucket: 'high', material: 'Tungsten', materialType: 'ore', amount: 0.06, unit: 'SCU', isEstimate: true },
    ],
  },
];

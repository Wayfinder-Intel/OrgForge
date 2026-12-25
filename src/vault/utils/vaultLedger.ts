import { getMaterialEntry } from '../data/materialsCatalog';
import type {
  CraftRequirementInput,
  DeductionAllocation,
  DeductionPlan,
  DeductionShortfall,
  DeductionStrategy,
  MaterialUnit,
  VaultLot,
} from '../types/vault';

export interface LotAdditionInput {
  material: string;
  quality: number;
  quantity: number;
  unit?: MaterialUnit;
  location?: string;
}

function lotMergeKey(material: string, quality: number, location?: string): string {
  return `${material.trim().toLowerCase()}|${Math.round(quality)}|${(location || '').trim().toLowerCase()}`;
}

/**
 * Adds new mineral lots into the vault, automatically merging identical
 * (material, quality, location) rows so repeat refinery outputs stay tidy.
 */
export function addLotsToVault(
  existingLots: VaultLot[],
  additions: LotAdditionInput[],
  nowIso = new Date().toISOString(),
): VaultLot[] {
  const byKey = new Map<string, VaultLot>();
  for (const lot of existingLots) {
    if (lot.quantity <= 0) continue;
    const key = lotMergeKey(lot.material, lot.quality, lot.location);
    const prev = byKey.get(key);
    if (prev) {
      prev.quantity += Math.round(lot.quantity);
      prev.updatedAt = nowIso;
    } else {
      byKey.set(key, { ...lot });
    }
  }

  for (const add of additions) {
    const qty = Math.round(add.quantity);
    if (qty <= 0) continue;
    const entry = getMaterialEntry(add.material);
    const quality = Math.min(1000, Math.max(0, Math.round(add.quality)));
    const location = add.location?.trim() || undefined;
    const key = lotMergeKey(entry.name, quality, location);
    const prev = byKey.get(key);
    if (prev) {
      prev.quantity += qty;
      prev.updatedAt = nowIso;
    } else {
      byKey.set(key, {
        id: `vlt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        material: entry.name,
        category: entry.category,
        unit: add.unit ?? entry.unit,
        quality,
        quantity: qty,
        location,
        updatedAt: nowIso,
      });
    }
  }

  return Array.from(byKey.values()).sort(
    (a, b) => a.material.localeCompare(b.material) || b.quality - a.quality,
  );
}

/**
 * Computes a transparent deduction plan against current vault lots using one of 4 strategies:
 * - 'exact': Matches targetQuality from Fabricator OCR first, then nearest quality lots (handles blended Avg. Q).
 * - 'optimal': Highest quality for High-Q / core slots, lowest quality for Low-Q / shell slots.
 * - 'best': Highest quality lots first for every slot.
 * - 'worst': Lowest quality lots first for every slot.
 */
export function planCraftDeduction(
  lots: VaultLot[],
  requirements: CraftRequirementInput[],
  strategy: DeductionStrategy,
): DeductionPlan {
  // Working copy of remaining quantities per lot
  const remaining = new Map<string, number>();
  for (const lot of lots) {
    remaining.set(lot.id, Math.max(0, Math.round(lot.quantity)));
  }

  const allocations: DeductionAllocation[] = [];
  const shortfalls: DeductionShortfall[] = [];

  for (const req of requirements) {
    const entry = getMaterialEntry(req.material);
    let needed = Math.max(0, Math.round(req.amount));
    if (needed <= 0) continue;

    const candidates = lots.filter(
      (l) =>
        l.material.toLowerCase() === entry.name.toLowerCase() &&
        (remaining.get(l.id) ?? 0) > 0,
    );

    // Order candidate lots according to strategy
    const ordered = [...candidates].sort((a, b) => {
      if (strategy === 'exact' && typeof req.targetQuality === 'number') {
        const diffA = Math.abs(a.quality - req.targetQuality);
        const diffB = Math.abs(b.quality - req.targetQuality);
        if (diffA !== diffB) return diffA - diffB;
        return b.quantity - a.quantity;
      }
      if (strategy === 'best') {
        return b.quality - a.quality;
      }
      if (strategy === 'worst') {
        return a.quality - b.quality;
      }
      // 'optimal': High-Q slots take highest quality, Low-Q / shell slots take lowest quality
      if (req.qualityTier === 'Low-Q') {
        return a.quality - b.quality;
      }
      return b.quality - a.quality;
    });

    for (const lot of ordered) {
      if (needed <= 0) break;
      const avail = remaining.get(lot.id) ?? 0;
      if (avail <= 0) continue;

      const take = Math.min(avail, needed);
      const nextRem = avail - take;
      remaining.set(lot.id, nextRem);
      needed -= take;

      allocations.push({
        lotId: lot.id,
        material: lot.material,
        unit: lot.unit,
        quality: lot.quality,
        location: lot.location,
        deductAmount: take,
        remainingAfter: nextRem,
        slotName: req.slotName,
      });
    }

    if (needed > 0) {
      shortfalls.push({
        material: entry.name,
        unit: req.unit ?? entry.unit,
        slotName: req.slotName,
        missingAmount: needed,
      });
    }
  }

  return { allocations, shortfalls };
}

/**
 * Applies a confirmed deduction plan to the vault, removing depleted lots.
 */
export function applyDeductionPlan(
  lots: VaultLot[],
  allocations: DeductionAllocation[],
  nowIso = new Date().toISOString(),
): VaultLot[] {
  const deductByLotId = new Map<string, number>();
  for (const a of allocations) {
    deductByLotId.set(a.lotId, (deductByLotId.get(a.lotId) ?? 0) + Math.max(0, Math.round(a.deductAmount)));
  }

  const next: VaultLot[] = [];
  for (const lot of lots) {
    const sub = deductByLotId.get(lot.id) ?? 0;
    const rem = Math.max(0, Math.round(lot.quantity) - sub);
    if (rem > 0) {
      next.push(sub > 0 ? { ...lot, quantity: rem, updatedAt: nowIso } : lot);
    }
  }
  return next;
}

export interface VaultMaterialCoverage {
  totalAvailable: number;
  highQAvailable: number;
  bestQuality: number;
  unit: MaterialUnit;
  locations: string[];
}

/**
 * Summarizes how much of a given material is currently in the pilot's personal Material Vault.
 * Used by Production Center -> Crafter Log -> Material Needs.
 */
export function getVaultMaterialCoverage(
  lots: VaultLot[],
  materialName: string,
  highQThreshold = 800,
): VaultMaterialCoverage {
  const entry = getMaterialEntry(materialName);
  const matching = lots.filter(
    (l) => l.material.toLowerCase() === entry.name.toLowerCase() && l.quantity > 0,
  );
  let totalAvailable = 0;
  let highQAvailable = 0;
  let bestQuality = 0;
  const locSet = new Set<string>();

  for (const lot of matching) {
    totalAvailable += lot.quantity;
    if (lot.quality >= highQThreshold) {
      highQAvailable += lot.quantity;
    }
    if (lot.quality > bestQuality) {
      bestQuality = lot.quality;
    }
    if (lot.location) {
      locSet.add(lot.location);
    }
  }

  return {
    totalAvailable,
    highQAvailable,
    bestQuality,
    unit: entry.unit,
    locations: Array.from(locSet),
  };
}

/**
 * Moves one or more lots (by ID) to a new station/location, automatically merging
 * any lots that now share the same (material, quality, location).
 */
export function moveLotsToStation(
  existingLots: VaultLot[],
  lotIds: Set<string>,
  targetLocation: string | undefined,
  nowIso = new Date().toISOString(),
): VaultLot[] {
  const cleanTarget = targetLocation?.trim() || undefined;
  const untouched: VaultLot[] = [];
  const movedAdditions: LotAdditionInput[] = [];

  for (const lot of existingLots) {
    if (lotIds.has(lot.id)) {
      movedAdditions.push({
        material: lot.material,
        quality: lot.quality,
        quantity: lot.quantity,
        unit: lot.unit,
        location: cleanTarget,
      });
    } else {
      untouched.push(lot);
    }
  }

  return addLotsToVault(untouched, movedAdditions, nowIso);
}

/**
 * Removes all lots matching a given station key (empty string = Unassigned).
 */
export function removeLotsAtStation(
  existingLots: VaultLot[],
  stationName: string,
): { remaining: VaultLot[]; removed: VaultLot[] } {
  const key = stationName.trim().toLowerCase();
  const remaining: VaultLot[] = [];
  const removed: VaultLot[] = [];
  for (const lot of existingLots) {
    const lotKey = (lot.location || '').trim().toLowerCase();
    if (lotKey === key) removed.push(lot);
    else remaining.push(lot);
  }
  return { remaining, removed };
}

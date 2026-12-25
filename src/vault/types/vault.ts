export type MaterialUnit = 'cSCU' | 'units';
export type MaterialCategory = 'ore' | 'gem' | 'salvage';

export interface VaultLot {
  id: string;
  material: string;
  category: MaterialCategory;
  unit: MaterialUnit;
  /** 0–1000 quality rating (0 for non-quality salvage like Construction Materials / RMC) */
  quality: number;
  /** Positive integer quantity in cSCU (ores/salvage) or units (gems) */
  quantity: number;
  /** Optional station / hangar location (e.g. "Pyro Gateway", "Levski") */
  location?: string;
  updatedAt: string;
}

export interface VaultHistoryDelta {
  material: string;
  unit: MaterialUnit;
  quality: number;
  /** Positive for additions, negative for deductions */
  delta: number;
}

export type VaultHistoryKind =
  | 'refinery'
  | 'manual_add'
  | 'craft'
  | 'manual_deduct'
  | 'adjustment';

export interface VaultHistoryEntry {
  id: string;
  kind: VaultHistoryKind;
  summary: string;
  station?: string;
  itemName?: string;
  deltas: VaultHistoryDelta[];
  /** Deterministic fingerprint for duplicate refinery work-order detection */
  fingerprint?: string;
  createdAt: string;
}

export interface VaultState {
  lots: VaultLot[];
  history: VaultHistoryEntry[];
  updatedAt: string;
}

export interface ParsedRefineryRow {
  material: string;
  category: MaterialCategory;
  unit: MaterialUnit;
  quality: number;
  quantity: number;
}

export interface ParsedRefineryCard {
  id: string;
  workOrderNumber?: number;
  status: 'completed' | 'processing' | 'setup' | 'unknown';
  station?: string;
  rows: ParsedRefineryRow[];
  reportedTotalCscu?: number;
  rowsSumCscu: number;
  looksScrolled: boolean;
  alreadyIngested: boolean;
  fingerprint: string;
}

export interface ParsedFabricatorSlot {
  slotName: string;
  material: string;
  category: MaterialCategory;
  unit: MaterialUnit;
  avgQuality: number;
  amount: number;
}

export interface ParsedFabricatorCraft {
  itemName: string;
  quantity: number;
  slots: ParsedFabricatorSlot[];
}

export type VaultScanResult =
  | {
      mode: 'refinery';
      station?: string;
      cards: ParsedRefineryCard[];
      skippedProcessingCount: number;
      skippedSetupCount: number;
      hasMoreCardsRight: boolean;
      confirmDeliveryDetected: boolean;
      modelUsed: string;
      escalated: boolean;
      elapsedMs: number;
    }
  | {
      mode: 'fabricator';
      craft: ParsedFabricatorCraft;
      modelUsed: string;
      escalated: boolean;
      elapsedMs: number;
    }
  | {
      mode: 'unknown';
      reason: string;
      modelUsed: string;
      escalated: boolean;
      elapsedMs: number;
    };

export type DeductionStrategy = 'exact' | 'optimal' | 'best' | 'worst';

export interface CraftRequirementInput {
  slotName?: string;
  material: string;
  unit: MaterialUnit;
  amount: number;
  /** Desired quality tier for auto-deduct (optimal strategy) */
  qualityTier?: 'High-Q' | 'Low-Q';
  /** Target quality from Fabricator Vision scan (exact strategy) */
  targetQuality?: number;
}

export interface DeductionAllocation {
  lotId: string;
  material: string;
  unit: MaterialUnit;
  quality: number;
  location?: string;
  deductAmount: number;
  remainingAfter: number;
  slotName?: string;
}

export interface DeductionShortfall {
  material: string;
  unit: MaterialUnit;
  slotName?: string;
  missingAmount: number;
}

export interface DeductionPlan {
  allocations: DeductionAllocation[];
  shortfalls: DeductionShortfall[];
}

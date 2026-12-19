import type { ShipRoleTag, ShipTemplate } from '../../planner/types/planner';

export type HangarTab = 'my-hangar' | 'org-fleet';

export type HangarOwnership = 'pledge' | 'auec';

export interface HangarShipEntry {
  id: string;
  shipTemplateId: string;
  ownership: HangarOwnership;
  /** Optional build/config notes (e.g. "PVE build, full Mil-A", "Crafted Helix II") */
  notes?: string;
  /** Optional custom vessel name / callsign (e.g. "UEES Ironclad") */
  callsign?: string;
  /** Optional Erkul DPS Calculator loadout URL */
  erkulUrl?: string;
  addedAt: string;
}

export interface PilotHangar {
  discordId: string;
  username: string;
  avatarUrl?: string;
  ships: HangarShipEntry[];
  updatedAt: string;
}

export interface HangarBootstrapData {
  shipTemplates: ShipTemplate[];
  orgHangars: PilotHangar[];
  myHangar: PilotHangar | null;
}

export interface HullOwnerEntry {
  entryId: string;
  discordId: string;
  username: string;
  avatarUrl?: string;
  ownership: HangarOwnership;
  notes?: string;
  callsign?: string;
  erkulUrl?: string;
}

export interface AggregatedHull {
  template: ShipTemplate;
  totalCount: number;
  pledgeCount: number;
  auecCount: number;
  owners: HullOwnerEntry[];
}

export interface OrgFleetStats {
  totalHulls: number;
  uniqueModels: number;
  capitalCount: number;
  pilotCount: number;
  pledgeCount: number;
  auecCount: number;
}

/**
 * Class priority order for visual fleet sorting & scaling:
 * 0 = Capital, 1 = Gunship, 2 = Industrial/Large, 3 = Fighter, 4 = Snub, 5 = Ground Vehicle / Hoverbike
 * Note: Vehicle / Hoverbike / Snub are checked BEFORE role tags like Miner/Medical/Support/Dropship
 * so ground vehicles (e.g. ATLS GEO, ROC, Ursa Medivac, Spartan) and snubs (C8R Pisces) stay small.
 */
export function getShipClassRank(roleTags: ShipRoleTag[]): number {
  if (roleTags.includes('Hoverbike') || roleTags.includes('Vehicle')) return 5;
  if (roleTags.includes('Snub')) return 4;
  if (roleTags.includes('Capital')) return 0;
  if (roleTags.includes('Gunship')) return 1;
  if (
    roleTags.includes('Freighter') ||
    roleTags.includes('Miner') ||
    roleTags.includes('Salvager') ||
    roleTags.includes('Dropship') ||
    roleTags.includes('Medical') ||
    roleTags.includes('Support')
  ) {
    return 2;
  }
  if (roleTags.includes('Fighter')) return 3;
  return 4;
}

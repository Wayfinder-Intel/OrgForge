import type { CargoLocation, StarSystem } from '../data/cargoLocations';

export interface CargoLeg {
  id: string;
  commodity: string;
  /** True if StarStrings [!] or contraband/high-risk flag detected */
  flagged?: boolean;
  originId: string | null;
  originRaw: string;
  originConfidence: number;
  destId: string | null;
  destRaw: string;
  destConfidence: number;
  scu: number;
  deliveredScu?: number;
}

export interface CargoContract {
  id: string;
  title: string;
  contractor?: string;
  rewardAuec: number | null;
  maxContainerScu: number | null;
  source: 'ocr' | 'manual' | 'sample';
  legs: CargoLeg[];
  createdAt: string;
}

export interface CargoShipSpec {
  id: string;
  name: string;
  manufacturer: string;
  scu: number;
  /** Largest single SCU container that fits on grid / through cargo door */
  maxBoxScu: number;
  /** True for orbital-only cargo hulls (e.g. Hull C) that cannot load/unload on planetary surfaces */
  orbitalOnly?: boolean;
  /** Optional hangar metadata when pulled from My Hangar */
  fromHangar?: boolean;
  hangarEntryId?: string;
  callsign?: string;
  notes?: string;
  wireframeUrl?: string;
}

export interface RouteStopAction {
  kind: 'pickup' | 'dropoff';
  contractId: string;
  contractTitle: string;
  legId: string;
  commodity: string;
  flagged?: boolean;
  scu: number;
  /** For pickups, which stop number (1-based) this cargo will be delivered to (for load ordering) */
  dropoffStopIndex?: number;
  /** Color index (0..7) mapped to destination stop */
  destColorIndex?: number;
  partnerLocationName: string;
}

export interface RouteStop {
  stopIndex: number; // 1-based
  location: CargoLocation;
  isJumpGate?: boolean;
  jumpToSystem?: StarSystem;
  jumpLabel?: string;
  /** Distance from previous stop in Mm (megameters) */
  distanceFromPrevMm: number;
  /** Estimated transit score / minutes from previous stop */
  estMinutesFromPrev: number;
  actions: RouteStopAction[];
  /** SCU loaded at this stop */
  pickupScu: number;
  /** SCU unloaded at this stop */
  dropoffScu: number;
  /** Running cargo hold SCU after completing this stop */
  holdAfterScu: number;
  /** Peak SCU in hold during this stop (after pickups, assuming dropoffs happen first at same stop) */
  peakHoldScu: number;
  overCapacity: boolean;
}

export interface LoadOrderGroup {
  loadPriority: number; // 1 = load FIRST (deepest in hold), higher = load LAST (closest to ramp)
  dropoffStopIndex: number;
  dropoffLocationName: string;
  dropoffSystem: StarSystem;
  colorIndex: number;
  totalScu: number;
  items: Array<{
    legId: string;
    contractId: string;
    commodity: string;
    scu: number;
    pickupStopIndex: number;
    pickupLocationName: string;
    flagged?: boolean;
  }>;
}

export interface PlannedRoute {
  startLocation?: CargoLocation | null;
  stops: RouteStop[];
  totalDistanceMm: number;
  totalEstMinutes: number;
  totalRewardAuec: number;
  totalCargoScu: number;
  peakHoldScu: number;
  maxRequiredBoxScu: number;
  overCapacity: boolean;
  boxTooLarge: boolean;
  /** Surface/ground stops that cannot be serviced by an orbital-only hull (e.g. Hull C) */
  surfaceWarningStops: CargoLocation[];
  /** Commodity names carried simultaneously in the hold for 2+ different contracts/drop-offs */
  overlappingCommodities: string[];
  /** Leg IDs involved in a simultaneous hold commodity overlap (for KEEP SEPARATE badges) */
  overlapLegIds: string[];
  jumpCount: number;
  loadOrder: LoadOrderGroup[];
  unresolvedLegs: Array<{ contractTitle: string; leg: CargoLeg }>;
}

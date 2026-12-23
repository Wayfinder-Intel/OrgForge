import type {
  CraftingOrder,
  MinerProfile,
  StockpileMap,
  WishlistEntry,
} from '../types/ops';

export const TOUR_SAMPLE_ORG_ID = 'tour-sample-org';
export const TOUR_SAMPLE_USERNAME = 'Kaelen';

export const TOUR_SAMPLE_MINERS: MinerProfile[] = [
  {
    id: 'tour-miner-kaelen',
    discordId: 'tour-disc-kaelen',
    name: 'Kaelen',
    blueprintIds: ['bp-fr66', 'bp-vk00', 'bp-arbor-mh1', 'bp-fr76'],
    updatedAt: '2026-12-22T18:30:00.000Z',
  },
  {
    id: 'tour-miner-sora',
    discordId: 'tour-disc-sora',
    name: 'Sora',
    blueprintIds: ['bp-fr66', 'bp-quadracell-js300', 'bp-arbor-mh1'],
    updatedAt: '2026-12-21T14:15:00.000Z',
  },
  {
    id: 'tour-miner-vex',
    discordId: 'tour-disc-vex',
    name: 'Vex',
    blueprintIds: ['bp-vk00', 'bp-quadracell-js300'],
    updatedAt: '2026-12-20T09:45:00.000Z',
  },
];

export const TOUR_SAMPLE_ORDERS: CraftingOrder[] = [
  {
    id: 'tour-ord-1',
    orgId: TOUR_SAMPLE_ORG_ID,
    blueprintId: 'bp-fr66',
    itemName: 'FR-66',
    quantity: 2,
    requesterName: 'Sora',
    note: 'Hornet shield refit for Friday op',
    qualityPreference: 'High-Q (800+q)',
    status: 'Queued',
    createdAt: '2026-12-22T17:00:00.000Z',
    updatedAt: '2026-12-22T17:00:00.000Z',
  },
  {
    id: 'tour-ord-2',
    orgId: TOUR_SAMPLE_ORG_ID,
    blueprintId: 'bp-vk00',
    itemName: 'VK-00',
    quantity: 1,
    requesterName: 'Vex',
    note: 'Fast spool drive for Pyro scout',
    qualityPreference: 'High-Q (800+q)',
    status: 'Claimed',
    assignedCrafter: 'Kaelen',
    createdAt: '2026-12-22T15:20:00.000Z',
    updatedAt: '2026-12-22T16:10:00.000Z',
  },
  {
    id: 'tour-ord-3',
    orgId: TOUR_SAMPLE_ORG_ID,
    blueprintId: 'bp-fr66',
    itemName: 'FR-66',
    quantity: 1,
    requesterName: 'Alice',
    note: 'Backup S1 shield for Arrow',
    qualityPreference: 'High-Q (800+q)',
    status: 'Claimed',
    assignedCrafter: 'Kaelen',
    createdAt: '2026-12-22T13:10:00.000Z',
    updatedAt: '2026-12-22T14:00:00.000Z',
  },
  {
    id: 'tour-ord-4',
    orgId: TOUR_SAMPLE_ORG_ID,
    blueprintId: 'bp-arbor-mh1',
    itemName: 'Arbor MH1',
    quantity: 1,
    requesterName: 'Bob',
    note: 'Prospector spare head',
    qualityPreference: 'Standard',
    status: 'Crafted',
    assignedCrafter: 'Kaelen',
    pickupLocation: 'Seraphim',
    crafterNote: 'Ready in org freight elevator',
    createdAt: '2026-12-21T19:00:00.000Z',
    updatedAt: '2026-12-22T11:30:00.000Z',
  },
];

export const TOUR_SAMPLE_WISHLIST: WishlistEntry[] = [
  {
    id: 'tour-wish-1',
    orgId: TOUR_SAMPLE_ORG_ID,
    blueprintId: 'bp-mirage',
    itemName: 'Mirage',
    requesterName: 'Vex',
    note: 'Stealth Sabre recon refit',
    createdAt: '2026-12-21T11:00:00.000Z',
  },
  {
    id: 'tour-wish-2',
    orgId: TOUR_SAMPLE_ORG_ID,
    blueprintId: 'bp-mirage',
    itemName: 'Mirage',
    requesterName: 'Kaelen',
    note: 'Low-EM Eclipse shield',
    createdAt: '2026-12-22T09:15:00.000Z',
  },
  {
    id: 'tour-wish-3',
    orgId: TOUR_SAMPLE_ORG_ID,
    blueprintId: 'bp-rampart',
    itemName: 'Rampart',
    requesterName: 'Sora',
    note: 'ARGO MOLE mining survivability',
    createdAt: '2026-12-22T12:40:00.000Z',
  },
];

export const TOUR_SAMPLE_CRAFTER_SCORES: Record<string, number> = {
  kaelen: 14,
  sora: 9,
  vex: 6,
};

export const TOUR_SAMPLE_STOCKPILE: StockpileMap = {};

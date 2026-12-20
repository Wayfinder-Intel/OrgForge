import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SAMPLE_LOG_EXPORT, SEED_CATALOG } from '../data/seedData';
import {
  addWishlistEntry,
  adminAddUserToOrg,
  adminBanUsers,
  adminDeleteOrg,
  adminRemoveUserFromOrg,
  adminRenameOrg,
  adminResetOrgPassword,
  adminUpdateBlueprintRecipe,
  claimOrder,
  clearNotifications,
  confirmOrderDelivery,
  createOrder,
  createOrg,
  deleteOrder,
  getAdminOverview,
  getAuthSession,
  getOrgBoardData,
  getOrgManageData,
  getOrders,
  getRememberedUsername,
  getUsers,
  getWishlist,
  joinOrg,
  joinOrgByInvite,
  kickOrgMember,
  markNotificationsRead,
  regenerateOrgInvite,
  registerMiner,
  registerUser,
  removeMinerBlueprint,
  removeWishlistEntry,
  resetLocalDemoData,
  setOrgMemberAdmin,
  switchOrg,
  syncCatalogBlueprints,
  transferOrgOwnership,
  unclaimOrder,
  updateOrderStatus,
  updateOrgSettings,
} from '../data/wixStore';
import {
  hashOrgPassword,
  isAdminDiscordId,
  signSessionToken,
  verifyOrgPassword,
  verifySessionToken,
} from '../../netlify/functions/_lib/session';
import type { CraftingOrder } from '../types/ops';
import {
  PATCH_EXPANSION_PACK,
  parseCatalogImportText,
  parseCatalogImportWithStats,
} from '../utils/catalogSync';
import { computeRequesterFairShare, sortOrdersByFairShare } from '../utils/fairShare';
import { parseBlueprintLog, scanLogFiles } from '../utils/logParser';
import { computeMiningBill, formatOreAmount, makeMiningBillKey } from '../utils/miningBill';

describe('parseBlueprintLog', () => {
  it('extracts Received Blueprint lines, ignores loadout/combat lines, and tracks unmatched entries', () => {
    const result = parseBlueprintLog(SAMPLE_LOG_EXPORT, SEED_CATALOG, 'Game.log');
    expect(result.matchedIds).toEqual(
      expect.arrayContaining(['bp-fr66', 'bp-arbor-mh1', 'bp-m-series-cannons', 'bp-helix-1']),
    );
    expect(result.matchedIds).not.toContain('bp-vk00');
    expect(result.unmatchedBlueprints).toContain('Greycat Pyro RYT Multi-Tool');
    expect(result.rawBlueprintCount).toBe(5);
    expect(result.reconciled.length).toBe(4);
    expect(result.detectedHandle).toBe('Orion-7');
  });

  it('reconciles normalized blueprint variants (punctuation/underscore/suffixes)', () => {
    const log = `
<2026-12-05T14:00:00Z> [Notice] Received Blueprint: VaporBlock: reward
<2026-12-05T14:01:00Z> [Notice] Received Blueprint: Hofstede_S1: reward
`;
    const result = parseBlueprintLog(log, SEED_CATALOG, 'Game.log');
    expect(result.matchedIds).toEqual(
      expect.arrayContaining(['bp-vapor-block', 'bp-hofstede-s1']),
    );
  });

  it('ignores non-blueprint item mentions inside Star Citizen engine .log files', () => {
    const engineLog = `
<2026-12-05T14:00:00.000Z> [Notice] <Loadout> Equipped FR-66 Shield Generator
<2026-12-05T14:05:00.000Z> [Notice] <Shop> Inspected VK-00 Quantum Drive
`;
    const result = parseBlueprintLog(engineLog, SEED_CATALOG, 'Game_backup_01.log');
    expect(result.matchedIds).toEqual([]);
    expect(result.rawBlueprintCount).toBe(0);
  });

  it('parses JSON exports with nested blueprint names', () => {
    const jsonExport = JSON.stringify({
      pilot: 'Valkyrie',
      unlocked: [{ code: 'VK-00' }, { name: 'JS-300' }],
    });
    const result = parseBlueprintLog(jsonExport, SEED_CATALOG, 'blueprints.json');
    expect(result.matchedIds).toEqual(
      expect.arrayContaining(['bp-vk00', 'bp-quadracell-js300']),
    );
  });

  it('parses CSV exports cleanly', () => {
    const csv = 'item,category,unlocked\n"FR-66","Shield",true\n"M5A","Weapon",true';
    const result = parseBlueprintLog(csv, SEED_CATALOG, 'export.csv');
    expect(result.matchedIds).toEqual(
      expect.arrayContaining(['bp-fr66', 'bp-m-series-cannons']),
    );
  });

  it('scans multiple logbackups files and merges detected blueprints', async () => {
    class MockFileReader {
      result: string | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsText(blob: Blob) {
        blob
          .text()
          .then((text) => {
            this.result = text;
            this.onload?.();
          })
          .catch(() => {
            this.onerror?.();
          });
      }
    }
    vi.stubGlobal('FileReader', MockFileReader);

    try {
      const log1 = new File(
        ['<2026-12-01T10:00:00Z> [Notice] Received Blueprint: VK-00 Quantum Drive: reward'],
        'Game_2026_12_01.log',
      );
      const log2 = new File(
        ['<2026-12-03T12:00:00Z> [Notice] Received Blueprint: QuadraCell / JS-300: reward'],
        'Game_2026_12_03.log',
      );
      const ignoredPng = new File(['binary'], 'screenshot.png');

      const result = await scanLogFiles([log1, log2, ignoredPng], SEED_CATALOG);
      expect(result.filesScanned).toBe(2);
      expect(result.matchedIds).toEqual(
        expect.arrayContaining(['bp-vk00', 'bp-quadracell-js300']),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('computeMiningBill', () => {
  const sampleOrders: CraftingOrder[] = [
    {
      id: 'o1',
      orgId: 'org-vanguard',
      blueprintId: 'bp-fr66',
      itemName: 'FR-66',
      quantity: 2,
      requesterName: 'Alice',
      note: '',
      status: 'Queued',
      createdAt: '2026-12-05T01:00:00Z',
      updatedAt: '2026-12-05T01:00:00Z',
    },
    {
      id: 'o2',
      orgId: 'org-vanguard',
      blueprintId: 'bp-vk00',
      itemName: 'VK-00',
      quantity: 1,
      requesterName: 'Bob',
      note: '',
      status: 'Claimed',
      createdAt: '2026-12-05T02:00:00Z',
      updatedAt: '2026-12-05T02:00:00Z',
    },
    {
      id: 'o3',
      orgId: 'org-vanguard',
      blueprintId: 'bp-arbor-mh1',
      itemName: 'Arbor MH1',
      quantity: 3,
      requesterName: 'Carol',
      note: '',
      status: 'Delivered',
      createdAt: '2026-12-05T00:00:00Z',
      updatedAt: '2026-12-05T00:30:00Z',
    },
  ];

  it('splits Low-Q (500-800q) and High-Q (800+q) buckets and ignores Delivered orders', () => {
    const rows = computeMiningBill(sampleOrders, SEED_CATALOG, {});
    const lowStileron = rows.find((r) => r.key === makeMiningBillKey('low', 'Stileron'));
    const highStileron = rows.find((r) => r.key === makeMiningBillKey('high', 'Stileron'));
    const highFeynmaline = rows.find((r) => r.key === makeMiningBillKey('high', 'Feynmaline'));
    const lowIron = rows.find((r) => r.key === makeMiningBillKey('low', 'Iron'));

    expect(lowStileron?.requiredAmount).toBe(0.3); // 2 * 0.15
    expect(highStileron?.requiredAmount).toBe(0.62); // 2 * 0.24 + 1 * 0.14
    expect(highFeynmaline?.requiredAmount).toBe(40); // 2 * 20 gems
    expect(highFeynmaline?.unit).toBe('units');
    expect(lowIron).toBeUndefined(); // Delivered order excluded
  });

  it('deducts stockpile amounts without dropping below zero and formats SCU/cSCU', () => {
    const stockpile = {
      [makeMiningBillKey('low', 'Stileron')]: 0.5,
      [makeMiningBillKey('high', 'Feynmaline')]: 15,
    };
    const rows = computeMiningBill(sampleOrders, SEED_CATALOG, stockpile);
    const lowStileron = rows.find((r) => r.key === makeMiningBillKey('low', 'Stileron'));
    const highFeynmaline = rows.find((r) => r.key === makeMiningBillKey('high', 'Feynmaline'));

    expect(lowStileron?.remainingAmount).toBe(0);
    expect(highFeynmaline?.remainingAmount).toBe(25);
    expect(formatOreAmount(0.24, false)).toBe('0.24 SCU');
    expect(formatOreAmount(0.24, true)).toBe('24 cSCU');
  });
});

describe('fairShare', () => {
  beforeEach(() => {
    // Pure functions
  });

  it('prioritizes requesters with fewer active/fulfilled orders', () => {
    const orders: CraftingOrder[] = [
      {
        id: '1',
        orgId: 'org-vanguard',
        blueprintId: 'bp-fr66',
        itemName: 'FR-66',
        quantity: 1,
        requesterName: 'RepeatPilot',
        note: '',
        status: 'Queued',
        createdAt: '2026-12-05T01:00:00Z',
        updatedAt: '2026-12-05T01:00:00Z',
      },
      {
        id: '2',
        orgId: 'org-vanguard',
        blueprintId: 'bp-vk00',
        itemName: 'VK-00',
        quantity: 1,
        requesterName: 'RepeatPilot',
        note: '',
        status: 'Delivered',
        createdAt: '2026-12-05T00:30:00Z',
        updatedAt: '2026-12-05T00:45:00Z',
      },
      {
        id: '3',
        orgId: 'org-vanguard',
        blueprintId: 'bp-arbor-mh1',
        itemName: 'Arbor MH1',
        quantity: 1,
        requesterName: 'NewPilot',
        note: '',
        status: 'Queued',
        createdAt: '2026-12-05T02:00:00Z',
        updatedAt: '2026-12-05T02:00:00Z',
      },
    ];

    const stats = computeRequesterFairShare(orders);
    expect(stats.get('newpilot')?.tier).toBe('first-in-line');
    const sorted = sortOrdersByFairShare(orders, stats);
    expect(sorted[0].requesterName).toBe('NewPilot');
    expect(sorted[sorted.length - 1].status).toBe('Delivered');
  });
});

describe('claimOrder blueprint enforcement', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    });
    resetLocalDemoData();
  });

  it('prevents a crafter from claiming an order for a blueprint they do not hold', async () => {
    // Alice holds bp-fr66, bp-vk00, bp-arbor-mh1, NOT bp-quadracell-js300 (ord-103)
    await expect(claimOrder('ord-103', 'miner-alice')).rejects.toThrow(
      /does not hold the QuadraCell \/ JS-300 blueprint/i,
    );
  });

  it('allows a crafter with the matching blueprint to claim and release an order', async () => {
    // Bob holds bp-quadracell-js300 (ord-103)
    const claimed = await claimOrder('ord-103', 'miner-bob');
    expect(claimed.assignedCrafter).toBe('Bob');
    expect(claimed.status).toBe('Claimed');

    const released = await unclaimOrder('ord-103');
    expect(released.assignedCrafter).toBeUndefined();
    expect(released.status).toBe('Queued');
  });

  it('deletes an order cleanly from the queue', async () => {
    const before = await getOrders();
    expect(before.some((o) => o.id === 'ord-105')).toBe(true);
    await deleteOrder('ord-105');
    const after = await getOrders();
    expect(after.some((o) => o.id === 'ord-105')).toBe(false);
  });

  it('deduplicates usernames case-insensitively and remembers the current user', async () => {
    const first = await registerUser('NovaPilot');
    const second = await registerUser('novapilot');
    expect(second.id).toBe(first.id);
    expect(second.username).toBe('NovaPilot');
    expect(getRememberedUsername()).toBe('NovaPilot');

    const users = await getUsers();
    const matches = users.filter((u) => u.username.toLowerCase() === 'novapilot');
    expect(matches).toHaveLength(1);
  });

  it('requires an order justification note when creating an order', async () => {
    await expect(
      createOrder({
        blueprintId: 'bp-fr66',
        quantity: 1,
        requesterName: 'NovaPilot',
        note: '   ',
      }),
    ).rejects.toThrow(/explain what this order is for/i);
  });

  it('adds, deduplicates per user, and removes wishlist entries', async () => {
    const first = await addWishlistEntry({
      blueprintId: 'bp-mirage',
      requesterName: 'NovaPilot',
      note: 'Stealth build',
    });
    const dup = await addWishlistEntry({
      blueprintId: 'bp-mirage',
      requesterName: 'novapilot',
    });
    expect(dup.id).toBe(first.id);

    const beforeRemove = await getWishlist();
    expect(beforeRemove.some((w) => w.id === first.id)).toBe(true);

    await removeWishlistEntry(first.id);
    const afterRemove = await getWishlist();
    expect(afterRemove.some((w) => w.id === first.id)).toBe(false);
  });

  it('parses CSV/JSON patch imports and syncs new blueprints into the master catalog', async () => {
    const csv =
      'name,category,size,grade,description,recommendedFor,sourceHint\n"Custom-X9","Shield Generator","Size 2","Ind A","High HP pool S2 shield","Cutlass, Freelancer","Industrial contracts"';
    const parsed = parseCatalogImportText(csv, 'patch.csv');
    expect(parsed).toHaveLength(1);
    expect(parsed[0].name).toBe('Custom-X9');
    expect(parsed[0].recommendedFor).toEqual(['Cutlass', 'Freelancer']);

    const syncRes = await syncCatalogBlueprints([...parsed, ...PATCH_EXPANSION_PACK]);
    expect(syncRes.addedCount).toBe(1);
    expect(syncRes.updatedCount).toBe(PATCH_EXPANSION_PACK.length);
    expect(syncRes.totalCatalog).toBe(SEED_CATALOG.length + 1);
  });

  it('keeps miner blueprint updates additive and allows removing a single mistaken BP', async () => {
    // Alice starts with bp-fr66, bp-vk00, bp-arbor-mh1
    const updated = await registerMiner({
      name: 'Alice',
      blueprintIds: ['bp-helix-1'],
    });
    expect(updated.blueprintIds).toEqual(
      expect.arrayContaining(['bp-fr66', 'bp-vk00', 'bp-arbor-mh1', 'bp-helix-1']),
    );

    const afterRemove = await removeMinerBlueprint(updated.id, 'bp-helix-1');
    expect(afterRemove.blueprintIds).not.toContain('bp-helix-1');
    expect(afterRemove.blueprintIds).toContain('bp-fr66');
  });

  it('filters unobtainable scunpacked blueprints and parses Requirements.Children recipes', () => {
    const mockScunpacked = JSON.stringify([
      {
        UUID: 'u1',
        Output: { Name: 'Omnisky III Cannon', Type: 'WeaponGun', Subtype: 'Gun', Grade: '1' },
        Availability: { Default: false, RewardPools: [{ Key: 'BP_REWARDS_SecurityA' }] },
        Tiers: [
          {
            Requirements: {
              Children: [
                { Name: 'Frame', Children: [{ Name: 'Agricium', QuantityScu: 0.36 }] },
                { Name: 'Emitter', Children: [{ Name: 'Hadanite', Quantity: 10 }] },
              ],
            },
          },
        ],
      },
      {
        UUID: 'u2',
        Output: { Name: 'Unobtainable Dev Shield', Type: 'Shield', Subtype: 'UNDEFINED' },
        Availability: { Default: false, RewardPools: [] },
        Tiers: [],
      },
    ]);

    const summary = parseCatalogImportWithStats(mockScunpacked, 'blueprints.json', {
      onlyObtainable: true,
    });
    expect(summary.totalInFeed).toBe(2);
    expect(summary.skippedUnobtainable).toBe(1);
    expect(summary.items).toHaveLength(1);
    expect(summary.items[0].category).toBe('Laser Cannon');
    expect(summary.items[0].recipe[0]).toMatchObject({
      slotName: 'Frame',
      qualityBucket: 'low',
      material: 'Agricium',
      amount: 0.36,
      unit: 'SCU',
    });
    expect(summary.items[0].recipe[1]).toMatchObject({
      slotName: 'Emitter',
      qualityBucket: 'high',
      material: 'Hadanite',
      amount: 10,
      unit: 'units',
    });
  });

  it('isolates orders and miners per org and supports multi-org password join & create', async () => {
    const kaelen = await registerUser('Kaelen');
    expect(kaelen.activeOrgId).toBe('org-vanguard');

    // Vanguard board should NOT see Stanton Miners order ord-201
    const vanguardBoard = await getOrgBoardData('org-vanguard');
    expect(vanguardBoard.orders.some((o) => o.id === 'ord-101')).toBe(true);
    expect(vanguardBoard.orders.some((o) => o.id === 'ord-201')).toBe(false);

    // Wrong password rejected when joining Stanton Miners
    await expect(joinOrg('org-stanton-miners', 'wrongpass')).rejects.toThrow(
      /incorrect org password/i,
    );

    // Correct password joins Stanton Miners while keeping Vanguard membership
    const joined = await joinOrg('org-stanton-miners', 'miners');
    expect(joined.user.activeOrgId).toBe('org-stanton-miners');
    expect(joined.user.orgIds).toEqual(
      expect.arrayContaining(['org-vanguard', 'org-stanton-miners']),
    );

    // Stanton Miners board sees ord-201 and Bob (in both orgs), but NOT ord-101 or Alice
    const stantonBoard = await getOrgBoardData('org-stanton-miners');
    expect(stantonBoard.orders.some((o) => o.id === 'ord-201')).toBe(true);
    expect(stantonBoard.orders.some((o) => o.id === 'ord-101')).toBe(false);
    expect(stantonBoard.miners.some((m) => m.name === 'Bob')).toBe(true);
    expect(stantonBoard.miners.some((m) => m.name === 'Alice')).toBe(false);

    // Switching back to Vanguard works
    const switched = await switchOrg('org-vanguard');
    expect(switched.activeOrgId).toBe('org-vanguard');

    // Creating a new org sets it active with an empty board and blocks duplicate names
    const created = await createOrg('Black Flag', 'pirates');
    expect(created.org.id).toBeTruthy();
    expect(created.user.activeOrgId).toBe(created.org.id);
    const newOrgBoard = await getOrgBoardData(created.org.id);
    expect(newOrgBoard.orders).toHaveLength(0);
    await expect(createOrg('black flag', 'otherpass')).rejects.toThrow(/already exists/i);
  });

  it('supports admin user banning, org password reset, org rename, and org deletion', async () => {
    const overview0 = await getAdminOverview();
    const kaelen = overview0.users.find((u) => u.username === 'Kaelen');
    const alice = overview0.users.find((u) => u.username === 'Alice');
    expect(kaelen).toBeTruthy();
    expect(alice).toBeTruthy();

    // Admin cannot ban themselves
    await expect(adminBanUsers([alice!.id], true)).rejects.toThrow(/cannot ban an admin/i);

    // Banning Kaelen marks them banned and removes org access in session
    const afterBan = await adminBanUsers([kaelen!.id], true, 'Spamming orders');
    expect(afterBan.stats.bannedUsers).toBe(1);
    await registerUser('Kaelen');
    const bannedSession = await getAuthSession();
    expect(bannedSession.user?.banned).toBe(true);
    expect(bannedSession.memberOrgs).toHaveLength(0);

    // Unbanning restores access
    const afterUnban = await adminBanUsers([kaelen!.id], false);
    expect(afterUnban.stats.bannedUsers).toBe(0);

    // Admin can add and remove users from orgs directly
    const afterAddOrg = await adminAddUserToOrg(kaelen!.id, 'org-stanton-miners');
    expect(
      afterAddOrg.users.find((u) => u.id === kaelen!.id)?.orgIds,
    ).toContain('org-stanton-miners');
    const afterRemoveOrg = await adminRemoveUserFromOrg(kaelen!.id, 'org-stanton-miners');
    expect(
      afterRemoveOrg.users.find((u) => u.id === kaelen!.id)?.orgIds,
    ).not.toContain('org-stanton-miners');

    // Resetting org password lets a user join with the new password
    await adminResetOrgPassword('org-stanton-miners', 'newpass2026');
    await expect(joinOrg('org-stanton-miners', 'miners')).rejects.toThrow(/incorrect org password/i);
    const joined = await joinOrg('org-stanton-miners', 'newpass2026');
    expect(joined.org.id).toBe('org-stanton-miners');

    // Renaming and deleting an org cleans up memberships and orders
    const afterRename = await adminRenameOrg('org-stanton-miners', 'Stanton Deep Core');
    expect(afterRename.orgs.some((o) => o.name === 'Stanton Deep Core')).toBe(true);

    const afterDelete = await adminDeleteOrg('org-stanton-miners');
    expect(afterDelete.orgs.some((o) => o.id === 'org-stanton-miners')).toBe(false);
    const ordersAfter = await getOrders();
    expect(ordersAfter.some((o) => o.orgId === 'org-stanton-miners')).toBe(false);
  });

  it('supports Org Admin invite links, booting members, org admins, and transferring ownership', async () => {
    await registerUser('Alice');
    const manage0 = await getOrgManageData('org-vanguard');
    expect(manage0.isFounder).toBe(true);
    expect(manage0.inviteCode).toBeTruthy();

    // Regenerate invite link invalidates old link
    const oldCode = manage0.inviteCode;
    const manage1 = await regenerateOrgInvite('org-vanguard');
    expect(manage1.inviteCode).not.toBe(oldCode);

    // New user joins via invite link without a password
    await registerUser('NewRecruit');
    await expect(joinOrgByInvite(oldCode)).rejects.toThrow(/invalid or has been reset/i);
    const joined = await joinOrgByInvite(manage1.inviteCode);
    expect(joined.org.id).toBe('org-vanguard');

    // Alice grants Org Admin to Kaelen, boots NewRecruit, and transfers Founder to Sora
    await registerUser('Alice');
    const afterGrant = await setOrgMemberAdmin('org-vanguard', 'disc-kaelen', true);
    expect(afterGrant.members.find((m) => m.discordId === 'disc-kaelen')?.role).toBe('admin');

    const newRecruitRow = afterGrant.members.find((m) => m.username === 'NewRecruit');
    expect(newRecruitRow).toBeTruthy();
    const afterKick = await kickOrgMember('org-vanguard', newRecruitRow!.id);
    expect(afterKick.members.some((m) => m.username === 'NewRecruit')).toBe(false);

    const afterTransfer = await transferOrgOwnership('org-vanguard', 'disc-sora');
    expect(afterTransfer.org.ownerDiscordId).toBe('disc-sora');
    expect(afterTransfer.members.find((m) => m.discordId === 'disc-sora')?.role).toBe('founder');
    expect(afterTransfer.members.find((m) => m.discordId === 'disc-alice')?.role).toBe('admin');
  });

  it('sends notifications on order claim, order delivery, and new org member join', async () => {
    // 1. Alice (Founder of Vanguard) promotes Kaelen to Org Admin; NewJoiner joins Vanguard
    await registerUser('Alice');
    await setOrgMemberAdmin('org-vanguard', 'disc-kaelen', true);
    await registerUser('NewJoiner');
    await joinOrg('org-vanguard', 'vanguard');

    // Both Alice (Founder) and Kaelen (Org Admin) get a member_joined notification
    await registerUser('Alice');
    const aliceSession = await getAuthSession();
    expect(
      aliceSession.user?.notifications?.some(
        (n) => n.kind === 'member_joined' && n.message.includes('NewJoiner'),
      ),
    ).toBe(true);

    await registerUser('Kaelen');
    const kaelenSession = await getAuthSession();
    expect(
      kaelenSession.user?.notifications?.some(
        (n) => n.kind === 'member_joined' && n.message.includes('NewJoiner'),
      ),
    ).toBe(true);

    // 2. Bob claims Kaelen's order (ord-103), marks it Crafted (excluding it from mining bill), then Delivered
    await registerUser('Bob');
    await claimOrder('ord-103', 'miner-bob');
    const crafted = await updateOrderStatus('ord-103', 'Crafted', 'Bob');
    expect(crafted.status).toBe('Crafted');
    expect(computeMiningBill([crafted], SEED_CATALOG, {})).toHaveLength(0);
    await updateOrderStatus('ord-103', 'Delivered', 'Bob');

    await registerUser('Kaelen');
    const kaelenAfter = await getAuthSession();
    expect(kaelenAfter.user?.notifications?.some((n) => n.kind === 'order_claimed')).toBe(true);
    expect(kaelenAfter.user?.notifications?.some((n) => n.kind === 'order_crafted')).toBe(true);
    expect(kaelenAfter.user?.notifications?.some((n) => n.kind === 'order_delivered')).toBe(true);

    // 3. Kaelen wishlists bp-mirage, Alice unlocks bp-mirage -> auto-converts wish to Queued order + notifies Kaelen
    await registerUser('Kaelen');
    const wishEntry = await addWishlistEntry({
      blueprintId: 'bp-mirage',
      requesterName: 'Kaelen',
      orgId: 'org-vanguard',
      note: 'Stealth Eclipse fit',
    });
    await registerUser('Alice');
    await registerMiner({ name: 'Alice', blueprintIds: ['bp-mirage'] });
    await registerUser('Kaelen');
    const kaelenWish = await getAuthSession();
    expect(
      kaelenWish.user?.notifications?.some(
        (n) => n.kind === 'wishlist_unlocked' && n.message.includes('Alice can now craft Mirage'),
      ),
    ).toBe(true);
    const wishlistAfter = await getWishlist();
    expect(wishlistAfter.some((w) => w.id === wishEntry.id)).toBe(false);
    const ordersAfterWish = await getOrders();
    expect(
      ordersAfterWish.some(
        (o) =>
          o.blueprintId === 'bp-mirage' &&
          o.requesterName === 'Kaelen' &&
          o.status === 'Queued' &&
          o.note.includes('auto-ordered from wishlist'),
      ),
    ).toBe(true);

    // 4. Mark read and clear
    const readList = await markNotificationsRead();
    expect(readList.every((n) => n.read)).toBe(true);
    const cleared = await clearNotifications();
    expect(cleared).toHaveLength(0);
  });

  it('converts orphaned Queued/Claimed orders to Wishlist when sole crafter removes BP or leaves org, but preserves Crafted orders', async () => {
    // Bob is the sole holder of bp-quadracell-js300 in org-vanguard (ord-103 is Queued for Kaelen).
    // Also create a second order for bp-quadracell-js300 and mark it Crafted to verify Crafted orders stay untouched.
    await registerUser('Sora');
    const craftedOrder = await createOrder({
      orgId: 'org-vanguard',
      blueprintId: 'bp-quadracell-js300',
      quantity: 1,
      requesterName: 'Sora',
      note: 'Already built',
    });
    await updateOrderStatus(craftedOrder.id, 'Crafted', 'Bob');

    // Bob removes bp-quadracell-js300 from his profile -> ord-103 moves to Wishlist, craftedOrder stays Crafted
    await removeMinerBlueprint('miner-bob', 'bp-quadracell-js300', 'org-vanguard');

    const ordersAfterRemove = await getOrders();
    expect(ordersAfterRemove.some((o) => o.id === 'ord-103')).toBe(false);
    expect(
      ordersAfterRemove.find((o) => o.id === craftedOrder.id)?.status,
    ).toBe('Crafted');

    const wishlistAfterRemove = await getWishlist();
    expect(
      wishlistAfterRemove.some(
        (w) =>
          w.orgId === 'org-vanguard' &&
          w.blueprintId === 'bp-quadracell-js300' &&
          w.requesterName === 'Kaelen',
      ),
    ).toBe(true);

    // Kaelen received an order_wishlisted notification
    await registerUser('Kaelen');
    const kaelenSession = await getAuthSession();
    expect(
      kaelenSession.user?.notifications?.some((n) => n.kind === 'order_wishlisted'),
    ).toBe(true);

    // Booting Alice (sole holder of bp-vk00 in org-vanguard) moves ord-105 (VK-00) to Wishlist
    await registerUser('Alice');
    const overview = await getAdminOverview();
    const bobUser = overview.users.find((u) => u.username === 'Bob');
    expect(bobUser).toBeTruthy();
    // Bob is the sole holder of bp-quadracell-js300 in org-stanton-miners (ord-201); removing Bob from Stanton Miners moves ord-201 to Wishlist
    await registerMiner({ name: 'Bob', blueprintIds: ['bp-quadracell-js300'] });
    await adminRemoveUserFromOrg(bobUser!.id, 'org-stanton-miners');

    const stantonBoard = await getOrgBoardData('org-stanton-miners');
    expect(stantonBoard.orders.some((o) => o.id === 'ord-201')).toBe(false);
    expect(
      stantonBoard.wishlist.some((w) => w.blueprintId === 'bp-quadracell-js300'),
    ).toBe(true);
  });

  it('supports delivery confirmation thumbs-up achievements, org profile/password/webhook settings, and admin recipe edits', async () => {
    // 1. Kaelen confirms Bob's delivered order with a thumbs-up -> Bob earns crafterScore = 1
    await registerUser('Bob');
    await claimOrder('ord-103', 'miner-bob');
    const crafted = await updateOrderStatus('ord-103', 'Crafted', 'Bob', 'org-vanguard', {
      pickupLocation: 'Seraphim',
      crafterNote: 'Come grab it Friday night',
    });
    expect(crafted.pickupLocation).toBe('Seraphim');
    expect(crafted.crafterNote).toBe('Come grab it Friday night');

    await updateOrderStatus('ord-103', 'Delivered', 'Bob', 'org-vanguard');
    await registerUser('Kaelen');
    const confirmed = await confirmOrderDelivery('ord-103', true, 'org-vanguard');
    expect(confirmed.deliveryConfirmed).toBe(true);
    expect(confirmed.thumbsUpGiven).toBe(true);

    const board = await getOrgBoardData('org-vanguard');
    expect(board.crafterScores['bob']).toBe(1);

    // 2. Founder updates org bio, logo, webhook, and join password
    await registerUser('Alice');
    const managed = await updateOrgSettings('org-vanguard', {
      bio: 'Elite combat crafting org',
      logoUrl: 'https://example.com/vanguard.png',
      discordWebhookUrl: 'https://discord.com/api/webhooks/123456/abcdef',
      newPassword: 'new-vanguard-pw',
    });
    expect(managed.org.bio).toBe('Elite combat crafting org');
    expect(managed.discordWebhookUrl).toContain('discord.com/api/webhooks');
    expect(managed.stats.deliveredOrders).toBeGreaterThan(0);

    // 3. Admin recipe editor updates and clears recipes cleanly (empty = Unknown, no guessed Iron)
    const updatedBp = await adminUpdateBlueprintRecipe('bp-fr66', [
      {
        slotName: 'Frame',
        qualityBucket: 'low',
        material: 'Lindinium',
        materialType: 'ore',
        amount: 0.06,
        unit: 'SCU',
      },
    ]);
    expect(updatedBp.recipe).toHaveLength(1);
    expect(updatedBp.recipe[0].material).toBe('Lindinium');

    const clearedBp = await adminUpdateBlueprintRecipe('bp-fr66', []);
    expect(clearedBp.recipe).toHaveLength(0);
  });

  it('prevents thanking yourself when confirming a self-crafted order', async () => {
    await registerUser('Bob');
    const selfOrder = await createOrder({
      requesterName: 'Bob',
      blueprintId: 'bp-fr66',
      quantity: 1,
      note: 'Personal ship upgrade',
      orgId: 'org-vanguard',
    });
    await claimOrder(selfOrder.id, 'miner-bob');
    await updateOrderStatus(selfOrder.id, 'Delivered', 'Bob', 'org-vanguard');

    const confirmed = await confirmOrderDelivery(selfOrder.id, true, 'org-vanguard');
    expect(confirmed.deliveryConfirmed).toBe(true);
    expect(confirmed.thumbsUpGiven).toBe(false);

    const board = await getOrgBoardData('org-vanguard');
    expect(board.crafterScores['bob'] ?? 0).toBe(0);
  });
});

describe('Netlify session crypto & org password hashing', () => {
  it('signs and verifies session cookies and rejects tampered tokens', () => {
    const prev = process.env.SESSION_SECRET;
    process.env.SESSION_SECRET = 'test-secret-key-for-unit-tests';
    try {
      const token = signSessionToken({
        discordId: '999888777666555444',
        username: 'TinyPirate',
        avatarUrl: 'https://cdn.discordapp.com/avatars/999/abc.png',
      });
      const verified = verifySessionToken(token);
      expect(verified?.discordId).toBe('999888777666555444');
      expect(verified?.username).toBe('TinyPirate');

      const tampered = `${token.slice(0, -2)}xx`;
      expect(verifySessionToken(tampered)).toBeNull();
    } finally {
      if (prev === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = prev;
    }
  });

  it('hashes and verifies org passwords with salted scrypt and checks admin IDs', () => {
    const hash = hashOrgPassword('secret-org-pass');
    expect(hash).toContain(':');
    expect(verifyOrgPassword('secret-org-pass', hash)).toBe(true);
    expect(verifyOrgPassword('wrong-pass', hash)).toBe(false);

    const prevAdmin = process.env.ADMIN_DISCORD_IDS;
    process.env.ADMIN_DISCORD_IDS = '111222333, 444555666';
    try {
      expect(isAdminDiscordId('111222333')).toBe(true);
      expect(isAdminDiscordId('444555666')).toBe(true);
      expect(isAdminDiscordId('999999999')).toBe(false);
    } finally {
      if (prevAdmin === undefined) delete process.env.ADMIN_DISCORD_IDS;
      else process.env.ADMIN_DISCORD_IDS = prevAdmin;
    }
  });
});

import { describe, expect, it } from 'vitest';
import { CARGO_LOCATIONS, PLANET_ORBITAL_ANCHORS } from '../cargo/data/cargoLocations';
import { parseStarmapPositionsPayload } from '../cargo/utils/starmapSync';
import type {
  CraftingOrder,
  MinerProfile,
  OrgSummary,
  OrgUser,
  WishlistEntry,
} from '../types/ops';
import { buildAdminEvents } from '../utils/adminEvents';
import { formatBlueprintMeta, getFallbackBlueprintCopy } from '../utils/blueprintCopy';
import { getCrafterRank } from '../utils/crafterRanks';

describe('adminEvents (buildAdminEvents)', () => {
  const baseUsers: OrgUser[] = [
    {
      id: 'u-1',
      discordId: 'disc-100',
      username: 'CmdrVex',
      orgIds: ['org-1'],
      createdAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: 'u-2',
      discordId: '',
      username: 'LegacyPilot',
      orgIds: ['org-1'],
      createdAt: '2026-12-01T09:00:00.000Z',
    },
    {
      id: 'u-no-ts',
      discordId: 'disc-999',
      username: 'NoDate',
      orgIds: [],
      createdAt: '',
    },
  ];

  const baseOrgs: OrgSummary[] = [
    {
      id: 'org-1',
      name: 'Vanguard Logistics',
      ownerDiscordId: 'disc-100',
      hasDiscordWebhook: true,
      createdAt: '2026-12-02T12:00:00.000Z',
    },
    {
      id: 'org-2',
      name: 'Unknown Founder Org',
      ownerDiscordId: 'disc-unknown',
      hasDiscordWebhook: false,
      createdAt: '2026-12-02T11:00:00.000Z',
    },
  ];

  it('aggregates user, org, order lifecycle, wishlist, and miner sync events sorted newest-first', () => {
    const orders: CraftingOrder[] = [
      {
        id: 'ord-1',
        orgId: 'org-1',
        blueprintId: 'bp-fr66',
        itemName: 'FR-66 Shield',
        quantity: 2,
        requesterName: 'CmdrVex',
        note: 'Need before op',
        qualityPreference: 'High-Q (800+q)',
        status: 'Claimed',
        assignedCrafter: 'ForgeMaster',
        createdAt: '2026-12-03T10:00:00.000Z',
        updatedAt: '2026-12-03T11:00:00.000Z',
      },
      {
        id: 'ord-2',
        orgId: 'org-1',
        blueprintId: 'bp-helix',
        itemName: 'Helix I',
        quantity: 1,
        requesterName: 'LegacyPilot',
        note: '',
        qualityPreference: 'Standard',
        pickupLocation: 'Seraphim Station',
        crafterNote: 'In locker 4',
        status: 'Crafted',
        assignedCrafter: 'ForgeMaster',
        createdAt: '2026-12-04T08:00:00.000Z',
        updatedAt: '2026-12-04T09:00:00.000Z',
      },
      {
        id: 'ord-3',
        orgId: 'org-1',
        blueprintId: 'bp-atlas',
        itemName: 'Atlas Quantum Drive',
        quantity: 1,
        requesterName: 'CmdrVex',
        note: '',
        status: 'Delivered',
        assignedCrafter: 'ForgeMaster',
        thumbsUpGiven: true,
        deliveryConfirmed: true,
        createdAt: '2026-12-05T08:00:00.000Z',
        updatedAt: '2026-12-05T12:00:00.000Z',
      },
    ];

    const wishlist: WishlistEntry[] = [
      {
        id: 'w-1',
        orgId: 'org-1',
        blueprintId: 'bp-js300',
        itemName: 'JS-300',
        requesterName: 'CmdrVex',
        note: 'For Gladius',
        createdAt: '2026-12-06T08:00:00.000Z',
      },
    ];

    const miners: MinerProfile[] = [
      {
        id: 'm-1',
        name: 'ForgeMaster',
        blueprintIds: ['bp-fr66', 'bp-helix'],
        updatedAt: '2026-12-07T08:00:00.000Z',
      },
      {
        id: 'm-empty',
        name: 'EmptyMiner',
        blueprintIds: [],
        updatedAt: '2026-12-08T08:00:00.000Z',
      },
    ];

    const events = buildAdminEvents({
      users: baseUsers,
      orgs: baseOrgs,
      orders,
      wishlist,
      miners,
    });

    // Empty miner and user without createdAt should be excluded
    expect(events.some((e) => e.id === 'evt-user-u-no-ts')).toBe(false);
    expect(events.some((e) => e.id === 'evt-bp-m-empty')).toBe(false);

    // Strictly descending timestamp order
    for (let i = 1; i < events.length; i++) {
      expect(Date.parse(events[i - 1].timestamp)).toBeGreaterThanOrEqual(
        Date.parse(events[i].timestamp),
      );
    }

    // Spot-check event formatting & metadata resolution
    const bpSync = events.find((e) => e.id === 'evt-bp-m-1');
    expect(bpSync).toMatchObject({
      kind: 'blueprints_synced',
      actor: 'ForgeMaster',
      detail: '2 unlocked',
    });

    const orgFound = events.find((e) => e.id === 'evt-org-org-1');
    expect(orgFound).toMatchObject({
      kind: 'org_created',
      actor: 'CmdrVex',
      orgName: 'Vanguard Logistics',
      summary: 'CmdrVex created org Vanguard Logistics',
      detail: 'Discord webhook enabled',
    });

    const orgFallback = events.find((e) => e.id === 'evt-org-org-2');
    expect(orgFallback).toMatchObject({
      actor: 'Founder',
      summary: 'Org Unknown Founder Org created',
      detail: undefined,
    });

    const userDiscord = events.find((e) => e.id === 'evt-user-u-1');
    expect(userDiscord?.detail).toBe('Discord OAuth');
    const userLegacy = events.find((e) => e.id === 'evt-user-u-2');
    expect(userLegacy?.detail).toBe('Legacy profile');

    const ordCreated = events.find((e) => e.id === 'evt-ord-new-ord-1');
    expect(ordCreated?.detail).toBe('800+q · “Need before op”');

    const ordCrafted = events.find((e) => e.id === 'evt-ord-craft-ord-2');
    expect(ordCrafted?.detail).toBe('Pickup: Seraphim Station · “In locker 4”');

    const ordDelivered = events.find((e) => e.id === 'evt-ord-deliv-ord-3');
    expect(ordDelivered?.detail).toBe('Crafted by ForgeMaster · 👍 Confirmed');

    const wish = events.find((e) => e.id === 'evt-wish-w-1');
    expect(wish).toMatchObject({
      kind: 'wishlist_added',
      orgName: 'Vanguard Logistics',
      detail: '“For Gladius”',
    });
  });

  it('respects the limit parameter and handles invalid timestamps safely', () => {
    const events = buildAdminEvents({
      users: [
        {
          id: 'u-bad',
          discordId: 'd-1',
          username: 'BadDateUser',
          orgIds: [],
          createdAt: 'not-a-real-date',
        },
        ...baseUsers,
      ],
      orgs: baseOrgs,
      orders: [],
      wishlist: [],
      miners: [],
      limit: 2,
    });

    expect(events).toHaveLength(2);
    expect(events[0].id).toBe('evt-org-org-1');
    expect(events[1].id).toBe('evt-org-org-2');
  });
});

describe('crafterRanks (getCrafterRank)', () => {
  it('returns tier 0 for undefined, zero, or negative scores', () => {
    expect(getCrafterRank(undefined)).toMatchObject({
      tier: 0,
      score: 0,
      title: 'New Crafter',
      shortLabel: '',
    });
    expect(getCrafterRank(0)).toMatchObject({ tier: 0, score: 0, title: 'New Crafter' });
    expect(getCrafterRank(-10)).toMatchObject({ tier: 0, score: 0, title: 'New Crafter' });
  });

  it('maps exact threshold boundaries across all 5 rank tiers', () => {
    expect(getCrafterRank(1)).toMatchObject({
      tier: 1,
      score: 1,
      title: 'Apprentice Crafter',
      shortLabel: 'Crafter',
    });
    expect(getCrafterRank(2)).toMatchObject({ tier: 1, score: 2 });

    expect(getCrafterRank(3)).toMatchObject({
      tier: 2,
      score: 3,
      title: 'Journeyman Artisan',
      shortLabel: 'Artisan',
    });
    expect(getCrafterRank(5)).toMatchObject({ tier: 2, score: 5 });

    expect(getCrafterRank(6)).toMatchObject({
      tier: 3,
      score: 6,
      title: 'Master Forger',
      shortLabel: 'Master',
    });
    expect(getCrafterRank(11)).toMatchObject({ tier: 3, score: 11 });

    expect(getCrafterRank(12)).toMatchObject({
      tier: 4,
      score: 12,
      title: 'Quartermaster Elite',
      shortLabel: 'Elite',
    });
    expect(getCrafterRank(24)).toMatchObject({ tier: 4, score: 24 });

    expect(getCrafterRank(25)).toMatchObject({
      tier: 5,
      score: 25,
      title: 'Legendary Industrialist',
      shortLabel: 'Legend',
    });
    expect(getCrafterRank(100)).toMatchObject({ tier: 5, score: 100 });
  });

  it('floors fractional scores before evaluating rank thresholds', () => {
    expect(getCrafterRank(2.9)).toMatchObject({ tier: 1, score: 2 });
    expect(getCrafterRank(5.99)).toMatchObject({ tier: 2, score: 5 });
    expect(getCrafterRank(24.9)).toMatchObject({ tier: 4, score: 24 });
  });
});

describe('blueprintCopy (formatBlueprintMeta & getFallbackBlueprintCopy)', () => {
  it('formats compact SC grade codes like Mil/1/A and Stealth/2/B', () => {
    expect(
      formatBlueprintMeta({
        category: 'Shield Generator',
        size: 'S1',
        grade: 'Mil/1/A',
      }),
    ).toBe('Shield Generator · S1 / A · Military');

    expect(
      formatBlueprintMeta({
        category: 'Power Plant',
        grade: 'Stl/2/B',
      }),
    ).toBe('Power Plant · S2 / B · Stealth');
  });

  it('formats legacy seed size + class/grade pairs', () => {
    expect(
      formatBlueprintMeta({
        category: 'Cooler',
        size: 'Size 2',
        grade: 'Ind A',
      }),
    ).toBe('Cooler · S2 / A · Industrial');
  });

  it('formats slash grades and resolves component class from known component names', () => {
    expect(
      formatBlueprintMeta({
        name: 'Atlas',
        category: 'Quantum Drive',
        grade: 'S1/A',
      }),
    ).toBe('Quantum Drive · S1 / A · Civilian');

    expect(
      formatBlueprintMeta({
        name: 'Avalanche',
        category: 'Cooler',
        size: 'Size 2',
        grade: 'Grade A',
      }),
    ).toBe('Cooler · S2 / A · Military');
  });

  it('strips placeholder Standard / numeric-only grade noise and normalizes Size N', () => {
    expect(
      formatBlueprintMeta({
        category: 'Laser Cannon',
        size: 'Size 3',
        grade: 'Standard',
      }),
    ).toBe('Laser Cannon · S3');

    expect(
      formatBlueprintMeta({
        category: 'FPS Armor',
        size: 'Medium',
        grade: 'Grade 1',
      }),
    ).toBe('FPS Armor · Medium');

    expect(
      formatBlueprintMeta({
        category: 'Mining Module',
        size: 'Standard',
        grade: '1',
      }),
    ).toBe('Mining Module');
  });

  it('generates tailored fallback copy for stealth shields, weapons, armor pieces, and unknown categories', () => {
    const stealthShield = getFallbackBlueprintCopy('Mirage', 'Shield Generator', 'S1', 'Stl/1/A');
    expect(stealthShield.description).toContain('Stl/1/A stealth shield generator');
    expect(stealthShield.recommendedFor).toContain('Stealth fighters');

    const stdShield = getFallbackBlueprintCopy('FR-66', 'Shield Generator', 'S1', 'Standard');
    expect(stdShield.description).toBe(
      'S1 craftable shield generator balancing defensive pool capacity and regeneration rate.',
    );

    const helmet = getFallbackBlueprintCopy('ADP Helmet', 'FPS Armor', 'Heavy', 'Standard');
    expect(helmet.description).toContain('personal helmet');

    const sniper = getFallbackBlueprintCopy('P6-LR Sniper', 'Primary Weapon', 'Standard', '1');
    expect(sniper.description).toContain('precision sniper rifle');

    const generic = getFallbackBlueprintCopy('Custom Gadget', 'Utility', 'S2', 'Grade 1');
    expect(generic.description).toBe('S2 craftable utility blueprint available for org fabrication.');
    expect(generic.recommendedFor).toEqual(['Org loadouts', 'Fleet refits']);
  });
});

describe('starmapSync (parseStarmapPositionsPayload)', () => {
  it('filters haulable locations, resolves parent bodies, normalizes coordinates to Mm, and parses jump points', () => {
    const payload = {
      entities: [
        {
          uuid: 'planet-hurston-uuid',
          name: 'Hurston',
          type: 'Planet',
          system: 'stanton',
          parent_uuid: null,
          x: 12850500000,
          y: 0,
          z: 0,
        },
        {
          uuid: 'moon-aberdeen-uuid',
          name: 'Aberdeen',
          type: 'Moon',
          system: 'stanton',
          parent_uuid: 'planet-hurston-uuid',
          x: 12900000000,
          y: 100000000,
          z: 0,
        },
        {
          uuid: 'lz-lorville',
          name: 'Test Lorville LZ',
          type: 'LandingZone',
          system: 'stanton',
          parent_uuid: 'planet-hurston-uuid',
          x: 12850512345,
          y: -1500500,
          z: 250000,
        },
        {
          uuid: 'outpost-hdms',
          name: 'HDMS-Norgaard Test',
          type: 'Outpost',
          system: 'stanton',
          parent_uuid: 'moon-aberdeen-uuid',
          x: 12901000000,
          y: 102000000,
          z: -500000,
        },
        {
          uuid: 'station-everus',
          name: 'Everus Harbor Test',
          type: 'Manmade',
          system: 'stanton',
          parent_uuid: 'planet-hurston-uuid',
          x: 12851000000,
          y: 500000,
          z: 100000,
        },
        {
          // Clinics should be filtered out
          uuid: 'station-clinic',
          name: 'Everus Medical Clinic',
          type: 'Manmade',
          system: 'stanton',
          parent_uuid: 'planet-hurston-uuid',
          x: 12851000000,
          y: 500000,
          z: 100000,
        },
        {
          // Duplicate system|name (case-insensitive) should be ignored
          uuid: 'station-everus-dup',
          name: 'everus harbor test',
          type: 'Manmade',
          system: 'stanton',
          parent_uuid: 'planet-hurston-uuid',
          x: 999000000,
          y: 0,
          z: 0,
        },
        {
          // Unsupported system should be ignored
          uuid: 'station-terra',
          name: 'Prime',
          type: 'LandingZone',
          system: 'terra',
          x: 0,
          y: 0,
          z: 0,
        },
        {
          uuid: 'jp-stanton-pyro',
          name: 'Stanton - Pyro Gate',
          type: 'JumpPoint',
          system: 'stanton',
          x: 3310492123,
          y: -27979408456,
          z: -2676286000,
        },
        {
          uuid: 'jp-pyro-stanton',
          name: 'Pyro - Stanton Gate',
          type: 'JumpPoint',
          system: 'pyro',
          x: -37609204111,
          y: 37435781999,
          z: 0,
        },
      ],
      connections: [
        {
          entry_uuid: 'jp-stanton-pyro',
          exit_uuid: 'jp-pyro-stanton',
          entry_system: 'stanton',
          exit_system: 'pyro',
        },
        {
          // Unsupported system connection should be skipped
          entry_uuid: 'jp-stanton-pyro',
          exit_uuid: 'station-terra',
          entry_system: 'stanton',
          exit_system: 'terra',
        },
      ],
    };

    const { locations, jumpPoints } = parseStarmapPositionsPayload(payload);

    // Keeps all planetary orbital anchors
    for (const anchor of PLANET_ORBITAL_ANCHORS) {
      expect(locations.some((l) => l.id === anchor.id)).toBe(true);
    }

    // LandingZone -> city, surface=true, coordinates normalized to Mm rounded to 3 decimals
    const lorville = locations.find((l) => l.id === 'lz-lorville');
    expect(lorville).toEqual({
      id: 'lz-lorville',
      name: 'Test Lorville LZ',
      system: 'stanton',
      kind: 'city',
      surface: true,
      parentBody: 'Hurston',
      x: 12850.512,
      y: -1.5,
      z: 0.25,
    });

    // Outpost -> outpost, surface=true, parentBody resolved to Moon
    const outpost = locations.find((l) => l.id === 'outpost-hdms');
    expect(outpost).toMatchObject({
      kind: 'outpost',
      surface: true,
      parentBody: 'Aberdeen',
      x: 12901,
      y: 102,
      z: -0.5,
    });

    // Manmade -> station, surface=false
    const station = locations.find((l) => l.id === 'station-everus');
    expect(station).toMatchObject({
      kind: 'station',
      surface: false,
      parentBody: 'Hurston',
    });

    // Excluded items
    expect(locations.some((l) => l.id === 'planet-hurston-uuid')).toBe(false);
    expect(locations.some((l) => l.id === 'station-clinic')).toBe(false);
    expect(locations.some((l) => l.id === 'station-everus-dup')).toBe(false);
    expect(locations.some((l) => l.id === 'station-terra')).toBe(false);

    // Jump points parsed & normalized
    expect(jumpPoints).toHaveLength(1);
    expect(jumpPoints[0]).toEqual({
      fromSystem: 'stanton',
      toSystem: 'pyro',
      entryName: 'Stanton - Pyro Gate',
      exitName: 'Pyro - Stanton Gate',
      entry: { x: 3310.492, y: -27979.408, z: -2676.286 },
      exit: { x: -37609.204, y: 37435.782, z: 0 },
    });
  });

  it('preserves bundled Nyx I fallback sites unless overridden by upstream entities', () => {
    const nyxSite = CARGO_LOCATIONS.find((l) => l.id.startsWith('nyx1-site-'));
    if (!nyxSite) {
      // If bundled catalog has no nyx1-site-* entries, empty payload still returns anchors cleanly
      const empty = parseStarmapPositionsPayload({});
      expect(empty.locations.length).toBeGreaterThanOrEqual(PLANET_ORBITAL_ANCHORS.length);
      expect(empty.jumpPoints).toEqual([]);
      return;
    }

    const withFallback = parseStarmapPositionsPayload({ entities: [] });
    expect(withFallback.locations.some((l) => l.id === nyxSite.id)).toBe(true);

    const withUpstreamOverride = parseStarmapPositionsPayload({
      entities: [
        {
          uuid: 'upstream-nyx-override',
          name: nyxSite.name,
          type: 'Outpost',
          system: nyxSite.system,
          x: 5000000,
          y: 6000000,
          z: 7000000,
        },
      ],
    });
    const matched = withUpstreamOverride.locations.filter(
      (l) => l.system === nyxSite.system && l.name.toLowerCase() === nyxSite.name.toLowerCase(),
    );
    expect(matched).toHaveLength(1);
    expect(matched[0].id).toBe('upstream-nyx-override');
    expect(matched[0].x).toBe(5);
  });
});

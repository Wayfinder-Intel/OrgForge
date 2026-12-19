import { describe, expect, it } from 'vitest';
import {
  aggregateOrgFleetByHull,
  buildOrgOwnershipCounts,
  computeOrgFleetStats,
} from '../hangar/data/hangarStore';
import { computeConcentricFleetLayout } from '../hangar/components/FleetMassView';
import { getShipClassRank, type PilotHangar } from '../hangar/types/hangar';
import type { ShipTemplate } from '../planner/types/planner';

const TEMPLATES: ShipTemplate[] = [
  {
    id: 'ship-polaris',
    name: 'Polaris',
    manufacturer: 'RSI',
    roleTags: ['Capital', 'Gunship'],
    wireframeUrl: '/wireframes/polaris.png',
    pins: [],
    verified: true,
    updatedAt: '2026-12-18T00:00:00.000Z',
  },
  {
    id: 'ship-gladius',
    name: 'Gladius',
    manufacturer: 'Aegis',
    roleTags: ['Fighter'],
    wireframeUrl: '/wireframes/gladius.png',
    pins: [],
    verified: true,
    updatedAt: '2026-12-18T00:00:00.000Z',
  },
  {
    id: 'ship-mole',
    name: 'MOLE',
    manufacturer: 'ARGO',
    roleTags: ['Miner'],
    wireframeUrl: '/wireframes/mole.png',
    pins: [],
    verified: true,
    updatedAt: '2026-12-18T00:00:00.000Z',
  },
];

const HANGARS: PilotHangar[] = [
  {
    discordId: 'u1',
    username: 'Alice',
    updatedAt: '2026-12-18T00:00:00.000Z',
    ships: [
      {
        id: 'e1',
        shipTemplateId: 'ship-polaris',
        ownership: 'pledge',
        callsign: 'UEES Vanguard',
        addedAt: '2026-12-18T00:00:00.000Z',
      },
      {
        id: 'e2',
        shipTemplateId: 'ship-gladius',
        ownership: 'auec',
        addedAt: '2026-12-18T00:00:00.000Z',
      },
    ],
  },
  {
    discordId: 'u2',
    username: 'Bob',
    updatedAt: '2026-12-18T00:00:00.000Z',
    ships: [
      {
        id: 'e3',
        shipTemplateId: 'ship-gladius',
        ownership: 'pledge',
        addedAt: '2026-12-18T00:00:00.000Z',
      },
      {
        id: 'e4',
        shipTemplateId: 'ship-mole',
        ownership: 'pledge',
        addedAt: '2026-12-18T00:00:00.000Z',
      },
    ],
  },
];

describe('hangarStore aggregations', () => {
  it('computes fleet stats accurately', () => {
    const stats = computeOrgFleetStats(HANGARS, TEMPLATES);
    expect(stats).toEqual({
      totalHulls: 4,
      uniqueModels: 3,
      capitalCount: 1,
      pilotCount: 2,
      pledgeCount: 3,
      auecCount: 1,
    });
  });

  it('orders hulls by class priority (Capital -> Industrial -> Fighter)', () => {
    const hulls = aggregateOrgFleetByHull(HANGARS, TEMPLATES);
    expect(hulls.map((h) => h.template.id)).toEqual([
      'ship-polaris',
      'ship-mole',
      'ship-gladius',
    ]);
    expect(hulls[2].totalCount).toBe(2);
    expect(hulls[2].pledgeCount).toBe(1);
    expect(hulls[2].auecCount).toBe(1);
  });

  it('filters by ownership and search query', () => {
    const auecOnly = aggregateOrgFleetByHull(HANGARS, TEMPLATES, { ownership: 'auec' });
    expect(auecOnly).toHaveLength(1);
    expect(auecOnly[0].template.id).toBe('ship-gladius');

    const byCallsign = aggregateOrgFleetByHull(HANGARS, TEMPLATES, { search: 'vanguard' });
    expect(byCallsign).toHaveLength(1);
    expect(byCallsign[0].template.id).toBe('ship-polaris');
  });

  it('builds ownership counts map for Ops Planner badges', () => {
    expect(buildOrgOwnershipCounts(HANGARS)).toEqual({
      'ship-polaris': 1,
      'ship-gladius': 2,
      'ship-mole': 1,
    });
  });

  it('centers capitals and places smaller hulls outward without overlap in FleetMassView', () => {
    const items = [
      { id: '1', template: TEMPLATES[1], ownership: 'auec' as const },
      { id: '2', template: TEMPLATES[0], ownership: 'pledge' as const },
      { id: '3', template: TEMPLATES[2], ownership: 'pledge' as const },
      { id: '4', template: TEMPLATES[1], ownership: 'pledge' as const },
    ];
    const { placed } = computeConcentricFleetLayout(items);
    expect(placed).toHaveLength(4);
    // Capital (Polaris) should be centered at (0, 0)
    expect(placed[0].item.template.id).toBe('ship-polaris');
    expect(placed[0].x).toBe(0);
    expect(placed[0].y).toBe(0);

    // No two placed ships should overlap their packed hull cores (0.82 pack factor)
    const pack = 0.82;
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i];
        const b = placed[j];
        const overlapsX = Math.abs(a.x - b.x) < (a.w * pack) / 2 + (b.w * pack) / 2;
        const overlapsY = Math.abs(a.y - b.y) < (a.h * pack) / 2 + (b.h * pack) / 2;
        expect(overlapsX && overlapsY).toBe(false);
      }
    }
  });

  it('keeps ground vehicles and snubs small even when paired with Support/Miner/Medical tags', () => {
    expect(getShipClassRank(['Vehicle', 'Support'])).toBe(5);
    expect(getShipClassRank(['Vehicle', 'Miner'])).toBe(5);
    expect(getShipClassRank(['Vehicle', 'Medical'])).toBe(5);
    expect(getShipClassRank(['Hoverbike', 'Vehicle'])).toBe(5);
    expect(getShipClassRank(['Snub', 'Medical'])).toBe(4);
    expect(getShipClassRank(['Snub', 'Fighter'])).toBe(4);
    expect(getShipClassRank(['Miner'])).toBe(2);
    expect(getShipClassRank(['Capital'])).toBe(0);
  });
});

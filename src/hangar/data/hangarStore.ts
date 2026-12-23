import { isNetlifyApiMode } from '../../data/wixStore';
import { SEED_USERS } from '../../data/seedData';
import { loadPlannerState } from '../../planner/data/plannerStore';
import type { ShipTemplate } from '../../planner/types/planner';
import {
  getShipClassRank,
  type AggregatedHull,
  type HangarBootstrapData,
  type HangarOwnership,
  type HangarShipEntry,
  type HullOwnerEntry,
  type OrgFleetStats,
  type PilotHangar,
} from '../types/hangar';

const LOCAL_HANGARS_KEY = 'orgforge_hangars_v1';

interface LocalHangarRecord {
  discordId: string;
  username: string;
  avatarUrl?: string;
  ships: HangarShipEntry[];
  updatedAt: string;
}

const SEED_HANGARS: LocalHangarRecord[] = [
  {
    discordId: 'disc-alice',
    username: 'Alice',
    updatedAt: '2026-12-18T08:00:00.000Z',
    ships: [
      {
        id: 'hng-alice-1',
        shipTemplateId: 'ship-polaris',
        ownership: 'pledge',
        notes: 'Full Mil-A shields & manned turrets',
        callsign: 'UEES Vanguard',
        addedAt: '2026-12-18T08:00:00.000Z',
      },
      {
        id: 'hng-alice-2',
        shipTemplateId: 'ship-f8c',
        ownership: 'pledge',
        callsign: 'Viper-1',
        addedAt: '2026-12-18T08:01:00.000Z',
      },
      {
        id: 'hng-alice-3',
        shipTemplateId: 'ship-c8r-pisces',
        ownership: 'auec',
        addedAt: '2026-12-18T08:02:00.000Z',
      },
    ],
  },
  {
    discordId: 'disc-kaelen',
    username: 'Kaelen',
    updatedAt: '2026-12-18T08:10:00.000Z',
    ships: [
      {
        id: 'hng-kaelen-1',
        shipTemplateId: 'ship-perseus',
        ownership: 'pledge',
        callsign: 'Aegis Hammer',
        addedAt: '2026-12-18T08:10:00.000Z',
      },
      {
        id: 'hng-kaelen-2',
        shipTemplateId: 'ship-corsair',
        ownership: 'pledge',
        addedAt: '2026-12-18T08:11:00.000Z',
      },
      {
        id: 'hng-kaelen-3',
        shipTemplateId: 'ship-gladius',
        ownership: 'auec',
        addedAt: '2026-12-18T08:12:00.000Z',
      },
    ],
  },
  {
    discordId: 'disc-sora',
    username: 'Sora',
    updatedAt: '2026-12-18T08:20:00.000Z',
    ships: [
      {
        id: 'hng-sora-1',
        shipTemplateId: 'ship-mole',
        ownership: 'pledge',
        notes: 'Crafted Helix II + Rieger-C3 setup',
        callsign: 'Halo Cracker',
        addedAt: '2026-12-18T08:20:00.000Z',
      },
      {
        id: 'hng-sora-2',
        shipTemplateId: 'ship-argo-raft',
        ownership: 'auec',
        addedAt: '2026-12-18T08:21:00.000Z',
      },
      {
        id: 'hng-sora-3',
        shipTemplateId: 'ship-hornet',
        ownership: 'pledge',
        addedAt: '2026-12-18T08:22:00.000Z',
      },
    ],
  },
  {
    discordId: 'disc-vex',
    username: 'Vex',
    updatedAt: '2026-12-18T08:30:00.000Z',
    ships: [
      {
        id: 'hng-vex-1',
        shipTemplateId: 'ship-cutlass-red',
        ownership: 'pledge',
        callsign: 'Medevac-4',
        addedAt: '2026-12-18T08:30:00.000Z',
      },
      {
        id: 'hng-vex-2',
        shipTemplateId: 'ship-gladius',
        ownership: 'pledge',
        addedAt: '2026-12-18T08:31:00.000Z',
      },
      {
        id: 'hng-vex-3',
        shipTemplateId: 'ship-vulture',
        ownership: 'auec',
        addedAt: '2026-12-18T08:32:00.000Z',
      },
    ],
  },
  {
    discordId: 'disc-bob',
    username: 'Bob',
    updatedAt: '2026-12-18T08:40:00.000Z',
    ships: [
      {
        id: 'hng-bob-1',
        shipTemplateId: 'ship-ironclad',
        ownership: 'pledge',
        callsign: 'Bulk Runner',
        addedAt: '2026-12-18T08:40:00.000Z',
      },
      {
        id: 'hng-bob-2',
        shipTemplateId: 'ship-prospector',
        ownership: 'pledge',
        addedAt: '2026-12-18T08:41:00.000Z',
      },
      {
        id: 'hng-bob-3',
        shipTemplateId: 'ship-reclaimer',
        ownership: 'auec',
        addedAt: '2026-12-18T08:42:00.000Z',
      },
    ],
  },
];

function uidHangar(prefix = 'hng'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function readLocalHangars(): LocalHangarRecord[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_HANGARS_KEY);
    if (!raw) {
      writeLocalHangars(SEED_HANGARS);
      return structuredClone(SEED_HANGARS);
    }
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalHangarRecord[]) : structuredClone(SEED_HANGARS);
  } catch {
    return structuredClone(SEED_HANGARS);
  }
}

function writeLocalHangars(records: LocalHangarRecord[]): void {
  try {
    window.localStorage.setItem(LOCAL_HANGARS_KEY, JSON.stringify(records));
  } catch (err) {
    console.warn('[hangarStore] Failed to persist hangars to localStorage:', err);
  }
}

function readLocalOrgMemberIds(orgId: string): Set<string> {
  try {
    const raw = window.localStorage.getItem('orgforge_users_v2');
    const parsed: unknown = raw ? JSON.parse(raw) : SEED_USERS;
    const users = Array.isArray(parsed) ? (parsed as typeof SEED_USERS) : SEED_USERS;
    return new Set(
      users.filter((u) => !u.banned && Array.isArray(u.orgIds) && u.orgIds.includes(orgId)).map((u) => u.discordId),
    );
  } catch {
    return new Set(SEED_USERS.filter((u) => u.orgIds.includes(orgId)).map((u) => u.discordId));
  }
}

export async function getHangarBootstrap(
  orgId: string,
  currentUser?: { discordId: string; username: string; avatarUrl?: string } | null,
  signal?: AbortSignal,
): Promise<HangarBootstrapData> {
  if (isNetlifyApiMode()) {
    const url = orgId ? `/api/hangar?orgId=${encodeURIComponent(orgId)}` : '/api/hangar';
    const res = await fetch(url, { credentials: 'include', signal });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || `Failed to load Hangar (${res.status})`);
    }
    return (await res.json()) as HangarBootstrapData;
  }

  const plannerState = loadPlannerState();
  const shipTemplates = plannerState.shipTemplates;
  const allHangars = readLocalHangars();
  const memberIds = orgId ? readLocalOrgMemberIds(orgId) : new Set<string>();

  const orgHangars = orgId ? allHangars.filter((h) => memberIds.has(h.discordId)) : [];

  let myHangar: PilotHangar | null = null;
  if (currentUser) {
    const existing = allHangars.find((h) => h.discordId === currentUser.discordId);
    myHangar = existing
      ? { ...existing, username: currentUser.username, avatarUrl: currentUser.avatarUrl }
      : {
          discordId: currentUser.discordId,
          username: currentUser.username,
          avatarUrl: currentUser.avatarUrl,
          ships: [],
          updatedAt: new Date().toISOString(),
        };

    if (orgId && !orgHangars.some((h) => h.discordId === currentUser.discordId)) {
      orgHangars.push(myHangar);
    }
  }

  return { shipTemplates, orgHangars, myHangar };
}

export async function saveMyHangar(
  ships: HangarShipEntry[],
  currentUser?: { discordId: string; username: string; avatarUrl?: string } | null,
): Promise<PilotHangar> {
  if (isNetlifyApiMode()) {
    const res = await fetch('/api/hangar', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'saveMyHangar',
        ships,
      }),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || `Failed to save Hangar (${res.status})`);
    }
    const data = (await res.json()) as { myHangar: PilotHangar };
    return data.myHangar;
  }

  if (!currentUser) {
    throw new Error('Sign in to save your Hangar.');
  }

  const all = readLocalHangars();
  const updated: LocalHangarRecord = {
    discordId: currentUser.discordId,
    username: currentUser.username,
    avatarUrl: currentUser.avatarUrl,
    ships,
    updatedAt: new Date().toISOString(),
  };

  const idx = all.findIndex((h) => h.discordId === currentUser.discordId);
  if (idx >= 0) {
    all[idx] = updated;
  } else {
    all.push(updated);
  }
  writeLocalHangars(all);
  return updated;
}

export function normalizeErkulUrl(raw?: string): string | undefined {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return undefined;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
    return parsed.toString().slice(0, 300);
  } catch {
    return undefined;
  }
}

export function sanitizeHangarEntry(
  shipTemplateId: string,
  ownership: HangarOwnership = 'auec',
  callsign?: string,
  notes?: string,
  erkulUrl?: string,
): HangarShipEntry {
  return {
    id: uidHangar('hng'),
    shipTemplateId,
    ownership,
    notes: notes?.trim() || undefined,
    callsign: callsign?.trim() || undefined,
    erkulUrl: normalizeErkulUrl(erkulUrl),
    addedAt: new Date().toISOString(),
  };
}

export function aggregateOrgFleetByHull(
  orgHangars: PilotHangar[],
  shipTemplates: ShipTemplate[],
  filters?: {
    search?: string;
    role?: string;
    ownership?: 'all' | HangarOwnership;
  },
): AggregatedHull[] {
  const tplById = new Map(shipTemplates.map((t) => [t.id, t]));
  const grouped = new Map<string, AggregatedHull>();

  const q = (filters?.search || '').trim().toLowerCase();
  const roleFilter = filters?.role && filters.role !== 'ALL' ? filters.role : null;
  const ownershipFilter =
    filters?.ownership && filters.ownership !== 'all' ? filters.ownership : null;

  for (const pilot of orgHangars) {
    for (const entry of pilot.ships) {
      const tpl = tplById.get(entry.shipTemplateId);
      if (!tpl) continue;

      if (ownershipFilter && entry.ownership !== ownershipFilter) continue;

      if (roleFilter && !tpl.roleTags.includes(roleFilter as ShipTemplate['roleTags'][number])) {
        continue;
      }

      if (q) {
        const haystack = [
          tpl.name,
          tpl.manufacturer,
          ...tpl.roleTags,
          pilot.username,
          entry.notes || '',
          entry.callsign || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) continue;
      }

      const owner: HullOwnerEntry = {
        entryId: entry.id,
        discordId: pilot.discordId,
        username: pilot.username,
        avatarUrl: pilot.avatarUrl,
        ownership: entry.ownership,
        notes: entry.notes,
        callsign: entry.callsign,
        erkulUrl: entry.erkulUrl,
      };

      const existing = grouped.get(tpl.id);
      if (existing) {
        existing.totalCount += 1;
        if (entry.ownership === 'pledge') existing.pledgeCount += 1;
        else existing.auecCount += 1;
        existing.owners.push(owner);
      } else {
        grouped.set(tpl.id, {
          template: tpl,
          totalCount: 1,
          pledgeCount: entry.ownership === 'pledge' ? 1 : 0,
          auecCount: entry.ownership === 'auec' ? 1 : 0,
          owners: [owner],
        });
      }
    }
  }

  return Array.from(grouped.values()).sort((a, b) => {
    const rankDiff = getShipClassRank(a.template.roleTags) - getShipClassRank(b.template.roleTags);
    if (rankDiff !== 0) return rankDiff;
    if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
    return a.template.name.localeCompare(b.template.name);
  });
}

export function computeOrgFleetStats(
  orgHangars: PilotHangar[],
  shipTemplates: ShipTemplate[],
): OrgFleetStats {
  const tplById = new Map(shipTemplates.map((t) => [t.id, t]));
  let totalHulls = 0;
  let capitalCount = 0;
  let pledgeCount = 0;
  let auecCount = 0;
  const uniqueModels = new Set<string>();
  const activePilots = new Set<string>();

  for (const pilot of orgHangars) {
    let pilotHasValidShip = false;
    for (const entry of pilot.ships) {
      const tpl = tplById.get(entry.shipTemplateId);
      if (!tpl) continue;
      pilotHasValidShip = true;
      totalHulls += 1;
      uniqueModels.add(tpl.id);
      if (tpl.roleTags.includes('Capital')) capitalCount += 1;
      if (entry.ownership === 'pledge') pledgeCount += 1;
      else auecCount += 1;
    }
    if (pilotHasValidShip) activePilots.add(pilot.discordId);
  }

  return {
    totalHulls,
    uniqueModels: uniqueModels.size,
    capitalCount,
    pilotCount: activePilots.size,
    pledgeCount,
    auecCount,
  };
}

export function buildOrgOwnershipCounts(orgHangars: PilotHangar[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const pilot of orgHangars) {
    for (const entry of pilot.ships) {
      counts[entry.shipTemplateId] = (counts[entry.shipTemplateId] || 0) + 1;
    }
  }
  return counts;
}

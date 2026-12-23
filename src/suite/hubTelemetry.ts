import { CARGO_LOCATION_COUNT } from '../cargo/data/cargoLocationCount';
import { getOrgBoardData, isNetlifyApiMode } from '../data/wixStore';
import type { PlannerEvent } from '../planner/types/planner';
import type { ToolTelemetry } from './tools';

function formatRelativeCountdown(iso: string): string {
  const targetMs = new Date(iso).getTime();
  if (!Number.isFinite(targetMs)) return '';
  const diffMs = targetMs - Date.now();
  if (diffMs <= 0) return 'Live now';
  const mins = Math.round(diffMs / 60_000);
  if (mins < 60) return `In ${mins}m`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `In ${hrs}h`;
  const days = Math.round(hrs / 24);
  return `In ${days}d`;
}

async function fetchProductionTelemetry(orgId: string): Promise<ToolTelemetry | null> {
  const data = await getOrgBoardData(orgId);
  const activeOrders = data.orders.filter((o) => o.status !== 'Delivered');
  const readyForPickup = activeOrders.filter((o) => o.status === 'Crafted').length;
  const queuedCount = activeOrders.filter((o) => o.status === 'Queued').length;

  const uniqueBpIds = new Set<string>();
  for (const miner of data.miners) {
    for (const bpId of miner.blueprintIds) {
      uniqueBpIds.add(bpId);
    }
  }

  const stats: ToolTelemetry['stats'] = [
    {
      label: 'Active Orders',
      value: String(activeOrders.length),
      tone: activeOrders.length > 0 ? 'olive' : 'neutral',
    },
    {
      label: 'Ready Pickup',
      value: String(readyForPickup),
      tone: readyForPickup > 0 ? 'orange' : 'neutral',
    },
    {
      label: 'Org Blueprints',
      value: String(uniqueBpIds.size),
      tone: 'neutral',
    },
  ];

  const headline =
    readyForPickup > 0
      ? `${readyForPickup} order${readyForPickup === 1 ? '' : 's'} ready for pickup`
      : queuedCount > 0
        ? `${queuedCount} queued order${queuedCount === 1 ? '' : 's'} awaiting a crafter`
        : 'Production queue is clear';

  return { headline, stats };
}

async function fetchPlannerEvents(): Promise<PlannerEvent[]> {
  if (isNetlifyApiMode()) {
    const res = await fetch('/api/planner', { credentials: 'include' });
    if (!res.ok) return [];
    const data = (await res.json()) as { events?: PlannerEvent[] };
    return Array.isArray(data.events) ? data.events : [];
  }
  const { loadPlannerState } = await import('../planner/data/plannerStore');
  return loadPlannerState().events;
}

async function fetchPlannerTelemetry(): Promise<ToolTelemetry | null> {
  const events = await fetchPlannerEvents();
  const now = Date.now();
  const upcoming = events
    .filter((e) => {
      const startMs = new Date(e.startTimeUtc).getTime();
      const endMs = startMs + (e.durationMinutes || 120) * 60_000;
      return Number.isFinite(endMs) && endMs >= now;
    })
    .sort((a, b) => new Date(a.startTimeUtc).getTime() - new Date(b.startTimeUtc).getTime());

  const nextOp = upcoming[0] ?? null;
  const nextCrewCount = nextOp
    ? nextOp.attendees.filter((a) => a.status === 'attending' || a.status === 'tentative').length
    : 0;
  const totalShips = upcoming.reduce((acc, e) => acc + e.ships.length, 0);

  const stats: ToolTelemetry['stats'] = [
    {
      label: 'Upcoming Ops',
      value: String(upcoming.length),
      tone: upcoming.length > 0 ? 'orange' : 'neutral',
    },
    {
      label: 'Next Op Crew',
      value: nextOp ? String(nextCrewCount) : '—',
      tone: nextCrewCount > 0 ? 'olive' : 'neutral',
    },
    {
      label: 'Fleet Ships',
      value: String(totalShips),
      tone: 'neutral',
    },
  ];

  const headline = nextOp
    ? `Next: ${nextOp.title} (${formatRelativeCountdown(nextOp.startTimeUtc)})`
    : 'No upcoming ops scheduled';

  return { headline, stats };
}

async function fetchHangarTelemetry(orgId: string): Promise<ToolTelemetry | null> {
  const { computeOrgFleetStats, getHangarBootstrap } = await import('../hangar/data/hangarStore');
  const data = await getHangarBootstrap(orgId);
  const stats = computeOrgFleetStats(data.orgHangars, data.shipTemplates);

  const statsRow: ToolTelemetry['stats'] = [
    {
      label: 'Org Hulls',
      value: String(stats.totalHulls),
      tone: stats.totalHulls > 0 ? 'olive' : 'neutral',
    },
    {
      label: 'Capitals',
      value: String(stats.capitalCount),
      tone: stats.capitalCount > 0 ? 'orange' : 'neutral',
    },
    {
      label: 'Pilots',
      value: String(stats.pilotCount),
      tone: 'neutral',
    },
  ];

  const headline =
    stats.totalHulls > 0
      ? `${stats.uniqueModels} hull model${stats.uniqueModels === 1 ? '' : 's'} registered (${stats.pledgeCount} Pledge · ${stats.auecCount} aUEC)`
      : 'No org ships registered yet';

  return { headline, stats: statsRow };
}

export async function fetchHubTelemetry(
  orgId: string,
): Promise<Record<string, ToolTelemetry | null>> {
  const [prodResult, plannerResult, hangarResult] = await Promise.allSettled([
    fetchProductionTelemetry(orgId),
    fetchPlannerTelemetry(),
    fetchHangarTelemetry(orgId),
  ]);

  return {
    production: prodResult.status === 'fulfilled' ? prodResult.value : null,
    planner: plannerResult.status === 'fulfilled' ? plannerResult.value : null,
    hangar: hangarResult.status === 'fulfilled' ? hangarResult.value : null,
    cargo: {
      headline: 'Stanton · Pyro · Nyx 3D routing & local OCR ingest ready',
      stats: [
        { label: 'Starmap Nodes', value: String(CARGO_LOCATION_COUNT), tone: 'olive' },
        { label: 'Systems', value: '3', tone: 'neutral' },
        { label: 'OCR Engine', value: 'LOCAL', tone: 'orange' },
      ],
    },
  };
}

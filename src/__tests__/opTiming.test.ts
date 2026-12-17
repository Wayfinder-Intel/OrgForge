import { describe, expect, it } from 'vitest';
import {
  getHostOverdueOps,
  isEventHost,
  isOpPastCleanupThreshold,
  isOpPastDue,
  PAST_OP_CLEANUP_MS,
} from '../planner/utils/opTiming';
import type { PlannerEvent, PlannerUser } from '../planner/types/planner';

function makeEvent(overrides: Partial<PlannerEvent> = {}): PlannerEvent {
  return {
    id: 'evt-1',
    slug: 'evt-1',
    title: 'Test Op',
    opType: 'PVP',
    location: 'Stanton',
    description: '',
    startTimeUtc: '2026-12-17T00:00:00.000Z',
    durationMinutes: 120,
    hostUserId: 'discord-123',
    hostUsername: 'HostPilot',
    discordNotify: true,
    targets: [],
    attendees: [],
    ships: [],
    squads: [],
    createdAt: '2026-12-16T00:00:00.000Z',
    updatedAt: '2026-12-16T00:00:00.000Z',
    ...overrides,
  };
}

const HOST_USER: PlannerUser = {
  id: 'user-host',
  discordId: 'discord-123',
  username: 'HostPilot',
  isAdmin: false,
};

const OTHER_USER: PlannerUser = {
  id: 'user-other',
  discordId: 'discord-999',
  username: 'OtherPilot',
  isAdmin: true,
};

describe('opTiming helpers', () => {
  const startMs = new Date('2026-12-17T00:00:00.000Z').getTime();

  it('detects past-due ops accurately', () => {
    const evt = makeEvent({ startTimeUtc: new Date(startMs).toISOString() });
    expect(isOpPastDue(evt, startMs - 1000)).toBe(false);
    expect(isOpPastDue(evt, startMs)).toBe(false);
    expect(isOpPastDue(evt, startMs + 1000)).toBe(true);
  });

  it('triggers cleanup threshold at exactly 8 hours past scheduled start', () => {
    const evt = makeEvent({ startTimeUtc: new Date(startMs).toISOString() });
    expect(isOpPastCleanupThreshold(evt, startMs + PAST_OP_CLEANUP_MS - 1)).toBe(false);
    expect(isOpPastCleanupThreshold(evt, startMs + PAST_OP_CLEANUP_MS)).toBe(true);
    expect(isOpPastCleanupThreshold(evt, startMs + PAST_OP_CLEANUP_MS + 3600_000)).toBe(true);
  });

  it('matches host by either user id or discordId', () => {
    expect(isEventHost(makeEvent({ hostUserId: 'user-host' }), HOST_USER)).toBe(true);
    expect(isEventHost(makeEvent({ hostUserId: 'discord-123' }), HOST_USER)).toBe(true);
    expect(isEventHost(makeEvent({ hostUserId: 'discord-123' }), OTHER_USER)).toBe(false);
  });

  it('returns only non-dismissed 8h+ overdue ops hosted by the current user', () => {
    const now = startMs + PAST_OP_CLEANUP_MS + 60_000;
    const overdueHost = makeEvent({ id: 'overdue-host', hostUserId: 'discord-123' });
    const overdueDismissed = makeEvent({ id: 'overdue-dismissed', hostUserId: 'discord-123' });
    const overdueOtherHost = makeEvent({ id: 'overdue-other', hostUserId: 'discord-999' });
    const recentHost = makeEvent({
      id: 'recent-host',
      hostUserId: 'discord-123',
      startTimeUtc: new Date(now - 2 * 60 * 60 * 1000).toISOString(),
    });

    const result = getHostOverdueOps(
      [overdueHost, overdueDismissed, overdueOtherHost, recentHost],
      HOST_USER,
      new Set(['overdue-dismissed']),
      now,
    );

    expect(result.map((e) => e.id)).toEqual(['overdue-host']);
  });
});

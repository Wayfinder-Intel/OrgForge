import type { PlannerEvent, PlannerUser } from '../types/planner';

export const PAST_OP_CLEANUP_HOURS = 8;
export const PAST_OP_CLEANUP_MS = PAST_OP_CLEANUP_HOURS * 60 * 60 * 1000;

export function isOpPastDue(
  event: Pick<PlannerEvent, 'startTimeUtc'>,
  nowMs: number = Date.now(),
): boolean {
  const startMs = new Date(event.startTimeUtc).getTime();
  if (!Number.isFinite(startMs)) return false;
  return nowMs > startMs;
}

export function isOpPastCleanupThreshold(
  event: Pick<PlannerEvent, 'startTimeUtc'>,
  nowMs: number = Date.now(),
): boolean {
  const startMs = new Date(event.startTimeUtc).getTime();
  if (!Number.isFinite(startMs)) return false;
  return nowMs - startMs >= PAST_OP_CLEANUP_MS;
}

export function isEventHost(
  event: Pick<PlannerEvent, 'hostUserId'>,
  user: Pick<PlannerUser, 'id' | 'discordId'>,
): boolean {
  if (!event.hostUserId) return false;
  if (event.hostUserId === user.id) return true;
  if (user.discordId && event.hostUserId === user.discordId) return true;
  return false;
}

export function getHostOverdueOps(
  events: PlannerEvent[],
  user: Pick<PlannerUser, 'id' | 'discordId'>,
  dismissedIds: ReadonlySet<string>,
  nowMs: number = Date.now(),
): PlannerEvent[] {
  return events
    .filter(
      (evt) =>
        !dismissedIds.has(evt.id) &&
        isEventHost(evt, user) &&
        isOpPastCleanupThreshold(evt, nowMs),
    )
    .sort(
      (a, b) => new Date(a.startTimeUtc).getTime() - new Date(b.startTimeUtc).getTime(),
    );
}

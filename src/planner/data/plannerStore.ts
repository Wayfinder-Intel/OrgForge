import type {
  AttendanceStatus,
  EventShip,
  EventShipSlot,
  EventSquad,
  OpType,
  PlannerEvent,
  PlannerState,
  PlannerUser,
  ShipTemplate,
  TargetRequirement,
  TeamType,
} from '../types/planner';
import { createInitialSeedState, SEED_SHIP_TEMPLATES } from './seedData';

const STORAGE_KEY = 'orgforge_planner_sim_v4';

export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function slugify(text: string): string {
  const base = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return `${base || 'op'}-${Math.random().toString(36).slice(2, 6)}`;
}

export function loadPlannerState(): PlannerState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialSeedState();
    const parsed = JSON.parse(raw) as PlannerState | null;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray(parsed.shipTemplates) ||
      !Array.isArray(parsed.events)
    ) {
      return createInitialSeedState();
    }
    // Backfill verified flag on older templates and auto-ingest any newly added
    // wireframe templates from SEED_SHIP_TEMPLATES as Pending Verification without
    // overwriting ships the admin has already edited or verified.
    const normalizedShips = parsed.shipTemplates.map((t) => {
      // Migrate renamed Cutlass Black wireframe if previously cached
      if (t.wireframeUrl === '/wireframes/cutlass-black-and-red.png') {
        return {
          ...t,
          name: t.name === 'Drake Cutlass Black / Red' ? 'Cutlass Black' : t.name,
          wireframeUrl: '/wireframes/cutlass-black.png',
          sourceFile: 'Cutlass Black.png',
          verified: typeof t.verified === 'boolean' ? t.verified : true,
        };
      }
      return {
        ...t,
        verified: typeof t.verified === 'boolean' ? t.verified : true,
      };
    });
    const existingIds = new Set(normalizedShips.map((t) => t.id));
    const newlyAdded = SEED_SHIP_TEMPLATES.filter((s) => !existingIds.has(s.id));
    parsed.shipTemplates = [...normalizedShips, ...newlyAdded];

    parsed.events = parsed.events.map((e) => ({
      ...e,
      discordNotify: typeof e.discordNotify === 'boolean' ? e.discordNotify : true,
      squads: Array.isArray(e.squads)
        ? e.squads.map((sq) => ({ ...sq, teamType: sq.teamType ?? 'Assault' }))
        : [],
    }));
    parsed.architectUserIds = Array.isArray(parsed.architectUserIds)
      ? parsed.architectUserIds
      : [];
    parsed.notifications = Array.isArray(parsed.notifications) ? parsed.notifications : [];
    parsed.webhookLogs = Array.isArray(parsed.webhookLogs) ? parsed.webhookLogs : [];
    return parsed;
  } catch {
    return createInitialSeedState();
  }
}

export function savePlannerState(state: PlannerState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('[plannerStore] Failed to save planner state to localStorage:', err);
  }
}

export function resetPlannerState(): PlannerState {
  const fresh = createInitialSeedState();
  savePlannerState(fresh);
  return fresh;
}

/** Returns userIds currently assigned to at least one ship slot or standalone squad */
export function getAssignedUserIds(event: PlannerEvent): Set<string> {
  const set = new Set<string>();
  for (const ship of event.ships) {
    for (const slot of ship.slots) {
      for (const a of slot.assignees) {
        set.add(a.userId);
      }
    }
  }
  for (const squad of event.squads) {
    for (const a of squad.assignees) {
      set.add(a.userId);
    }
  }
  return set;
}

/** Finds the ship (if any) where the given user is currently seated in the Pilot pin */
export function findPilotedShip(event: PlannerEvent, userId: string): EventShip | null {
  for (const ship of event.ships) {
    const pilotSlot = ship.slots.find((s) => s.isPilot);
    if (pilotSlot?.assignees.some((a) => a.userId === userId)) {
      return ship;
    }
  }
  return null;
}

/** Removes a user from any ship slot or standalone squad they currently occupy */
function removeUserFromAllAssignments(
  event: PlannerEvent,
  userId: string,
): { ships: EventShip[]; squads: EventSquad[] } {
  const ships = event.ships.map((ship) => ({
    ...ship,
    slots: ship.slots.map((slot) => ({
      ...slot,
      assignees: slot.assignees.filter((a) => a.userId !== userId),
    })),
  }));
  const squads = event.squads.map((sq) => ({
    ...sq,
    assignees: sq.assignees.filter((a) => a.userId !== userId),
  }));
  return { ships, squads };
}

/**
 * Ensures the user has an active RSVP. If they are already 'tentative',
 * preserves 'tentative' so tentative players can still indicate desired seats!
 */
function ensureAttending(event: PlannerEvent, user: PlannerUser, now: string) {
  const existing = event.attendees.find((a) => a.userId === user.id);
  if (existing) {
    if (existing.status === 'tentative' || existing.status === 'attending') {
      return event.attendees;
    }
    return event.attendees.map((a) =>
      a.userId === user.id ? { ...a, status: 'attending' as const } : a,
    );
  }
  return [
    ...event.attendees,
    {
      userId: user.id,
      discordId: user.discordId,
      username: user.username,
      orgName: user.orgName,
      status: 'attending' as const,
      joinedAt: now,
    },
  ];
}

export function setAttendance(
  state: PlannerState,
  eventId: string,
  user: PlannerUser,
  status: AttendanceStatus,
): PlannerState {
  const now = new Date().toISOString();
  return {
    ...state,
    events: state.events.map((evt) => {
      if (evt.id !== eventId) return evt;
      const existing = evt.attendees.find((a) => a.userId === user.id);
      const attendees = existing
        ? evt.attendees.map((a) => (a.userId === user.id ? { ...a, status } : a))
        : [
            ...evt.attendees,
            {
              userId: user.id,
              discordId: user.discordId,
              username: user.username,
              orgName: user.orgName,
              status,
              joinedAt: now,
            },
          ];
      if (status === 'declined') {
        const cleared = removeUserFromAllAssignments(evt, user.id);
        return { ...evt, attendees, ships: cleared.ships, squads: cleared.squads, updatedAt: now };
      }
      return { ...evt, attendees, updatedAt: now };
    }),
  };
}

export interface EventFormInput {
  title: string;
  opType: OpType;
  location: string;
  description: string;
  startTimeUtc: string;
  durationMinutes: number;
  discordNotify: boolean;
  targets: TargetRequirement[];
}

export function createEvent(
  state: PlannerState,
  host: PlannerUser,
  input: EventFormInput,
): { state: PlannerState; created: PlannerEvent } {
  const now = new Date().toISOString();
  const id = uid('evt');

  // Auto-seed a standalone squad bucket for any custom/FPS target so players can join immediately
  const initialSquads: EventSquad[] = input.targets
    .filter((t) => t.slotMatch === 'custom_team' || !t.roleTag)
    .map((t) => ({
      id: uid('sq'),
      name: t.label.trim(),
      teamType: 'Assault' as TeamType,
      description: 'Standalone squad staging bucket — transport can be assigned on the day.',
      min: t.min,
      max: t.max,
      assignees: [],
      createdByUserId: host.id,
    }));

  const created: PlannerEvent = {
    id,
    slug: slugify(input.title),
    title: input.title.trim(),
    opType: input.opType,
    location: input.location.trim() || 'Stanton System',
    description: input.description.trim(),
    startTimeUtc: input.startTimeUtc,
    durationMinutes: input.durationMinutes,
    hostUserId: host.id,
    hostUsername: host.username,
    discordNotify: input.discordNotify,
    discordMessageId: input.discordNotify ? uid('msg') : undefined,
    targets: input.targets,
    attendees: [
      {
        userId: host.id,
        discordId: host.discordId,
        username: host.username,
        orgName: host.orgName,
        status: 'attending',
        joinedAt: now,
      },
    ],
    ships: [],
    squads: initialSquads,
    createdAt: now,
    updatedAt: now,
  };

  const webhookLogs = created.discordNotify
    ? [
        {
          id: uid('wh'),
          eventId: created.id,
          action: 'created' as const,
          summary: `Posted "${created.title}" invite embed via Org Discord webhook.`,
          timestamp: now,
        },
        ...state.webhookLogs,
      ]
    : state.webhookLogs;

  return {
    created,
    state: {
      ...state,
      events: [created, ...state.events],
      webhookLogs,
    },
  };
}

export function updateEventDetails(
  state: PlannerState,
  eventId: string,
  input: EventFormInput,
): PlannerState {
  const now = new Date().toISOString();
  return {
    ...state,
    events: state.events.map((evt) =>
      evt.id !== eventId
        ? evt
        : {
            ...evt,
            title: input.title.trim(),
            opType: input.opType,
            location: input.location.trim() || 'Stanton System',
            description: input.description.trim(),
            startTimeUtc: input.startTimeUtc,
            durationMinutes: input.durationMinutes,
            discordNotify: input.discordNotify,
            targets: input.targets,
            updatedAt: now,
          },
    ),
    webhookLogs: input.discordNotify
      ? [
          {
            id: uid('wh'),
            eventId,
            action: 'updated',
            summary: `Updated Discord embed: "${input.title.trim()}" briefing & targets edited.`,
            timestamp: now,
          },
          ...state.webhookLogs,
        ]
      : state.webhookLogs,
  };
}

export function deleteEvent(
  state: PlannerState,
  eventId: string,
  actorUsername: string,
  notifyAll = true,
): PlannerState {
  const target = state.events.find((e) => e.id === eventId);
  if (!target) return state;
  const now = new Date().toISOString();

  const notifiedAttendees = notifyAll
    ? target.attendees.filter((a) => a.status === 'attending' || a.status === 'tentative')
    : [];

  const newNotifications = notifiedAttendees.map((a) => ({
    id: uid('notif'),
    userId: a.userId,
    eventId: target.id,
    eventTitle: target.title,
    kind: 'event_cancelled' as const,
    message: `Operation "${target.title}" was cancelled & deleted by ${actorUsername}.`,
    createdAt: now,
    read: false,
  }));

  const newLogs =
    notifyAll && target.discordNotify
      ? [
          {
            id: uid('wh'),
            eventId: target.id,
            action: 'alert' as const,
            summary: `Discord Ping: "${target.title}" cancelled by ${actorUsername} (${notifiedAttendees.length} crew notified).`,
            timestamp: now,
          },
          ...state.webhookLogs,
        ]
      : state.webhookLogs;

  return {
    ...state,
    events: state.events.filter((e) => e.id !== eventId),
    notifications: [...newNotifications, ...state.notifications],
    webhookLogs: newLogs,
  };
}

export function addShipToEvent(
  state: PlannerState,
  eventId: string,
  template: ShipTemplate,
  user: PlannerUser,
  callsign?: string,
  /** If true and user was piloting another ship, removes that old ship first */
  removeOldPilotedShip = false,
  options?: { carrierCapacity?: number; attachedToShipId?: string },
): PlannerState {
  const now = new Date().toISOString();
  let working = state;

  if (removeOldPilotedShip) {
    const evt = working.events.find((e) => e.id === eventId);
    const oldShip = evt ? findPilotedShip(evt, user.id) : null;
    if (oldShip) {
      working = removeShipFromEvent(working, eventId, oldShip.id, user.username);
    }
  }

  const pilotPin = template.pins.find((p) => p.isPilot) ?? template.pins[0];

  return {
    ...working,
    events: working.events.map((evt) => {
      if (evt.id !== eventId) return evt;

      const attendees = ensureAttending(evt, user, now);
      const cleared = removeUserFromAllAssignments(evt, user.id);

      const slots: EventShipSlot[] = template.pins.map((pin) => {
        const isPilot = pin.id === pilotPin?.id;
        return {
          id: uid('slot'),
          kind: 'pin',
          pinId: pin.id,
          label: pin.label,
          isPilot,
          isClosed: false,
          min: 1,
          max: 1,
          assignees: isPilot
            ? [{ userId: user.id, discordId: user.discordId, username: user.username }]
            : [],
        };
      });

      const cap =
        options?.carrierCapacity !== undefined
          ? Math.max(0, options.carrierCapacity)
          : template.defaultCarrierCapacity ?? 0;

      const newShip: EventShip = {
        id: uid('eship'),
        shipTemplateId: template.id,
        ownerUserId: user.id,
        ownerUsername: user.username,
        callsign: callsign?.trim() || undefined,
        carrierCapacity: cap > 0 ? cap : undefined,
        attachedToShipId: options?.attachedToShipId || undefined,
        addedAt: now,
        slots,
      };

      return {
        ...evt,
        attendees,
        ships: [...cleared.ships, newShip],
        squads: cleared.squads,
        updatedAt: now,
      };
    }),
    webhookLogs: [
      {
        id: uid('wh'),
        eventId,
        action: 'updated',
        summary: `Updated Discord embed: ${user.username} added ${template.name}.`,
        timestamp: now,
      },
      ...working.webhookLogs,
    ],
  };
}

export function claimOrLeaveSlot(
  state: PlannerState,
  eventId: string,
  eventShipId: string,
  slotId: string,
  user: PlannerUser,
  removeOldPilotedShip = false,
): PlannerState {
  const now = new Date().toISOString();
  let working = state;

  const preEvt = working.events.find((e) => e.id === eventId);
  const preShip = preEvt?.ships.find((s) => s.id === eventShipId);
  const preSlot = preShip?.slots.find((sl) => sl.id === slotId);
  if (!preEvt || !preShip || !preSlot || preSlot.isClosed) return state;

  const alreadyInSlot = preSlot.assignees.some((a) => a.userId === user.id);

  if (removeOldPilotedShip && !alreadyInSlot) {
    const oldShip = findPilotedShip(preEvt, user.id);
    if (oldShip && oldShip.id !== eventShipId) {
      working = removeShipFromEvent(working, eventId, oldShip.id, user.username);
    }
  }

  return {
    ...working,
    events: working.events.map((evt) => {
      if (evt.id !== eventId) return evt;
      const targetShip = evt.ships.find((s) => s.id === eventShipId);
      const targetSlot = targetShip?.slots.find((sl) => sl.id === slotId);
      if (!targetShip || !targetSlot || targetSlot.isClosed) return evt;

      const attendees = ensureAttending(evt, user, now);

      if (alreadyInSlot) {
        return {
          ...evt,
          attendees,
          ships: evt.ships.map((ship) =>
            ship.id !== eventShipId
              ? ship
              : {
                  ...ship,
                  slots: ship.slots.map((slot) =>
                    slot.id !== slotId
                      ? slot
                      : {
                          ...slot,
                          assignees: slot.assignees.filter((a) => a.userId !== user.id),
                        },
                  ),
                },
          ),
          updatedAt: now,
        };
      }

      if (targetSlot.assignees.length >= targetSlot.max) return evt;

      const cleared = removeUserFromAllAssignments(evt, user.id);
      const ships = cleared.ships.map((ship) =>
        ship.id !== eventShipId
          ? ship
          : {
              ...ship,
              slots: ship.slots.map((slot) =>
                slot.id !== slotId
                  ? slot
                  : {
                      ...slot,
                      assignees: [
                        ...slot.assignees,
                        {
                          userId: user.id,
                          discordId: user.discordId,
                          username: user.username,
                        },
                      ],
                    },
              ),
            },
      );

      return { ...evt, attendees, ships, squads: cleared.squads, updatedAt: now };
    }),
  };
}

export function setShipCarrierAttachment(
  state: PlannerState,
  eventId: string,
  eventShipId: string,
  carrierShipId?: string,
): PlannerState {
  const now = new Date().toISOString();
  return {
    ...state,
    events: state.events.map((evt) => {
      if (evt.id !== eventId) return evt;
      // Prevent self-attachment
      const validCarrierId =
        carrierShipId && carrierShipId !== eventShipId ? carrierShipId : undefined;
      return {
        ...evt,
        ships: evt.ships.map((s) =>
          s.id !== eventShipId ? s : { ...s, attachedToShipId: validCarrierId },
        ),
        updatedAt: now,
      };
    }),
  };
}

export function addSquadToEvent(
  state: PlannerState,
  eventId: string,
  user: PlannerUser,
  name: string,
  min: number,
  max: number | null,
  description?: string,
  teamType: TeamType = 'Assault',
): PlannerState {
  const cleanName = name.trim();
  if (!cleanName) return state;
  const now = new Date().toISOString();

  return {
    ...state,
    events: state.events.map((evt) =>
      evt.id !== eventId
        ? evt
        : {
            ...evt,
            squads: [
              ...evt.squads,
              {
                id: uid('sq'),
                name: cleanName,
                teamType,
                description: description?.trim() || undefined,
                min: Math.max(0, min),
                max: max === null ? null : Math.max(1, max),
                assignees: [],
                createdByUserId: user.id,
              },
            ],
            updatedAt: now,
          },
    ),
  };
}

export function removeSquadFromEvent(
  state: PlannerState,
  eventId: string,
  squadId: string,
): PlannerState {
  const now = new Date().toISOString();
  return {
    ...state,
    events: state.events.map((evt) =>
      evt.id !== eventId
        ? evt
        : {
            ...evt,
            squads: evt.squads.filter((sq) => sq.id !== squadId),
            updatedAt: now,
          },
    ),
  };
}

export function joinOrLeaveSquad(
  state: PlannerState,
  eventId: string,
  squadId: string,
  user: PlannerUser,
  removeOldPilotedShip = false,
): PlannerState {
  const now = new Date().toISOString();
  let working = state;

  const preEvt = working.events.find((e) => e.id === eventId);
  const preSquad = preEvt?.squads.find((sq) => sq.id === squadId);
  if (!preEvt || !preSquad) return state;

  const alreadyInSquad = preSquad.assignees.some((a) => a.userId === user.id);

  if (removeOldPilotedShip && !alreadyInSquad) {
    const oldShip = findPilotedShip(preEvt, user.id);
    if (oldShip) {
      working = removeShipFromEvent(working, eventId, oldShip.id, user.username);
    }
  }

  return {
    ...working,
    events: working.events.map((evt) => {
      if (evt.id !== eventId) return evt;
      const targetSquad = evt.squads.find((sq) => sq.id === squadId);
      if (!targetSquad) return evt;

      const attendees = ensureAttending(evt, user, now);

      if (alreadyInSquad) {
        return {
          ...evt,
          attendees,
          squads: evt.squads.map((sq) =>
            sq.id !== squadId
              ? sq
              : { ...sq, assignees: sq.assignees.filter((a) => a.userId !== user.id) },
          ),
          updatedAt: now,
        };
      }

      if (targetSquad.max !== null && targetSquad.assignees.length >= targetSquad.max) {
        return evt;
      }

      const cleared = removeUserFromAllAssignments(evt, user.id);
      const squads = cleared.squads.map((sq) =>
        sq.id !== squadId
          ? sq
          : {
              ...sq,
              assignees: [
                ...sq.assignees,
                { userId: user.id, discordId: user.discordId, username: user.username },
              ],
            },
      );

      return { ...evt, attendees, ships: cleared.ships, squads, updatedAt: now };
    }),
  };
}

export function toggleSlotClosed(
  state: PlannerState,
  eventId: string,
  eventShipId: string,
  slotId: string,
): PlannerState {
  const now = new Date().toISOString();
  return {
    ...state,
    events: state.events.map((evt) => {
      if (evt.id !== eventId) return evt;
      return {
        ...evt,
        ships: evt.ships.map((ship) =>
          ship.id !== eventShipId
            ? ship
            : {
                ...ship,
                slots: ship.slots.map((slot) => {
                  if (slot.id !== slotId) return slot;
                  const nextClosed = !slot.isClosed;
                  return {
                    ...slot,
                    isClosed: nextClosed,
                    assignees: nextClosed ? [] : slot.assignees,
                  };
                }),
              },
        ),
        updatedAt: now,
      };
    }),
  };
}

export function setAllShipSlotsClosed(
  state: PlannerState,
  eventId: string,
  eventShipId: string,
  closeAll: boolean,
): PlannerState {
  const now = new Date().toISOString();
  return {
    ...state,
    events: state.events.map((evt) => {
      if (evt.id !== eventId) return evt;
      return {
        ...evt,
        ships: evt.ships.map((ship) =>
          ship.id !== eventShipId
            ? ship
            : {
                ...ship,
                slots: ship.slots.map((slot) => ({
                  ...slot,
                  isClosed: closeAll,
                  assignees: closeAll ? [] : slot.assignees,
                })),
              },
        ),
        updatedAt: now,
      };
    }),
  };
}

export function addCustomTeamSlot(
  state: PlannerState,
  eventId: string,
  eventShipId: string,
  label: string,
  min: number,
  max: number,
  teamType: TeamType = 'Hangar',
  description?: string,
): PlannerState {
  const now = new Date().toISOString();
  const cleanLabel = label.trim();
  if (!cleanLabel) return state;

  return {
    ...state,
    events: state.events.map((evt) => {
      if (evt.id !== eventId) return evt;
      return {
        ...evt,
        ships: evt.ships.map((ship) =>
          ship.id !== eventShipId
            ? ship
            : {
                ...ship,
                slots: [
                  ...ship.slots,
                  {
                    id: uid('team'),
                    kind: 'custom_team',
                    label: cleanLabel,
                    teamType,
                    description: description?.trim() || undefined,
                    isClosed: false,
                    min: Math.max(0, min),
                    max: Math.max(1, max),
                    assignees: [],
                  },
                ],
              },
        ),
        updatedAt: now,
      };
    }),
  };
}

export function removeCustomTeamSlot(
  state: PlannerState,
  eventId: string,
  eventShipId: string,
  slotId: string,
): PlannerState {
  const now = new Date().toISOString();
  return {
    ...state,
    events: state.events.map((evt) => {
      if (evt.id !== eventId) return evt;
      return {
        ...evt,
        ships: evt.ships.map((ship) =>
          ship.id !== eventShipId
            ? ship
            : {
                ...ship,
                slots: ship.slots.filter((s) => s.id !== slotId),
              },
        ),
        updatedAt: now,
      };
    }),
  };
}

export function removeShipFromEvent(
  state: PlannerState,
  eventId: string,
  eventShipId: string,
  actorUsername: string,
): PlannerState {
  const now = new Date().toISOString();
  const targetEvent = state.events.find((e) => e.id === eventId);
  const targetShip = targetEvent?.ships.find((s) => s.id === eventShipId);
  if (!targetEvent || !targetShip) return state;

  const tpl = state.shipTemplates.find((t) => t.id === targetShip.shipTemplateId);
  const shipLabel = targetShip.callsign
    ? `${tpl?.name ?? 'Ship'} "${targetShip.callsign}"`
    : tpl?.name ?? 'Ship';

  const displacedUsers = new Map<string, string>();
  for (const slot of targetShip.slots) {
    for (const a of slot.assignees) {
      displacedUsers.set(a.userId, a.username);
    }
  }

  const newNotifications = Array.from(displacedUsers.entries()).map(([userId]) => ({
    id: uid('notif'),
    userId,
    eventId: targetEvent.id,
    eventTitle: targetEvent.title,
    kind: 'ship_removed' as const,
    message: `${shipLabel} was removed by ${actorUsername}. You have been moved back to Attending (Unassigned) — pick a new role or ship.`,
    createdAt: now,
    read: false,
  }));

  const displacedNames = Array.from(displacedUsers.values()).join(', ');
  const newLog = {
    id: uid('wh'),
    eventId: targetEvent.id,
    action: 'alert' as const,
    summary: displacedNames
      ? `Discord Alert: ${shipLabel} removed. Returned to Unassigned: ${displacedNames}.`
      : `Discord Embed Updated: ${shipLabel} removed.`,
    timestamp: now,
  };

  return {
    ...state,
    events: state.events.map((evt) =>
      evt.id !== eventId
        ? evt
        : {
            ...evt,
            ships: evt.ships
              .filter((s) => s.id !== eventShipId)
              .map((s) =>
                s.attachedToShipId === eventShipId
                  ? { ...s, attachedToShipId: undefined }
                  : s,
              ),
            updatedAt: now,
          },
    ),
    notifications: [...newNotifications, ...state.notifications],
    webhookLogs: [newLog, ...state.webhookLogs],
  };
}

export function upsertShipTemplate(state: PlannerState, template: ShipTemplate): PlannerState {
  const exists = state.shipTemplates.some((t) => t.id === template.id);
  const updated: ShipTemplate = {
    ...template,
    updatedAt: new Date().toISOString(),
  };
  return {
    ...state,
    shipTemplates: exists
      ? state.shipTemplates.map((t) => (t.id === template.id ? updated : t))
      : [updated, ...state.shipTemplates],
  };
}

export function deleteShipTemplate(state: PlannerState, templateId: string): PlannerState {
  return {
    ...state,
    shipTemplates: state.shipTemplates.filter((t) => t.id !== templateId),
  };
}

export function grantArchitectRole(
  state: PlannerState,
  targetUser: PlannerUser,
  actorUsername: string,
): PlannerState {
  if (targetUser.isAdmin || state.architectUserIds.includes(targetUser.id)) {
    return state;
  }
  const now = new Date().toISOString();
  return {
    ...state,
    architectUserIds: [...state.architectUserIds, targetUser.id],
    notifications: [
      {
        id: uid('notif'),
        userId: targetUser.id,
        eventId: 'system-role',
        eventTitle: 'OrgForge // Role Promotion',
        kind: 'role_granted',
        message: `You have been promoted to Architect by ${actorUsername}. You can now edit ship blueprints, place station pins, and verify ships in the Ship & Pin Editor.`,
        createdAt: now,
        read: false,
      },
      ...state.notifications,
    ],
  };
}

export function revokeArchitectRole(
  state: PlannerState,
  targetUser: PlannerUser,
  actorUsername: string,
): PlannerState {
  if (!state.architectUserIds.includes(targetUser.id)) {
    return state;
  }
  const now = new Date().toISOString();
  return {
    ...state,
    architectUserIds: state.architectUserIds.filter((id) => id !== targetUser.id),
    notifications: [
      {
        id: uid('notif'),
        userId: targetUser.id,
        eventId: 'system-role',
        eventTitle: 'OrgForge // Role Updated',
        kind: 'role_revoked',
        message: `Your Architect access was removed by ${actorUsername}.`,
        createdAt: now,
        read: false,
      },
      ...state.notifications,
    ],
  };
}

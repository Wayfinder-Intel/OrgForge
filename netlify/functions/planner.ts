import type {
  EventAttendee,
  EventShip,
  EventSquad,
  OpType,
  PlannerEvent,
  PlannerUser,
  ShipTemplate,
  TargetRequirement,
} from '../../src/planner/types/planner';
import {
  getRequestOrigin,
  isAdminDiscordId,
  jsonResponse,
  readSessionFromRequest,
} from './_lib/session';
import {
  ARCHITECTS_CONFIG_SHIP_ID,
  PLANNER_SHIPS_COLLECTION,
  mergeShipCatalog,
} from './_lib/ships';
import {
  COLLECTIONS,
  findOrCreateDiscordUser,
  formatDiscordUserMention,
  getWixServerClient,
  mapOrgUser,
  parseJsonArray,
  pushUserNotifications,
  queryAll,
  sendOrgDiscordWebhook,
  type WixDocument,
} from './_lib/wixServer';

const PLANNER_EVENTS_COLLECTION = COLLECTIONS.plannerEvents;

const MAX_EVENT_TITLE = 140;
const MAX_EVENT_LOCATION = 140;
const MAX_EVENT_DESCRIPTION = 2000;
const MAX_EVENT_TARGETS = 30;
const MAX_EVENT_ATTENDEES = 200;
const MAX_EVENT_SHIPS = 100;
const MAX_EVENT_SQUADS = 50;
const MAX_SHIP_NAME = 100;
const MAX_SHIP_MANUFACTURER = 80;
const MAX_SHIP_PINS = 64;
const MAX_SHIP_ROLE_TAGS = 12;
const MAX_WIREFRAME_URL = 2048;

function isValidWireframeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.length > MAX_WIREFRAME_URL) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//') && !trimmed.includes('\\');
  }
  return /^https:\/\//i.test(trimmed);
}

function validateEventBounds(evt: Partial<PlannerEvent>, checkMetadata: boolean): string | null {
  if (checkMetadata) {
    const title = String(evt.title ?? '').trim();
    if (!title || title.length > MAX_EVENT_TITLE) {
      return `Event title must be between 1 and ${MAX_EVENT_TITLE} characters.`;
    }
    if (String(evt.location ?? '').length > MAX_EVENT_LOCATION) {
      return `Event location must be at most ${MAX_EVENT_LOCATION} characters.`;
    }
    if (String(evt.description ?? '').length > MAX_EVENT_DESCRIPTION) {
      return `Event description must be at most ${MAX_EVENT_DESCRIPTION} characters.`;
    }
    const dur = Number(evt.durationMinutes ?? 120);
    if (!Number.isFinite(dur) || dur < 15 || dur > 1440) {
      return 'Event duration must be between 15 and 1440 minutes.';
    }
    if (Array.isArray(evt.targets) && evt.targets.length > MAX_EVENT_TARGETS) {
      return `Event targets cannot exceed ${MAX_EVENT_TARGETS} items.`;
    }
  }
  if (Array.isArray(evt.attendees) && evt.attendees.length > MAX_EVENT_ATTENDEES) {
    return `Event attendees cannot exceed ${MAX_EVENT_ATTENDEES} entries.`;
  }
  if (Array.isArray(evt.ships) && evt.ships.length > MAX_EVENT_SHIPS) {
    return `Event ships cannot exceed ${MAX_EVENT_SHIPS} entries.`;
  }
  if (Array.isArray(evt.squads) && evt.squads.length > MAX_EVENT_SQUADS) {
    return `Event squads cannot exceed ${MAX_EVENT_SQUADS} entries.`;
  }
  return null;
}

function mapWixEventDoc(doc: Record<string, unknown>): PlannerEvent {
  return {
    id: String(doc._id ?? ''),
    slug: String(doc.slug ?? doc._id ?? ''),
    title: String(doc.title ?? 'Untitled Operation'),
    opType: String(doc.opType ?? 'Mixed Ops') as OpType,
    location: String(doc.location ?? 'Stanton System'),
    description: String(doc.description ?? ''),
    startTimeUtc: String(doc.startTimeUtc ?? new Date().toISOString()),
    durationMinutes: Number(doc.durationMinutes ?? 120) || 120,
    hostUserId: String(doc.hostUserId ?? ''),
    hostUsername: String(doc.hostUsername ?? 'Host'),
    discordNotify: doc.discordNotify === undefined ? true : Boolean(doc.discordNotify),
    discordMessageId: doc.discordMessageId ? String(doc.discordMessageId) : undefined,
    targets: parseJsonArray<TargetRequirement>(doc.targets, []),
    attendees: parseJsonArray<EventAttendee>(doc.attendees, []),
    ships: parseJsonArray<EventShip>(doc.ships, []),
    squads: parseJsonArray<EventSquad>(doc.squads, []),
    createdAt: String(doc.createdAt ?? doc._createdDate ?? new Date().toISOString()),
    updatedAt: String(doc.updatedAt ?? doc._updatedDate ?? new Date().toISOString()),
  };
}

function computeDisplacedCrewNotifications(
  previousShips: EventShip[],
  nextShips: EventShip[],
  eventTitle: string,
  actorDiscordId: string,
  actorUsername: string,
): { discordId: string; message: string }[] {
  const nextShipIds = new Set(nextShips.map((s) => s.id));
  const nextSeatAssignments = new Set<string>();

  for (const ship of nextShips) {
    const slots = Array.isArray(ship.slots) ? ship.slots : [];
    for (const slot of slots) {
      const assignees = Array.isArray(slot.assignees) ? slot.assignees : [];
      for (const assignee of assignees) {
        const dId = String(assignee?.discordId ?? '').trim();
        if (dId) {
          nextSeatAssignments.add(`${ship.id}:${slot.id}:${dId}`);
        }
      }
    }
  }

  const notifications: { discordId: string; message: string }[] = [];
  const dedupe = new Set<string>();

  for (const ship of previousShips) {
    const shipLabel = ship.callsign?.trim() || ship.shipTemplateId || 'a ship';
    const slots = Array.isArray(ship.slots) ? ship.slots : [];
    for (const slot of slots) {
      const assignees = Array.isArray(slot.assignees) ? slot.assignees : [];
      for (const assignee of assignees) {
        const dId = String(assignee?.discordId ?? '').trim();
        if (!dId || dId === actorDiscordId) continue;
        const key = `${ship.id}:${slot.id}:${dId}`;
        if (nextSeatAssignments.has(key) || dedupe.has(key)) continue;
        dedupe.add(key);

        const slotLabel = slot.label?.trim() || 'crew seat';
        const message = !nextShipIds.has(ship.id)
          ? `Your seat (${slotLabel}) on ${shipLabel} in "${eventTitle}" was removed because the ship was withdrawn by ${actorUsername}.`
          : `Your seat (${slotLabel}) on ${shipLabel} in "${eventTitle}" was unassigned by ${actorUsername}.`;
        notifications.push({ discordId: dId, message });
      }
    }
  }

  return notifications;
}

async function isOrgAdminForEvent(
  wixClient: ReturnType<typeof getWixServerClient>,
  orgId: string,
  discordId: string,
  userOrgIds: string[],
): Promise<boolean> {
  if (!orgId || !discordId || !userOrgIds.includes(orgId)) return false;
  try {
    const orgDoc = (await wixClient.items.get(COLLECTIONS.orgs, orgId)) as WixDocument | null;
    if (!orgDoc) return false;
    if (String(orgDoc.ownerDiscordId ?? '') === discordId) return true;
    const adminIds = parseJsonArray<string>(orgDoc.adminDiscordIds, []);
    return adminIds.includes(discordId);
  } catch {
    return false;
  }
}

export default async function handler(req: Request): Promise<Response> {
  try {
    const wixClient = getWixServerClient();
    const session = readSessionFromRequest(req);

    if (!session) {
      return jsonResponse({ error: 'Sign in with Discord first.' }, 401);
    }

    const isAdmin = isAdminDiscordId(session.discordId);
    const { user } = await findOrCreateDiscordUser(
      wixClient,
      session.discordId,
      session.username,
      session.avatarUrl,
    );

    if (user.banned) {
      return jsonResponse(
        { error: 'Your account has been suspended by an administrator.' },
        403,
      );
    }

    const activeOrgId = user.activeOrgId || user.orgIds[0] || '';

    if (req.method === 'GET') {
      const url = new URL(req.url);
      const inviteSlug = (url.searchParams.get('event') || '').trim();

      const [shipDocs, eventDocs, userDocs] = await Promise.all([
        queryAll(wixClient, PLANNER_SHIPS_COLLECTION),
        queryAll(wixClient, PLANNER_EVENTS_COLLECTION),
        queryAll(wixClient, COLLECTIONS.users),
      ]);

      const { shipTemplates, architectUserIds } = mergeShipCatalog(shipDocs);

      // Show events belonging to any of the user's orgs, hosted by them, joined by them, OR matching an invite link slug
      const allEvents = eventDocs.map((doc) => ({
        orgId: String(doc.orgId ?? ''),
        event: mapWixEventDoc(doc),
      }));

      const visibleEvents = allEvents
        .filter(({ orgId, event }) => {
          if (isAdmin) return true;
          if (inviteSlug && event.slug === inviteSlug) return true;
          if (orgId && user.orgIds.includes(orgId)) return true;
          if (event.hostUserId === user.discordId) return true;
          if (event.attendees.some((a) => a.discordId === user.discordId)) return true;
          return false;
        })
        .map(({ event }) => event)
        .sort((a, b) => Date.parse(a.startTimeUtc) - Date.parse(b.startTimeUtc));

      const callerOrgSet = new Set(user.orgIds);
      const visibleParticipantIds = new Set<string>();
      for (const evt of visibleEvents) {
        if (evt.hostUserId) visibleParticipantIds.add(evt.hostUserId);
        for (const attendee of evt.attendees) {
          if (attendee.discordId) visibleParticipantIds.add(attendee.discordId);
        }
      }

      const allUsers: PlannerUser[] = userDocs
        .map(mapOrgUser)
        .filter((u) => {
          if (u.banned || !u.discordId) return false;
          if (isAdmin || u.discordId === user.discordId) return true;
          if (u.orgIds.some((oid) => callerOrgSet.has(oid))) return true;
          return visibleParticipantIds.has(u.discordId);
        })
        .map((u) => ({
          id: u.discordId,
          discordId: u.discordId,
          username: u.username,
          isAdmin: isAdmin || u.discordId === user.discordId ? isAdminDiscordId(u.discordId) : false,
        }));

      const currentUser: PlannerUser = {
        id: user.discordId,
        discordId: user.discordId,
        username: user.username,
        isAdmin,
      };

      return jsonResponse({
        currentUser,
        allUsers,
        shipTemplates,
        events: visibleEvents,
        architectUserIds,
      });
    }

    if (req.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    const body = (await req.json()) as Record<string, unknown>;
    const action = String(body.action ?? '');
    const now = new Date().toISOString();
    const origin = getRequestOrigin(req);

    // Ship & Architect admin/architect actions
    if (
      action === 'saveShip' ||
      action === 'deleteShip' ||
      action === 'grantArchitect' ||
      action === 'revokeArchitect'
    ) {
      const shipDocs = await queryAll(wixClient, PLANNER_SHIPS_COLLECTION);
      const { architectUserIds } = mergeShipCatalog(shipDocs);
      const isArchitect = isAdmin || architectUserIds.includes(user.discordId);

      if (action === 'grantArchitect' || action === 'revokeArchitect') {
        if (!isAdmin) return jsonResponse({ error: 'Admin access required.' }, 403);
        const targetId = String(body.targetUserId ?? '').trim();
        if (!targetId) return jsonResponse({ error: 'Missing targetUserId.' }, 400);

        const nextArchitects =
          action === 'grantArchitect'
            ? Array.from(new Set([...architectUserIds, targetId]))
            : architectUserIds.filter((id) => id !== targetId);

        const existingCfg = shipDocs.find(
          (d) => String(d.shipId ?? '') === ARCHITECTS_CONFIG_SHIP_ID,
        );
        const payload = {
          shipId: ARCHITECTS_CONFIG_SHIP_ID,
          name: 'Architects Config',
          architectUserIds: JSON.stringify(nextArchitects),
          updatedAt: now,
        };
        if (existingCfg) {
          await wixClient.items.update(PLANNER_SHIPS_COLLECTION, {
            ...existingCfg,
            _id: existingCfg._id,
            ...payload,
          });
        } else {
          await wixClient.items.insert(PLANNER_SHIPS_COLLECTION, payload);
        }

        await pushUserNotifications(
          wixClient,
          { discordIds: [targetId] },
          {
            kind: 'op_update',
            message:
              action === 'grantArchitect'
                ? `You have been promoted to Fleet Architect by ${user.username}. You can now edit and verify ship blueprints in Ops Planner.`
                : `Your Fleet Architect access was removed by ${user.username}.`,
            orgId: activeOrgId || undefined,
          },
        );

        return jsonResponse({ ok: true, architectUserIds: nextArchitects });
      }

      if (!isArchitect) {
        return jsonResponse({ error: 'Admin or Architect role required.' }, 403);
      }

      if (action === 'saveShip') {
        const tpl = body.template as ShipTemplate | undefined;
        if (!tpl?.id || !tpl.name) {
          return jsonResponse({ error: 'Invalid ship template.' }, 400);
        }
        const shipId = String(tpl.id).trim();
        const shipName = String(tpl.name).trim();
        const manufacturer = String(tpl.manufacturer || 'Unknown').trim();
        const wireframeUrl = String(tpl.wireframeUrl ?? '').trim();

        if (!shipId || shipId === ARCHITECTS_CONFIG_SHIP_ID || shipId.length > 80) {
          return jsonResponse({ error: 'Invalid ship template ID.' }, 400);
        }
        if (!shipName || shipName.length > MAX_SHIP_NAME) {
          return jsonResponse({ error: `Ship name must be 1..${MAX_SHIP_NAME} characters.` }, 400);
        }
        if (manufacturer.length > MAX_SHIP_MANUFACTURER) {
          return jsonResponse(
            { error: `Manufacturer must be at most ${MAX_SHIP_MANUFACTURER} characters.` },
            400,
          );
        }
        if (!isValidWireframeUrl(wireframeUrl)) {
          return jsonResponse(
            { error: 'Ship wireframeUrl must be a relative path (/) or an https:// URL.' },
            400,
          );
        }
        const pins = Array.isArray(tpl.pins) ? tpl.pins : [];
        if (pins.length > MAX_SHIP_PINS) {
          return jsonResponse({ error: `Ship pins cannot exceed ${MAX_SHIP_PINS}.` }, 400);
        }
        const roleTags = Array.isArray(tpl.roleTags) ? tpl.roleTags : ['Fighter'];
        if (roleTags.length > MAX_SHIP_ROLE_TAGS) {
          return jsonResponse({ error: `Ship roleTags cannot exceed ${MAX_SHIP_ROLE_TAGS}.` }, 400);
        }

        const existing = shipDocs.find((d) => String(d.shipId ?? '') === shipId);
        const record = {
          shipId,
          name: shipName,
          manufacturer,
          roleTags: JSON.stringify(roleTags),
          wireframeUrl,
          pins: JSON.stringify(pins),
          verified: Boolean(tpl.verified),
          defaultCarrierCapacity: Math.max(0, Math.min(50, Number(tpl.defaultCarrierCapacity ?? 0) || 0)),
          sourceFile: String(tpl.sourceFile ?? '').slice(0, 120),
          deleted: false,
          updatedAt: now,
        };
        if (existing) {
          await wixClient.items.update(PLANNER_SHIPS_COLLECTION, {
            ...existing,
            _id: existing._id,
            ...record,
          });
        } else {
          await wixClient.items.insert(PLANNER_SHIPS_COLLECTION, record);
        }
        return jsonResponse({ ok: true });
      }

      if (action === 'deleteShip') {
        const shipId = String(body.shipId ?? '').trim();
        if (!shipId || shipId === ARCHITECTS_CONFIG_SHIP_ID) {
          return jsonResponse({ error: 'Missing or invalid shipId.' }, 400);
        }
        const existing = shipDocs.find((d) => String(d.shipId ?? '') === shipId);
        if (existing) {
          await wixClient.items.update(PLANNER_SHIPS_COLLECTION, {
            ...existing,
            _id: existing._id,
            deleted: true,
            updatedAt: now,
          });
        } else {
          await wixClient.items.insert(PLANNER_SHIPS_COLLECTION, {
            shipId,
            name: shipId,
            deleted: true,
            updatedAt: now,
          });
        }
        return jsonResponse({ ok: true });
      }
    }

    // Event CRUD & Live Roster updates
    if (action === 'createEvent') {
      const evt = body.event as PlannerEvent | undefined;
      if (!evt?.title) return jsonResponse({ error: 'Missing event title.' }, 400);

      const validationError = validateEventBounds(evt, true);
      if (validationError) {
        return jsonResponse({ error: validationError }, 400);
      }

      const inserted = await wixClient.items.insert(PLANNER_EVENTS_COLLECTION, {
        slug: String(evt.slug ?? '').trim().slice(0, 120),
        title: evt.title.trim(),
        opType: evt.opType,
        location: String(evt.location ?? '').trim(),
        description: String(evt.description ?? '').trim(),
        startTimeUtc: evt.startTimeUtc,
        durationMinutes: Math.round(Number(evt.durationMinutes ?? 120)),
        hostUserId: user.discordId,
        hostUsername: user.username,
        orgId: activeOrgId,
        discordNotify: Boolean(evt.discordNotify),
        reminder15Sent: false,
        targets: JSON.stringify(Array.isArray(evt.targets) ? evt.targets : []),
        attendees: JSON.stringify(Array.isArray(evt.attendees) ? evt.attendees : []),
        ships: JSON.stringify(Array.isArray(evt.ships) ? evt.ships : []),
        squads: JSON.stringify(Array.isArray(evt.squads) ? evt.squads : []),
        createdAt: now,
        updatedAt: now,
      });

      const created = mapWixEventDoc(inserted as Record<string, unknown>);
      if (created.discordNotify && activeOrgId) {
        const unixTs = Math.floor(Date.parse(created.startTimeUtc) / 1000);
        const inviteUrl = `${origin}/planner?event=${encodeURIComponent(created.slug)}`;
        const hostMention = formatDiscordUserMention(user.discordId, user.username);
        await sendOrgDiscordWebhook(
          wixClient,
          activeOrgId,
          {
            title: `NEW OP // [${created.opType.toUpperCase()}] ${created.title}`,
            description: created.description || 'Sign up on the Ops Planner fleet field.',
            color: 0x9da938,
            fields: [
              { name: 'Host', value: hostMention, inline: true },
              {
                name: 'Start Time',
                value: Number.isFinite(unixTs)
                  ? `<t:${unixTs}:F> (<t:${unixTs}:R>)`
                  : created.startTimeUtc,
                inline: true,
              },
              { name: 'Staging', value: created.location || 'TBD', inline: true },
              { name: 'Join & Pick a Seat', value: inviteUrl, inline: false },
            ],
          },
          {
            content: `New operation posted by ${hostMention}`,
            mentionDiscordIds: [user.discordId],
          },
        );
      }

      return jsonResponse({ ok: true, event: created });
    }

    if (action === 'saveEvent') {
      const evt = body.event as PlannerEvent | undefined;
      if (!evt?.id) return jsonResponse({ error: 'Missing event id.' }, 400);

      const existing = (await wixClient.items.get(
        PLANNER_EVENTS_COLLECTION,
        evt.id,
      )) as WixDocument | null;
      if (!existing) return jsonResponse({ error: 'Event not found.' }, 404);

      const existingEvent = mapWixEventDoc(existing);
      const existingOrgId = String(existing.orgId ?? '').trim();

      const canAccessEvent =
        isAdmin ||
        existingEvent.hostUserId === user.discordId ||
        (Boolean(existingOrgId) && user.orgIds.includes(existingOrgId)) ||
        existingEvent.attendees.some((a) => a.discordId === user.discordId);

      if (!canAccessEvent) {
        return jsonResponse({ error: 'You do not have permission to update this operation.' }, 403);
      }

      const isOrgAdmin =
        !isAdmin && existingEvent.hostUserId !== user.discordId
          ? await isOrgAdminForEvent(wixClient, existingOrgId, user.discordId, user.orgIds)
          : false;
      const canEditMetadata =
        isAdmin || existingEvent.hostUserId === user.discordId || isOrgAdmin;

      const validationError = validateEventBounds(evt, canEditMetadata);
      if (validationError) {
        return jsonResponse({ error: validationError }, 400);
      }

      const nextAttendees = Array.isArray(evt.attendees) ? evt.attendees : existingEvent.attendees;
      const nextShips = Array.isArray(evt.ships) ? evt.ships : existingEvent.ships;
      const nextSquads = Array.isArray(evt.squads) ? evt.squads : existingEvent.squads;

      const startTimeChanged =
        canEditMetadata &&
        String(existing.startTimeUtc ?? '') !== String(evt.startTimeUtc ?? '');

      const metadataFields = canEditMetadata
        ? {
            title: evt.title.trim(),
            opType: evt.opType,
            location: String(evt.location ?? '').trim(),
            description: String(evt.description ?? '').trim(),
            startTimeUtc: evt.startTimeUtc,
            durationMinutes: Math.round(Number(evt.durationMinutes ?? existingEvent.durationMinutes)),
            discordNotify: Boolean(evt.discordNotify),
            reminder15Sent: startTimeChanged ? false : Boolean(existing.reminder15Sent),
            targets: JSON.stringify(Array.isArray(evt.targets) ? evt.targets : []),
          }
        : {
            title: existing.title,
            opType: existing.opType,
            location: existing.location,
            description: existing.description,
            startTimeUtc: existing.startTimeUtc,
            durationMinutes: existing.durationMinutes,
            discordNotify: existing.discordNotify,
            reminder15Sent: Boolean(existing.reminder15Sent),
            targets: existing.targets,
          };

      await wixClient.items.update(PLANNER_EVENTS_COLLECTION, {
        ...existing,
        _id: existing._id,
        ...metadataFields,
        attendees: JSON.stringify(nextAttendees),
        ships: JSON.stringify(nextShips),
        squads: JSON.stringify(nextSquads),
        updatedAt: now,
      });

      // Compute displaced-crew notifications SERVER-SIDE by diffing existing ships vs updated ships
      const eventTitle = canEditMetadata ? evt.title.trim() : existingEvent.title;
      const displaced = computeDisplacedCrewNotifications(
        existingEvent.ships,
        nextShips,
        eventTitle,
        user.discordId,
        user.username,
      );
      for (const d of displaced) {
        await pushUserNotifications(
          wixClient,
          { discordIds: [d.discordId] },
          {
            kind: 'planner_displaced',
            message: d.message,
            orgId: existingOrgId || activeOrgId || undefined,
          },
          user.discordId,
        );
      }

      // Note: Ship plan / roster edits intentionally do NOT spam Discord webhooks.
      return jsonResponse({ ok: true });
    }

    if (action === 'deleteEvent') {
      const eventId = String(body.eventId ?? '').trim();
      const notifyAll = Boolean(body.notifyAll);
      if (!eventId) return jsonResponse({ error: 'Missing eventId.' }, 400);

      const existing = (await wixClient.items.get(
        PLANNER_EVENTS_COLLECTION,
        eventId,
      )) as WixDocument | null;
      if (!existing) return jsonResponse({ error: 'Event not found.' }, 404);

      if (!isAdmin && String(existing.hostUserId ?? '') !== user.discordId) {
        return jsonResponse({ error: 'Only the host or an admin can delete this op.' }, 403);
      }

      const evt = mapWixEventDoc(existing);
      await wixClient.items.remove(PLANNER_EVENTS_COLLECTION, eventId);

      const eventOrgId = String(existing.orgId ?? activeOrgId);
      const activeAttendees = evt.attendees.filter(
        (a) => a.status === 'attending' || a.status === 'tentative',
      );
      if (notifyAll && activeAttendees.length > 0) {
        await pushUserNotifications(
          wixClient,
          { discordIds: activeAttendees.map((a) => a.discordId).filter(Boolean) },
          {
            kind: 'op_update',
            message: `Operation "${evt.title}" was cancelled by ${user.username}.`,
            orgId: eventOrgId || undefined,
          },
        );
      }
      if (notifyAll && evt.discordNotify && eventOrgId) {
        const mentionIds = activeAttendees.map((a) => a.discordId);
        await sendOrgDiscordWebhook(
          wixClient,
          eventOrgId,
          {
            title: `OP CANCELLED // ${evt.title}`,
            description: `Operation **${evt.title}** was cancelled by **${user.username}**.`,
            color: 0x963830,
          },
          { mentionDiscordIds: mentionIds },
        );
      }

      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: `Unknown planner action: ${action}` }, 400);
  } catch (err) {
    console.error('[planner] Error:', err);
    return jsonResponse({ error: 'Internal planner error.' }, 500);
  }
}

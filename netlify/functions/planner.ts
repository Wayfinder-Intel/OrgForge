import type {
  EventAttendee,
  EventShip,
  EventSquad,
  OpType,
  PlannerEvent,
  PlannerUser,
  ShipPin,
  ShipRoleTag,
  ShipTemplate,
  TargetRequirement,
} from '../../src/planner/types/planner';
import { SEED_SHIP_TEMPLATES } from '../../src/planner/data/seedData';
import { isAdminDiscordId, jsonResponse, readSessionFromRequest } from './_lib/session';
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
} from './_lib/wixServer';

const PLANNER_COLLECTIONS = {
  ships: process.env.WIX_COLLECTION_PLANNER_SHIPS || 'PlannerShips',
  events: process.env.WIX_COLLECTION_PLANNER_EVENTS || 'PlannerEvents',
} as const;

const ARCHITECTS_CONFIG_SHIP_ID = '__config_architects__';

function mapWixShipDoc(doc: Record<string, unknown>): (ShipTemplate & { _deleted?: boolean }) | null {
  const shipId = String(doc.shipId ?? '').trim();
  if (!shipId || shipId === ARCHITECTS_CONFIG_SHIP_ID) return null;
  return {
    id: shipId,
    name: String(doc.name ?? 'Unknown Ship'),
    manufacturer: String(doc.manufacturer ?? 'Unknown'),
    roleTags: parseJsonArray<ShipRoleTag>(doc.roleTags, ['Fighter']),
    wireframeUrl: String(doc.wireframeUrl ?? ''),
    pins: parseJsonArray<ShipPin>(doc.pins, []),
    verified: Boolean(doc.verified),
    defaultCarrierCapacity:
      doc.defaultCarrierCapacity !== undefined && doc.defaultCarrierCapacity !== null
        ? Number(doc.defaultCarrierCapacity) || undefined
        : undefined,
    sourceFile: doc.sourceFile ? String(doc.sourceFile) : undefined,
    updatedAt: String(doc.updatedAt ?? doc._updatedDate ?? new Date().toISOString()),
    _deleted: Boolean(doc.deleted),
  };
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

function mergeShipCatalog(shipDocs: (Record<string, unknown> & { _id: string })[]): {
  shipTemplates: ShipTemplate[];
  architectUserIds: string[];
} {
  let architectUserIds: string[] = [];
  const overrides = new Map<string, ShipTemplate & { _deleted?: boolean }>();

  for (const doc of shipDocs) {
    if (String(doc.shipId ?? '') === ARCHITECTS_CONFIG_SHIP_ID) {
      architectUserIds = parseJsonArray<string>(doc.architectUserIds, []);
      continue;
    }
    const mapped = mapWixShipDoc(doc);
    if (mapped) overrides.set(mapped.id, mapped);
  }

  const merged: ShipTemplate[] = [];
  const seen = new Set<string>();

  for (const seed of SEED_SHIP_TEMPLATES) {
    seen.add(seed.id);
    const ov = overrides.get(seed.id);
    if (ov?._deleted) continue;
    if (ov) {
      const { _deleted: _, ...clean } = ov;
      merged.push(clean);
    } else {
      merged.push(seed);
    }
  }

  for (const [id, ov] of overrides.entries()) {
    if (seen.has(id) || ov._deleted) continue;
    const { _deleted: _, ...clean } = ov;
    merged.push(clean);
  }

  return { shipTemplates: merged, architectUserIds };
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
        queryAll(wixClient, PLANNER_COLLECTIONS.ships),
        queryAll(wixClient, PLANNER_COLLECTIONS.events),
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

      const allUsers: PlannerUser[] = userDocs
        .map(mapOrgUser)
        .filter((u) => !u.banned && u.discordId)
        .map((u) => ({
          id: u.discordId,
          discordId: u.discordId,
          username: u.username,
          isAdmin: isAdminDiscordId(u.discordId),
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
    const origin = new URL(req.url).origin;

    // Ship & Architect admin/architect actions
    if (
      action === 'saveShip' ||
      action === 'deleteShip' ||
      action === 'grantArchitect' ||
      action === 'revokeArchitect'
    ) {
      const shipDocs = await queryAll(wixClient, PLANNER_COLLECTIONS.ships);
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
          await wixClient.items.update(PLANNER_COLLECTIONS.ships, {
            ...existingCfg,
            ...payload,
          });
        } else {
          await wixClient.items.insert(PLANNER_COLLECTIONS.ships, payload);
        }

        await pushUserNotifications(
          wixClient,
          { discordIds: [targetId] },
          {
            kind: 'member_joined',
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
        const existing = shipDocs.find((d) => String(d.shipId ?? '') === tpl.id);
        const record = {
          shipId: tpl.id,
          name: tpl.name.trim(),
          manufacturer: (tpl.manufacturer || 'Unknown').trim(),
          roleTags: JSON.stringify(tpl.roleTags ?? ['Fighter']),
          wireframeUrl: tpl.wireframeUrl,
          pins: JSON.stringify(tpl.pins ?? []),
          verified: Boolean(tpl.verified),
          defaultCarrierCapacity: tpl.defaultCarrierCapacity ?? 0,
          sourceFile: tpl.sourceFile ?? '',
          deleted: false,
          updatedAt: now,
        };
        if (existing) {
          await wixClient.items.update(PLANNER_COLLECTIONS.ships, { ...existing, ...record });
        } else {
          await wixClient.items.insert(PLANNER_COLLECTIONS.ships, record);
        }
        return jsonResponse({ ok: true });
      }

      if (action === 'deleteShip') {
        const shipId = String(body.shipId ?? '').trim();
        if (!shipId) return jsonResponse({ error: 'Missing shipId.' }, 400);
        const existing = shipDocs.find((d) => String(d.shipId ?? '') === shipId);
        if (existing) {
          await wixClient.items.update(PLANNER_COLLECTIONS.ships, {
            ...existing,
            deleted: true,
            updatedAt: now,
          });
        } else {
          await wixClient.items.insert(PLANNER_COLLECTIONS.ships, {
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

      const inserted = await wixClient.items.insert(PLANNER_COLLECTIONS.events, {
        slug: evt.slug,
        title: evt.title,
        opType: evt.opType,
        location: evt.location,
        description: evt.description,
        startTimeUtc: evt.startTimeUtc,
        durationMinutes: evt.durationMinutes,
        hostUserId: user.discordId,
        hostUsername: user.username,
        orgId: activeOrgId,
        discordNotify: Boolean(evt.discordNotify),
        reminder15Sent: false,
        targets: JSON.stringify(evt.targets ?? []),
        attendees: JSON.stringify(evt.attendees ?? []),
        ships: JSON.stringify(evt.ships ?? []),
        squads: JSON.stringify(evt.squads ?? []),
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
        PLANNER_COLLECTIONS.events,
        evt.id,
      )) as (Record<string, unknown> & { _id: string }) | null;
      if (!existing) return jsonResponse({ error: 'Event not found.' }, 404);

      const startTimeChanged = String(existing.startTimeUtc ?? '') !== String(evt.startTimeUtc ?? '');
      await wixClient.items.update(PLANNER_COLLECTIONS.events, {
        ...existing,
        title: evt.title,
        opType: evt.opType,
        location: evt.location,
        description: evt.description,
        startTimeUtc: evt.startTimeUtc,
        durationMinutes: evt.durationMinutes,
        discordNotify: Boolean(evt.discordNotify),
        reminder15Sent: startTimeChanged ? false : Boolean(existing.reminder15Sent),
        targets: JSON.stringify(evt.targets ?? []),
        attendees: JSON.stringify(evt.attendees ?? []),
        ships: JSON.stringify(evt.ships ?? []),
        squads: JSON.stringify(evt.squads ?? []),
        updatedAt: now,
      });

      const displacedCrew = Array.isArray(body.displacedCrew)
        ? (body.displacedCrew as { discordId: string; message: string }[])
        : [];
      for (const d of displacedCrew) {
        if (!d.discordId) continue;
        await pushUserNotifications(
          wixClient,
          { discordIds: [d.discordId] },
          {
            kind: 'order_claimed',
            message: d.message,
            orgId: String(existing.orgId ?? activeOrgId) || undefined,
          },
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
        PLANNER_COLLECTIONS.events,
        eventId,
      )) as (Record<string, unknown> & { _id: string }) | null;
      if (!existing) return jsonResponse({ error: 'Event not found.' }, 404);

      if (!isAdmin && String(existing.hostUserId ?? '') !== user.discordId) {
        return jsonResponse({ error: 'Only the host or an admin can delete this op.' }, 403);
      }

      const evt = mapWixEventDoc(existing);
      await wixClient.items.remove(PLANNER_COLLECTIONS.events, eventId);

      const eventOrgId = String(existing.orgId ?? activeOrgId);
      const activeAttendees = evt.attendees.filter(
        (a) => a.status === 'attending' || a.status === 'tentative',
      );
      if (notifyAll && activeAttendees.length > 0) {
        await pushUserNotifications(
          wixClient,
          { discordIds: activeAttendees.map((a) => a.discordId).filter(Boolean) },
          {
            kind: 'order_claimed',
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
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Internal planner error' },
      500,
    );
  }
}

import type { EventAttendee, EventShip } from '../../src/planner/types/planner';
import {
  COLLECTIONS,
  formatDiscordUserMention,
  getWixServerClient,
  parseJsonArray,
  queryAll,
  sendOrgDiscordWebhook,
  type WixDocument,
} from './_lib/wixServer';

const PLANNER_EVENTS_COLLECTION = COLLECTIONS.plannerEvents;

/**
 * Netlify Scheduled Function — runs every 5 minutes in production.
 * Checks PlannerEvents for any op starting within ~15 minutes (0..17m window)
 * with discordNotify enabled and reminder15Sent not yet set, then pings
 * the org's Discord webhook tagging the host and all signed-up crew.
 */
export const config = {
  schedule: '*/5 * * * *',
};

async function queryPendingReminderEvents(
  wixClient: ReturnType<typeof getWixServerClient>,
): Promise<WixDocument[]> {
  const query = wixClient.items.query(PLANNER_EVENTS_COLLECTION);
  if (typeof (query as { ne?: unknown }).ne === 'function') {
    let page = await query.ne('reminder15Sent', true).limit(1000).find();
    const all = [...(page.items as WixDocument[])];
    let safety = 0;
    while (page.hasNext() && safety < 20) {
      page = await page.next();
      all.push(...(page.items as WixDocument[]));
      safety += 1;
    }
    if (page.hasNext()) {
      console.warn(
        `[planner-reminders] queryPendingReminderEvents hit pagination cap (20 pages); results may be truncated (loaded ${all.length} items).`,
      );
    }
    return all;
  }
  return queryAll(wixClient, PLANNER_EVENTS_COLLECTION);
}

export default async function handler(): Promise<Response> {
  try {
    const wixClient = getWixServerClient();
    const eventDocs = await queryPendingReminderEvents(wixClient);

    const nowMs = Date.now();
    const minWindowMs = -2 * 60_000; // 2-minute grace window if cron ticked slightly late
    const maxWindowMs = 17 * 60_000; // catches T-15m cleanly on a 5-minute schedule
    const siteBaseUrl = (
      process.env.URL ||
      process.env.DEPLOY_PRIME_URL ||
      'https://zingy-baklava-9d0342.netlify.app'
    ).replace(/\/+$/, '');

    let sentCount = 0;

    for (const doc of eventDocs) {
      const discordNotify = doc.discordNotify === undefined ? true : Boolean(doc.discordNotify);
      const alreadySent = Boolean(doc.reminder15Sent);
      const orgId = String(doc.orgId ?? '').trim();
      const startIso = String(doc.startTimeUtc ?? '');
      const startMs = Date.parse(startIso);

      if (!discordNotify || alreadySent || !orgId || !Number.isFinite(startMs)) {
        continue;
      }

      const msUntilStart = startMs - nowMs;
      if (msUntilStart < minWindowMs || msUntilStart > maxWindowMs) {
        continue;
      }

      // Mark sent first to guarantee idempotency across overlapping runs
      await wixClient.items.update(PLANNER_EVENTS_COLLECTION, {
        ...doc,
        _id: doc._id,
        reminder15Sent: true,
        reminder15SentAt: new Date(nowMs).toISOString(),
      });

      const title = String(doc.title ?? 'Scheduled Operation');
      const opType = String(doc.opType ?? 'OPS').toUpperCase();
      const location = String(doc.location ?? 'TBD');
      const slug = String(doc.slug ?? doc._id ?? '');
      const hostId = String(doc.hostUserId ?? '');
      const hostName = String(doc.hostUsername ?? 'Host');

      const attendees = parseJsonArray<EventAttendee>(doc.attendees, []);
      const ships = parseJsonArray<EventShip>(doc.ships, []);

      const activeCrew = attendees.filter(
        (a) => a.status === 'attending' || a.status === 'tentative',
      );
      const mentionIds = Array.from(
        new Set([hostId, ...activeCrew.map((a) => a.discordId)].filter(Boolean)),
      );
      const mentionLine = mentionIds
        .map((id) => formatDiscordUserMention(id, ''))
        .filter(Boolean)
        .join(' ');

      const unixTs = Math.floor(startMs / 1000);
      const inviteUrl = `${siteBaseUrl}/planner?event=${encodeURIComponent(slug)}`;

      await sendOrgDiscordWebhook(
        wixClient,
        orgId,
        {
          title: `T-15 MIN // [${opType}] ${title}`,
          description: `Operation launches <t:${unixTs}:R> — rally up and check your stations!`,
          color: 0xc86428,
          fields: [
            { name: 'Host', value: formatDiscordUserMention(hostId, hostName), inline: true },
            { name: 'Staging', value: location, inline: true },
            {
              name: 'Fleet Ready',
              value: `${ships.length} ship${ships.length === 1 ? '' : 's'} · ${activeCrew.length} crew`,
              inline: true,
            },
            { name: 'Fleet Field & Roster', value: inviteUrl, inline: false },
          ],
        },
        {
          content: mentionLine
            ? `**15-minute warning** for **${title}** — ${mentionLine}`
            : `**15-minute warning** for **${title}**!`,
          mentionDiscordIds: mentionIds,
        },
      );

      sentCount += 1;
    }

    return new Response(JSON.stringify({ ok: true, remindersSent: sentCount }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('[planner-reminders] Error:', err);
    return new Response(JSON.stringify({ error: 'Reminder check failed.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}

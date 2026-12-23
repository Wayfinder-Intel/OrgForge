import { ApiKeyStrategy, OAuthStrategy, createClient } from '@wix/sdk';
import { items } from '@wix/data';
import type {
  BlueprintItem,
  CraftingOrder,
  MinerProfile,
  NotificationKind,
  OrderStatus,
  OrgSummary,
  OrgUser,
  RecipeSlot,
  UserNotification,
  WishlistEntry,
} from '../../../src/types/ops';
import { getFallbackBlueprintCopy } from '../../../src/utils/blueprintCopy';

export const COLLECTIONS = {
  orgs: process.env.WIX_COLLECTION_ORGS || 'Orgs',
  users: process.env.WIX_COLLECTION_USERS || 'OrgUsers',
  catalog: process.env.WIX_COLLECTION_CATALOG || 'BlueprintsCatalog',
  miners: process.env.WIX_COLLECTION_MINERS || 'Miners',
  orders: process.env.WIX_COLLECTION_ORDERS || 'CraftingOrders',
  wishlist: process.env.WIX_COLLECTION_WISHLIST || 'BlueprintWishlist',
  plannerShips: process.env.WIX_COLLECTION_PLANNER_SHIPS || 'PlannerShips',
  plannerEvents: process.env.WIX_COLLECTION_PLANNER_EVENTS || 'PlannerEvents',
} as const;

export type WixInsertRecord = Record<string, unknown>;
export type WixDocument = Record<string, unknown> & { _id: string };
type WixClient = ReturnType<typeof getWixServerClient>;
type WixInsertArg = Parameters<WixClient['items']['insert']>[1];
type WixBulkArg = Parameters<WixClient['items']['bulkInsert']>[1];

export function toWixInsertRecord<T extends WixInsertRecord>(record: T): WixInsertArg {
  return record as unknown as WixInsertArg;
}

export function toWixBulkRecords<T extends WixInsertRecord>(records: T[]): WixBulkArg {
  return records as unknown as WixBulkArg;
}

export function getWixServerClient() {
  const apiKey = (process.env.WIX_API_KEY || '').trim();
  const siteId = (process.env.WIX_SITE_ID || '').trim();
  if (apiKey && siteId) {
    return createClient({
      modules: { items },
      auth: ApiKeyStrategy({ apiKey, siteId }),
    });
  }

  // Fallback during transition if collections still allow visitor OAuth
  const clientId = (process.env.WIX_CLIENT_ID || process.env.VITE_WIX_CLIENT_ID || '').trim();
  if (clientId) {
    return createClient({
      modules: { items },
      auth: OAuthStrategy({ clientId }),
    });
  }

  throw new Error('Configure WIX_API_KEY + WIX_SITE_ID (or WIX_CLIENT_ID) in Netlify environment variables.');
}

const QUERY_PAGE_CAP = 20;

export async function queryAll(
  client: ReturnType<typeof getWixServerClient>,
  collectionId: string,
): Promise<WixDocument[]> {
  let page = await client.items.query(collectionId).limit(1000).find();
  const all = [...(page.items as WixDocument[])];
  let safety = 0;
  while (page.hasNext() && safety < QUERY_PAGE_CAP) {
    page = await page.next();
    all.push(...(page.items as WixDocument[]));
    safety += 1;
  }
  if (page.hasNext()) {
    console.warn(
      `[wixServer] queryAll hit pagination cap (${QUERY_PAGE_CAP} pages) on collection "${collectionId}"; results may be truncated (loaded ${all.length} items).`,
    );
  }
  return all;
}

export async function queryByField(
  client: ReturnType<typeof getWixServerClient>,
  collectionId: string,
  field: string,
  value: unknown,
): Promise<WixDocument[]> {
  const query = client.items.query(collectionId);
  if (typeof (query as { eq?: unknown }).eq === 'function') {
    let page = await query.eq(field, value).limit(1000).find();
    const all = [...(page.items as WixDocument[])];
    let safety = 0;
    while (page.hasNext() && safety < QUERY_PAGE_CAP) {
      page = await page.next();
      all.push(...(page.items as WixDocument[]));
      safety += 1;
    }
    if (page.hasNext()) {
      console.warn(
        `[wixServer] queryByField(${collectionId}.${field}) hit pagination cap (${QUERY_PAGE_CAP} pages); results may be truncated (loaded ${all.length} items).`,
      );
    }
    return all;
  }
  const all = await queryAll(client, collectionId);
  return all.filter((doc) => doc[field] === value);
}

export function parseJsonArray<T>(value: unknown, fallback: T[]): T[] {
  if (Array.isArray(value)) return value as T[];
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? (parsed as T[]) : fallback;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export function mapOrgSummary(doc: Record<string, unknown>, memberCount?: number): OrgSummary {
  return {
    id: String(doc._id ?? doc.orgId ?? ''),
    name: String(doc.name ?? doc.title ?? 'Unnamed Org'),
    ownerDiscordId: String(doc.ownerDiscordId ?? ''),
    adminDiscordIds: parseJsonArray<string>(doc.adminDiscordIds, []),
    bio: doc.bio ? String(doc.bio) : undefined,
    logoUrl: doc.logoUrl ? String(doc.logoUrl) : undefined,
    memberCount,
    hasDiscordWebhook: Boolean(String(doc.discordWebhookUrl ?? '').trim()),
    createdAt: String(doc.createdAt ?? doc._createdDate ?? new Date().toISOString()),
  };
}

export function mapOrgUser(doc: Record<string, unknown>): OrgUser {
  return {
    id: String(doc._id ?? ''),
    discordId: String(doc.discordId ?? ''),
    username: String(doc.username ?? 'Pilot'),
    avatarUrl: doc.avatarUrl ? String(doc.avatarUrl) : undefined,
    orgIds: parseJsonArray<string>(doc.orgIds, []),
    activeOrgId: doc.activeOrgId ? String(doc.activeOrgId) : undefined,
    banned: Boolean(doc.banned),
    bannedAt: doc.bannedAt ? String(doc.bannedAt) : undefined,
    bannedReason: doc.bannedReason ? String(doc.bannedReason) : undefined,
    crafterScore: Number(doc.crafterScore ?? 0) || 0,
    notifications: parseJsonArray<UserNotification>(doc.notifications, []),
    createdAt: String(doc.createdAt ?? doc._createdDate ?? new Date().toISOString()),
  };
}

export function mapCatalogItem(doc: Record<string, unknown>): BlueprintItem {
  const id = String(doc.blueprintId ?? doc._id ?? '');
  const name = String(doc.name ?? doc.title ?? 'Unknown Blueprint');
  const category = String(doc.category ?? 'Component');
  const size = String(doc.size ?? 'Standard');
  const grade = String(doc.grade ?? 'Standard');
  const rawDescription = String(doc.description ?? '').trim();
  const rawRecommended = parseJsonArray<string>(doc.recommendedFor, []);
  const fallback =
    !rawDescription || rawRecommended.length === 0
      ? getFallbackBlueprintCopy(name, category, size, grade)
      : null;

  return {
    id,
    name,
    aliases: parseJsonArray<string>(doc.aliases, [name]),
    category,
    size,
    grade,
    description: rawDescription || fallback?.description || '',
    recommendedFor: rawRecommended.length > 0 ? rawRecommended : (fallback?.recommendedFor ?? []),
    sourceHint: doc.sourceHint ? String(doc.sourceHint) : undefined,
    recipe: parseJsonArray<RecipeSlot>(doc.recipe, []),
  };
}

export function dedupeCatalog(itemsList: BlueprintItem[]): BlueprintItem[] {
  const seen = new Map<string, BlueprintItem>();
  for (const item of itemsList) {
    const existing = seen.get(item.id);
    if (existing) {
      seen.set(item.id, {
        ...existing,
        aliases: Array.from(new Set([...existing.aliases, ...item.aliases])),
      });
    } else {
      seen.set(item.id, item);
    }
  }
  return Array.from(seen.values());
}

export function mapMiner(doc: Record<string, unknown>): MinerProfile {
  return {
    id: String(doc._id ?? ''),
    discordId: doc.discordId ? String(doc.discordId) : undefined,
    name: String(doc.name ?? 'Crafter'),
    blueprintIds: parseJsonArray<string>(doc.blueprintIds, []),
    updatedAt: String(doc.updatedAt ?? doc._updatedDate ?? new Date().toISOString()),
  };
}

export function mapOrder(doc: Record<string, unknown>): CraftingOrder {
  const rawStatus = String(doc.status ?? 'Queued');
  const assignedCrafter = doc.assignedCrafter ? String(doc.assignedCrafter) : undefined;
  let status: OrderStatus = 'Queued';
  if (rawStatus === 'Delivered') status = 'Delivered';
  else if (rawStatus === 'Crafted') status = 'Crafted';
  else if (
    rawStatus === 'Claimed' ||
    ((rawStatus === 'Mining' || rawStatus === 'Crafting') && assignedCrafter)
  ) {
    status = 'Claimed';
  }
  return {
    id: String(doc._id ?? ''),
    orgId: String(doc.orgId ?? ''),
    blueprintId: String(doc.blueprintId ?? ''),
    itemName: String(doc.itemName ?? 'Unknown Item'),
    quantity: Math.max(1, Number(doc.quantity ?? 1) || 1),
    requesterName: String(doc.requesterName ?? 'Pilot'),
    requesterDiscordId: doc.requesterDiscordId ? String(doc.requesterDiscordId) : undefined,
    note: String(doc.note ?? ''),
    qualityPreference:
      doc.qualityPreference === 'High-Q (800+q)' ? 'High-Q (800+q)' : 'Standard',
    pickupLocation: doc.pickupLocation ? String(doc.pickupLocation) : undefined,
    crafterNote: doc.crafterNote ? String(doc.crafterNote) : undefined,
    deliveryConfirmed: Boolean(doc.deliveryConfirmed),
    thumbsUpGiven: Boolean(doc.thumbsUpGiven),
    status,
    assignedCrafter,
    assignedCrafterDiscordId: doc.assignedCrafterDiscordId
      ? String(doc.assignedCrafterDiscordId)
      : undefined,
    createdAt: String(doc.createdAt ?? doc._createdDate ?? new Date().toISOString()),
    updatedAt: String(doc.updatedAt ?? doc._updatedDate ?? new Date().toISOString()),
  };
}

export function mapWishlist(doc: Record<string, unknown>): WishlistEntry {
  return {
    id: String(doc._id ?? ''),
    orgId: String(doc.orgId ?? ''),
    blueprintId: String(doc.blueprintId ?? ''),
    itemName: String(doc.itemName ?? 'Unknown Blueprint'),
    requesterName: String(doc.requesterName ?? 'Pilot'),
    requesterDiscordId: doc.requesterDiscordId ? String(doc.requesterDiscordId) : undefined,
    note: String(doc.note ?? ''),
    createdAt: String(doc.createdAt ?? doc._createdDate ?? new Date().toISOString()),
  };
}

export async function findOrCreateDiscordUser(
  client: ReturnType<typeof getWixServerClient>,
  discordId: string,
  username: string,
  avatarUrl?: string,
): Promise<{ doc: WixDocument; user: OrgUser; isNew: boolean }> {
  const matchedUsers = await queryByField(client, COLLECTIONS.users, 'discordId', discordId);
  const existing = matchedUsers.find((u) => String(u.discordId ?? '') === discordId);
  if (existing) {
    const needsProfileUpdate =
      String(existing.username ?? '') !== username ||
      String(existing.avatarUrl ?? '') !== (avatarUrl ?? '');
    if (needsProfileUpdate) {
      const updated = (await client.items.update(COLLECTIONS.users, {
        ...existing,
        _id: existing._id,
        username,
        usernameLower: username.toLowerCase(),
        avatarUrl: avatarUrl ?? '',
      })) as WixDocument;
      return { doc: updated, user: mapOrgUser(updated), isNew: false };
    }
    return { doc: existing, user: mapOrgUser(existing), isNew: false };
  }

  const inserted = (await client.items.insert(
    COLLECTIONS.users,
    toWixInsertRecord({
      discordId,
      username,
      usernameLower: username.toLowerCase(),
      avatarUrl: avatarUrl ?? '',
      orgIds: [],
      activeOrgId: '',
      notifications: [],
      createdAt: new Date().toISOString(),
    }),
  )) as WixDocument;
  return { doc: inserted, user: mapOrgUser(inserted), isNew: true };
}

export async function pushUserNotifications(
  client: ReturnType<typeof getWixServerClient>,
  targets: { discordIds?: string[]; usernames?: string[] },
  payload: {
    kind: NotificationKind;
    message: string;
    orgId?: string;
    orgName?: string;
  },
  excludeDiscordId?: string,
): Promise<void> {
  const discordSet = new Set(
    (targets.discordIds ?? []).map((id) => id.trim()).filter((id) => id && id !== excludeDiscordId),
  );
  const nameSet = new Set(
    (targets.usernames ?? []).map((n) => n.trim().toLowerCase()).filter(Boolean),
  );
  if (discordSet.size === 0 && nameSet.size === 0) return;

  try {
    const allUsers = await queryAll(client, COLLECTIONS.users);
    const matchingDocs = allUsers.filter((doc) => {
      const dId = String(doc.discordId ?? '').trim();
      const uname = String(doc.username ?? '').trim().toLowerCase();
      if (excludeDiscordId && dId === excludeDiscordId) return false;
      return (dId && discordSet.has(dId)) || (uname && nameSet.has(uname));
    });

    const now = new Date().toISOString();
    for (const doc of matchingDocs) {
      const existing = parseJsonArray<UserNotification>(doc.notifications, []);
      const entry: UserNotification = {
        id: `ntf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        kind: payload.kind,
        message: payload.message,
        orgId: payload.orgId,
        orgName: payload.orgName,
        createdAt: now,
        read: false,
      };
      const nextList = [entry, ...existing].slice(0, 40);
      await client.items.update(COLLECTIONS.users, {
        ...doc,
        _id: doc._id,
        notifications: nextList,
      });
    }
  } catch {
    // Non-fatal: never fail the primary action if a notification write errors
  }
}

/**
 * Checks each affected org for Queued/Claimed orders whose blueprint no longer has
 * any remaining crafter in that org. Converts those orphaned orders into Wishlist
 * entries and notifies their requesters. Never touches Crafted or Delivered orders.
 * Also unclaims any Claimed order whose assigned crafter is no longer in the org
 * (when another crafter in the org still holds the blueprint).
 */
export async function reconcileOrphanedOrgOrders(
  client: ReturnType<typeof getWixServerClient>,
  orgIds: string[],
): Promise<void> {
  const uniqueOrgIds = Array.from(new Set(orgIds.map((id) => id.trim()).filter(Boolean)));
  if (uniqueOrgIds.length === 0) return;

  const [userDocs, minerDocs, orderDocs, wishlistDocs] = await Promise.all([
    queryAll(client, COLLECTIONS.users),
    queryAll(client, COLLECTIONS.miners),
    queryAll(client, COLLECTIONS.orders),
    queryAll(client, COLLECTIONS.wishlist),
  ]);

  const allUsers = userDocs.map(mapOrgUser);
  const allMiners = minerDocs.map(mapMiner);
  const allOrders = orderDocs.map(mapOrder);
  const allWishlist = wishlistDocs.map(mapWishlist);
  const now = new Date().toISOString();

  for (const orgId of uniqueOrgIds) {
    const activeMembers = allUsers.filter((u) => !u.banned && u.orgIds.includes(orgId));
    const memberDiscordIds = new Set(activeMembers.map((u) => u.discordId).filter(Boolean));
    const memberUsernames = new Set(activeMembers.map((u) => u.username.trim().toLowerCase()));

    const orgMiners = allMiners.filter((m) =>
      m.discordId
        ? memberDiscordIds.has(m.discordId)
        : memberUsernames.has(m.name.trim().toLowerCase()),
    );

    const availableBpIds = new Set<string>();
    const holdersByBp = new Map<string, Set<string>>();
    for (const m of orgMiners) {
      for (const bpId of m.blueprintIds) {
        availableBpIds.add(bpId);
        const set = holdersByBp.get(bpId) ?? new Set<string>();
        if (m.discordId) set.add(m.discordId);
        set.add(m.name.trim().toLowerCase());
        holdersByBp.set(bpId, set);
      }
    }

    const orgActiveOrders = allOrders.filter(
      (o) => o.orgId === orgId && (o.status === 'Queued' || o.status === 'Claimed'),
    );

    for (const order of orgActiveOrders) {
      if (!availableBpIds.has(order.blueprintId)) {
        // No crafter in this org holds this BP anymore -> move order to Wishlist
        const alreadyWishlisted = allWishlist.some(
          (w) =>
            w.orgId === orgId &&
            w.blueprintId === order.blueprintId &&
            ((order.requesterDiscordId && w.requesterDiscordId === order.requesterDiscordId) ||
              (!order.requesterDiscordId &&
                w.requesterName.trim().toLowerCase() === order.requesterName.trim().toLowerCase())),
        );

        if (!alreadyWishlisted) {
          const cleanNote = order.note.replace(/\s*\(auto-ordered from wishlist\)\s*/gi, '').trim();
          const wishNote = cleanNote
            ? `${cleanNote} (moved from order — no crafter available)`
            : 'Moved from order — no crafter currently holds this BP';

          const inserted = (await client.items.insert(
            COLLECTIONS.wishlist,
            toWixInsertRecord({
              orgId,
              blueprintId: order.blueprintId,
              itemName: order.itemName,
              requesterName: order.requesterName,
              requesterDiscordId: order.requesterDiscordId ?? '',
              note: wishNote,
              createdAt: now,
            }),
          )) as Record<string, unknown>;
          allWishlist.push(mapWishlist(inserted));
        }

        await client.items.remove(COLLECTIONS.orders, order.id);

        await pushUserNotifications(
          client,
          {
            discordIds: order.requesterDiscordId ? [order.requesterDiscordId] : [],
            usernames: !order.requesterDiscordId ? [order.requesterName] : [],
          },
          {
            kind: 'order_wishlisted',
            message: `Your order for ${order.quantity}× ${order.itemName} was moved to the Wishlist because no crafter in your org currently holds this blueprint.`,
            orgId,
          },
        );
      } else if (order.status === 'Claimed' && order.assignedCrafter) {
        // Another crafter still holds this BP, but check if the assigned crafter left or removed their BP
        const holders = holdersByBp.get(order.blueprintId);
        const crafterStillEligible = Boolean(
          holders &&
            (order.assignedCrafterDiscordId
              ? holders.has(order.assignedCrafterDiscordId)
              : holders.has(order.assignedCrafter.trim().toLowerCase())),
        );
        if (!crafterStillEligible) {
          const rawDoc = orderDocs.find((d) => d._id === order.id);
          if (rawDoc) {
            await client.items.update(COLLECTIONS.orders, {
              ...rawDoc,
              _id: rawDoc._id,
              status: 'Queued',
              assignedCrafter: '',
              assignedCrafterDiscordId: '',
              updatedAt: now,
            });
          }
        }
      }
    }
  }
}

export function isValidDiscordWebhookUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true; // empty = cleared/disabled
  return /^https:\/\/(discord\.com|discordapp\.com|canary\.discord\.com|ptb\.discord\.com)\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+$/.test(
    trimmed,
  );
}

const DISCORD_SNOWFLAKE_RE = /^\d{15,22}$/;

export function isDiscordSnowflake(id: string | undefined | null): id is string {
  return typeof id === 'string' && DISCORD_SNOWFLAKE_RE.test(id.trim());
}

export function formatDiscordUserMention(
  discordId: string | undefined | null,
  fallbackName: string,
): string {
  if (isDiscordSnowflake(discordId)) {
    return `<@${discordId.trim()}>`;
  }
  return `**${fallbackName}**`;
}

export async function sendOrgDiscordWebhook(
  client: ReturnType<typeof getWixServerClient>,
  orgId: string,
  embed: {
    title: string;
    description: string;
    color: number;
    fields?: { name: string; value: string; inline?: boolean }[];
  },
  options?: {
    mentionDiscordIds?: (string | undefined | null)[];
    content?: string;
  },
): Promise<void> {
  if (!orgId) return;
  try {
    const orgDoc = (await client.items.get(COLLECTIONS.orgs, orgId)) as WixDocument | null;
    const webhookUrl = String(orgDoc?.discordWebhookUrl ?? '').trim();
    if (!webhookUrl || !isValidDiscordWebhookUrl(webhookUrl)) return;

    const validMentionIds = Array.from(
      new Set(
        (options?.mentionDiscordIds ?? [])
          .filter(isDiscordSnowflake)
          .map((id) => id.trim()),
      ),
    );
    const mentionLine = validMentionIds.map((id) => `<@${id}>`).join(' ');
    const content = options?.content
      ? mentionLine
        ? `${mentionLine} ${options.content}`
        : options.content
      : mentionLine || undefined;

    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'OrgForge',
        ...(content ? { content } : {}),
        allowed_mentions: { parse: [], users: validMentionIds },
        embeds: [
          {
            ...embed,
            footer: { text: `OrgForge · ${String(orgDoc?.name ?? 'Crafting Ops')}` },
            timestamp: new Date().toISOString(),
          },
        ],
      }),
    });
  } catch {
    // Non-fatal: never block user actions if Discord webhook fails
  }
}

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
} as const;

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

export async function queryAll(
  client: ReturnType<typeof getWixServerClient>,
  collectionId: string,
): Promise<(Record<string, unknown> & { _id: string })[]> {
  let page = await client.items.query(collectionId).limit(1000).find();
  const all = [...(page.items as (Record<string, unknown> & { _id: string })[])];
  let safety = 0;
  while (page.hasNext() && safety < 20) {
    page = await page.next();
    all.push(...(page.items as (Record<string, unknown> & { _id: string })[]));
    safety += 1;
  }
  return all;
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

export function mapOrgSummary(doc: Record<string, unknown>): OrgSummary {
  return {
    id: String(doc._id ?? doc.orgId ?? ''),
    name: String(doc.name ?? doc.title ?? 'Unnamed Org'),
    ownerDiscordId: String(doc.ownerDiscordId ?? ''),
    adminDiscordIds: parseJsonArray<string>(doc.adminDiscordIds, []),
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
  else if (rawStatus === 'Claimed' || ((rawStatus === 'Mining' || rawStatus === 'Crafting') && assignedCrafter)) {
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
): Promise<{ doc: Record<string, unknown> & { _id: string }; user: OrgUser }> {
  const allUsers = await queryAll(client, COLLECTIONS.users);
  const existing = allUsers.find((u) => String(u.discordId ?? '') === discordId);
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
      })) as Record<string, unknown> & { _id: string };
      return { doc: updated, user: mapOrgUser(updated) };
    }
    return { doc: existing, user: mapOrgUser(existing) };
  }

  const inserted = (await client.items.insert(COLLECTIONS.users, {
    discordId,
    username,
    usernameLower: username.toLowerCase(),
    avatarUrl: avatarUrl ?? '',
    orgIds: [],
    activeOrgId: '',
    notifications: [],
    createdAt: new Date().toISOString(),
  } as never)) as Record<string, unknown> & { _id: string };
  return { doc: inserted, user: mapOrgUser(inserted) };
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

import type {
  AdminOrgRow,
  AdminOverviewData,
  AdminUserRow,
  RecipeSlot,
} from '../../src/types/ops';
import { buildAdminEvents } from '../../src/utils/adminEvents';
import {
  MAX_ORG_PASSWORD_LENGTH,
  hashOrgPassword,
  isAdminDiscordId,
  jsonResponse,
  readSessionFromRequest,
} from './_lib/session';
import {
  COLLECTIONS,
  dedupeCatalog,
  getWixServerClient,
  mapCatalogItem,
  mapMiner,
  mapOrder,
  mapOrgSummary,
  mapOrgUser,
  mapWishlist,
  queryAll,
  queryByField,
  reconcileOrphanedOrgOrders,
  type WixDocument,
} from './_lib/wixServer';

interface AdminPostBody {
  action:
    | 'banUsers'
    | 'unbanUsers'
    | 'deleteUsers'
    | 'addUserToOrg'
    | 'removeUserFromOrg'
    | 'deleteOrg'
    | 'resetOrgPassword'
    | 'renameOrg'
    | 'updateBlueprintRecipe';
  userIds?: string[];
  userId?: string;
  orgId?: string;
  reason?: string;
  newPassword?: string;
  newName?: string;
  blueprintId?: string;
  recipe?: RecipeSlot[];
}

async function buildAdminOverview(
  wixClient: ReturnType<typeof getWixServerClient>,
): Promise<AdminOverviewData> {
  const [userDocs, orgDocs, orderDocs, wishlistDocs, minerDocs, catalogDocs] = await Promise.all([
    queryAll(wixClient, COLLECTIONS.users),
    queryAll(wixClient, COLLECTIONS.orgs),
    queryAll(wixClient, COLLECTIONS.orders),
    queryAll(wixClient, COLLECTIONS.wishlist),
    queryAll(wixClient, COLLECTIONS.miners),
    queryAll(wixClient, COLLECTIONS.catalog),
  ]);

  const rawUsers = userDocs.map(mapOrgUser);
  const rawOrgs = orgDocs.map((doc) => mapOrgSummary(doc));
  const orders = orderDocs.map(mapOrder);
  const wishlist = wishlistDocs.map(mapWishlist);
  const miners = minerDocs.map(mapMiner);
  const catalog = dedupeCatalog(catalogDocs.map(mapCatalogItem));

  const bpCountByDiscord = new Map<string, number>();
  const bpCountByName = new Map<string, number>();
  for (const m of miners) {
    if (m.discordId) {
      bpCountByDiscord.set(
        m.discordId,
        Math.max(bpCountByDiscord.get(m.discordId) ?? 0, m.blueprintIds.length),
      );
    } else {
      const key = m.name.trim().toLowerCase();
      bpCountByName.set(key, Math.max(bpCountByName.get(key) ?? 0, m.blueprintIds.length));
    }
  }

  const usernameByDiscord = new Map<string, string>();
  for (const u of rawUsers) {
    if (u.discordId) usernameByDiscord.set(u.discordId, u.username);
  }

  const users: AdminUserRow[] = rawUsers
    .map((u) => {
      const isLegacy = !u.discordId;
      const isAdmin = Boolean(u.discordId && isAdminDiscordId(u.discordId));
      const blueprintCount =
        (u.discordId ? bpCountByDiscord.get(u.discordId) : undefined) ??
        bpCountByName.get(u.username.trim().toLowerCase()) ??
        0;
      return {
        ...u,
        isLegacy,
        isAdmin,
        blueprintCount,
      };
    })
    .sort((a, b) => {
      if (a.isAdmin !== b.isAdmin) return a.isAdmin ? -1 : 1;
      if (Boolean(a.banned) !== Boolean(b.banned)) return a.banned ? -1 : 1;
      if (a.isLegacy !== b.isLegacy) return a.isLegacy ? 1 : -1;
      return a.username.localeCompare(b.username);
    });

  const orgs: AdminOrgRow[] = rawOrgs
    .map((org) => {
      const members = rawUsers
        .filter((u) => u.orgIds.includes(org.id))
        .map((u) => ({
          id: u.id,
          username: u.username,
          discordId: u.discordId,
          banned: u.banned,
        }))
        .sort((a, b) => a.username.localeCompare(b.username));
      const orgOrders = orders.filter((o) => o.orgId === org.id);
      const activeOrderCount = orgOrders.filter((o) => o.status !== 'Delivered').length;
      const orgWishlist = wishlist.filter((w) => w.orgId === org.id);
      return {
        ...org,
        ownerName: org.ownerDiscordId ? usernameByDiscord.get(org.ownerDiscordId) : undefined,
        memberCount: members.length,
        orderCount: orgOrders.length,
        activeOrderCount,
        wishlistCount: orgWishlist.length,
        members,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const events = buildAdminEvents({
    users: rawUsers,
    orgs: rawOrgs,
    orders,
    wishlist,
    miners,
  });

  return {
    stats: {
      totalUsers: users.length,
      discordUsers: users.filter((u) => !u.isLegacy).length,
      bannedUsers: users.filter((u) => u.banned).length,
      totalOrgs: orgs.length,
      totalOrders: orders.length,
      activeOrders: orders.filter((o) => o.status !== 'Delivered').length,
      totalWishlist: wishlist.length,
      totalCrafters: miners.length,
      catalogCount: catalog.length,
    },
    users,
    orgs,
    events,
  };
}

export default async function handler(req: Request): Promise<Response> {
  try {
    const session = readSessionFromRequest(req);
    if (!session) {
      return jsonResponse({ error: 'Sign in with Discord first.' }, 401);
    }
    if (!isAdminDiscordId(session.discordId)) {
      return jsonResponse({ error: 'Owner admin access required.' }, 403);
    }

    const wixClient = getWixServerClient();

    if (req.method === 'GET') {
      const overview = await buildAdminOverview(wixClient);
      return jsonResponse(overview);
    }

    if (req.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed.' }, 405);
    }

    const body = (await req.json()) as AdminPostBody;

    if (body.action === 'banUsers' || body.action === 'unbanUsers') {
      const ids = Array.isArray(body.userIds) ? body.userIds.filter(Boolean) : [];
      if (ids.length === 0) {
        return jsonResponse({ error: 'Select at least one user.' }, 400);
      }

      const ban = body.action === 'banUsers';
      const reason = (body.reason || '').trim().slice(0, 300);
      const userDocs = await queryAll(wixClient, COLLECTIONS.users);
      const idSet = new Set(ids);
      let updatedCount = 0;

      const affectedOrgIds: string[] = [];
      for (const doc of userDocs) {
        if (!idSet.has(doc._id)) continue;
        const discordId = String(doc.discordId ?? '');
        if (ban && discordId && isAdminDiscordId(discordId)) {
          return jsonResponse({ error: 'You cannot ban an admin account.' }, 400);
        }
        if (ban) {
          affectedOrgIds.push(...mapOrgUser(doc).orgIds);
        }
        await wixClient.items.update(COLLECTIONS.users, {
          ...doc,
          _id: doc._id,
          banned: ban,
          bannedAt: ban ? new Date().toISOString() : '',
          bannedReason: ban ? reason : '',
        });
        updatedCount += 1;
      }

      if (ban && affectedOrgIds.length > 0) {
        await reconcileOrphanedOrgOrders(wixClient, affectedOrgIds);
      }

      const overview = await buildAdminOverview(wixClient);
      return jsonResponse({ updatedCount, overview });
    }

    if (body.action === 'deleteUsers') {
      const ids = Array.isArray(body.userIds) ? body.userIds.filter(Boolean) : [];
      if (ids.length === 0) {
        return jsonResponse({ error: 'Select at least one user to delete.' }, 400);
      }

      const userDocs = await queryAll(wixClient, COLLECTIONS.users);
      const idSet = new Set(ids);
      let deletedCount = 0;

      const affectedOrgIds: string[] = [];
      for (const doc of userDocs) {
        if (!idSet.has(doc._id)) continue;
        const discordId = String(doc.discordId ?? '');
        if (discordId && isAdminDiscordId(discordId)) {
          return jsonResponse({ error: 'You cannot delete an admin account.' }, 400);
        }
        affectedOrgIds.push(...mapOrgUser(doc).orgIds);
        await wixClient.items.remove(COLLECTIONS.users, doc._id);
        deletedCount += 1;
      }

      if (affectedOrgIds.length > 0) {
        await reconcileOrphanedOrgOrders(wixClient, affectedOrgIds);
      }

      const overview = await buildAdminOverview(wixClient);
      return jsonResponse({ deletedCount, overview });
    }

    if (body.action === 'addUserToOrg') {
      const userId = (body.userId || '').trim();
      const orgId = (body.orgId || '').trim();
      if (!userId || !orgId) {
        return jsonResponse({ error: 'userId and orgId are required.' }, 400);
      }

      const [userDoc, orgDoc] = await Promise.all([
        wixClient.items.get(COLLECTIONS.users, userId) as Promise<WixDocument | null>,
        wixClient.items.get(COLLECTIONS.orgs, orgId) as Promise<WixDocument | null>,
      ]);
      if (!userDoc) {
        return jsonResponse({ error: 'User not found.' }, 404);
      }
      if (!orgDoc) {
        return jsonResponse({ error: 'Org not found.' }, 404);
      }

      const mapped = mapOrgUser(userDoc);
      const nextOrgIds = Array.from(new Set([...mapped.orgIds, orgId]));
      const nextActive = mapped.activeOrgId || orgId;

      await wixClient.items.update(COLLECTIONS.users, {
        ...userDoc,
        _id: userDoc._id,
        orgIds: nextOrgIds,
        activeOrgId: nextActive,
      });

      await reconcileOrphanedOrgOrders(wixClient, [orgId]);

      const overview = await buildAdminOverview(wixClient);
      return jsonResponse({ overview });
    }

    if (body.action === 'removeUserFromOrg') {
      const userId = (body.userId || '').trim();
      const orgId = (body.orgId || '').trim();
      if (!userId || !orgId) {
        return jsonResponse({ error: 'userId and orgId are required.' }, 400);
      }

      const userDoc = (await wixClient.items.get(
        COLLECTIONS.users,
        userId,
      )) as WixDocument | null;
      if (!userDoc) {
        return jsonResponse({ error: 'User not found.' }, 404);
      }
      const mapped = mapOrgUser(userDoc);
      const nextOrgIds = mapped.orgIds.filter((id) => id !== orgId);
      const nextActive =
        mapped.activeOrgId === orgId ? (nextOrgIds[0] ?? '') : (mapped.activeOrgId ?? '');

      await wixClient.items.update(COLLECTIONS.users, {
        ...userDoc,
        _id: userDoc._id,
        orgIds: nextOrgIds,
        activeOrgId: nextActive,
      });

      await reconcileOrphanedOrgOrders(wixClient, [orgId]);

      const overview = await buildAdminOverview(wixClient);
      return jsonResponse({ overview });
    }

    if (body.action === 'deleteOrg') {
      const orgId = (body.orgId || '').trim();
      if (!orgId) {
        return jsonResponse({ error: 'orgId is required.' }, 400);
      }

      // 1. Delete the org record itself
      await wixClient.items.remove(COLLECTIONS.orgs, orgId);

      // 2. Remove orgId from every user's orgIds & activeOrgId, and collect org-scoped records
      const [userDocs, orderDocs, wishlistDocs, plannerEventDocs] = await Promise.all([
        queryAll(wixClient, COLLECTIONS.users),
        queryByField(wixClient, COLLECTIONS.orders, 'orgId', orgId),
        queryByField(wixClient, COLLECTIONS.wishlist, 'orgId', orgId),
        queryByField(wixClient, COLLECTIONS.plannerEvents, 'orgId', orgId),
      ]);

      for (const doc of userDocs) {
        const mapped = mapOrgUser(doc);
        if (!mapped.orgIds.includes(orgId) && mapped.activeOrgId !== orgId) continue;
        const nextOrgIds = mapped.orgIds.filter((id) => id !== orgId);
        const nextActive =
          mapped.activeOrgId === orgId ? (nextOrgIds[0] ?? '') : (mapped.activeOrgId ?? '');
        await wixClient.items.update(COLLECTIONS.users, {
          ...doc,
          _id: doc._id,
          orgIds: nextOrgIds,
          activeOrgId: nextActive,
        });
      }

      // 3. Clean up org-scoped orders, wishlist entries, and planner events
      for (const order of orderDocs) {
        if (String(order.orgId ?? '') === orgId) {
          await wixClient.items.remove(COLLECTIONS.orders, order._id);
        }
      }
      for (const entry of wishlistDocs) {
        if (String(entry.orgId ?? '') === orgId) {
          await wixClient.items.remove(COLLECTIONS.wishlist, entry._id);
        }
      }
      for (const evt of plannerEventDocs) {
        if (String(evt.orgId ?? '') === orgId) {
          await wixClient.items.remove(COLLECTIONS.plannerEvents, evt._id);
        }
      }

      const overview = await buildAdminOverview(wixClient);
      return jsonResponse({ overview });
    }

    if (body.action === 'resetOrgPassword') {
      const orgId = (body.orgId || '').trim();
      const newPassword = (body.newPassword || '').trim();
      if (!orgId) {
        return jsonResponse({ error: 'orgId is required.' }, 400);
      }
      if (newPassword.length < 4) {
        return jsonResponse({ error: 'New org password must be at least 4 characters.' }, 400);
      }
      if (newPassword.length > MAX_ORG_PASSWORD_LENGTH) {
        return jsonResponse(
          { error: `Org password must be at most ${MAX_ORG_PASSWORD_LENGTH} characters.` },
          400,
        );
      }

      const orgDoc = (await wixClient.items.get(COLLECTIONS.orgs, orgId)) as WixDocument | null;
      if (!orgDoc) {
        return jsonResponse({ error: 'Org not found.' }, 404);
      }

      await wixClient.items.update(COLLECTIONS.orgs, {
        ...orgDoc,
        _id: orgDoc._id,
        passwordHash: hashOrgPassword(newPassword),
      });

      const overview = await buildAdminOverview(wixClient);
      return jsonResponse({ overview });
    }

    if (body.action === 'renameOrg') {
      const orgId = (body.orgId || '').trim();
      const newName = (body.newName || '').trim();
      if (!orgId || newName.length < 2 || newName.length > 80) {
        return jsonResponse({ error: 'Org name must be between 2 and 80 characters.' }, 400);
      }

      const orgDocs = await queryAll(wixClient, COLLECTIONS.orgs);
      const target = orgDocs.find((o) => o._id === orgId);
      if (!target) {
        return jsonResponse({ error: 'Org not found.' }, 404);
      }
      const duplicate = orgDocs.find(
        (o) =>
          o._id !== orgId &&
          String(o.name ?? '').trim().toLowerCase() === newName.toLowerCase(),
      );
      if (duplicate) {
        return jsonResponse({ error: `Another org is already named "${newName}".` }, 409);
      }

      await wixClient.items.update(COLLECTIONS.orgs, {
        ...target,
        _id: target._id,
        title: newName,
        name: newName,
      });

      const overview = await buildAdminOverview(wixClient);
      return jsonResponse({ overview });
    }

    if (body.action === 'updateBlueprintRecipe') {
      const blueprintId = (body.blueprintId || '').trim();
      if (!blueprintId) {
        return jsonResponse({ error: 'blueprintId is required.' }, 400);
      }
      const incomingRecipe = Array.isArray(body.recipe) ? body.recipe : [];
      const cleanRecipe: RecipeSlot[] = incomingRecipe
        .filter((s) => s && typeof s === 'object' && String(s.material ?? '').trim())
        .map((s) => ({
          slotName: String(s.slotName ?? 'Component').trim() || 'Component',
          qualityBucket: s.qualityBucket === 'low' ? 'low' : 'high',
          material: String(s.material).trim(),
          materialType: s.unit === 'units' || s.materialType === 'gem' ? 'gem' : 'ore',
          amount: Math.max(0.001, Math.round(Number(s.amount || 0) * 1000) / 1000),
          unit: s.unit === 'units' ? 'units' : 'SCU',
        }));

      const catalogDocs = await queryAll(wixClient, COLLECTIONS.catalog);
      const targetDoc = catalogDocs.find(
        (d) => String(d.blueprintId ?? d._id ?? '') === blueprintId,
      );
      if (!targetDoc) {
        return jsonResponse({ error: 'Blueprint not found in master catalog.' }, 404);
      }

      const updatedDoc = (await wixClient.items.update(COLLECTIONS.catalog, {
        ...targetDoc,
        _id: targetDoc._id,
        recipe: cleanRecipe,
      })) as Record<string, unknown>;

      return jsonResponse({ blueprint: mapCatalogItem(updatedDoc) });
    }

    return jsonResponse({ error: 'Unsupported admin action.' }, 400);
  } catch (err) {
    console.error('[admin] Error:', err);
    return jsonResponse({ error: 'Admin request failed.' }, 500);
  }
}

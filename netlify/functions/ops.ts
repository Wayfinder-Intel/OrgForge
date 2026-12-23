import type { BlueprintItem, OrderStatus } from '../../src/types/ops';
import {
  isAdminDiscordId,
  jsonResponse,
  readSessionFromRequest,
} from './_lib/session';
import {
  COLLECTIONS,
  dedupeCatalog,
  findOrCreateDiscordUser,
  formatDiscordUserMention,
  getWixServerClient,
  mapCatalogItem,
  mapMiner,
  mapOrder,
  mapOrgUser,
  mapWishlist,
  parseJsonArray,
  pushUserNotifications,
  queryAll,
  queryByField,
  reconcileOrphanedOrgOrders,
  sendOrgDiscordWebhook,
  toWixBulkRecords,
  type WixDocument,
} from './_lib/wixServer';

const MAX_ORDER_QUANTITY = 999;
const MAX_NOTE_LENGTH = 500;
const MAX_BLUEPRINT_IDS = 2000;

/**
 * Matches a record against the current user by discordId when present.
 * Only falls back to case-insensitive username matching for legacy records
 * whose stored discordId is empty.
 */
function matchesDiscordOrLegacyName(
  storedDiscordId: unknown,
  storedName: unknown,
  userDiscordId: string,
  userUsername: string,
): boolean {
  const dId = String(storedDiscordId ?? '').trim();
  if (dId) return dId === userDiscordId;
  return String(storedName ?? '').trim().toLowerCase() === userUsername.trim().toLowerCase();
}

async function findMinerDocForUser(
  wixClient: ReturnType<typeof getWixServerClient>,
  userDiscordId: string,
  userUsername: string,
): Promise<WixDocument | undefined> {
  const byDiscord = await queryByField(wixClient, COLLECTIONS.miners, 'discordId', userDiscordId);
  const direct = byDiscord.find((m) => String(m.discordId ?? '').trim() === userDiscordId);
  if (direct) return direct;

  // Legacy fallback: only match records that have no discordId stored
  const allMiners = await queryAll(wixClient, COLLECTIONS.miners);
  return allMiners.find((m) =>
    matchesDiscordOrLegacyName(m.discordId, m.name, userDiscordId, userUsername),
  );
}

async function isOrgAdminForOrg(
  wixClient: ReturnType<typeof getWixServerClient>,
  orgId: string,
  discordId: string,
): Promise<boolean> {
  if (!orgId || !discordId) return false;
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

const VALID_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  Queued: [],
  Claimed: ['Crafted', 'Delivered'],
  Crafted: ['Crafted', 'Delivered', 'Claimed'],
  Delivered: [],
};

export default async function handler(req: Request): Promise<Response> {
  try {
    const wixClient = getWixServerClient();
    const session = readSessionFromRequest(req);

    // Public read-only catalog browsing (no private org data exposed)
    if (req.method === 'GET') {
      const url = new URL(req.url);
      const isPublicRequest = url.searchParams.get('public') === '1';

      if (!session || isPublicRequest) {
        const catalogDocs = await queryAll(wixClient, COLLECTIONS.catalog);
        const catalog = dedupeCatalog(catalogDocs.map(mapCatalogItem));
        return jsonResponse({ catalog, miners: [], orders: [], wishlist: [] });
      }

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

      const orgId = (url.searchParams.get('orgId') || user.activeOrgId || '').trim();
      if (!orgId || !user.orgIds.includes(orgId)) {
        const catalogDocs = await queryAll(wixClient, COLLECTIONS.catalog);
        const catalog = dedupeCatalog(catalogDocs.map(mapCatalogItem));
        return jsonResponse({ catalog, miners: [], orders: [], wishlist: [] });
      }

      const [catalogDocs, minerDocs, orderDocs, wishlistDocs, userDocs] = await Promise.all([
        queryAll(wixClient, COLLECTIONS.catalog),
        queryAll(wixClient, COLLECTIONS.miners),
        queryByField(wixClient, COLLECTIONS.orders, 'orgId', orgId),
        queryByField(wixClient, COLLECTIONS.wishlist, 'orgId', orgId),
        queryAll(wixClient, COLLECTIONS.users),
      ]);

      // Only include crafters who are non-banned members of this org
      const orgUsers = userDocs
        .map(mapOrgUser)
        .filter((u) => !u.banned && u.orgIds.includes(orgId));
      const orgDiscordIds = new Set(orgUsers.map((u) => u.discordId).filter(Boolean));
      const orgUsernames = new Set(orgUsers.map((u) => u.username.toLowerCase()));

      const catalog = dedupeCatalog(catalogDocs.map(mapCatalogItem));
      const miners = minerDocs
        .map(mapMiner)
        .filter((m) =>
          m.discordId
            ? orgDiscordIds.has(m.discordId)
            : orgUsernames.has(m.name.trim().toLowerCase()),
        );
      const orders = orderDocs.map(mapOrder).filter((o) => o.orgId === orgId);
      const wishlist = wishlistDocs.map(mapWishlist).filter((w) => w.orgId === orgId);

      const crafterScores: Record<string, number> = {};
      for (const u of orgUsers) {
        if ((u.crafterScore ?? 0) > 0) {
          crafterScores[u.username.trim().toLowerCase()] = u.crafterScore ?? 0;
          if (u.discordId) crafterScores[u.discordId] = u.crafterScore ?? 0;
        }
      }

      return jsonResponse({ catalog, miners, orders, wishlist, crafterScores });
    }

    if (!session) {
      return jsonResponse({ error: 'Sign in with Discord first.' }, 401);
    }

    const isAdmin = isAdminDiscordId(session.discordId);
    const { doc: userDoc, user } = await findOrCreateDiscordUser(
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

    if (req.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed.' }, 405);
    }

    const body = (await req.json()) as Record<string, unknown>;
    const action = String(body.action || '');

    // --- USER NOTIFICATION ACTIONS (no orgId required) ---
    if (action === 'markNotificationsRead') {
      const ids = Array.isArray(body.notificationIds)
        ? new Set(body.notificationIds.map((x) => String(x)))
        : null;
      const current = user.notifications ?? [];
      const next = current.map((n) => (!ids || ids.has(n.id) ? { ...n, read: true } : n));
      await wixClient.items.update(COLLECTIONS.users, {
        ...userDoc,
        _id: userDoc._id,
        notifications: next,
      });
      return jsonResponse({ notifications: next });
    }

    if (action === 'clearNotifications') {
      await wixClient.items.update(COLLECTIONS.users, {
        ...userDoc,
        _id: userDoc._id,
        notifications: [],
      });
      return jsonResponse({ notifications: [] });
    }

    // --- ADMIN-ONLY ACTION: Patch-Day Blueprint Sync ---
    if (action === 'syncCatalog') {
      if (!isAdmin) {
        return jsonResponse(
          { error: 'Admin access required to sync the master blueprint catalog.' },
          403,
        );
      }
      const incoming = (Array.isArray(body.incoming) ? body.incoming : []) as BlueprintItem[];
      const existingWixDocs = await queryAll(wixClient, COLLECTIONS.catalog);
      const merged = dedupeCatalog(existingWixDocs.map(mapCatalogItem));

      // Fast lookup maps for existing Wix documents
      const wixByBlueprintId = new Map<string, WixDocument>();
      const wixByLowerName = new Map<string, WixDocument>();
      for (const doc of existingWixDocs) {
        const bpId = String(doc.blueprintId ?? doc._id ?? '').trim();
        const lowerName = String(doc.name ?? doc.title ?? '').trim().toLowerCase();
        if (bpId && !wixByBlueprintId.has(bpId)) wixByBlueprintId.set(bpId, doc);
        if (lowerName && !wixByLowerName.has(lowerName)) wixByLowerName.set(lowerName, doc);
      }

      let addedCount = 0;
      let updatedCount = 0;
      const toInsert: Record<string, unknown>[] = [];
      const toUpdateById = new Map<string, WixDocument>();

      for (const item of incoming) {
        const idx = merged.findIndex(
          (c) =>
            c.id === item.id ||
            c.name.trim().toLowerCase() === item.name.trim().toLowerCase(),
        );
        if (idx >= 0) {
          const prev = merged[idx];
          const nextItem: BlueprintItem = {
            ...prev,
            ...item,
            id: prev.id,
            aliases: Array.from(new Set([...prev.aliases, ...item.aliases])),
            description: item.description || prev.description,
            recommendedFor:
              item.recommendedFor.length > 0 ? item.recommendedFor : prev.recommendedFor,
            sourceHint: item.sourceHint || prev.sourceHint,
            recipe: item.recipe.length > 0 ? item.recipe : prev.recipe,
          };

          const unchanged =
            prev.name === nextItem.name &&
            prev.category === nextItem.category &&
            prev.size === nextItem.size &&
            prev.grade === nextItem.grade &&
            prev.description === nextItem.description &&
            (prev.sourceHint ?? '') === (nextItem.sourceHint ?? '') &&
            JSON.stringify(prev.aliases) === JSON.stringify(nextItem.aliases) &&
            JSON.stringify(prev.recommendedFor) === JSON.stringify(nextItem.recommendedFor) &&
            JSON.stringify(prev.recipe) === JSON.stringify(nextItem.recipe);

          merged[idx] = nextItem;
          if (unchanged) continue;

          updatedCount += 1;
          const wixMatch =
            wixByBlueprintId.get(nextItem.id) ??
            wixByLowerName.get(nextItem.name.trim().toLowerCase());
          if (wixMatch) {
            toUpdateById.set(wixMatch._id, {
              ...wixMatch,
              _id: wixMatch._id,
              blueprintId: nextItem.id,
              title: nextItem.name,
              name: nextItem.name,
              aliases: nextItem.aliases,
              category: nextItem.category,
              size: nextItem.size,
              grade: nextItem.grade,
              description: nextItem.description,
              recommendedFor: nextItem.recommendedFor,
              sourceHint: nextItem.sourceHint ?? '',
              recipe: nextItem.recipe,
            });
          }
        } else {
          merged.push(item);
          addedCount += 1;
          toInsert.push({
            blueprintId: item.id,
            title: item.name,
            name: item.name,
            aliases: item.aliases,
            category: item.category,
            size: item.size,
            grade: item.grade,
            description: item.description,
            recommendedFor: item.recommendedFor,
            sourceHint: item.sourceHint ?? '',
            recipe: item.recipe,
          });
        }
      }

      // Batch writes in chunks of 100 using Wix bulkInsert / bulkUpdate to avoid WDE0014 rate limits
      const BATCH_SIZE = 100;
      const toUpdate = Array.from(toUpdateById.values());

      for (let i = 0; i < toUpdate.length; i += BATCH_SIZE) {
        const chunk = toUpdate.slice(i, i + BATCH_SIZE);
        await wixClient.items.bulkUpdate(COLLECTIONS.catalog, toWixBulkRecords(chunk));
      }

      for (let i = 0; i < toInsert.length; i += BATCH_SIZE) {
        const chunk = toInsert.slice(i, i + BATCH_SIZE);
        await wixClient.items.bulkInsert(COLLECTIONS.catalog, toWixBulkRecords(chunk));
      }

      return jsonResponse({
        totalCatalog: merged.length,
        addedCount,
        updatedCount,
        catalog: merged,
      });
    }

    // --- ALL OTHER ACTIONS REQUIRE ACTIVE ORG MEMBERSHIP ---
    const orgId = String(body.orgId || user.activeOrgId || '').trim();
    if (!orgId || !user.orgIds.includes(orgId)) {
      return jsonResponse({ error: 'You must belong to this org to perform that action.' }, 403);
    }

    const now = new Date().toISOString();

    if (action === 'createOrder') {
      const blueprintId = String(body.blueprintId || '').trim();
      const rawQty = Number(body.quantity ?? 1);
      if (!Number.isFinite(rawQty) || rawQty < 1 || rawQty > MAX_ORDER_QUANTITY) {
        return jsonResponse(
          { error: `Quantity must be between 1 and ${MAX_ORDER_QUANTITY}.` },
          400,
        );
      }
      const quantity = Math.floor(rawQty);
      const note = String(body.note || '').trim();
      const qualityPreference =
        body.qualityPreference === 'High-Q (800+q)' ? 'High-Q (800+q)' : 'Standard';
      if (!note) {
        return jsonResponse({ error: 'Please explain what this order is for.' }, 400);
      }
      if (note.length > MAX_NOTE_LENGTH) {
        return jsonResponse(
          { error: `Order note must be at most ${MAX_NOTE_LENGTH} characters.` },
          400,
        );
      }
      const catalogDocs = await queryAll(wixClient, COLLECTIONS.catalog);
      const bp = dedupeCatalog(catalogDocs.map(mapCatalogItem)).find((b) => b.id === blueprintId);
      if (!bp) {
        return jsonResponse({ error: `Unknown blueprint ID: ${blueprintId}` }, 400);
      }

      const inserted = await wixClient.items.insert(COLLECTIONS.orders, {
        orgId,
        blueprintId: bp.id,
        itemName: bp.name,
        quantity,
        requesterName: user.username,
        requesterDiscordId: user.discordId,
        note,
        qualityPreference,
        status: 'Queued',
        createdAt: now,
        updatedAt: now,
      });

      const createdOrder = mapOrder(inserted as Record<string, unknown>);
      await sendOrgDiscordWebhook(wixClient, orgId, {
        title: `📦 New Crafting Order: ${createdOrder.quantity}× ${createdOrder.itemName}`,
        description: `Requested by ${formatDiscordUserMention(user.discordId, user.username)}`,
        color: 0x0ea5e9,
        fields: [
          { name: 'Quality', value: qualityPreference, inline: true },
          { name: 'Player Note', value: note, inline: false },
        ],
      });

      return jsonResponse({ order: createdOrder }, 201);
    }

    if (action === 'deleteOrder') {
      const orderId = String(body.orderId || '').trim();
      const doc = (await wixClient.items.get(COLLECTIONS.orders, orderId)) as Record<
        string,
        unknown
      > | null;
      if (!doc || String(doc.orgId ?? '') !== orgId) {
        return jsonResponse({ error: 'Order not found in this org.' }, 404);
      }
      const isOwner = matchesDiscordOrLegacyName(
        doc.requesterDiscordId,
        doc.requesterName,
        user.discordId,
        user.username,
      );
      if (!isOwner && !isAdmin) {
        return jsonResponse({ error: 'You can only remove your own orders.' }, 403);
      }
      await wixClient.items.remove(COLLECTIONS.orders, orderId);
      return jsonResponse({ ok: true });
    }

    if (action === 'claimOrder') {
      const orderId = String(body.orderId || '').trim();
      const doc = (await wixClient.items.get(COLLECTIONS.orders, orderId)) as WixDocument | null;
      if (!doc || String(doc.orgId ?? '') !== orgId) {
        return jsonResponse({ error: 'Order not found in this org.' }, 404);
      }

      const currentOrder = mapOrder(doc);
      if (currentOrder.status !== 'Queued') {
        return jsonResponse({ error: 'Only Queued orders can be claimed.' }, 409);
      }

      const minerDoc = await findMinerDocForUser(wixClient, user.discordId, user.username);
      const miner = minerDoc ? mapMiner(minerDoc) : null;
      if (!miner || !miner.blueprintIds.includes(String(doc.blueprintId ?? ''))) {
        return jsonResponse(
          { error: `You do not hold the ${String(doc.itemName ?? '')} blueprint.` },
          403,
        );
      }

      const updated = await wixClient.items.update(COLLECTIONS.orders, {
        ...doc,
        _id: doc._id,
        status: 'Claimed',
        assignedCrafter: user.username,
        assignedCrafterDiscordId: user.discordId,
        updatedAt: now,
      });

      const mappedOrder = mapOrder(updated as Record<string, unknown>);
      await pushUserNotifications(
        wixClient,
        {
          discordIds: mappedOrder.requesterDiscordId ? [mappedOrder.requesterDiscordId] : [],
          usernames: !mappedOrder.requesterDiscordId ? [mappedOrder.requesterName] : [],
        },
        {
          kind: 'order_claimed',
          message: `${user.username} claimed your order for ${mappedOrder.quantity}× ${mappedOrder.itemName}.`,
          orgId,
        },
        user.discordId,
      );

      return jsonResponse({ order: mappedOrder });
    }

    if (action === 'unclaimOrder') {
      const orderId = String(body.orderId || '').trim();
      const doc = (await wixClient.items.get(COLLECTIONS.orders, orderId)) as WixDocument | null;
      if (!doc || String(doc.orgId ?? '') !== orgId) {
        return jsonResponse({ error: 'Order not found in this org.' }, 404);
      }

      const currentOrder = mapOrder(doc);
      if (currentOrder.status !== 'Claimed') {
        return jsonResponse({ error: 'Only Claimed orders can be unclaimed.' }, 409);
      }

      const isAssignedCrafter = matchesDiscordOrLegacyName(
        currentOrder.assignedCrafterDiscordId,
        currentOrder.assignedCrafter,
        user.discordId,
        user.username,
      );
      const orgAdmin = !isAdmin && !isAssignedCrafter
        ? await isOrgAdminForOrg(wixClient, orgId, user.discordId)
        : false;
      if (!isAssignedCrafter && !isAdmin && !orgAdmin) {
        return jsonResponse(
          { error: 'Only the assigned crafter or an org admin can unclaim this order.' },
          403,
        );
      }

      const updated = await wixClient.items.update(COLLECTIONS.orders, {
        ...doc,
        _id: doc._id,
        status: 'Queued',
        assignedCrafter: '',
        assignedCrafterDiscordId: '',
        updatedAt: now,
      });
      return jsonResponse({ order: mapOrder(updated as Record<string, unknown>) });
    }

    if (action === 'updateOrderStatus') {
      const orderId = String(body.orderId || '').trim();
      const status = String(body.status || 'Queued') as OrderStatus;
      if (!['Queued', 'Claimed', 'Crafted', 'Delivered'].includes(status)) {
        return jsonResponse({ error: 'Invalid order status.' }, 400);
      }
      const doc = (await wixClient.items.get(COLLECTIONS.orders, orderId)) as WixDocument | null;
      if (!doc || String(doc.orgId ?? '') !== orgId) {
        return jsonResponse({ error: 'Order not found in this org.' }, 404);
      }

      const currentOrder = mapOrder(doc);
      const allowedNext = VALID_STATUS_TRANSITIONS[currentOrder.status] ?? [];
      if (!allowedNext.includes(status)) {
        return jsonResponse(
          { error: `Invalid order status transition from ${currentOrder.status} to ${status}.` },
          409,
        );
      }

      const isAssignedCrafter = matchesDiscordOrLegacyName(
        currentOrder.assignedCrafterDiscordId,
        currentOrder.assignedCrafter,
        user.discordId,
        user.username,
      );
      const isRequester = matchesDiscordOrLegacyName(
        currentOrder.requesterDiscordId,
        currentOrder.requesterName,
        user.discordId,
        user.username,
      );
      const orgAdmin = !isAdmin
        ? await isOrgAdminForOrg(wixClient, orgId, user.discordId)
        : false;

      if (status === 'Crafted' || status === 'Claimed') {
        if (!isAssignedCrafter && !isAdmin && !orgAdmin) {
          return jsonResponse(
            { error: 'Only the assigned crafter or an org admin can update this order status.' },
            403,
          );
        }
      } else if (status === 'Delivered') {
        if (!isRequester && !isAssignedCrafter && !isAdmin && !orgAdmin) {
          return jsonResponse(
            { error: 'Only the requester, assigned crafter, or an org admin can mark this order Delivered.' },
            403,
          );
        }
      }

      const pickupLocation =
        body.pickupLocation !== undefined
          ? String(body.pickupLocation).trim().slice(0, 80)
          : String(doc.pickupLocation ?? '');
      const crafterNote =
        body.crafterNote !== undefined
          ? String(body.crafterNote).trim().slice(0, 240)
          : String(doc.crafterNote ?? '');

      const updated = await wixClient.items.update(COLLECTIONS.orders, {
        ...doc,
        _id: doc._id,
        status,
        pickupLocation,
        crafterNote,
        updatedAt: now,
      });

      const mappedOrder = mapOrder(updated as Record<string, unknown>);
      if (status === 'Crafted' && currentOrder.status !== 'Crafted') {
        const pickupText = pickupLocation ? ` Pickup: ${pickupLocation}.` : '';
        const noteText = crafterNote ? ` Note: "${crafterNote}"` : '';
        await pushUserNotifications(
          wixClient,
          {
            discordIds: mappedOrder.requesterDiscordId ? [mappedOrder.requesterDiscordId] : [],
            usernames: !mappedOrder.requesterDiscordId ? [mappedOrder.requesterName] : [],
          },
          {
            kind: 'order_crafted',
            message: `${user.username} finished crafting your ${mappedOrder.quantity}× ${mappedOrder.itemName}!${pickupText}${noteText}`,
            orgId,
          },
          user.discordId,
        );

        const fields: { name: string; value: string; inline?: boolean }[] = [];
        if (pickupLocation) {
          fields.push({ name: 'Pickup Location', value: pickupLocation, inline: true });
        }
        if (crafterNote) {
          fields.push({ name: 'Crafter Note', value: crafterNote, inline: false });
        }
        await sendOrgDiscordWebhook(
          wixClient,
          orgId,
          {
            title: `🔨 Ready for Pickup: ${mappedOrder.quantity}× ${mappedOrder.itemName}`,
            description: `**${user.username}** finished crafting for ${formatDiscordUserMention(mappedOrder.requesterDiscordId, mappedOrder.requesterName)}.`,
            color: 0xf59e0b,
            fields: fields.length > 0 ? fields : undefined,
          },
          {
            mentionDiscordIds: [mappedOrder.requesterDiscordId],
          },
        );
      } else if (status === 'Delivered' && currentOrder.status !== 'Delivered') {
        const targetDiscordIds: string[] = [];
        const targetUsernames: string[] = [];
        if (mappedOrder.requesterDiscordId) {
          targetDiscordIds.push(mappedOrder.requesterDiscordId);
        } else if (mappedOrder.requesterName) {
          targetUsernames.push(mappedOrder.requesterName);
        }
        if (mappedOrder.assignedCrafterDiscordId) {
          targetDiscordIds.push(mappedOrder.assignedCrafterDiscordId);
        } else if (mappedOrder.assignedCrafter) {
          targetUsernames.push(mappedOrder.assignedCrafter);
        }

        await pushUserNotifications(
          wixClient,
          { discordIds: targetDiscordIds, usernames: targetUsernames },
          {
            kind: 'order_delivered',
            message: `${user.username} marked ${mappedOrder.quantity}× ${mappedOrder.itemName} as Delivered.`,
            orgId,
          },
          user.discordId,
        );
      }

      return jsonResponse({ order: mappedOrder });
    }

    if (action === 'confirmDelivery') {
      const orderId = String(body.orderId || '').trim();
      const thumbsUp = Boolean(body.thumbsUp);
      const doc = (await wixClient.items.get(COLLECTIONS.orders, orderId)) as WixDocument | null;
      if (!doc || String(doc.orgId ?? '') !== orgId) {
        return jsonResponse({ error: 'Order not found in this org.' }, 404);
      }
      const mapped = mapOrder(doc);
      const isRequester = matchesDiscordOrLegacyName(
        mapped.requesterDiscordId,
        mapped.requesterName,
        user.discordId,
        user.username,
      );
      if (!isRequester && !isAdmin) {
        return jsonResponse(
          { error: 'Only the person who placed this order can confirm delivery.' },
          403,
        );
      }
      if (mapped.deliveryConfirmed) {
        return jsonResponse({ order: mapped });
      }

      const isSelfCrafted = Boolean(
        (mapped.assignedCrafterDiscordId &&
          (mapped.assignedCrafterDiscordId === user.discordId ||
            (mapped.requesterDiscordId &&
              mapped.assignedCrafterDiscordId === mapped.requesterDiscordId))) ||
          (!mapped.assignedCrafterDiscordId &&
            mapped.assignedCrafter &&
            (mapped.assignedCrafter.trim().toLowerCase() === user.username.trim().toLowerCase() ||
              mapped.assignedCrafter.trim().toLowerCase() ===
                mapped.requesterName.trim().toLowerCase())),
      );
      const effectiveThumbsUp = thumbsUp && !isSelfCrafted && Boolean(mapped.assignedCrafter);

      const updatedOrderDoc = await wixClient.items.update(COLLECTIONS.orders, {
        ...doc,
        _id: doc._id,
        status: 'Delivered',
        deliveryConfirmed: true,
        thumbsUpGiven: effectiveThumbsUp,
        updatedAt: now,
      });

      const finalOrder = mapOrder(updatedOrderDoc as Record<string, unknown>);

      // Award +1 crafterScore if requester gave a thumbs-up (and didn't craft their own order)
      if (effectiveThumbsUp && finalOrder.assignedCrafter) {
        let crafterDoc: WixDocument | undefined;
        if (finalOrder.assignedCrafterDiscordId) {
          const matched = await queryByField(
            wixClient,
            COLLECTIONS.users,
            'discordId',
            finalOrder.assignedCrafterDiscordId,
          );
          crafterDoc = matched.find(
            (u) => String(u.discordId ?? '') === finalOrder.assignedCrafterDiscordId,
          );
        } else {
          const allUsers = await queryAll(wixClient, COLLECTIONS.users);
          crafterDoc = allUsers.find(
            (u) =>
              !String(u.discordId ?? '').trim() &&
              String(u.username ?? '').trim().toLowerCase() ===
                finalOrder.assignedCrafter!.trim().toLowerCase(),
          );
        }

        if (crafterDoc) {
          const nextScore = (Number(crafterDoc.crafterScore ?? 0) || 0) + 1;
          await wixClient.items.update(COLLECTIONS.users, {
            ...crafterDoc,
            _id: crafterDoc._id,
            crafterScore: nextScore,
          });
        }

        await pushUserNotifications(
          wixClient,
          {
            discordIds: finalOrder.assignedCrafterDiscordId
              ? [finalOrder.assignedCrafterDiscordId]
              : [],
            usernames: !finalOrder.assignedCrafterDiscordId ? [finalOrder.assignedCrafter] : [],
          },
          {
            kind: 'delivery_confirmed',
            message: `${user.username} confirmed delivery of ${finalOrder.quantity}× ${finalOrder.itemName} and gave you a 👍!`,
            orgId,
          },
          user.discordId,
        );
      }

      return jsonResponse({ order: finalOrder });
    }

    if (action === 'addWishlist') {
      const blueprintId = String(body.blueprintId || '').trim();
      const note = String(body.note || '').trim();
      if (note.length > MAX_NOTE_LENGTH) {
        return jsonResponse(
          { error: `Wishlist note must be at most ${MAX_NOTE_LENGTH} characters.` },
          400,
        );
      }
      const catalogDocs = await queryAll(wixClient, COLLECTIONS.catalog);
      const bp = dedupeCatalog(catalogDocs.map(mapCatalogItem)).find((b) => b.id === blueprintId);
      if (!bp) {
        return jsonResponse({ error: `Unknown blueprint ID: ${blueprintId}` }, 400);
      }

      const existing = await queryByField(wixClient, COLLECTIONS.wishlist, 'orgId', orgId);
      const dup = existing.find(
        (w) =>
          String(w.orgId ?? '') === orgId &&
          String(w.blueprintId ?? '') === bp.id &&
          matchesDiscordOrLegacyName(
            w.requesterDiscordId,
            w.requesterName,
            user.discordId,
            user.username,
          ),
      );
      if (dup) {
        return jsonResponse({ entry: mapWishlist(dup) });
      }

      const inserted = await wixClient.items.insert(COLLECTIONS.wishlist, {
        orgId,
        blueprintId: bp.id,
        itemName: bp.name,
        requesterName: user.username,
        requesterDiscordId: user.discordId,
        note,
        createdAt: now,
      });
      return jsonResponse({ entry: mapWishlist(inserted as Record<string, unknown>) }, 201);
    }

    if (action === 'removeWishlist') {
      const entryId = String(body.entryId || '').trim();
      const doc = (await wixClient.items.get(COLLECTIONS.wishlist, entryId)) as Record<
        string,
        unknown
      > | null;
      if (!doc || String(doc.orgId ?? '') !== orgId) {
        return jsonResponse({ error: 'Wishlist item not found in this org.' }, 404);
      }
      const isOwner = matchesDiscordOrLegacyName(
        doc.requesterDiscordId,
        doc.requesterName,
        user.discordId,
        user.username,
      );
      if (!isOwner && !isAdmin) {
        return jsonResponse({ error: 'You can only remove your own wishlist requests.' }, 403);
      }
      await wixClient.items.remove(COLLECTIONS.wishlist, entryId);
      return jsonResponse({ ok: true });
    }

    if (action === 'saveMinerBlueprints') {
      if (Array.isArray(body.blueprintIds) && body.blueprintIds.length > MAX_BLUEPRINT_IDS) {
        return jsonResponse(
          { error: `Cannot submit more than ${MAX_BLUEPRINT_IDS} blueprint IDs at once.` },
          400,
        );
      }
      const incomingIds = Array.isArray(body.blueprintIds)
        ? body.blueprintIds
            .map((id) => String(id).trim())
            .filter((id) => id.length > 0 && id.length <= 100)
        : [];
      const existing = await findMinerDocForUser(wixClient, user.discordId, user.username);

      const previousIds = existing ? parseJsonArray<string>(existing.blueprintIds, []) : [];
      const previousSet = new Set(previousIds);
      const merged = Array.from(new Set([...previousIds, ...incomingIds])).slice(
        0,
        MAX_BLUEPRINT_IDS,
      );
      const newlyUnlockedIds = merged.filter((id) => !previousSet.has(id));

      let savedMinerDoc: Record<string, unknown>;
      let statusCode = 200;

      if (existing) {
        savedMinerDoc = (await wixClient.items.update(COLLECTIONS.miners, {
          ...existing,
          _id: existing._id,
          discordId: user.discordId,
          name: user.username,
          blueprintIds: merged,
          updatedAt: now,
        })) as Record<string, unknown>;
      } else {
        savedMinerDoc = (await wixClient.items.insert(COLLECTIONS.miners, {
          discordId: user.discordId,
          name: user.username,
          blueprintIds: merged,
          updatedAt: now,
        })) as Record<string, unknown>;
        statusCode = 201;
      }

      // Auto-convert matching org wishlist entries into Queued Logbook orders & notify requesters
      if (newlyUnlockedIds.length > 0 && user.orgIds.length > 0) {
        const newlySet = new Set(newlyUnlockedIds);
        const userOrgSet = new Set(user.orgIds);
        const wishlistDocs = await queryAll(wixClient, COLLECTIONS.wishlist);
        const matches = wishlistDocs
          .map(mapWishlist)
          .filter((w) => userOrgSet.has(w.orgId) && newlySet.has(w.blueprintId));

        for (const w of matches) {
          const orderNote = w.note
            ? `${w.note} (auto-ordered from wishlist)`
            : 'Auto-ordered from wishlist';

          await wixClient.items.insert(COLLECTIONS.orders, {
            orgId: w.orgId,
            blueprintId: w.blueprintId,
            itemName: w.itemName,
            quantity: 1,
            requesterName: w.requesterName,
            requesterDiscordId: w.requesterDiscordId ?? '',
            note: orderNote,
            status: 'Queued',
            assignedCrafter: '',
            assignedCrafterDiscordId: '',
            createdAt: now,
            updatedAt: now,
          });

          await wixClient.items.remove(COLLECTIONS.wishlist, w.id);

          await pushUserNotifications(
            wixClient,
            {
              discordIds: w.requesterDiscordId ? [w.requesterDiscordId] : [],
              usernames: !w.requesterDiscordId ? [w.requesterName] : [],
            },
            {
              kind: 'wishlist_unlocked',
              message: `${user.username} can now craft ${w.itemName}! Your wishlist item was automatically added to the Order Book as an order.`,
              orgId: w.orgId,
            },
            user.discordId,
          );

          await sendOrgDiscordWebhook(
            wixClient,
            w.orgId,
            {
              title: `✨ Wishlist Unlocked → Auto-Ordered: ${w.itemName}`,
              description: `**${user.username}** synced the **${w.itemName}** blueprint! ${formatDiscordUserMention(w.requesterDiscordId, w.requesterName)}'s wishlist request was automatically added to the Order Book.`,
              color: 0x10b981,
            },
            {
              mentionDiscordIds: [w.requesterDiscordId],
            },
          );
        }
      }

      return jsonResponse({ miner: mapMiner(savedMinerDoc) }, statusCode);
    }

    if (action === 'removeMinerBlueprint') {
      const blueprintId = String(body.blueprintId || '').trim();
      const existing = await findMinerDocForUser(wixClient, user.discordId, user.username);
      if (!existing) {
        return jsonResponse({ error: 'Crafter profile not found.' }, 404);
      }
      const nextBps = parseJsonArray<string>(existing.blueprintIds, []).filter(
        (id) => id !== blueprintId,
      );
      const updated = await wixClient.items.update(COLLECTIONS.miners, {
        ...existing,
        _id: existing._id,
        blueprintIds: nextBps,
        updatedAt: now,
      });

      // If this crafter was the last holder of that BP in any of their orgs, move active orders to Wishlist
      await reconcileOrphanedOrgOrders(wixClient, user.orgIds);

      return jsonResponse({ miner: mapMiner(updated as Record<string, unknown>) });
    }

    return jsonResponse({ error: `Unknown ops action: ${action}` }, 400);
  } catch (err) {
    console.error('[ops] Error:', err);
    return jsonResponse({ error: 'Ops request failed.' }, 500);
  }
}

import crypto from 'node:crypto';
import type { OrgManageData, OrgMemberInfo } from '../../src/types/ops';
import {
  MAX_ORG_PASSWORD_LENGTH,
  getAdminDiscordIds,
  hashOrgPassword,
  isAdminDiscordId,
  jsonResponse,
  readSessionFromRequest,
  verifyOrgPassword,
} from './_lib/session';
import {
  COLLECTIONS,
  dedupeCatalog,
  findOrCreateDiscordUser,
  getWixServerClient,
  isValidDiscordWebhookUrl,
  mapCatalogItem,
  mapMiner,
  mapOrder,
  mapOrgSummary,
  mapOrgUser,
  mapWishlist,
  parseJsonArray,
  pushUserNotifications,
  queryAll,
  queryByField,
  reconcileOrphanedOrgOrders,
  sendOrgDiscordWebhook,
  toWixInsertRecord,
  type WixDocument,
} from './_lib/wixServer';

interface OrgsPostBody {
  action:
    | 'create'
    | 'join'
    | 'joinByInvite'
    | 'switch'
    | 'leave'
    | 'regenerateInvite'
    | 'kickMember'
    | 'setOrgAdmin'
    | 'transferOwnership'
    | 'updateOrgSettings'
    | 'testWebhook';
  name?: string;
  orgId?: string;
  password?: string;
  newPassword?: string;
  bio?: string;
  logoUrl?: string;
  discordWebhookUrl?: string;
  inviteCode?: string;
  userId?: string;
  discordId?: string;
  isOrgAdmin?: boolean;
  targetDiscordId?: string;
}

function generateInviteCode(): string {
  return crypto.randomBytes(9).toString('base64url');
}

function getOrgRole(
  orgDoc: WixDocument,
  discordId: string,
  globalAdmin: boolean,
  userOrgIds: string[],
): { isFounder: boolean; isOrgAdmin: boolean; canManage: boolean } {
  const orgId = String(orgDoc._id ?? '');
  const isMember = Boolean(orgId && userOrgIds.includes(orgId));
  const ownerId = String(orgDoc.ownerDiscordId ?? '');
  const adminIds = parseJsonArray<string>(orgDoc.adminDiscordIds, []);
  const isFounder = Boolean(discordId && ownerId === discordId && (isMember || globalAdmin));
  const isOrgAdmin = Boolean(discordId && adminIds.includes(discordId) && (isMember || globalAdmin));
  return {
    isFounder,
    isOrgAdmin,
    canManage: globalAdmin || (isMember && (isFounder || isOrgAdmin)),
  };
}

async function isActiveOrgMember(
  wixClient: ReturnType<typeof getWixServerClient>,
  orgId: string,
  targetDiscordId: string,
): Promise<boolean> {
  if (!orgId || !targetDiscordId) return false;
  const userDocs = await queryByField(wixClient, COLLECTIONS.users, 'discordId', targetDiscordId);
  return userDocs
    .map(mapOrgUser)
    .some((u) => u.discordId === targetDiscordId && !u.banned && u.orgIds.includes(orgId));
}

async function buildOrgManageData(
  wixClient: ReturnType<typeof getWixServerClient>,
  orgDoc: WixDocument,
  callerDiscordId: string,
  globalAdmin: boolean,
  callerOrgIds: string[],
): Promise<OrgManageData> {
  // Ensure inviteCode exists
  let inviteCode = String(orgDoc.inviteCode ?? '').trim();
  let latestOrgDoc = orgDoc;
  if (!inviteCode) {
    inviteCode = generateInviteCode();
    latestOrgDoc = (await wixClient.items.update(COLLECTIONS.orgs, {
      ...orgDoc,
      _id: orgDoc._id,
      inviteCode,
    })) as WixDocument;
  }

  const [userDocs, minerDocs, orderDocs, wishlistDocs, catalogDocs] = await Promise.all([
    queryAll(wixClient, COLLECTIONS.users),
    queryAll(wixClient, COLLECTIONS.miners),
    queryByField(wixClient, COLLECTIONS.orders, 'orgId', latestOrgDoc._id),
    queryByField(wixClient, COLLECTIONS.wishlist, 'orgId', latestOrgDoc._id),
    queryAll(wixClient, COLLECTIONS.catalog),
  ]);

  const miners = minerDocs.map(mapMiner);
  const bpByDiscord = new Map<string, number>();
  const bpByName = new Map<string, number>();
  for (const m of miners) {
    if (m.discordId) {
      bpByDiscord.set(
        m.discordId,
        Math.max(bpByDiscord.get(m.discordId) ?? 0, m.blueprintIds.length),
      );
    } else {
      const key = m.name.trim().toLowerCase();
      bpByName.set(key, Math.max(bpByName.get(key) ?? 0, m.blueprintIds.length));
    }
  }

  const org = mapOrgSummary(latestOrgDoc);
  const adminSet = new Set(org.adminDiscordIds ?? []);

  const members: OrgMemberInfo[] = userDocs
    .map(mapOrgUser)
    .filter((u) => !u.banned && u.orgIds.includes(org.id))
    .map((u) => {
      const role: OrgMemberInfo['role'] =
        u.discordId && u.discordId === org.ownerDiscordId
          ? 'founder'
          : u.discordId && adminSet.has(u.discordId)
            ? 'admin'
            : 'member';
      const blueprintCount =
        (u.discordId ? bpByDiscord.get(u.discordId) : undefined) ??
        bpByName.get(u.username.trim().toLowerCase()) ??
        0;
      return {
        id: u.id,
        discordId: u.discordId,
        username: u.username,
        avatarUrl: u.avatarUrl,
        role,
        blueprintCount,
        crafterScore: u.crafterScore ?? 0,
        createdAt: u.createdAt,
      };
    })
    .sort((a, b) => {
      const rank = { founder: 0, admin: 1, member: 2 };
      if (rank[a.role] !== rank[b.role]) return rank[a.role] - rank[b.role];
      return a.username.localeCompare(b.username);
    });

  // Compute Org Activity Dashboard stats
  const orgOrders = orderDocs.map(mapOrder).filter((o) => o.orgId === org.id);
  const orgWishlist = wishlistDocs.map(mapWishlist).filter((w) => w.orgId === org.id);
  const memberDiscordSet = new Set(members.map((m) => m.discordId).filter(Boolean));
  const memberNameSet = new Set(members.map((m) => m.username.trim().toLowerCase()));
  const coveredBpSet = new Set<string>();
  for (const m of miners) {
    if (
      m.discordId
        ? memberDiscordSet.has(m.discordId)
        : memberNameSet.has(m.name.trim().toLowerCase())
    ) {
      for (const bpId of m.blueprintIds) coveredBpSet.add(bpId);
    }
  }

  const crafterStatsMap = new Map<
    string,
    { username: string; discordId?: string; deliveredCount: number; thumbsUpCount: number; crafterScore: number }
  >();
  for (const m of members) {
    crafterStatsMap.set(m.username.trim().toLowerCase(), {
      username: m.username,
      discordId: m.discordId,
      deliveredCount: 0,
      thumbsUpCount: 0,
      crafterScore: m.crafterScore ?? 0,
    });
  }
  for (const o of orgOrders) {
    if (o.status === 'Delivered' && o.assignedCrafter) {
      const key = o.assignedCrafter.trim().toLowerCase();
      const entry = crafterStatsMap.get(key) ?? {
        username: o.assignedCrafter,
        discordId: o.assignedCrafterDiscordId,
        deliveredCount: 0,
        thumbsUpCount: 0,
        crafterScore: 0,
      };
      entry.deliveredCount += 1;
      if (o.thumbsUpGiven) entry.thumbsUpCount += 1;
      crafterStatsMap.set(key, entry);
    }
  }
  const topCrafters = Array.from(crafterStatsMap.values())
    .filter((c) => c.deliveredCount > 0 || c.crafterScore > 0)
    .sort((a, b) => b.crafterScore - a.crafterScore || b.deliveredCount - a.deliveredCount)
    .slice(0, 6);

  const totalCatalogCount = dedupeCatalog(catalogDocs.map(mapCatalogItem)).length;
  const { isFounder, canManage } = getOrgRole(
    latestOrgDoc,
    callerDiscordId,
    globalAdmin,
    callerOrgIds,
  );

  return {
    org: { ...org, memberCount: members.length },
    inviteCode,
    discordWebhookUrl: String(latestOrgDoc.discordWebhookUrl ?? '').trim(),
    members,
    stats: {
      totalOrders: orgOrders.length,
      activeOrders: orgOrders.filter((o) => o.status === 'Queued' || o.status === 'Claimed').length,
      craftedOrders: orgOrders.filter((o) => o.status === 'Crafted').length,
      deliveredOrders: orgOrders.filter((o) => o.status === 'Delivered').length,
      wishlistCount: orgWishlist.length,
      blueprintCoverageCount: coveredBpSet.size,
      totalCatalogCount,
      topCrafters,
    },
    isFounder: isFounder || globalAdmin,
    canManage,
  };
}

export default async function handler(req: Request): Promise<Response> {
  try {
    const wixClient = getWixServerClient();

    if (req.method === 'GET') {
      const url = new URL(req.url);
      const action = url.searchParams.get('action');

      if (action === 'manage') {
        const session = readSessionFromRequest(req);
        if (!session) {
          return jsonResponse({ error: 'Sign in with Discord first.' }, 401);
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

        const orgId = (url.searchParams.get('orgId') || '').trim();
        if (!orgId) {
          return jsonResponse({ error: 'orgId is required.' }, 400);
        }
        const orgDoc = (await wixClient.items.get(COLLECTIONS.orgs, orgId)) as WixDocument | null;
        if (!orgDoc) {
          return jsonResponse({ error: 'Org not found.' }, 404);
        }
        const globalAdmin = isAdminDiscordId(session.discordId);
        const { canManage } = getOrgRole(orgDoc, session.discordId, globalAdmin, user.orgIds);
        if (!canManage) {
          return jsonResponse(
            { error: 'Only the Org Founder or Org Admins can manage this org.' },
            403,
          );
        }
        const data = await buildOrgManageData(
          wixClient,
          orgDoc,
          session.discordId,
          globalAdmin,
          user.orgIds,
        );
        return jsonResponse(data);
      }

      const orgDocs = await queryAll(wixClient, COLLECTIONS.orgs);
      const allOrgs = orgDocs
        .map((doc) => mapOrgSummary(doc))
        .sort((a, b) => a.name.localeCompare(b.name));
      return jsonResponse({ orgs: allOrgs });
    }

    const session = readSessionFromRequest(req);
    if (!session) {
      return jsonResponse({ error: 'Sign in with Discord first.' }, 401);
    }

    const body = (await req.json()) as OrgsPostBody;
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

    const globalAdmin = isAdminDiscordId(session.discordId);

    if (body.action === 'create') {
      const cleanName = (body.name || '').trim();
      const cleanPassword = (body.password || '').trim();
      if (!cleanName || cleanName.length < 2 || cleanName.length > 80) {
        return jsonResponse({ error: 'Org name must be between 2 and 80 characters.' }, 400);
      }
      if (!cleanPassword || cleanPassword.length < 4) {
        return jsonResponse({ error: 'Org password must be at least 4 characters.' }, 400);
      }
      if (cleanPassword.length > MAX_ORG_PASSWORD_LENGTH) {
        return jsonResponse(
          { error: `Org password must be at most ${MAX_ORG_PASSWORD_LENGTH} characters.` },
          400,
        );
      }

      const existingOrgs = await queryAll(wixClient, COLLECTIONS.orgs);
      const duplicate = existingOrgs.find(
        (o) => String(o.name ?? '').trim().toLowerCase() === cleanName.toLowerCase(),
      );
      if (duplicate) {
        return jsonResponse(
          { error: `An org named "${cleanName}" already exists. Join it with its password instead.` },
          409,
        );
      }

      const createdOrgDoc = (await wixClient.items.insert(
        COLLECTIONS.orgs,
        toWixInsertRecord({
          title: cleanName,
          name: cleanName,
          passwordHash: hashOrgPassword(cleanPassword),
          ownerDiscordId: session.discordId,
          adminDiscordIds: [],
          inviteCode: generateInviteCode(),
          createdAt: new Date().toISOString(),
        }),
      )) as WixDocument;

      const org = mapOrgSummary(createdOrgDoc);
      const nextOrgIds = Array.from(new Set([...user.orgIds, org.id]));
      const updatedUserDoc = (await wixClient.items.update(COLLECTIONS.users, {
        ...userDoc,
        _id: userDoc._id,
        orgIds: nextOrgIds,
        activeOrgId: org.id,
      })) as Record<string, unknown>;

      // Notify system administrators whenever a new organization is created
      try {
        const adminIds = getAdminDiscordIds();
        if (adminIds.length > 0) {
          await pushUserNotifications(
            wixClient,
            { discordIds: adminIds },
            {
              kind: 'admin_org_created',
              message: `[SYS] New org created: ${cleanName} (founded by ${user.username})`,
              orgId: org.id,
              orgName: org.name,
            },
          );
        }
      } catch (notifyErr) {
        console.error('[orgs] Admin org-created notify failed:', notifyErr);
      }

      return jsonResponse({ org, user: mapOrgUser(updatedUserDoc) }, 201);
    }

    if (body.action === 'join') {
      const orgId = (body.orgId || '').trim();
      const password = (body.password || '').trim();
      if (!orgId) {
        return jsonResponse({ error: 'Select an org to join.' }, 400);
      }
      if (password.length > MAX_ORG_PASSWORD_LENGTH) {
        return jsonResponse({ error: 'Incorrect org password.' }, 403);
      }

      const orgDoc = (await wixClient.items.get(COLLECTIONS.orgs, orgId)) as WixDocument | null;
      if (!orgDoc) {
        return jsonResponse({ error: 'Selected org was not found.' }, 404);
      }

      const storedHash = String(orgDoc.passwordHash ?? '');
      if (!verifyOrgPassword(password, storedHash)) {
        return jsonResponse({ error: 'Incorrect org password.' }, 403);
      }

      const org = mapOrgSummary(orgDoc);
      const wasAlreadyMember = user.orgIds.includes(org.id);
      const nextOrgIds = Array.from(new Set([...user.orgIds, org.id]));
      const updatedUserDoc = (await wixClient.items.update(COLLECTIONS.users, {
        ...userDoc,
        _id: userDoc._id,
        orgIds: nextOrgIds,
        activeOrgId: org.id,
      })) as Record<string, unknown>;

      if (!wasAlreadyMember) {
        const recipients = [org.ownerDiscordId, ...(org.adminDiscordIds ?? [])].filter(Boolean);
        await pushUserNotifications(
          wixClient,
          { discordIds: recipients },
          {
            kind: 'member_joined',
            message: `${user.username} joined ${org.name}.`,
            orgId: org.id,
            orgName: org.name,
          },
          user.discordId,
        );
        await sendOrgDiscordWebhook(wixClient, org.id, {
          title: '👋 New Org Member',
          description: `**${user.username}** joined **${org.name}**.`,
          color: 0x6366f1,
        });
      }

      return jsonResponse({ org, user: mapOrgUser(updatedUserDoc) });
    }

    if (body.action === 'joinByInvite') {
      const inviteCode = (body.inviteCode || '').trim();
      if (!inviteCode) {
        return jsonResponse({ error: 'Invalid invite link.' }, 400);
      }

      const allOrgDocs = await queryAll(wixClient, COLLECTIONS.orgs);
      const targetDoc = allOrgDocs.find((o) => String(o.inviteCode ?? '').trim() === inviteCode);
      if (!targetDoc) {
        return jsonResponse(
          { error: 'This org invite link is invalid or has been reset by an admin.' },
          404,
        );
      }

      const org = mapOrgSummary(targetDoc);
      const wasAlreadyMember = user.orgIds.includes(org.id);
      const nextOrgIds = Array.from(new Set([...user.orgIds, org.id]));
      const updatedUserDoc = (await wixClient.items.update(COLLECTIONS.users, {
        ...userDoc,
        _id: userDoc._id,
        orgIds: nextOrgIds,
        activeOrgId: org.id,
      })) as Record<string, unknown>;

      if (!wasAlreadyMember) {
        const recipients = [org.ownerDiscordId, ...(org.adminDiscordIds ?? [])].filter(Boolean);
        await pushUserNotifications(
          wixClient,
          { discordIds: recipients },
          {
            kind: 'member_joined',
            message: `${user.username} joined ${org.name} via invite link.`,
            orgId: org.id,
            orgName: org.name,
          },
          user.discordId,
        );
        await sendOrgDiscordWebhook(wixClient, org.id, {
          title: '👋 New Org Member',
          description: `**${user.username}** joined **${org.name}** via invite link.`,
          color: 0x6366f1,
        });
      }

      return jsonResponse({ org, user: mapOrgUser(updatedUserDoc) });
    }

    if (body.action === 'switch') {
      const orgId = (body.orgId || '').trim();
      if (!user.orgIds.includes(orgId)) {
        return jsonResponse({ error: 'You are not a member of that org.' }, 403);
      }
      const updatedUserDoc = (await wixClient.items.update(COLLECTIONS.users, {
        ...userDoc,
        _id: userDoc._id,
        activeOrgId: orgId,
      })) as Record<string, unknown>;
      return jsonResponse({ user: mapOrgUser(updatedUserDoc) });
    }

    if (body.action === 'leave') {
      const orgId = (body.orgId || '').trim();
      if (!orgId) {
        return jsonResponse({ error: 'orgId is required.' }, 400);
      }

      const orgDoc = (await wixClient.items.get(COLLECTIONS.orgs, orgId)) as WixDocument | null;
      if (orgDoc) {
        const ownerId = String(orgDoc.ownerDiscordId ?? '');
        if (ownerId && ownerId === user.discordId) {
          return jsonResponse(
            { error: 'The Org Founder cannot leave until ownership is transferred to another member.' },
            400,
          );
        }
        const adminIds = parseJsonArray<string>(orgDoc.adminDiscordIds, []);
        if (adminIds.includes(user.discordId)) {
          await wixClient.items.update(COLLECTIONS.orgs, {
            ...orgDoc,
            _id: orgDoc._id,
            adminDiscordIds: adminIds.filter((id) => id !== user.discordId),
          });
        }
      }

      const nextOrgIds = user.orgIds.filter((id) => id !== orgId);
      const nextActive =
        user.activeOrgId === orgId ? (nextOrgIds[0] ?? '') : (user.activeOrgId ?? '');
      const updatedUserDoc = (await wixClient.items.update(COLLECTIONS.users, {
        ...userDoc,
        _id: userDoc._id,
        orgIds: nextOrgIds,
        activeOrgId: nextActive,
      })) as Record<string, unknown>;
      await reconcileOrphanedOrgOrders(wixClient, [orgId]);
      return jsonResponse({ user: mapOrgUser(updatedUserDoc) });
    }

    // --- ORG MANAGEMENT ACTIONS (Founder / Org Admin / Global Admin) ---
    const orgId = (body.orgId || '').trim();
    if (!orgId) {
      return jsonResponse({ error: 'orgId is required.' }, 400);
    }
    const orgDoc = (await wixClient.items.get(COLLECTIONS.orgs, orgId)) as WixDocument | null;
    if (!orgDoc) {
      return jsonResponse({ error: 'Org not found.' }, 404);
    }
    const roleInfo = getOrgRole(orgDoc, session.discordId, globalAdmin, user.orgIds);
    if (!roleInfo.canManage) {
      return jsonResponse(
        { error: 'Only the Org Founder or Org Admins can manage this org.' },
        403,
      );
    }

    if (body.action === 'regenerateInvite') {
      const updatedOrg = (await wixClient.items.update(COLLECTIONS.orgs, {
        ...orgDoc,
        _id: orgDoc._id,
        inviteCode: generateInviteCode(),
      })) as WixDocument;

      const data = await buildOrgManageData(
        wixClient,
        updatedOrg,
        session.discordId,
        globalAdmin,
        user.orgIds,
      );
      return jsonResponse(data);
    }

    if (body.action === 'kickMember') {
      const targetUserId = (body.userId || '').trim();
      if (!targetUserId) {
        return jsonResponse({ error: 'userId is required.' }, 400);
      }
      const targetDoc = (await wixClient.items.get(
        COLLECTIONS.users,
        targetUserId,
      )) as WixDocument | null;
      if (!targetDoc) {
        return jsonResponse({ error: 'Member not found.' }, 404);
      }
      const targetUser = mapOrgUser(targetDoc);
      const ownerId = String(orgDoc.ownerDiscordId ?? '');
      const adminIds = parseJsonArray<string>(orgDoc.adminDiscordIds, []);

      if (targetUser.discordId && targetUser.discordId === ownerId) {
        return jsonResponse({ error: 'Cannot boot the Org Founder.' }, 400);
      }
      if (
        !roleInfo.isFounder &&
        !globalAdmin &&
        targetUser.discordId &&
        adminIds.includes(targetUser.discordId)
      ) {
        return jsonResponse({ error: 'Only the Org Founder can boot another Org Admin.' }, 403);
      }

      const nextOrgIds = targetUser.orgIds.filter((id) => id !== orgId);
      const nextActive =
        targetUser.activeOrgId === orgId ? (nextOrgIds[0] ?? '') : (targetUser.activeOrgId ?? '');

      await wixClient.items.update(COLLECTIONS.users, {
        ...targetDoc,
        _id: targetDoc._id,
        orgIds: nextOrgIds,
        activeOrgId: nextActive,
      });

      // Also strip Org Admin rights if they had them
      let latestOrgDoc = orgDoc;
      if (targetUser.discordId && adminIds.includes(targetUser.discordId)) {
        latestOrgDoc = (await wixClient.items.update(COLLECTIONS.orgs, {
          ...orgDoc,
          _id: orgDoc._id,
          adminDiscordIds: adminIds.filter((id) => id !== targetUser.discordId),
        })) as WixDocument;
      }

      await reconcileOrphanedOrgOrders(wixClient, [orgId]);

      const data = await buildOrgManageData(
        wixClient,
        latestOrgDoc,
        session.discordId,
        globalAdmin,
        user.orgIds,
      );
      return jsonResponse(data);
    }

    if (body.action === 'setOrgAdmin') {
      if (!roleInfo.isFounder && !globalAdmin) {
        return jsonResponse(
          { error: 'Only the Org Founder can grant or revoke Org Admin rights.' },
          403,
        );
      }
      const targetDiscordId = (body.discordId || '').trim();
      if (!targetDiscordId) {
        return jsonResponse({ error: 'discordId is required.' }, 400);
      }
      if (targetDiscordId === String(orgDoc.ownerDiscordId ?? '')) {
        return jsonResponse({ error: 'The Org Founder already has full control.' }, 400);
      }
      if (body.isOrgAdmin) {
        const activeMember = await isActiveOrgMember(wixClient, orgId, targetDiscordId);
        if (!activeMember) {
          return jsonResponse(
            { error: 'Target user must be an active member of this org.' },
            400,
          );
        }
      }
      const currentAdmins = parseJsonArray<string>(orgDoc.adminDiscordIds, []);
      const nextAdmins = body.isOrgAdmin
        ? Array.from(new Set([...currentAdmins, targetDiscordId]))
        : currentAdmins.filter((id) => id !== targetDiscordId);

      const updatedOrg = (await wixClient.items.update(COLLECTIONS.orgs, {
        ...orgDoc,
        _id: orgDoc._id,
        adminDiscordIds: nextAdmins,
      })) as WixDocument;

      const data = await buildOrgManageData(
        wixClient,
        updatedOrg,
        session.discordId,
        globalAdmin,
        user.orgIds,
      );
      return jsonResponse(data);
    }

    if (body.action === 'transferOwnership') {
      if (!roleInfo.isFounder && !globalAdmin) {
        return jsonResponse({ error: 'Only the Org Founder can transfer ownership.' }, 403);
      }
      const targetDiscordId = (body.targetDiscordId || '').trim();
      if (!targetDiscordId) {
        return jsonResponse({ error: 'Select a member to transfer ownership to.' }, 400);
      }
      const prevOwner = String(orgDoc.ownerDiscordId ?? '');
      if (targetDiscordId === prevOwner) {
        return jsonResponse({ error: 'That member is already the Org Founder.' }, 400);
      }

      const activeMember = await isActiveOrgMember(wixClient, orgId, targetDiscordId);
      if (!activeMember) {
        return jsonResponse(
          { error: 'Target user must be an active member of this org.' },
          400,
        );
      }

      // Keep previous founder as an Org Admin, remove new founder from adminDiscordIds
      const currentAdmins = parseJsonArray<string>(orgDoc.adminDiscordIds, []);
      const nextAdmins = Array.from(
        new Set([
          ...currentAdmins.filter((id) => id !== targetDiscordId),
          ...(prevOwner ? [prevOwner] : []),
        ]),
      );

      const updatedOrg = (await wixClient.items.update(COLLECTIONS.orgs, {
        ...orgDoc,
        _id: orgDoc._id,
        ownerDiscordId: targetDiscordId,
        adminDiscordIds: nextAdmins,
      })) as WixDocument;

      const data = await buildOrgManageData(
        wixClient,
        updatedOrg,
        session.discordId,
        globalAdmin,
        user.orgIds,
      );
      return jsonResponse(data);
    }

    if (body.action === 'updateOrgSettings') {
      const nextBio =
        body.bio !== undefined ? String(body.bio).trim().slice(0, 280) : String(orgDoc.bio ?? '');
      const nextLogoUrl =
        body.logoUrl !== undefined
          ? String(body.logoUrl).trim().slice(0, 500)
          : String(orgDoc.logoUrl ?? '');
      const nextWebhook =
        body.discordWebhookUrl !== undefined
          ? String(body.discordWebhookUrl).trim()
          : String(orgDoc.discordWebhookUrl ?? '');

      if (nextLogoUrl && !/^https?:\/\//i.test(nextLogoUrl)) {
        return jsonResponse({ error: 'Logo URL must start with https:// or http://' }, 400);
      }
      if (!isValidDiscordWebhookUrl(nextWebhook)) {
        return jsonResponse(
          { error: 'Enter a valid Discord Webhook URL (https://discord.com/api/webhooks/...).' },
          400,
        );
      }

      let nextPasswordHash = String(orgDoc.passwordHash ?? '');
      if (body.newPassword && body.newPassword.trim()) {
        if (!roleInfo.isFounder && !globalAdmin) {
          return jsonResponse(
            { error: 'Only the Org Founder can change the org join password.' },
            403,
          );
        }
        const cleanPw = body.newPassword.trim();
        if (cleanPw.length < 4) {
          return jsonResponse({ error: 'Org password must be at least 4 characters.' }, 400);
        }
        if (cleanPw.length > MAX_ORG_PASSWORD_LENGTH) {
          return jsonResponse(
            { error: `Org password must be at most ${MAX_ORG_PASSWORD_LENGTH} characters.` },
            400,
          );
        }
        nextPasswordHash = hashOrgPassword(cleanPw);
      }

      const updatedOrg = (await wixClient.items.update(COLLECTIONS.orgs, {
        ...orgDoc,
        _id: orgDoc._id,
        bio: nextBio,
        logoUrl: nextLogoUrl,
        discordWebhookUrl: nextWebhook,
        passwordHash: nextPasswordHash,
      })) as WixDocument;

      const data = await buildOrgManageData(
        wixClient,
        updatedOrg,
        session.discordId,
        globalAdmin,
        user.orgIds,
      );
      return jsonResponse(data);
    }

    if (body.action === 'testWebhook') {
      const webhookUrl = String(orgDoc.discordWebhookUrl ?? '').trim();
      if (!webhookUrl || !isValidDiscordWebhookUrl(webhookUrl)) {
        return jsonResponse(
          { error: 'Save a valid Discord Webhook URL first before sending a test.' },
          400,
        );
      }
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'OrgForge',
          allowed_mentions: { parse: [], users: [] },
          embeds: [
            {
              title: '✅ #OrgForge Webhook Connected!',
              description: `**${String(orgDoc.name ?? 'Your Org')}** is now linked to OrgForge. New orders, crafted pickup alerts, wishlist unlocks, and new member joins will post right here.`,
              color: 0x10b981,
              timestamp: new Date().toISOString(),
            },
          ],
        }),
      });
      if (!res.ok) {
        console.error('[orgs] Discord test webhook failed with HTTP status:', res.status);
        return jsonResponse(
          { error: 'Discord webhook test failed. Double-check the webhook URL.' },
          502,
        );
      }
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: 'Unsupported org action.' }, 400);
  } catch (err) {
    console.error('[orgs] Error:', err);
    return jsonResponse({ error: 'Org operation failed.' }, 500);
  }
}

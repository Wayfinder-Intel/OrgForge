import crypto from 'node:crypto';
import type { OrgManageData, OrgMemberInfo } from '../../src/types/ops';
import {
  hashOrgPassword,
  isAdminDiscordId,
  jsonResponse,
  readSessionFromRequest,
  verifyOrgPassword,
} from './_lib/session';
import {
  COLLECTIONS,
  findOrCreateDiscordUser,
  getWixServerClient,
  mapMiner,
  mapOrgSummary,
  mapOrgUser,
  parseJsonArray,
  pushUserNotifications,
  queryAll,
  reconcileOrphanedOrgOrders,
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
    | 'transferOwnership';
  name?: string;
  orgId?: string;
  password?: string;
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
  orgDoc: Record<string, unknown>,
  discordId: string,
  globalAdmin: boolean,
): { isFounder: boolean; isOrgAdmin: boolean; canManage: boolean } {
  const ownerId = String(orgDoc.ownerDiscordId ?? '');
  const adminIds = parseJsonArray<string>(orgDoc.adminDiscordIds, []);
  const isFounder = Boolean(discordId && ownerId === discordId);
  const isOrgAdmin = Boolean(discordId && adminIds.includes(discordId));
  return {
    isFounder,
    isOrgAdmin,
    canManage: isFounder || isOrgAdmin || globalAdmin,
  };
}

async function buildOrgManageData(
  wixClient: ReturnType<typeof getWixServerClient>,
  orgDoc: Record<string, unknown> & { _id: string },
  callerDiscordId: string,
  globalAdmin: boolean,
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
    })) as Record<string, unknown> & { _id: string };
  }

  const [userDocs, minerDocs] = await Promise.all([
    queryAll(wixClient, COLLECTIONS.users),
    queryAll(wixClient, COLLECTIONS.miners),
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
    }
    const key = m.name.trim().toLowerCase();
    bpByName.set(key, Math.max(bpByName.get(key) ?? 0, m.blueprintIds.length));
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
        createdAt: u.createdAt,
      };
    })
    .sort((a, b) => {
      const rank = { founder: 0, admin: 1, member: 2 };
      if (rank[a.role] !== rank[b.role]) return rank[a.role] - rank[b.role];
      return a.username.localeCompare(b.username);
    });

  const { isFounder, canManage } = getOrgRole(latestOrgDoc, callerDiscordId, globalAdmin);

  return {
    org,
    inviteCode,
    members,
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
        const orgId = (url.searchParams.get('orgId') || '').trim();
        if (!orgId) {
          return jsonResponse({ error: 'orgId is required.' }, 400);
        }
        const orgDoc = (await wixClient.items.get(COLLECTIONS.orgs, orgId)) as
          | (Record<string, unknown> & { _id: string })
          | null;
        if (!orgDoc) {
          return jsonResponse({ error: 'Org not found.' }, 404);
        }
        const globalAdmin = isAdminDiscordId(session.discordId);
        const { canManage } = getOrgRole(orgDoc, session.discordId, globalAdmin);
        if (!canManage) {
          return jsonResponse(
            { error: 'Only the Org Founder or Org Admins can manage this org.' },
            403,
          );
        }
        const data = await buildOrgManageData(wixClient, orgDoc, session.discordId, globalAdmin);
        return jsonResponse(data);
      }

      const orgDocs = await queryAll(wixClient, COLLECTIONS.orgs);
      const allOrgs = orgDocs
        .map(mapOrgSummary)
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
      if (!cleanName || cleanName.length < 2) {
        return jsonResponse({ error: 'Org name must be at least 2 characters.' }, 400);
      }
      if (!cleanPassword || cleanPassword.length < 4) {
        return jsonResponse({ error: 'Org password must be at least 4 characters.' }, 400);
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

      const createdOrgDoc = (await wixClient.items.insert(COLLECTIONS.orgs, {
        title: cleanName,
        name: cleanName,
        passwordHash: hashOrgPassword(cleanPassword),
        ownerDiscordId: session.discordId,
        adminDiscordIds: [],
        inviteCode: generateInviteCode(),
        createdAt: new Date().toISOString(),
      } as never)) as Record<string, unknown> & { _id: string };

      const org = mapOrgSummary(createdOrgDoc);
      const nextOrgIds = Array.from(new Set([...user.orgIds, org.id]));
      const updatedUserDoc = (await wixClient.items.update(COLLECTIONS.users, {
        ...userDoc,
        _id: userDoc._id,
        orgIds: nextOrgIds,
        activeOrgId: org.id,
      })) as Record<string, unknown>;

      return jsonResponse({ org, user: mapOrgUser(updatedUserDoc) }, 201);
    }

    if (body.action === 'join') {
      const orgId = (body.orgId || '').trim();
      const password = (body.password || '').trim();
      if (!orgId) {
        return jsonResponse({ error: 'Select an org to join.' }, 400);
      }

      const orgDoc = (await wixClient.items.get(COLLECTIONS.orgs, orgId)) as
        | (Record<string, unknown> & { _id: string })
        | null;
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
    const orgDoc = (await wixClient.items.get(COLLECTIONS.orgs, orgId)) as
      | (Record<string, unknown> & { _id: string })
      | null;
    if (!orgDoc) {
      return jsonResponse({ error: 'Org not found.' }, 404);
    }
    const roleInfo = getOrgRole(orgDoc, session.discordId, globalAdmin);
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
      })) as Record<string, unknown> & { _id: string };

      const data = await buildOrgManageData(wixClient, updatedOrg, session.discordId, globalAdmin);
      return jsonResponse(data);
    }

    if (body.action === 'kickMember') {
      const targetUserId = (body.userId || '').trim();
      if (!targetUserId) {
        return jsonResponse({ error: 'userId is required.' }, 400);
      }
      const targetDoc = (await wixClient.items.get(COLLECTIONS.users, targetUserId)) as
        | (Record<string, unknown> & { _id: string })
        | null;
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
        })) as Record<string, unknown> & { _id: string };
      }

      await reconcileOrphanedOrgOrders(wixClient, [orgId]);

      const data = await buildOrgManageData(wixClient, latestOrgDoc, session.discordId, globalAdmin);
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
      const currentAdmins = parseJsonArray<string>(orgDoc.adminDiscordIds, []);
      const nextAdmins = body.isOrgAdmin
        ? Array.from(new Set([...currentAdmins, targetDiscordId]))
        : currentAdmins.filter((id) => id !== targetDiscordId);

      const updatedOrg = (await wixClient.items.update(COLLECTIONS.orgs, {
        ...orgDoc,
        _id: orgDoc._id,
        adminDiscordIds: nextAdmins,
      })) as Record<string, unknown> & { _id: string };

      const data = await buildOrgManageData(wixClient, updatedOrg, session.discordId, globalAdmin);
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

      // Keep previous founder as an Org Admin, remove new founder from adminDiscordIds
      const currentAdmins = parseJsonArray<string>(orgDoc.adminDiscordIds, []);
      const nextAdmins = Array.from(
        new Set([...currentAdmins.filter((id) => id !== targetDiscordId), ...(prevOwner ? [prevOwner] : [])]),
      );

      const updatedOrg = (await wixClient.items.update(COLLECTIONS.orgs, {
        ...orgDoc,
        _id: orgDoc._id,
        ownerDiscordId: targetDiscordId,
        adminDiscordIds: nextAdmins,
      })) as Record<string, unknown> & { _id: string };

      const data = await buildOrgManageData(wixClient, updatedOrg, session.discordId, globalAdmin);
      return jsonResponse(data);
    }

    return jsonResponse({ error: 'Unsupported org action.' }, 400);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Org operation failed.' },
      500,
    );
  }
}

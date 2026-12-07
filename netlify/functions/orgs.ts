import {
  hashOrgPassword,
  jsonResponse,
  readSessionFromRequest,
  verifyOrgPassword,
} from './_lib/session';
import {
  COLLECTIONS,
  findOrCreateDiscordUser,
  getWixServerClient,
  mapOrgSummary,
  mapOrgUser,
  queryAll,
} from './_lib/wixServer';

interface OrgsPostBody {
  action: 'create' | 'join' | 'switch' | 'leave';
  name?: string;
  orgId?: string;
  password?: string;
}

export default async function handler(req: Request): Promise<Response> {
  try {
    const wixClient = getWixServerClient();

    if (req.method === 'GET') {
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
      const nextOrgIds = Array.from(new Set([...user.orgIds, org.id]));
      const updatedUserDoc = (await wixClient.items.update(COLLECTIONS.users, {
        ...userDoc,
        _id: userDoc._id,
        orgIds: nextOrgIds,
        activeOrgId: org.id,
      })) as Record<string, unknown>;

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
      return jsonResponse({ user: mapOrgUser(updatedUserDoc) });
    }

    return jsonResponse({ error: 'Unsupported org action.' }, 400);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Org operation failed.' },
      500,
    );
  }
}

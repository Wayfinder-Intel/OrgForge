import {
  isAdminDiscordId,
  jsonResponse,
  readSessionFromRequest,
} from './_lib/session';
import {
  COLLECTIONS,
  findOrCreateDiscordUser,
  getWixServerClient,
  mapOrgSummary,
  parseJsonArray,
  queryAll,
} from './_lib/wixServer';

export default async function handler(req: Request): Promise<Response> {
  try {
    const wixClient = getWixServerClient();
    const [orgDocs, userDocs] = await Promise.all([
      queryAll(wixClient, COLLECTIONS.orgs),
      queryAll(wixClient, COLLECTIONS.users),
    ]);
    const memberCountByOrg = new Map<string, number>();
    for (const u of userDocs) {
      if (Boolean(u.banned)) continue;
      const orgIds = parseJsonArray<string>(u.orgIds, []);
      for (const oid of orgIds) {
        const key = String(oid);
        memberCountByOrg.set(key, (memberCountByOrg.get(key) ?? 0) + 1);
      }
    }
    const allOrgs = orgDocs
      .map((doc) => mapOrgSummary(doc, memberCountByOrg.get(doc._id) ?? 0))
      .sort((a, b) => a.name.localeCompare(b.name));

    const session = readSessionFromRequest(req);
    if (!session) {
      return jsonResponse({
        user: null,
        isAdmin: false,
        memberOrgs: [],
        allOrgs,
      });
    }

    const { user } = await findOrCreateDiscordUser(
      wixClient,
      session.discordId,
      session.username,
      session.avatarUrl,
    );

    const memberSet = new Set(user.orgIds);
    const memberOrgs = user.banned ? [] : allOrgs.filter((o) => memberSet.has(o.id));

    return jsonResponse({
      user,
      isAdmin: !user.banned && isAdminDiscordId(session.discordId),
      memberOrgs,
      allOrgs,
    });
  } catch (err) {
    console.error('[auth-me] Error:', err);
    return jsonResponse({ error: 'Failed to load session.' }, 500);
  }
}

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
  queryAll,
} from './_lib/wixServer';

export default async function handler(req: Request): Promise<Response> {
  try {
    const wixClient = getWixServerClient();
    const orgDocs = await queryAll(wixClient, COLLECTIONS.orgs);
    const allOrgs = orgDocs
      .map(mapOrgSummary)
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
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Failed to load session.' },
      500,
    );
  }
}

import {
  OAUTH_STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  buildCookieHeader,
  getAdminDiscordIds,
  getRequestOrigin,
  isSecureOrigin,
  jsonResponse,
  parseCookies,
  sanitizeReturnTo,
  signSessionToken,
} from './_lib/session';
import {
  COLLECTIONS,
  findOrCreateDiscordUser,
  getWixServerClient,
  parseJsonArray,
  pushUserNotifications,
  queryAll,
} from './_lib/wixServer';

interface DiscordTokenResponse {
  access_token: string;
  token_type: string;
}

interface DiscordUserResponse {
  id: string;
  username: string;
  global_name?: string | null;
  avatar?: string | null;
}

export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const cookies = parseCookies(req);
  const expectedState = cookies[OAUTH_STATE_COOKIE_NAME];

  if (!code || !state || !expectedState || state !== expectedState) {
    return jsonResponse({ error: 'Invalid or expired Discord OAuth state.' }, 400);
  }

  const clientId = (process.env.DISCORD_CLIENT_ID || '').trim();
  const clientSecret = (process.env.DISCORD_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) {
    console.error('[auth-callback] DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET are not configured.');
    return jsonResponse({ error: 'Authentication service is not configured.' }, 500);
  }

  const origin = getRequestOrigin(req);
  const redirectUri = `${origin}/api/auth/callback`;

  try {
    const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
      }),
    });

    if (!tokenRes.ok) {
      const detail = await tokenRes.text().catch(() => '');
      console.error('[auth-callback] Discord token exchange failed:', tokenRes.status, detail);
      return jsonResponse({ error: 'Discord authentication failed. Please try again.' }, 502);
    }

    const tokenData = (await tokenRes.json()) as DiscordTokenResponse;

    const userRes = await fetch('https://discord.com/api/users/@me', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!userRes.ok) {
      console.error('[auth-callback] Failed to fetch Discord user profile:', userRes.status);
      return jsonResponse({ error: 'Failed to fetch Discord user profile.' }, 502);
    }

    const discordUser = (await userRes.json()) as DiscordUserResponse;
    const displayName = (discordUser.global_name || discordUser.username || 'Pilot').trim();
    const avatarUrl = discordUser.avatar
      ? `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.png?size=64`
      : undefined;

    const wixClient = getWixServerClient();
    const { doc: userDoc, user, isNew } = await findOrCreateDiscordUser(
      wixClient,
      discordUser.id,
      displayName,
      avatarUrl,
    );

    // Notify system administrators whenever a pilot signs in to OrgForge for the first time
    if (isNew) {
      try {
        const adminIds = getAdminDiscordIds().filter((id) => id !== discordUser.id);
        if (adminIds.length > 0) {
          await pushUserNotifications(
            wixClient,
            { discordIds: adminIds },
            {
              kind: 'admin_user_signup',
              message: `[SYS] New pilot signed in for the first time: ${displayName}`,
            },
          );
        }
      } catch (notifyErr) {
        console.error('[auth-callback] Admin first-signin notify failed:', notifyErr);
      }
    }

    const isHttps = isSecureOrigin(origin);
    const pendingInvite = (cookies['orgforge_pending_invite'] || '').trim();
    let joinedOrgName = '';

    // Auto-join org directly on the server when arriving from a passwordless ?invite=<code> link
    if (pendingInvite && !user.banned) {
      try {
        const orgDocs = await queryAll(wixClient, COLLECTIONS.orgs);
        const matchedOrg = orgDocs.find(
          (o) => String(o.inviteCode ?? '').trim() === pendingInvite,
        );
        if (matchedOrg) {
          const matchedOrgId = String(matchedOrg._id);
          const currentOrgIds = parseJsonArray<string>(userDoc.orgIds, []);
          const nextOrgIds = currentOrgIds.includes(matchedOrgId)
            ? currentOrgIds
            : [...currentOrgIds, matchedOrgId];
          await wixClient.items.update(COLLECTIONS.users, {
            ...userDoc,
            _id: userDoc._id,
            orgIds: nextOrgIds,
            activeOrgId: matchedOrgId,
          });
          joinedOrgName = String(matchedOrg.name ?? matchedOrg.title ?? 'your org');
        }
      } catch (inviteErr) {
        console.error('[auth-callback] Auto-join invite failed:', inviteErr);
      }
    }

    const sessionToken = signSessionToken({
      discordId: discordUser.id,
      username: displayName,
      avatarUrl,
    });

    const rawReturnTo = (cookies['orgforge_return_to'] || '').trim();
    const safeReturnTo = sanitizeReturnTo(rawReturnTo, origin, '/');
    const redirectBase = new URL(safeReturnTo, origin);
    const expectedOrigin = new URL(origin).origin;
    const safeFinalUrl =
      redirectBase.origin === expectedOrigin && !redirectBase.pathname.startsWith('//')
        ? redirectBase
        : new URL('/', origin);

    if (joinedOrgName) {
      safeFinalUrl.searchParams.set('joinedOrg', joinedOrgName);
    } else if (pendingInvite) {
      safeFinalUrl.searchParams.set('invite', pendingInvite);
    }

    const headers = new Headers();
    headers.set('Location', safeFinalUrl.pathname + safeFinalUrl.search + safeFinalUrl.hash);
    headers.append(
      'Set-Cookie',
      buildCookieHeader(SESSION_COOKIE_NAME, sessionToken, {
        maxAge: 60 * 60 * 24 * 30,
        isHttps,
      }),
    );
    headers.append(
      'Set-Cookie',
      buildCookieHeader(OAUTH_STATE_COOKIE_NAME, '', { maxAge: 0, isHttps }),
    );
    if (pendingInvite) {
      headers.append(
        'Set-Cookie',
        buildCookieHeader('orgforge_pending_invite', '', { maxAge: 0, isHttps }),
      );
    }
    if (rawReturnTo) {
      headers.append(
        'Set-Cookie',
        buildCookieHeader('orgforge_return_to', '', { maxAge: 0, isHttps }),
      );
    }

    return new Response(null, { status: 302, headers });
  } catch (err) {
    console.error('[auth-callback] Error:', err);
    return jsonResponse({ error: 'Discord login failed.' }, 500);
  }
}

import crypto from 'node:crypto';
import {
  OAUTH_STATE_COOKIE_NAME,
  buildCookieHeader,
  getRequestOrigin,
  isSecureOrigin,
  jsonResponse,
  sanitizeReturnTo,
} from './_lib/session';

export default async function handler(req: Request): Promise<Response> {
  const clientId = (process.env.DISCORD_CLIENT_ID || '').trim();
  if (!clientId) {
    console.error('[auth-discord] DISCORD_CLIENT_ID is not configured.');
    return jsonResponse({ error: 'Authentication service is not configured.' }, 500);
  }

  const origin = getRequestOrigin(req);
  const reqUrl = new URL(req.url);
  const pendingInvite = (reqUrl.searchParams.get('invite') || '').trim();
  const rawReturnTo = (reqUrl.searchParams.get('returnTo') || '').trim();
  const safeReturnTo = sanitizeReturnTo(rawReturnTo, origin, '');
  const redirectUri = `${origin}/api/auth/callback`;
  const state = crypto.randomBytes(16).toString('hex');

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'identify',
    state,
  });

  const isHttps = isSecureOrigin(origin);
  const headers = new Headers();
  headers.set('Location', `https://discord.com/oauth2/authorize?${params.toString()}`);
  headers.append(
    'Set-Cookie',
    buildCookieHeader(OAUTH_STATE_COOKIE_NAME, state, {
      maxAge: 600,
      isHttps,
    }),
  );
  if (pendingInvite) {
    headers.append(
      'Set-Cookie',
      buildCookieHeader('orgforge_pending_invite', pendingInvite, {
        maxAge: 600,
        isHttps,
      }),
    );
  }
  if (safeReturnTo) {
    headers.append(
      'Set-Cookie',
      buildCookieHeader('orgforge_return_to', safeReturnTo, {
        maxAge: 600,
        isHttps,
      }),
    );
  }

  return new Response(null, { status: 302, headers });
}

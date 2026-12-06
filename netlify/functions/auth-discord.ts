import crypto from 'node:crypto';
import {
  OAUTH_STATE_COOKIE_NAME,
  buildCookieHeader,
  getRequestOrigin,
  jsonResponse,
} from './_lib/session';

export default async function handler(req: Request): Promise<Response> {
  const clientId = (process.env.DISCORD_CLIENT_ID || '').trim();
  if (!clientId) {
    return jsonResponse(
      { error: 'DISCORD_CLIENT_ID is not configured on this Netlify site.' },
      500,
    );
  }

  const origin = getRequestOrigin(req);
  const redirectUri = `${origin}/api/auth/callback`;
  const state = crypto.randomBytes(16).toString('hex');

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'identify',
    state,
  });

  const isHttps = origin.startsWith('https://');

  return new Response(null, {
    status: 302,
    headers: {
      Location: `https://discord.com/oauth2/authorize?${params.toString()}`,
      'Set-Cookie': buildCookieHeader(OAUTH_STATE_COOKIE_NAME, state, {
        maxAge: 600,
        isHttps,
      }),
    },
  });
}

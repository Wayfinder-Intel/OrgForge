import {
  SESSION_COOKIE_NAME,
  buildCookieHeader,
  getRequestOrigin,
  isSecureOrigin,
  jsonResponse,
} from './_lib/session';

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405, { Allow: 'POST' });
  }
  const isHttps = isSecureOrigin(getRequestOrigin(req));
  return jsonResponse(
    { ok: true },
    200,
    {
      'Set-Cookie': buildCookieHeader(SESSION_COOKIE_NAME, '', {
        maxAge: 0,
        isHttps,
      }),
    },
  );
}

import {
  SESSION_COOKIE_NAME,
  buildCookieHeader,
  getRequestOrigin,
  jsonResponse,
} from './_lib/session';

export default async function handler(req: Request): Promise<Response> {
  const isHttps = getRequestOrigin(req).startsWith('https://');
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

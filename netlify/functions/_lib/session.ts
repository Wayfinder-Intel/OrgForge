import crypto from 'node:crypto';

export const SESSION_COOKIE_NAME = 'orgforge_session';
export const OAUTH_STATE_COOKIE_NAME = 'orgforge_oauth_state';
export const MAX_ORG_PASSWORD_LENGTH = 128;

export interface SessionPayload {
  discordId: string;
  username: string;
  avatarUrl?: string;
  exp: number; // unix seconds
}

function getSessionSecret(): string {
  const secret = (process.env.SESSION_SECRET || '').trim();
  if (!secret || secret.length < 16) {
    throw new Error('SESSION_SECRET environment variable must be set (16+ characters).');
  }
  return secret;
}

export function getAdminDiscordIds(): string[] {
  const raw = (process.env.ADMIN_DISCORD_IDS || '').trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isAdminDiscordId(discordId: string): boolean {
  const list = getAdminDiscordIds();
  return list.includes(discordId.trim());
}

export function signSessionToken(
  payload: Omit<SessionPayload, 'exp'>,
  ttlSeconds = 60 * 60 * 24 * 30,
): string {
  const full: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const body = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): SessionPayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(body)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.discordId || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.get('cookie') || '';
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function readSessionFromRequest(req: Request): SessionPayload | null {
  const cookies = parseCookies(req);
  return verifySessionToken(cookies[SESSION_COOKIE_NAME]);
}

export function isSecureOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {
      return parsed.protocol === 'https:';
    }
    return true;
  } catch {
    return true;
  }
}

export function buildCookieHeader(
  name: string,
  value: string,
  options: { maxAge?: number; isHttps?: boolean } = {},
): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (options.isHttps !== false) {
    parts.push('Secure');
  }
  if (typeof options.maxAge === 'number') {
    parts.push(`Max-Age=${options.maxAge}`);
  }
  return parts.join('; ');
}

export function hashOrgPassword(password: string): string {
  if (password.length > MAX_ORG_PASSWORD_LENGTH) {
    throw new Error(`Org password must be at most ${MAX_ORG_PASSWORD_LENGTH} characters.`);
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyOrgPassword(password: string, storedHash: string): boolean {
  if (!password || password.length > MAX_ORG_PASSWORD_LENGTH) return false;
  const [salt, hashHex] = storedHash.split(':');
  if (!salt || !hashHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 32);
    const expected = Buffer.from(hashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

export function getRequestOrigin(req: Request): string {
  const envUrl = (process.env.URL || '').trim();
  if (envUrl) {
    try {
      const parsed = new URL(envUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {
      // Fall through to req.url
    }
  }
  return new URL(req.url).origin;
}

export function sanitizeReturnTo(raw: string, origin: string, defaultPath = '/'): string {
  const trimmed = raw.trim();
  if (!trimmed) return defaultPath;
  if (trimmed.includes('\\') || /[\x00-\x1f\x7f]/.test(trimmed)) {
    return defaultPath;
  }
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return defaultPath;
  }
  try {
    const base = new URL(origin);
    const parsed = new URL(trimmed, base.origin);
    if (parsed.origin !== base.origin || parsed.pathname.startsWith('//')) {
      return defaultPath;
    }
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return defaultPath;
  }
}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_ORG_PASSWORD_LENGTH,
  SESSION_COOKIE_NAME,
  OAUTH_STATE_COOKIE_NAME,
  getRequestOrigin,
  hashOrgPassword,
  isSecureOrigin,
  parseCookies,
  sanitizeReturnTo,
  signSessionToken,
  verifyOrgPassword,
} from '../../netlify/functions/_lib/session';

// Mock @wix/sdk so every Netlify function uses our controllable in-memory Wix store
type Doc = Record<string, unknown> & { _id: string };

interface MockWixStore {
  collections: Record<string, Doc[]>;
  insertCalls: { collection: string; item: Record<string, unknown> }[];
  updateCalls: { collection: string; item: Record<string, unknown> }[];
  removeCalls: { collection: string; id: string }[];
}

const mockStore: MockWixStore = {
  collections: {},
  insertCalls: [],
  updateCalls: [],
  removeCalls: [],
};

function resetMockStore(seed: Record<string, Doc[]> = {}) {
  mockStore.collections = {};
  for (const [k, v] of Object.entries(seed)) {
    mockStore.collections[k] = v.map((d) => ({ ...d }));
  }
  mockStore.insertCalls = [];
  mockStore.updateCalls = [];
  mockStore.removeCalls = [];
}

function makeQuery(collection: string, filterFn?: (doc: Doc) => boolean) {
  return {
    eq(field: string, value: unknown) {
      return makeQuery(collection, (d) => (filterFn ? filterFn(d) : true) && d[field] === value);
    },
    ne(field: string, value: unknown) {
      return makeQuery(collection, (d) => (filterFn ? filterFn(d) : true) && d[field] !== value);
    },
    limit(_n: number) {
      return this;
    },
    async find() {
      const list = (mockStore.collections[collection] ?? []).filter((d) =>
        filterFn ? filterFn(d) : true,
      );
      return {
        items: list.map((d) => ({ ...d })),
        hasNext: () => false,
        next: async () => ({ items: [], hasNext: () => false }),
      };
    },
  };
}

const mockWixClient = {
  items: {
    query: (collection: string) => makeQuery(collection),
    get: async (collection: string, id: string) => {
      const found = (mockStore.collections[collection] ?? []).find((d) => d._id === id);
      return found ? { ...found } : null;
    },
    insert: async (collection: string, item: Record<string, unknown>) => {
      const id = String(item._id || `mock-${collection}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
      const doc: Doc = { ...item, _id: id };
      mockStore.collections[collection] = mockStore.collections[collection] ?? [];
      mockStore.collections[collection].push(doc);
      mockStore.insertCalls.push({ collection, item: { ...doc } });
      return { ...doc };
    },
    update: async (collection: string, item: Record<string, unknown> & { _id: string }) => {
      const list = mockStore.collections[collection] ?? [];
      const idx = list.findIndex((d) => d._id === item._id);
      const updated: Doc = { ...item };
      if (idx >= 0) list[idx] = updated;
      else list.push(updated);
      mockStore.updateCalls.push({ collection, item: { ...updated } });
      return { ...updated };
    },
    remove: async (collection: string, id: string) => {
      const list = mockStore.collections[collection] ?? [];
      mockStore.collections[collection] = list.filter((d) => d._id !== id);
      mockStore.removeCalls.push({ collection, id });
      return { _id: id };
    },
    bulkInsert: async () => ({}),
    bulkUpdate: async () => ({}),
  },
};

vi.mock('@wix/sdk', () => ({
  ApiKeyStrategy: vi.fn(() => ({})),
  OAuthStrategy: vi.fn(() => ({})),
  createClient: vi.fn(() => mockWixClient),
}));

import authDiscordHandler from '../../netlify/functions/auth-discord';
import authCallbackHandler from '../../netlify/functions/auth-callback';
import authLogoutHandler from '../../netlify/functions/auth-logout';
import plannerHandler from '../../netlify/functions/planner';
import opsHandler from '../../netlify/functions/ops';
import orgsHandler from '../../netlify/functions/orgs';
import adminHandler from '../../netlify/functions/admin';

function makeAuthCookie(discordId: string, username: string): string {
  const token = signSessionToken({ discordId, username });
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`;
}

beforeEach(() => {
  process.env.SESSION_SECRET = 'unit-test-session-secret-0123456789';
  process.env.WIX_API_KEY = 'test-wix-api-key';
  process.env.WIX_SITE_ID = 'test-wix-site-id';
  process.env.ADMIN_DISCORD_IDS = 'admin-001';
  process.env.DISCORD_CLIENT_ID = 'discord-client-id';
  process.env.DISCORD_CLIENT_SECRET = 'discord-client-secret';
  process.env.URL = 'https://orgforge.example.com';
  resetMockStore();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('session.ts hardening (P0-4, P1-4, P1-5)', () => {
  it('handles malformed percent-encoded cookies without throwing', () => {
    const req = new Request('https://orgforge.example.com/api/ops', {
      headers: { cookie: 'bad=%E0%A4%A; good=hello%20world' },
    });
    const cookies = parseCookies(req);
    expect(cookies.bad).toBe('%E0%A4%A');
    expect(cookies.good).toBe('hello world');
  });

  it('caps org password length at 128 chars before scrypt', () => {
    const tooLong = 'a'.repeat(MAX_ORG_PASSWORD_LENGTH + 1);
    expect(() => hashOrgPassword(tooLong)).toThrow(/at most 128/i);
    const validHash = hashOrgPassword('valid-pass-123');
    expect(verifyOrgPassword(tooLong, validHash)).toBe(false);
    expect(verifyOrgPassword('valid-pass-123', validHash)).toBe(true);
  });

  it('derives canonical origin from process.env.URL and ignores spoofed forwarded headers', () => {
    const req = new Request('http://internal.local/api/auth/discord', {
      headers: {
        'x-forwarded-host': 'evil.attacker.test',
        'x-forwarded-proto': 'http',
      },
    });
    expect(getRequestOrigin(req)).toBe('https://orgforge.example.com');
  });

  it('defaults Secure cookie flag to true outside localhost', () => {
    expect(isSecureOrigin('http://orgforge.example.com')).toBe(true);
    expect(isSecureOrigin('https://orgforge.example.com')).toBe(true);
    expect(isSecureOrigin('http://localhost:8888')).toBe(false);
    expect(isSecureOrigin('http://127.0.0.1:8888')).toBe(false);
    expect(isSecureOrigin('https://localhost:8888')).toBe(true);
  });

  it('rejects protocol-relative, backslash, and control-char open redirects in sanitizeReturnTo', () => {
    const origin = 'https://orgforge.example.com';
    expect(sanitizeReturnTo('//evil.com/phish', origin)).toBe('/');
    expect(sanitizeReturnTo('/\\evil.com/phish', origin)).toBe('/');
    expect(sanitizeReturnTo('/\r\nLocation: https://evil.com', origin)).toBe('/');
    expect(sanitizeReturnTo('https://evil.com', origin)).toBe('/');
    expect(sanitizeReturnTo('/planner?event=op-1#roster', origin)).toBe('/planner?event=op-1#roster');
  });
});

describe('auth-discord, auth-callback, auth-logout (P0-4, P1-1, P1-6, P2-2)', () => {
  it('drops malicious returnTo values in auth-discord and preserves safe relative paths', async () => {
    const evilReq = new Request(
      'https://orgforge.example.com/api/auth/discord?returnTo=%2F%5Cevil.com',
    );
    const evilRes = await authDiscordHandler(evilReq);
    expect(evilRes.status).toBe(302);
    const evilCookies = evilRes.headers.get('set-cookie') || '';
    expect(evilCookies).not.toContain('orgforge_return_to');

    const safeReq = new Request(
      'https://orgforge.example.com/api/auth/discord?returnTo=%2Fplanner%3Fevent%3Dop1',
    );
    const safeRes = await authDiscordHandler(safeReq);
    expect(safeRes.status).toBe(302);
    const safeCookies = safeRes.headers.get('set-cookie') || '';
    expect(safeCookies).toContain('orgforge_return_to=');
  });

  it('prevents open redirect and writes native orgIds array on invite auto-join in auth-callback', async () => {
    resetMockStore({
      Orgs: [{ _id: 'org-1', name: 'Vanguard', inviteCode: 'inv-123' }],
      OrgUsers: [
        {
          _id: 'u-1',
          discordId: 'disc-100',
          username: 'PilotA',
          orgIds: [],
          activeOrgId: '',
          banned: false,
        },
      ],
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        if (url.includes('/oauth2/token')) {
          return new Response(JSON.stringify({ access_token: 'tok', token_type: 'Bearer' }), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({ id: 'disc-100', username: 'PilotA' }), {
          status: 200,
        });
      }),
    );

    const req = new Request(
      'https://orgforge.example.com/api/auth/callback?code=abc&state=st-1',
      {
        headers: {
          cookie: `${OAUTH_STATE_COOKIE_NAME}=st-1; orgforge_return_to=${encodeURIComponent('/\\evil.com')}; orgforge_pending_invite=inv-123`,
        },
      },
    );

    const res = await authCallbackHandler(req);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/?joinedOrg=Vanguard');

    // Verify orgIds was persisted as a native array, not JSON.stringify
    const updatedUser = mockStore.collections.OrgUsers[0];
    expect(Array.isArray(updatedUser.orgIds)).toBe(true);
    expect(updatedUser.orgIds).toEqual(['org-1']);
  });

  it('restricts auth-logout to POST (405 on GET)', async () => {
    const getRes = await authLogoutHandler(new Request('https://orgforge.example.com/api/auth/logout', { method: 'GET' }));
    expect(getRes.status).toBe(405);

    const postRes = await authLogoutHandler(new Request('https://orgforge.example.com/api/auth/logout', { method: 'POST' }));
    expect(postRes.status).toBe(200);
    expect(postRes.headers.get('set-cookie')).toContain('Max-Age=0');
  });
});

describe('planner.ts authorization, metadata protection, displacedCrew & scoping (P0-1, P1-3, P1-7)', () => {
  const baseEventDoc: Doc = {
    _id: 'evt-1',
    slug: 'op-alpha',
    orgId: 'org-1',
    title: 'Mining Op Alpha',
    opType: 'Mining',
    location: 'Aaron Halo',
    description: 'Original briefing',
    startTimeUtc: '2026-12-25T20:00:00Z',
    durationMinutes: 120,
    hostUserId: 'disc-host',
    hostUsername: 'HostPilot',
    discordNotify: true,
    targets: JSON.stringify([{ id: 't1', label: 'Miners', min: 1, max: 3 }]),
    attendees: JSON.stringify([
      { userId: 'disc-host', discordId: 'disc-host', username: 'HostPilot', status: 'attending', joinedAt: '2026-12-20T00:00:00Z' },
      { userId: 'disc-crew', discordId: 'disc-crew', username: 'CrewPilot', status: 'attending', joinedAt: '2026-12-20T00:00:00Z' },
    ]),
    ships: JSON.stringify([
      {
        id: 'ship-1',
        shipTemplateId: 'mole',
        ownerUserId: 'disc-host',
        ownerUsername: 'HostPilot',
        callsign: 'UEES Rockhound',
        addedAt: '2026-12-20T00:00:00Z',
        slots: [
          {
            id: 'slot-1',
            kind: 'pin',
            label: 'Mining Laser 1',
            isClosed: false,
            min: 1,
            max: 1,
            assignees: [{ userId: 'disc-crew', discordId: 'disc-crew', username: 'CrewPilot' }],
          },
        ],
      },
    ]),
    squads: JSON.stringify([]),
  };

  beforeEach(() => {
    resetMockStore({
      Orgs: [
        { _id: 'org-1', name: 'Org One', ownerDiscordId: 'disc-host', adminDiscordIds: [] },
        { _id: 'org-2', name: 'Org Two', ownerDiscordId: 'disc-outsider', adminDiscordIds: [] },
      ],
      OrgUsers: [
        { _id: 'u-host', discordId: 'disc-host', username: 'HostPilot', orgIds: ['org-1'], activeOrgId: 'org-1', notifications: [] },
        { _id: 'u-member', discordId: 'disc-member', username: 'MemberPilot', orgIds: ['org-1'], activeOrgId: 'org-1', notifications: [] },
        { _id: 'u-crew', discordId: 'disc-crew', username: 'CrewPilot', orgIds: ['org-1'], activeOrgId: 'org-1', notifications: [] },
        { _id: 'u-outsider', discordId: 'disc-outsider', username: 'Outsider', orgIds: ['org-2'], activeOrgId: 'org-2', notifications: [] },
        { _id: 'u-admin', discordId: 'admin-001', username: 'SysAdmin', orgIds: ['org-1'], activeOrgId: 'org-1', notifications: [] },
      ],
      PlannerEvents: [baseEventDoc],
      PlannerShips: [],
    });
  });

  it('scopes GET allUsers to caller org/event participants and hides isAdmin for other users', async () => {
    const req = new Request('https://orgforge.example.com/api/planner', {
      headers: { cookie: makeAuthCookie('disc-member', 'MemberPilot') },
    });
    const res = await plannerHandler(req);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { allUsers: { discordId: string; isAdmin: boolean }[] };
    const ids = data.allUsers.map((u) => u.discordId);
    expect(ids).toContain('disc-host');
    expect(ids).toContain('disc-member');
    expect(ids).not.toContain('disc-outsider');
    const adminEntry = data.allUsers.find((u) => u.discordId === 'admin-001');
    expect(adminEntry?.isAdmin).toBe(false);
  });

  it('rejects saveEvent IDOR from an outsider not in the event org or roster', async () => {
    const req = new Request('https://orgforge.example.com/api/planner', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: makeAuthCookie('disc-outsider', 'Outsider'),
      },
      body: JSON.stringify({
        action: 'saveEvent',
        event: { id: 'evt-1', title: 'Hijacked', attendees: [], ships: [], squads: [] },
      }),
    });
    const res = await plannerHandler(req);
    expect(res.status).toBe(403);
  });

  it('preserves metadata when a non-host org member calls saveEvent and computes displacedCrew server-side', async () => {
    const req = new Request('https://orgforge.example.com/api/planner', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: makeAuthCookie('disc-member', 'MemberPilot'),
      },
      body: JSON.stringify({
        action: 'saveEvent',
        event: {
          id: 'evt-1',
          title: 'TAMPERED TITLE',
          location: 'TAMPERED LOCATION',
          description: 'TAMPERED DESC',
          startTimeUtc: '2099-01-01T00:00:00Z',
          durationMinutes: 600,
          discordNotify: false,
          targets: [],
          attendees: [],
          ships: [], // removed ship-1 where disc-crew was seated
          squads: [],
        },
        // Spoofed client displacedCrew targeting outsider should be ignored!
        displacedCrew: [{ discordId: 'disc-outsider', message: 'SPOOFED PHISHING LINK' }],
      }),
    });

    const res = await plannerHandler(req);
    expect(res.status).toBe(200);

    const savedEvt = mockStore.collections.PlannerEvents[0];
    expect(savedEvt.title).toBe('Mining Op Alpha');
    expect(savedEvt.location).toBe('Aaron Halo');
    expect(savedEvt.description).toBe('Original briefing');
    expect(savedEvt.discordNotify).toBe(true);

    // Outsider received NO notification; CrewPilot received server-computed planner_displaced notification
    const outsider = mockStore.collections.OrgUsers.find((u) => u.discordId === 'disc-outsider');
    expect((outsider?.notifications as unknown[]).length).toBe(0);

    const crew = mockStore.collections.OrgUsers.find((u) => u.discordId === 'disc-crew');
    const crewNotifs = crew?.notifications as { kind: string; message: string }[];
    expect(crewNotifs).toHaveLength(1);
    expect(crewNotifs[0].kind).toBe('planner_displaced');
    expect(crewNotifs[0].message).toContain('UEES Rockhound');
  });

  it('rejects invalid wireframeUrl schemes in saveShip', async () => {
    const req = new Request('https://orgforge.example.com/api/planner', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: makeAuthCookie('admin-001', 'SysAdmin'),
      },
      body: JSON.stringify({
        action: 'saveShip',
        template: {
          id: 'ship-evil',
          name: 'Evil Ship',
          manufacturer: 'Test',
          roleTags: ['Fighter'],
          wireframeUrl: 'javascript:alert(1)',
          pins: [],
          verified: true,
        },
      }),
    });
    const res = await plannerHandler(req);
    expect(res.status).toBe(400);
  });
});

describe('ops.ts display-name hijack & order state machine (P0-2, P0-3, P1-7)', () => {
  beforeEach(() => {
    resetMockStore({
      Orgs: [{ _id: 'org-1', name: 'Vanguard', ownerDiscordId: 'disc-owner', adminDiscordIds: [] }],
      OrgUsers: [
        { _id: 'u-victim', discordId: 'disc-victim', username: 'TwinName', orgIds: ['org-1'], activeOrgId: 'org-1', notifications: [] },
        { _id: 'u-attacker', discordId: 'disc-attacker', username: 'TwinName', orgIds: ['org-1'], activeOrgId: 'org-1', notifications: [] },
        { _id: 'u-crafter', discordId: 'disc-crafter', username: 'CrafterBob', orgIds: ['org-1'], activeOrgId: 'org-1', notifications: [] },
      ],
      BlueprintsCatalog: [
        { _id: 'bp-1', blueprintId: 'bp-fr66', name: 'FR-66', aliases: ['FR-66'], category: 'Shield', size: 'S1', grade: 'A' },
      ],
      Miners: [
        { _id: 'm-victim', discordId: 'disc-victim', name: 'TwinName', blueprintIds: ['bp-fr66'] },
        { _id: 'm-crafter', discordId: 'disc-crafter', name: 'CrafterBob', blueprintIds: ['bp-fr66'] },
      ],
      CraftingOrders: [
        {
          _id: 'ord-queued',
          orgId: 'org-1',
          blueprintId: 'bp-fr66',
          itemName: 'FR-66',
          quantity: 1,
          requesterName: 'TwinName',
          requesterDiscordId: 'disc-victim',
          note: 'Need shield',
          status: 'Queued',
        },
        {
          _id: 'ord-claimed',
          orgId: 'org-1',
          blueprintId: 'bp-fr66',
          itemName: 'FR-66',
          quantity: 1,
          requesterName: 'TwinName',
          requesterDiscordId: 'disc-victim',
          assignedCrafter: 'CrafterBob',
          assignedCrafterDiscordId: 'disc-crafter',
          note: 'Need shield',
          status: 'Claimed',
        },
      ],
      BlueprintWishlist: [
        {
          _id: 'wish-1',
          orgId: 'org-1',
          blueprintId: 'bp-fr66',
          itemName: 'FR-66',
          requesterName: 'TwinName',
          requesterDiscordId: 'disc-victim',
          note: 'Want one',
        },
      ],
    });
  });

  it('blocks display-name hijack on deleteOrder, removeWishlist, and claimOrder miner lookup', async () => {
    const cookie = makeAuthCookie('disc-attacker', 'TwinName');

    // Attacker with same username "TwinName" cannot delete victim's order
    const delRes = await opsHandler(
      new Request('https://orgforge.example.com/api/ops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ action: 'deleteOrder', orgId: 'org-1', orderId: 'ord-queued' }),
      }),
    );
    expect(delRes.status).toBe(403);

    // Attacker cannot delete victim's wishlist item
    const wishRes = await opsHandler(
      new Request('https://orgforge.example.com/api/ops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ action: 'removeWishlist', orgId: 'org-1', entryId: 'wish-1' }),
      }),
    );
    expect(wishRes.status).toBe(403);

    // Attacker cannot borrow victim's miner blueprints via username collision to claim an order
    const claimRes = await opsHandler(
      new Request('https://orgforge.example.com/api/ops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ action: 'claimOrder', orgId: 'org-1', orderId: 'ord-queued' }),
      }),
    );
    expect(claimRes.status).toBe(403);
  });

  it('enforces order state machine and actor permissions on claim/unclaim/updateOrderStatus', async () => {
    const crafterCookie = makeAuthCookie('disc-crafter', 'CrafterBob');
    const attackerCookie = makeAuthCookie('disc-attacker', 'TwinName');
    const victimCookie = makeAuthCookie('disc-victim', 'TwinName');

    // Cannot claim an already-Claimed order
    const doubleClaim = await opsHandler(
      new Request('https://orgforge.example.com/api/ops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: crafterCookie },
        body: JSON.stringify({ action: 'claimOrder', orgId: 'org-1', orderId: 'ord-claimed' }),
      }),
    );
    expect(doubleClaim.status).toBe(409);

    // Non-assigned user cannot unclaim CrafterBob's Claimed order
    const badUnclaim = await opsHandler(
      new Request('https://orgforge.example.com/api/ops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: attackerCookie },
        body: JSON.stringify({ action: 'unclaimOrder', orgId: 'org-1', orderId: 'ord-claimed' }),
      }),
    );
    expect(badUnclaim.status).toBe(403);

    // Cannot jump Queued -> Crafted directly
    const badTransition = await opsHandler(
      new Request('https://orgforge.example.com/api/ops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: crafterCookie },
        body: JSON.stringify({
          action: 'updateOrderStatus',
          orgId: 'org-1',
          orderId: 'ord-queued',
          status: 'Crafted',
        }),
      }),
    );
    expect(badTransition.status).toBe(409);

    // Non-assigned user cannot mark Claimed -> Crafted
    const badActorCraft = await opsHandler(
      new Request('https://orgforge.example.com/api/ops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: victimCookie },
        body: JSON.stringify({
          action: 'updateOrderStatus',
          orgId: 'org-1',
          orderId: 'ord-claimed',
          status: 'Crafted',
        }),
      }),
    );
    expect(badActorCraft.status).toBe(403);

    // Assigned crafter CAN mark Claimed -> Crafted, and requester CAN mark Crafted -> Delivered
    const okCraft = await opsHandler(
      new Request('https://orgforge.example.com/api/ops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: crafterCookie },
        body: JSON.stringify({
          action: 'updateOrderStatus',
          orgId: 'org-1',
          orderId: 'ord-claimed',
          status: 'Crafted',
        }),
      }),
    );
    expect(okCraft.status).toBe(200);

    const okDeliver = await opsHandler(
      new Request('https://orgforge.example.com/api/ops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: victimCookie },
        body: JSON.stringify({
          action: 'updateOrderStatus',
          orgId: 'org-1',
          orderId: 'ord-claimed',
          status: 'Delivered',
        }),
      }),
    );
    expect(okDeliver.status).toBe(200);
  });

  it('bounds order quantity (1..999) and note length (<= 500)', async () => {
    const cookie = makeAuthCookie('disc-victim', 'TwinName');
    const badQty = await opsHandler(
      new Request('https://orgforge.example.com/api/ops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          action: 'createOrder',
          orgId: 'org-1',
          blueprintId: 'bp-fr66',
          quantity: 5000,
          note: 'Too many',
        }),
      }),
    );
    expect(badQty.status).toBe(400);

    const badNote = await opsHandler(
      new Request('https://orgforge.example.com/api/ops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          action: 'createOrder',
          orgId: 'org-1',
          blueprintId: 'bp-fr66',
          quantity: 1,
          note: 'x'.repeat(501),
        }),
      }),
    );
    expect(badNote.status).toBe(400);
  });
});

describe('orgs.ts & admin.ts security fixes (P0-5, P2-3)', () => {
  beforeEach(() => {
    resetMockStore({
      Orgs: [
        {
          _id: 'org-1',
          name: 'Vanguard',
          ownerDiscordId: 'disc-founder',
          adminDiscordIds: ['disc-orgadmin', 'disc-departed', 'disc-banned'],
          inviteCode: 'code-1',
        },
      ],
      OrgUsers: [
        { _id: 'u-founder', discordId: 'disc-founder', username: 'Founder', orgIds: ['org-1'], activeOrgId: 'org-1', banned: false },
        { _id: 'u-orgadmin', discordId: 'disc-orgadmin', username: 'OrgAdmin', orgIds: ['org-1'], activeOrgId: 'org-1', banned: false },
        { _id: 'u-departed', discordId: 'disc-departed', username: 'FormerAdmin', orgIds: [], activeOrgId: '', banned: false },
        { _id: 'u-banned', discordId: 'disc-banned', username: 'BannedAdmin', orgIds: ['org-1'], activeOrgId: 'org-1', banned: true },
        { _id: 'u-outsider', discordId: 'disc-outsider', username: 'Outsider', orgIds: [], activeOrgId: '', banned: false },
      ],
      PlannerEvents: [
        { _id: 'evt-org1', orgId: 'org-1', title: 'Org 1 Op' },
        { _id: 'evt-org2', orgId: 'org-2', title: 'Org 2 Op' },
      ],
      CraftingOrders: [],
      BlueprintWishlist: [],
      Miners: [],
      BlueprintsCatalog: [],
    });
  });

  it('rejects banned users and departed admins from GET ?action=manage', async () => {
    const bannedRes = await orgsHandler(
      new Request('https://orgforge.example.com/api/orgs?action=manage&orgId=org-1', {
        headers: { cookie: makeAuthCookie('disc-banned', 'BannedAdmin') },
      }),
    );
    expect(bannedRes.status).toBe(403);

    const departedRes = await orgsHandler(
      new Request('https://orgforge.example.com/api/orgs?action=manage&orgId=org-1', {
        headers: { cookie: makeAuthCookie('disc-departed', 'FormerAdmin') },
      }),
    );
    expect(departedRes.status).toBe(403);
  });

  it('blocks founder from leaving and strips adminDiscordIds when an org admin leaves', async () => {
    const founderLeave = await orgsHandler(
      new Request('https://orgforge.example.com/api/orgs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: makeAuthCookie('disc-founder', 'Founder'),
        },
        body: JSON.stringify({ action: 'leave', orgId: 'org-1' }),
      }),
    );
    expect(founderLeave.status).toBe(400);

    const adminLeave = await orgsHandler(
      new Request('https://orgforge.example.com/api/orgs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: makeAuthCookie('disc-orgadmin', 'OrgAdmin'),
        },
        body: JSON.stringify({ action: 'leave', orgId: 'org-1' }),
      }),
    );
    expect(adminLeave.status).toBe(200);
    const updatedOrg = mockStore.collections.Orgs[0];
    expect(updatedOrg.adminDiscordIds).not.toContain('disc-orgadmin');
  });

  it('requires targetDiscordId to be an active member in setOrgAdmin and transferOwnership', async () => {
    const cookie = makeAuthCookie('disc-founder', 'Founder');

    const badAdmin = await orgsHandler(
      new Request('https://orgforge.example.com/api/orgs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          action: 'setOrgAdmin',
          orgId: 'org-1',
          discordId: 'disc-outsider',
          isOrgAdmin: true,
        }),
      }),
    );
    expect(badAdmin.status).toBe(400);

    const badTransfer = await orgsHandler(
      new Request('https://orgforge.example.com/api/orgs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          action: 'transferOwnership',
          orgId: 'org-1',
          targetDiscordId: 'disc-outsider',
        }),
      }),
    );
    expect(badTransfer.status).toBe(400);
  });

  it('deletes matching PlannerEvents in admin deleteOrg', async () => {
    const res = await adminHandler(
      new Request('https://orgforge.example.com/api/admin', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: makeAuthCookie('admin-001', 'SysAdmin'),
        },
        body: JSON.stringify({ action: 'deleteOrg', orgId: 'org-1' }),
      }),
    );
    expect(res.status).toBe(200);
    expect(mockStore.collections.PlannerEvents.map((e) => e._id)).toEqual(['evt-org2']);
  });
});

import type {
  AdminOrgRow,
  AdminOverviewData,
  AdminUserRow,
  AuthSession,
  BlueprintItem,
  CatalogSyncResult,
  CraftingOrder,
  CreateOrderInput,
  CreateWishlistInput,
  MinerProfile,
  NotificationKind,
  OrderStatus,
  OrgManageData,
  OrgMemberInfo,
  OrgSummary,
  OrgUser,
  RecipeSlot,
  RegisterMinerInput,
  StockpileMap,
  UserNotification,
  WishlistEntry,
} from '../types/ops';
import {
  SEED_CATALOG,
  SEED_MINERS,
  SEED_ORDERS,
  SEED_ORGS,
  SEED_USERS,
  SEED_WISHLIST,
  type LocalOrgRecord,
} from './seedData';
import { buildAdminEvents } from '../utils/adminEvents';

const STORAGE_KEYS = {
  orgs: 'orgforge_orgs_v1',
  users: 'orgforge_users_v2',
  currentUsername: 'orgforge_current_username_v1',
  localIsAdmin: 'orgforge_local_is_admin_v1',
  catalog: 'sc_ops_catalog_v4',
  miners: 'sc_ops_miners_v2',
  orders: 'sc_ops_orders_v3',
  wishlist: 'orgforge_wishlist_v2',
  stockpile: 'sc_ops_stockpile_v1',
} as const;

export type StoreBackendMode = 'netlify-wix' | 'local';

export function isNetlifyApiMode(): boolean {
  if (import.meta.env.MODE === 'test') return false;
  return String(import.meta.env.VITE_USE_NETLIFY_API || '').toLowerCase() === 'true';
}

export function getStoreMode(): StoreBackendMode {
  return isNetlifyApiMode() ? 'netlify-wix' : 'local';
}

function readLocal<T>(key: string, seed: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      writeLocal(key, seed);
      return structuredClone(seed);
    }
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(seed) && !Array.isArray(parsed)) {
      return structuredClone(seed);
    }
    if (
      seed !== null &&
      typeof seed === 'object' &&
      !Array.isArray(seed) &&
      (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))
    ) {
      return structuredClone(seed);
    }
    return parsed as T;
  } catch {
    return structuredClone(seed);
  }
}

function writeLocal<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`[wixStore] Failed to persist localStorage key "${key}":`, err);
  }
}

function dedupeCatalogById(items: BlueprintItem[]): BlueprintItem[] {
  const seen = new Map<string, BlueprintItem>();
  for (const item of items) {
    const existing = seen.get(item.id);
    if (existing) {
      seen.set(item.id, {
        ...existing,
        aliases: Array.from(new Set([...existing.aliases, ...item.aliases])),
      });
    } else {
      seen.set(item.id, item);
    }
  }
  return Array.from(seen.values());
}

async function apiFetch<T>(
  url: string,
  init?: RequestInit & { signal?: AbortSignal },
): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(String(data.error || `Request failed (${res.status})`));
  }
  return data as T;
}

// ============================================================================
// AUTH & ORG MANAGEMENT
// ============================================================================

export function getRememberedUsername(): string {
  try {
    return (window.localStorage.getItem(STORAGE_KEYS.currentUsername) || '').trim();
  } catch {
    return '';
  }
}

export function setRememberedUsername(username: string): void {
  try {
    const clean = username.trim();
    if (clean) {
      window.localStorage.setItem(STORAGE_KEYS.currentUsername, clean);
    } else {
      window.localStorage.removeItem(STORAGE_KEYS.currentUsername);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getLocalIsAdmin(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEYS.localIsAdmin) === 'true';
  } catch {
    return false;
  }
}

export function setLocalIsAdmin(isAdmin: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.localIsAdmin, isAdmin ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

function toPublicOrg(org: LocalOrgRecord, memberCount?: number): OrgSummary {
  return {
    id: org.id,
    name: org.name,
    ownerDiscordId: org.ownerDiscordId,
    adminDiscordIds: org.adminDiscordIds ?? [],
    bio: org.bio,
    logoUrl: org.logoUrl,
    memberCount,
    hasDiscordWebhook: Boolean(org.discordWebhookUrl?.trim()),
    createdAt: org.createdAt,
  };
}

export async function getAuthSession(options?: {
  signal?: AbortSignal;
}): Promise<AuthSession> {
  if (isNetlifyApiMode()) {
    return apiFetch<AuthSession>('/api/auth/me', { signal: options?.signal });
  }

  const orgs = readLocal<LocalOrgRecord[]>(STORAGE_KEYS.orgs, SEED_ORGS);
  const users = readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
  const memberCountByOrg = new Map<string, number>();
  for (const u of users) {
    if (u.banned) continue;
    for (const oid of u.orgIds) {
      memberCountByOrg.set(oid, (memberCountByOrg.get(oid) ?? 0) + 1);
    }
  }
  const allOrgs = orgs
    .map((o) => toPublicOrg(o, memberCountByOrg.get(o.id) ?? 0))
    .sort((a, b) => a.name.localeCompare(b.name));
  const currentName = getRememberedUsername();
  if (!currentName) {
    return { user: null, isAdmin: false, memberOrgs: [], allOrgs };
  }

  const user =
    users.find((u) => u.username.trim().toLowerCase() === currentName.toLowerCase()) ?? null;
  if (!user) {
    return { user: null, isAdmin: false, memberOrgs: [], allOrgs };
  }

  const memberSet = new Set(user.orgIds);
  const memberOrgs = user.banned ? [] : allOrgs.filter((o) => memberSet.has(o.id));
  const isAdmin =
    !user.banned &&
    (getLocalIsAdmin() || user.discordId === 'disc-alice' || user.username.toLowerCase() === 'alice');

  return { user, isAdmin, memberOrgs, allOrgs };
}

export async function logoutSession(): Promise<void> {
  if (isNetlifyApiMode()) {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    return;
  }
  setRememberedUsername('');
  setLocalIsAdmin(false);
}

export async function getUsers(): Promise<OrgUser[]> {
  return readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
}

/**
 * Local-preview username registration (simulated Discord user).
 * Duplicate usernames resolve to the same user case-insensitively.
 */
export async function registerUser(rawUsername: string): Promise<OrgUser> {
  const cleanUsername = rawUsername.trim();
  if (!cleanUsername) {
    throw new Error('Enter a username to continue.');
  }

  const normalized = cleanUsername.toLowerCase();
  const users = readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
  const existing = users.find((u) => u.username.trim().toLowerCase() === normalized);
  if (existing) {
    setRememberedUsername(existing.username);
    return existing;
  }

  const created: OrgUser = {
    id: `usr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    discordId: `disc-${normalized.replace(/[^a-z0-9]/g, '')}-${Date.now().toString(36)}`,
    username: cleanUsername,
    orgIds: [],
    activeOrgId: undefined,
    createdAt: new Date().toISOString(),
  };
  writeLocal(STORAGE_KEYS.users, [...users, created]);
  setRememberedUsername(created.username);
  // Notify local preview admin (Alice) on first-time sign-in
  pushLocalNotifications(
    { usernames: ['Alice'] },
    {
      kind: 'admin_user_signup',
      message: `[SYS] New pilot signed in for the first time: ${created.username}`,
    },
    created.discordId,
  );
  return created;
}

export async function createOrg(name: string, password: string): Promise<{ org: OrgSummary; user: OrgUser }> {
  if (isNetlifyApiMode()) {
    return apiFetch<{ org: OrgSummary; user: OrgUser }>('/api/orgs', {
      method: 'POST',
      body: JSON.stringify({ action: 'create', name, password }),
    });
  }

  const cleanName = name.trim();
  const cleanPassword = password.trim();
  if (cleanName.length < 2) throw new Error('Org name must be at least 2 characters.');
  if (cleanPassword.length < 4) throw new Error('Org password must be at least 4 characters.');

  const currentName = getRememberedUsername();
  if (!currentName) throw new Error('Sign in first.');
  const users = readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
  const userIdx = users.findIndex((u) => u.username.toLowerCase() === currentName.toLowerCase());
  if (userIdx === -1) throw new Error('Sign in first.');

  const orgs = readLocal<LocalOrgRecord[]>(STORAGE_KEYS.orgs, SEED_ORGS);
  if (orgs.some((o) => o.name.trim().toLowerCase() === cleanName.toLowerCase())) {
    throw new Error(`An org named "${cleanName}" already exists. Join it with its password instead.`);
  }

  const newOrg: LocalOrgRecord = {
    id: `org-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    name: cleanName,
    ownerDiscordId: users[userIdx].discordId,
    adminDiscordIds: [],
    password: cleanPassword,
    inviteCode: `inv-${Math.random().toString(36).slice(2, 10)}`,
    createdAt: new Date().toISOString(),
  };
  writeLocal(STORAGE_KEYS.orgs, [...orgs, newOrg]);

  const updatedUser: OrgUser = {
    ...users[userIdx],
    orgIds: Array.from(new Set([...users[userIdx].orgIds, newOrg.id])),
    activeOrgId: newOrg.id,
  };
  const nextUsers = [...users];
  nextUsers[userIdx] = updatedUser;
  writeLocal(STORAGE_KEYS.users, nextUsers);

  // Notify local preview admin (Alice) on new org creation
  pushLocalNotifications(
    { usernames: ['Alice'] },
    {
      kind: 'admin_org_created',
      message: `[SYS] New org created: ${cleanName} (founded by ${updatedUser.username})`,
      orgId: newOrg.id,
      orgName: newOrg.name,
    },
  );

  return { org: toPublicOrg(newOrg), user: updatedUser };
}

export async function joinOrg(orgId: string, password: string): Promise<{ org: OrgSummary; user: OrgUser }> {
  if (isNetlifyApiMode()) {
    return apiFetch<{ org: OrgSummary; user: OrgUser }>('/api/orgs', {
      method: 'POST',
      body: JSON.stringify({ action: 'join', orgId, password }),
    });
  }

  const currentName = getRememberedUsername();
  if (!currentName) throw new Error('Sign in first.');
  const users = readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
  const userIdx = users.findIndex((u) => u.username.toLowerCase() === currentName.toLowerCase());
  if (userIdx === -1) throw new Error('Sign in first.');

  const orgs = readLocal<LocalOrgRecord[]>(STORAGE_KEYS.orgs, SEED_ORGS);
  const targetOrg = orgs.find((o) => o.id === orgId);
  if (!targetOrg) throw new Error('Selected org was not found.');
  if (targetOrg.password !== password.trim()) {
    throw new Error('Incorrect org password.');
  }

  const wasAlreadyMember = users[userIdx].orgIds.includes(targetOrg.id);
  const updatedUser: OrgUser = {
    ...users[userIdx],
    orgIds: Array.from(new Set([...users[userIdx].orgIds, targetOrg.id])),
    activeOrgId: targetOrg.id,
  };
  const nextUsers = [...users];
  nextUsers[userIdx] = updatedUser;
  writeLocal(STORAGE_KEYS.users, nextUsers);

  if (!wasAlreadyMember) {
    const recipients = [targetOrg.ownerDiscordId, ...(targetOrg.adminDiscordIds ?? [])].filter(Boolean);
    pushLocalNotifications(
      { discordIds: recipients },
      {
        kind: 'member_joined',
        message: `${updatedUser.username} joined ${targetOrg.name}.`,
        orgId: targetOrg.id,
        orgName: targetOrg.name,
      },
      updatedUser.discordId,
    );
  }

  return { org: toPublicOrg(targetOrg), user: updatedUser };
}

export async function switchOrg(orgId: string): Promise<OrgUser> {
  if (isNetlifyApiMode()) {
    const res = await apiFetch<{ user: OrgUser }>('/api/orgs', {
      method: 'POST',
      body: JSON.stringify({ action: 'switch', orgId }),
    });
    return res.user;
  }

  const currentName = getRememberedUsername();
  const users = readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
  const userIdx = users.findIndex((u) => u.username.toLowerCase() === currentName.toLowerCase());
  if (userIdx === -1) throw new Error('Sign in first.');
  if (!users[userIdx].orgIds.includes(orgId)) {
    throw new Error('You are not a member of that org.');
  }

  const updatedUser: OrgUser = { ...users[userIdx], activeOrgId: orgId };
  const nextUsers = [...users];
  nextUsers[userIdx] = updatedUser;
  writeLocal(STORAGE_KEYS.users, nextUsers);
  return updatedUser;
}

export async function leaveOrg(orgId: string): Promise<OrgUser> {
  if (isNetlifyApiMode()) {
    const res = await apiFetch<{ user: OrgUser }>('/api/orgs', {
      method: 'POST',
      body: JSON.stringify({ action: 'leave', orgId }),
    });
    return res.user;
  }

  const currentName = getRememberedUsername();
  const users = readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
  const userIdx = users.findIndex((u) => u.username.toLowerCase() === currentName.toLowerCase());
  if (userIdx === -1) throw new Error('Sign in first.');

  const nextOrgIds = users[userIdx].orgIds.filter((id) => id !== orgId);
  const updatedUser: OrgUser = {
    ...users[userIdx],
    orgIds: nextOrgIds,
    activeOrgId: users[userIdx].activeOrgId === orgId ? nextOrgIds[0] : users[userIdx].activeOrgId,
  };
  const nextUsers = [...users];
  nextUsers[userIdx] = updatedUser;
  writeLocal(STORAGE_KEYS.users, nextUsers);
  return updatedUser;
}

// ============================================================================
// ORG-SCOPED BOARD DATA
// ============================================================================

export async function getOrgBoardData(
  orgId: string,
  options?: { signal?: AbortSignal },
): Promise<{
  catalog: BlueprintItem[];
  miners: MinerProfile[];
  orders: CraftingOrder[];
  wishlist: WishlistEntry[];
  crafterScores: Record<string, number>;
}> {
  if (isNetlifyApiMode()) {
    const res = await apiFetch<{
      catalog: BlueprintItem[];
      miners: MinerProfile[];
      orders: CraftingOrder[];
      wishlist: WishlistEntry[];
      crafterScores?: Record<string, number>;
    }>(`/api/ops?orgId=${encodeURIComponent(orgId)}`, { signal: options?.signal });
    return { ...res, crafterScores: res.crafterScores ?? {} };
  }

  const [catalog, allMiners, allOrders, allWishlist, allUsers] = await Promise.all([
    getCatalog(),
    getMiners(),
    getOrders(),
    getWishlist(),
    getUsers(),
  ]);

  const orgUsers = allUsers.filter((u) => !u.banned && u.orgIds.includes(orgId));
  const orgDiscordIds = new Set(orgUsers.map((u) => u.discordId).filter(Boolean));
  const orgUsernames = new Set(orgUsers.map((u) => u.username.toLowerCase()));

  const miners = allMiners.filter(
    (m) =>
      (m.discordId && orgDiscordIds.has(m.discordId)) ||
      orgUsernames.has(m.name.trim().toLowerCase()),
  );
  const orders = allOrders.filter((o) => !o.orgId || o.orgId === orgId);
  const wishlist = allWishlist.filter((w) => !w.orgId || w.orgId === orgId);
  const crafterScores: Record<string, number> = {};
  for (const u of orgUsers) {
    if ((u.crafterScore ?? 0) > 0) {
      crafterScores[u.username.trim().toLowerCase()] = u.crafterScore ?? 0;
      if (u.discordId) crafterScores[u.discordId] = u.crafterScore ?? 0;
    }
  }

  return { catalog, miners, orders, wishlist, crafterScores };
}

export async function getCatalog(): Promise<BlueprintItem[]> {
  return dedupeCatalogById(readLocal<BlueprintItem[]>(STORAGE_KEYS.catalog, SEED_CATALOG));
}

export async function syncCatalogBlueprints(
  incoming: BlueprintItem[],
): Promise<CatalogSyncResult> {
  if (isNetlifyApiMode()) {
    return apiFetch<CatalogSyncResult>('/api/ops', {
      method: 'POST',
      body: JSON.stringify({ action: 'syncCatalog', incoming }),
    });
  }

  const currentCatalog = await getCatalog();
  const merged = [...currentCatalog];
  let addedCount = 0;
  let updatedCount = 0;

  for (const item of incoming) {
    const idx = merged.findIndex(
      (c) =>
        c.id === item.id || c.name.trim().toLowerCase() === item.name.trim().toLowerCase(),
    );

    if (idx >= 0) {
      const prev = merged[idx];
      merged[idx] = {
        ...prev,
        ...item,
        id: prev.id,
        aliases: Array.from(new Set([...prev.aliases, ...item.aliases])),
        description: item.description || prev.description,
        recommendedFor:
          item.recommendedFor.length > 0 ? item.recommendedFor : prev.recommendedFor,
        sourceHint: item.sourceHint || prev.sourceHint,
        recipe: item.recipe.length > 0 ? item.recipe : prev.recipe,
      };
      updatedCount += 1;
    } else {
      merged.push(item);
      addedCount += 1;
    }
  }

  writeLocal(STORAGE_KEYS.catalog, merged);
  return { totalCatalog: merged.length, addedCount, updatedCount, catalog: merged };
}

export async function getMiners(): Promise<MinerProfile[]> {
  return readLocal<MinerProfile[]>(STORAGE_KEYS.miners, SEED_MINERS);
}

export async function getOrders(): Promise<CraftingOrder[]> {
  return readLocal<CraftingOrder[]>(STORAGE_KEYS.orders, SEED_ORDERS);
}

export async function registerMiner(
  input: RegisterMinerInput,
  orgId?: string,
): Promise<MinerProfile> {
  if (isNetlifyApiMode()) {
    const res = await apiFetch<{ miner: MinerProfile }>('/api/ops', {
      method: 'POST',
      body: JSON.stringify({
        action: 'saveMinerBlueprints',
        orgId,
        blueprintIds: input.blueprintIds,
      }),
    });
    return res.miner;
  }

  const cleanName = input.name.trim();
  if (!cleanName) throw new Error('Username is required.');

  const user = await registerUser(cleanName);
  const canonicalName = user.username;
  const uniqueBlueprintIds = Array.from(new Set(input.blueprintIds));
  const now = new Date().toISOString();

  const miners = readLocal<MinerProfile[]>(STORAGE_KEYS.miners, SEED_MINERS);
  const existingIdx = miners.findIndex(
    (m) =>
      (m.discordId && m.discordId === user.discordId) ||
      m.name.trim().toLowerCase() === canonicalName.toLowerCase(),
  );

  if (existingIdx >= 0) {
    const existing = miners[existingIdx];
    const previousSet = new Set(existing.blueprintIds);
    const mergedBlueprints = Array.from(
      new Set([...existing.blueprintIds, ...uniqueBlueprintIds]),
    );
    const newlyUnlockedIds = mergedBlueprints.filter((id) => !previousSet.has(id));
    const updated: MinerProfile = {
      ...existing,
      discordId: user.discordId,
      name: existing.name,
      blueprintIds: mergedBlueprints,
      updatedAt: now,
    };
    const next = [...miners];
    next[existingIdx] = updated;
    writeLocal(STORAGE_KEYS.miners, next);

    if (newlyUnlockedIds.length > 0 && user.orgIds.length > 0) {
      const newlySet = new Set(newlyUnlockedIds);
      const userOrgSet = new Set(user.orgIds);
      const wishlist = readLocal<WishlistEntry[]>(STORAGE_KEYS.wishlist, SEED_WISHLIST);
      const orders = readLocal<CraftingOrder[]>(STORAGE_KEYS.orders, SEED_ORDERS);
      const convertedWishIds = new Set<string>();
      const newOrders: CraftingOrder[] = [];

      for (const w of wishlist) {
        if (userOrgSet.has(w.orgId) && newlySet.has(w.blueprintId)) {
          convertedWishIds.add(w.id);
          newOrders.push({
            id: `ord-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            orgId: w.orgId,
            blueprintId: w.blueprintId,
            itemName: w.itemName,
            quantity: 1,
            requesterName: w.requesterName,
            requesterDiscordId: w.requesterDiscordId,
            note: w.note
              ? `${w.note} (auto-ordered from wishlist)`
              : 'Auto-ordered from wishlist',
            status: 'Queued',
            createdAt: now,
            updatedAt: now,
          });
          pushLocalNotifications(
            {
              discordIds: w.requesterDiscordId ? [w.requesterDiscordId] : [],
              usernames: !w.requesterDiscordId ? [w.requesterName] : [],
            },
            {
              kind: 'wishlist_unlocked',
              message: `${updated.name} can now craft ${w.itemName}! Your wishlist item was automatically added to the Order Book as an order.`,
              orgId: w.orgId,
            },
            user.discordId,
          );
        }
      }

      if (convertedWishIds.size > 0) {
        writeLocal(STORAGE_KEYS.orders, [...newOrders, ...orders]);
        writeLocal(
          STORAGE_KEYS.wishlist,
          wishlist.filter((w) => !convertedWishIds.has(w.id)),
        );
      }
    }

    return updated;
  }

  const created: MinerProfile = {
    id: `miner-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    discordId: user.discordId,
    name: canonicalName,
    blueprintIds: uniqueBlueprintIds,
    updatedAt: now,
  };
  writeLocal(STORAGE_KEYS.miners, [created, ...miners]);

  if (uniqueBlueprintIds.length > 0 && user.orgIds.length > 0) {
    const newlySet = new Set(uniqueBlueprintIds);
    const userOrgSet = new Set(user.orgIds);
    const wishlist = readLocal<WishlistEntry[]>(STORAGE_KEYS.wishlist, SEED_WISHLIST);
    const orders = readLocal<CraftingOrder[]>(STORAGE_KEYS.orders, SEED_ORDERS);
    const convertedWishIds = new Set<string>();
    const newOrders: CraftingOrder[] = [];

    for (const w of wishlist) {
      if (userOrgSet.has(w.orgId) && newlySet.has(w.blueprintId)) {
        convertedWishIds.add(w.id);
        newOrders.push({
          id: `ord-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          orgId: w.orgId,
          blueprintId: w.blueprintId,
          itemName: w.itemName,
          quantity: 1,
          requesterName: w.requesterName,
          requesterDiscordId: w.requesterDiscordId,
          note: w.note ? `${w.note} (auto-ordered from wishlist)` : 'Auto-ordered from wishlist',
          status: 'Queued',
          createdAt: now,
          updatedAt: now,
        });
        pushLocalNotifications(
          {
            discordIds: w.requesterDiscordId ? [w.requesterDiscordId] : [],
            usernames: !w.requesterDiscordId ? [w.requesterName] : [],
          },
          {
            kind: 'wishlist_unlocked',
            message: `${created.name} can now craft ${w.itemName}! Your wishlist item was automatically added to the Order Book as an order.`,
            orgId: w.orgId,
          },
          user.discordId,
        );
      }
    }

    if (convertedWishIds.size > 0) {
      writeLocal(STORAGE_KEYS.orders, [...newOrders, ...orders]);
      writeLocal(
        STORAGE_KEYS.wishlist,
        wishlist.filter((w) => !convertedWishIds.has(w.id)),
      );
    }
  }

  return created;
}

export async function removeMinerBlueprint(
  minerId: string,
  blueprintId: string,
  orgId?: string,
): Promise<MinerProfile> {
  if (isNetlifyApiMode()) {
    const res = await apiFetch<{ miner: MinerProfile }>('/api/ops', {
      method: 'POST',
      body: JSON.stringify({ action: 'removeMinerBlueprint', orgId, blueprintId }),
    });
    return res.miner;
  }

  const miners = readLocal<MinerProfile[]>(STORAGE_KEYS.miners, SEED_MINERS);
  const idx = miners.findIndex((m) => m.id === minerId);
  if (idx === -1) throw new Error(`Miner not found: ${minerId}`);
  const existing = miners[idx];
  const updated: MinerProfile = {
    ...existing,
    blueprintIds: existing.blueprintIds.filter((id) => id !== blueprintId),
    updatedAt: new Date().toISOString(),
  };
  const next = [...miners];
  next[idx] = updated;
  writeLocal(STORAGE_KEYS.miners, next);

  const users = readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
  const ownerUser = users.find(
    (u) =>
      (existing.discordId && u.discordId === existing.discordId) ||
      u.username.trim().toLowerCase() === existing.name.trim().toLowerCase(),
  );
  reconcileLocalOrphanedOrgOrders(ownerUser ? ownerUser.orgIds : orgId ? [orgId] : ['org-vanguard']);

  return updated;
}

export async function createOrder(input: CreateOrderInput): Promise<CraftingOrder> {
  if (isNetlifyApiMode()) {
    const res = await apiFetch<{ order: CraftingOrder }>('/api/ops', {
      method: 'POST',
      body: JSON.stringify({
        action: 'createOrder',
        orgId: input.orgId,
        blueprintId: input.blueprintId,
        quantity: input.quantity,
        note: input.note,
        qualityPreference: input.qualityPreference ?? 'Standard',
      }),
    });
    return res.order;
  }

  const cleanRequester = input.requesterName.trim();
  if (!cleanRequester) throw new Error('Register a username before placing an order.');
  const cleanReason = input.note.trim();
  if (!cleanReason) throw new Error('Please explain what this order is for before submitting.');

  const user = await registerUser(cleanRequester);
  const catalog = await getCatalog();
  const blueprint = catalog.find((item) => item.id === input.blueprintId);
  if (!blueprint) throw new Error(`Unknown blueprint ID: ${input.blueprintId}`);

  const now = new Date().toISOString();
  const created: CraftingOrder = {
    id: `ord-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    orgId: input.orgId || user.activeOrgId || 'org-vanguard',
    blueprintId: blueprint.id,
    itemName: blueprint.name,
    quantity: Math.max(1, Math.floor(input.quantity) || 1),
    requesterName: user.username,
    requesterDiscordId: user.discordId,
    note: cleanReason,
    qualityPreference: input.qualityPreference ?? 'Standard',
    status: 'Queued',
    createdAt: now,
    updatedAt: now,
  };
  const orders = readLocal<CraftingOrder[]>(STORAGE_KEYS.orders, SEED_ORDERS);
  writeLocal(STORAGE_KEYS.orders, [created, ...orders]);
  return created;
}

export async function deleteOrder(orderId: string, orgId?: string): Promise<void> {
  if (isNetlifyApiMode()) {
    await apiFetch('/api/ops', {
      method: 'POST',
      body: JSON.stringify({ action: 'deleteOrder', orgId, orderId }),
    });
    return;
  }
  const orders = readLocal<CraftingOrder[]>(STORAGE_KEYS.orders, SEED_ORDERS);
  writeLocal(
    STORAGE_KEYS.orders,
    orders.filter((o) => o.id !== orderId),
  );
}

export async function claimOrder(
  orderId: string,
  crafterId: string,
  orgId?: string,
): Promise<CraftingOrder> {
  if (isNetlifyApiMode()) {
    const res = await apiFetch<{ order: CraftingOrder }>('/api/ops', {
      method: 'POST',
      body: JSON.stringify({ action: 'claimOrder', orgId, orderId }),
    });
    return res.order;
  }

  const [miners, orders] = await Promise.all([getMiners(), getOrders()]);
  const crafter = miners.find((m) => m.id === crafterId);
  if (!crafter) {
    throw new Error('Select a registered crafter profile before claiming an order.');
  }
  const order = orders.find((o) => o.id === orderId);
  if (!order) throw new Error(`Order not found: ${orderId}`);
  if (!crafter.blueprintIds.includes(order.blueprintId)) {
    throw new Error(
      `${crafter.name} does not hold the ${order.itemName} blueprint and cannot claim this order.`,
    );
  }
  const updated = await updateOrderStatus(orderId, 'Claimed', crafter.name);
  pushLocalNotifications(
    {
      discordIds: updated.requesterDiscordId ? [updated.requesterDiscordId] : [],
      usernames: !updated.requesterDiscordId ? [updated.requesterName] : [],
    },
    {
      kind: 'order_claimed',
      message: `${crafter.name} claimed your order for ${updated.quantity}× ${updated.itemName}.`,
      orgId: updated.orgId,
    },
    crafter.discordId,
  );
  return updated;
}

export async function unclaimOrder(orderId: string, orgId?: string): Promise<CraftingOrder> {
  if (isNetlifyApiMode()) {
    const res = await apiFetch<{ order: CraftingOrder }>('/api/ops', {
      method: 'POST',
      body: JSON.stringify({ action: 'unclaimOrder', orgId, orderId }),
    });
    return res.order;
  }
  const orders = await getOrders();
  const order = orders.find((o) => o.id === orderId);
  if (!order) throw new Error(`Order not found: ${orderId}`);
  return updateOrderStatus(orderId, 'Queued', '');
}

export async function updateOrderStatus(
  orderId: string,
  status: OrderStatus,
  assignedCrafter?: string,
  orgId?: string,
  meta?: { pickupLocation?: string; crafterNote?: string },
): Promise<CraftingOrder> {
  if (isNetlifyApiMode()) {
    const res = await apiFetch<{ order: CraftingOrder }>('/api/ops', {
      method: 'POST',
      body: JSON.stringify({
        action: 'updateOrderStatus',
        orgId,
        orderId,
        status,
        pickupLocation: meta?.pickupLocation,
        crafterNote: meta?.crafterNote,
      }),
    });
    return res.order;
  }

  const orders = readLocal<CraftingOrder[]>(STORAGE_KEYS.orders, SEED_ORDERS);
  const index = orders.findIndex((o) => o.id === orderId);
  if (index === -1) throw new Error(`Order not found: ${orderId}`);
  const nextCrafter =
    assignedCrafter !== undefined
      ? assignedCrafter.trim() || undefined
      : orders[index].assignedCrafter;
  const updated: CraftingOrder = {
    ...orders[index],
    status,
    assignedCrafter: nextCrafter,
    pickupLocation:
      meta?.pickupLocation !== undefined
        ? meta.pickupLocation.trim() || undefined
        : orders[index].pickupLocation,
    crafterNote:
      meta?.crafterNote !== undefined
        ? meta.crafterNote.trim() || undefined
        : orders[index].crafterNote,
    updatedAt: new Date().toISOString(),
  };
  const prevStatus = orders[index].status;
  const next = [...orders];
  next[index] = updated;
  writeLocal(STORAGE_KEYS.orders, next);

  if (status === 'Crafted' && prevStatus !== 'Crafted') {
    const actorName = getRememberedUsername() || nextCrafter || 'A crafter';
    const allUsers = readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
    const actorUser = allUsers.find((u) => u.username.toLowerCase() === actorName.toLowerCase());
    const pickupText = updated.pickupLocation ? ` Pickup: ${updated.pickupLocation}.` : '';
    const noteText = updated.crafterNote ? ` Note: "${updated.crafterNote}"` : '';
    pushLocalNotifications(
      {
        discordIds: updated.requesterDiscordId ? [updated.requesterDiscordId] : [],
        usernames: !updated.requesterDiscordId ? [updated.requesterName] : [],
      },
      {
        kind: 'order_crafted',
        message: `${actorName} finished crafting your ${updated.quantity}× ${updated.itemName}!${pickupText}${noteText}`,
        orgId: updated.orgId,
      },
      actorUser?.discordId,
    );
  } else if (status === 'Delivered' && prevStatus !== 'Delivered') {
    const actorName = getRememberedUsername() || nextCrafter || 'A teammate';
    const allUsers = readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
    const actorUser = allUsers.find((u) => u.username.toLowerCase() === actorName.toLowerCase());
    const targetDiscordIds: string[] = [];
    const targetUsernames: string[] = [];
    if (updated.requesterDiscordId) targetDiscordIds.push(updated.requesterDiscordId);
    else if (updated.requesterName) targetUsernames.push(updated.requesterName);
    if (updated.assignedCrafterDiscordId) targetDiscordIds.push(updated.assignedCrafterDiscordId);
    else if (updated.assignedCrafter) targetUsernames.push(updated.assignedCrafter);

    pushLocalNotifications(
      { discordIds: targetDiscordIds, usernames: targetUsernames },
      {
        kind: 'order_delivered',
        message: `${actorName} marked ${updated.quantity}× ${updated.itemName} as Delivered.`,
        orgId: updated.orgId,
      },
      actorUser?.discordId,
    );
  }

  return updated;
}

export async function getWishlist(): Promise<WishlistEntry[]> {
  return readLocal<WishlistEntry[]>(STORAGE_KEYS.wishlist, SEED_WISHLIST);
}

export async function addWishlistEntry(input: CreateWishlistInput): Promise<WishlistEntry> {
  if (isNetlifyApiMode()) {
    const res = await apiFetch<{ entry: WishlistEntry }>('/api/ops', {
      method: 'POST',
      body: JSON.stringify({
        action: 'addWishlist',
        orgId: input.orgId,
        blueprintId: input.blueprintId,
        note: input.note,
      }),
    });
    return res.entry;
  }

  const cleanRequester = input.requesterName.trim();
  if (!cleanRequester) throw new Error('Register a username before adding to the wishlist.');

  const user = await registerUser(cleanRequester);
  const catalog = await getCatalog();
  const blueprint = catalog.find((item) => item.id === input.blueprintId);
  if (!blueprint) throw new Error(`Unknown blueprint ID: ${input.blueprintId}`);

  const orgId = input.orgId || user.activeOrgId || 'org-vanguard';
  const existingList = await getWishlist();
  const already = existingList.find(
    (entry) =>
      entry.orgId === orgId &&
      entry.blueprintId === blueprint.id &&
      entry.requesterName.trim().toLowerCase() === user.username.toLowerCase(),
  );
  if (already) return already;

  const created: WishlistEntry = {
    id: `wish-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    orgId,
    blueprintId: blueprint.id,
    itemName: blueprint.name,
    requesterName: user.username,
    requesterDiscordId: user.discordId,
    note: (input.note ?? '').trim(),
    createdAt: new Date().toISOString(),
  };
  writeLocal(STORAGE_KEYS.wishlist, [created, ...existingList]);
  return created;
}

export async function removeWishlistEntry(entryId: string, orgId?: string): Promise<void> {
  if (isNetlifyApiMode()) {
    await apiFetch('/api/ops', {
      method: 'POST',
      body: JSON.stringify({ action: 'removeWishlist', orgId, entryId }),
    });
    return;
  }
  const list = readLocal<WishlistEntry[]>(STORAGE_KEYS.wishlist, SEED_WISHLIST);
  writeLocal(
    STORAGE_KEYS.wishlist,
    list.filter((entry) => entry.id !== entryId),
  );
}

export function getLocalStockpile(): StockpileMap {
  return readLocal<StockpileMap>(STORAGE_KEYS.stockpile, {});
}

export function saveLocalStockpile(stockpile: StockpileMap): void {
  writeLocal(STORAGE_KEYS.stockpile, stockpile);
}

export function resetLocalDemoData(): void {
  writeLocal(STORAGE_KEYS.orgs, SEED_ORGS);
  writeLocal(STORAGE_KEYS.users, SEED_USERS);
  writeLocal(STORAGE_KEYS.catalog, SEED_CATALOG);
  writeLocal(STORAGE_KEYS.miners, SEED_MINERS);
  writeLocal(STORAGE_KEYS.orders, SEED_ORDERS);
  writeLocal(STORAGE_KEYS.wishlist, SEED_WISHLIST);
  writeLocal(STORAGE_KEYS.stockpile, {});
}

export async function getPublicCatalogData(options?: {
  signal?: AbortSignal;
}): Promise<BlueprintItem[]> {
  if (isNetlifyApiMode()) {
    const res = await apiFetch<{ catalog: BlueprintItem[] }>('/api/ops?public=1', {
      signal: options?.signal,
    });
    return dedupeCatalogById(res.catalog);
  }
  return getCatalog();
}

function buildLocalAdminOverview(): AdminOverviewData {
  const rawUsers = readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
  const rawOrgs = readLocal<LocalOrgRecord[]>(STORAGE_KEYS.orgs, SEED_ORGS);
  const orders = readLocal<CraftingOrder[]>(STORAGE_KEYS.orders, SEED_ORDERS);
  const wishlist = readLocal<WishlistEntry[]>(STORAGE_KEYS.wishlist, SEED_WISHLIST);
  const miners = readLocal<MinerProfile[]>(STORAGE_KEYS.miners, SEED_MINERS);
  const catalog = dedupeCatalogById(readLocal<BlueprintItem[]>(STORAGE_KEYS.catalog, SEED_CATALOG));

  const bpCountByDiscord = new Map<string, number>();
  const bpCountByName = new Map<string, number>();
  for (const m of miners) {
    if (m.discordId) {
      bpCountByDiscord.set(
        m.discordId,
        Math.max(bpCountByDiscord.get(m.discordId) ?? 0, m.blueprintIds.length),
      );
    }
    const key = m.name.trim().toLowerCase();
    bpCountByName.set(key, Math.max(bpCountByName.get(key) ?? 0, m.blueprintIds.length));
  }

  const usernameByDiscord = new Map<string, string>();
  for (const u of rawUsers) {
    if (u.discordId) usernameByDiscord.set(u.discordId, u.username);
  }

  const users: AdminUserRow[] = rawUsers
    .map((u) => {
      const isLegacy = !u.discordId;
      const isAdmin = u.discordId === 'disc-alice' || u.username.toLowerCase() === 'alice';
      const blueprintCount =
        (u.discordId ? bpCountByDiscord.get(u.discordId) : undefined) ??
        bpCountByName.get(u.username.trim().toLowerCase()) ??
        0;
      return {
        ...u,
        isLegacy,
        isAdmin,
        blueprintCount,
      };
    })
    .sort((a, b) => {
      if (a.isAdmin !== b.isAdmin) return a.isAdmin ? -1 : 1;
      if (Boolean(a.banned) !== Boolean(b.banned)) return a.banned ? -1 : 1;
      return a.username.localeCompare(b.username);
    });

  const orgs: AdminOrgRow[] = rawOrgs
    .map((org) => {
      const members = rawUsers
        .filter((u) => u.orgIds.includes(org.id))
        .map((u) => ({
          id: u.id,
          username: u.username,
          discordId: u.discordId,
          banned: u.banned,
        }))
        .sort((a, b) => a.username.localeCompare(b.username));
      const orgOrders = orders.filter((o) => o.orgId === org.id);
      const activeOrderCount = orgOrders.filter((o) => o.status !== 'Delivered').length;
      const orgWishlist = wishlist.filter((w) => w.orgId === org.id);
      return {
        ...toPublicOrg(org),
        ownerName: org.ownerDiscordId ? usernameByDiscord.get(org.ownerDiscordId) : undefined,
        memberCount: members.length,
        orderCount: orgOrders.length,
        activeOrderCount,
        wishlistCount: orgWishlist.length,
        members,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const events = buildAdminEvents({
    users: rawUsers,
    orgs: rawOrgs.map(toPublicOrg),
    orders,
    wishlist,
    miners,
  });

  return {
    stats: {
      totalUsers: users.length,
      discordUsers: users.filter((u) => !u.isLegacy).length,
      bannedUsers: users.filter((u) => u.banned).length,
      totalOrgs: orgs.length,
      totalOrders: orders.length,
      activeOrders: orders.filter((o) => o.status !== 'Delivered').length,
      totalWishlist: wishlist.length,
      totalCrafters: miners.length,
      catalogCount: catalog.length,
    },
    users,
    orgs,
    events,
  };
}

export async function getAdminOverview(options?: {
  signal?: AbortSignal;
}): Promise<AdminOverviewData> {
  if (isNetlifyApiMode()) {
    return apiFetch<AdminOverviewData>('/api/admin', { signal: options?.signal });
  }
  return buildLocalAdminOverview();
}

export async function adminBanUsers(
  userIds: string[],
  ban: boolean,
  reason?: string,
): Promise<AdminOverviewData> {
  if (isNetlifyApiMode()) {
    const res = await apiFetch<{ overview: AdminOverviewData }>('/api/admin', {
      method: 'POST',
      body: JSON.stringify({
        action: ban ? 'banUsers' : 'unbanUsers',
        userIds,
        reason,
      }),
    });
    return res.overview;
  }

  const users = readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
  const idSet = new Set(userIds);
  for (const u of users) {
    if (idSet.has(u.id) && ban && (u.discordId === 'disc-alice' || u.username.toLowerCase() === 'alice')) {
      throw new Error('You cannot ban an admin account.');
    }
  }
  const nextUsers = users.map((u) =>
    idSet.has(u.id)
      ? {
          ...u,
          banned: ban,
          bannedAt: ban ? new Date().toISOString() : undefined,
          bannedReason: ban ? (reason || '').trim() || undefined : undefined,
        }
      : u,
  );
  writeLocal(STORAGE_KEYS.users, nextUsers);
  if (ban) {
    const affectedOrgIds = users.filter((u) => idSet.has(u.id)).flatMap((u) => u.orgIds);
    reconcileLocalOrphanedOrgOrders(affectedOrgIds);
  }
  return buildLocalAdminOverview();
}

export async function adminDeleteUsers(userIds: string[]): Promise<AdminOverviewData> {
  if (isNetlifyApiMode()) {
    const res = await apiFetch<{ overview: AdminOverviewData }>('/api/admin', {
      method: 'POST',
      body: JSON.stringify({ action: 'deleteUsers', userIds }),
    });
    return res.overview;
  }

  const users = readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
  const idSet = new Set(userIds);
  for (const u of users) {
    if (idSet.has(u.id) && (u.discordId === 'disc-alice' || u.username.toLowerCase() === 'alice')) {
      throw new Error('You cannot delete an admin account.');
    }
  }
  writeLocal(
    STORAGE_KEYS.users,
    users.filter((u) => !idSet.has(u.id)),
  );
  return buildLocalAdminOverview();
}

export async function adminAddUserToOrg(
  userId: string,
  orgId: string,
): Promise<AdminOverviewData> {
  if (isNetlifyApiMode()) {
    const res = await apiFetch<{ overview: AdminOverviewData }>('/api/admin', {
      method: 'POST',
      body: JSON.stringify({ action: 'addUserToOrg', userId, orgId }),
    });
    return res.overview;
  }

  const users = readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
  const nextUsers = users.map((u) => {
    if (u.id !== userId) return u;
    const nextOrgIds = Array.from(new Set([...u.orgIds, orgId]));
    const nextActive = u.activeOrgId || orgId;
    return { ...u, orgIds: nextOrgIds, activeOrgId: nextActive };
  });
  writeLocal(STORAGE_KEYS.users, nextUsers);
  return buildLocalAdminOverview();
}

export async function adminRemoveUserFromOrg(
  userId: string,
  orgId: string,
): Promise<AdminOverviewData> {
  if (isNetlifyApiMode()) {
    const res = await apiFetch<{ overview: AdminOverviewData }>('/api/admin', {
      method: 'POST',
      body: JSON.stringify({ action: 'removeUserFromOrg', userId, orgId }),
    });
    return res.overview;
  }

  const users = readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
  const nextUsers = users.map((u) => {
    if (u.id !== userId) return u;
    const nextOrgIds = u.orgIds.filter((id) => id !== orgId);
    const nextActive = u.activeOrgId === orgId ? nextOrgIds[0] : u.activeOrgId;
    return { ...u, orgIds: nextOrgIds, activeOrgId: nextActive };
  });
  writeLocal(STORAGE_KEYS.users, nextUsers);
  reconcileLocalOrphanedOrgOrders([orgId]);
  return buildLocalAdminOverview();
}

export async function adminDeleteOrg(orgId: string): Promise<AdminOverviewData> {
  if (isNetlifyApiMode()) {
    const res = await apiFetch<{ overview: AdminOverviewData }>('/api/admin', {
      method: 'POST',
      body: JSON.stringify({ action: 'deleteOrg', orgId }),
    });
    return res.overview;
  }

  const orgs = readLocal<LocalOrgRecord[]>(STORAGE_KEYS.orgs, SEED_ORGS);
  writeLocal(
    STORAGE_KEYS.orgs,
    orgs.filter((o) => o.id !== orgId),
  );

  const users = readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
  writeLocal(
    STORAGE_KEYS.users,
    users.map((u) => {
      if (!u.orgIds.includes(orgId) && u.activeOrgId !== orgId) return u;
      const nextOrgIds = u.orgIds.filter((id) => id !== orgId);
      const nextActive = u.activeOrgId === orgId ? nextOrgIds[0] : u.activeOrgId;
      return { ...u, orgIds: nextOrgIds, activeOrgId: nextActive };
    }),
  );

  const orders = readLocal<CraftingOrder[]>(STORAGE_KEYS.orders, SEED_ORDERS);
  writeLocal(
    STORAGE_KEYS.orders,
    orders.filter((o) => o.orgId !== orgId),
  );

  const wishlist = readLocal<WishlistEntry[]>(STORAGE_KEYS.wishlist, SEED_WISHLIST);
  writeLocal(
    STORAGE_KEYS.wishlist,
    wishlist.filter((w) => w.orgId !== orgId),
  );

  return buildLocalAdminOverview();
}

export async function adminResetOrgPassword(
  orgId: string,
  newPassword: string,
): Promise<AdminOverviewData> {
  if (isNetlifyApiMode()) {
    const res = await apiFetch<{ overview: AdminOverviewData }>('/api/admin', {
      method: 'POST',
      body: JSON.stringify({ action: 'resetOrgPassword', orgId, newPassword }),
    });
    return res.overview;
  }

  const clean = newPassword.trim();
  if (clean.length < 4) throw new Error('New org password must be at least 4 characters.');
  const orgs = readLocal<LocalOrgRecord[]>(STORAGE_KEYS.orgs, SEED_ORGS);
  writeLocal(
    STORAGE_KEYS.orgs,
    orgs.map((o) => (o.id === orgId ? { ...o, password: clean } : o)),
  );
  return buildLocalAdminOverview();
}

export async function adminRenameOrg(
  orgId: string,
  newName: string,
): Promise<AdminOverviewData> {
  if (isNetlifyApiMode()) {
    const res = await apiFetch<{ overview: AdminOverviewData }>('/api/admin', {
      method: 'POST',
      body: JSON.stringify({ action: 'renameOrg', orgId, newName }),
    });
    return res.overview;
  }

  const clean = newName.trim();
  if (clean.length < 2) throw new Error('Org name must be at least 2 characters.');
  const orgs = readLocal<LocalOrgRecord[]>(STORAGE_KEYS.orgs, SEED_ORGS);
  if (orgs.some((o) => o.id !== orgId && o.name.trim().toLowerCase() === clean.toLowerCase())) {
    throw new Error(`Another org is already named "${clean}".`);
  }
  writeLocal(
    STORAGE_KEYS.orgs,
    orgs.map((o) => (o.id === orgId ? { ...o, name: clean } : o)),
  );
  return buildLocalAdminOverview();
}

function buildLocalOrgManageData(orgId: string): OrgManageData {
  const orgs = readLocal<LocalOrgRecord[]>(STORAGE_KEYS.orgs, SEED_ORGS);
  const idx = orgs.findIndex((o) => o.id === orgId);
  if (idx === -1) throw new Error('Org not found.');

  let target = orgs[idx];
  if (!target.inviteCode) {
    target = { ...target, inviteCode: `inv-${Math.random().toString(36).slice(2, 10)}` };
    const nextOrgs = [...orgs];
    nextOrgs[idx] = target;
    writeLocal(STORAGE_KEYS.orgs, nextOrgs);
  }

  const currentName = getRememberedUsername();
  const users = readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
  const caller = users.find((u) => u.username.toLowerCase() === currentName.toLowerCase());
  const globalAdmin =
    getLocalIsAdmin() || caller?.discordId === 'disc-alice' || caller?.username.toLowerCase() === 'alice';
  const adminSet = new Set(target.adminDiscordIds ?? []);
  const isFounder = Boolean(caller && caller.discordId === target.ownerDiscordId) || globalAdmin;
  const isOrgAdmin = Boolean(caller && adminSet.has(caller.discordId));
  const canManage = isFounder || isOrgAdmin;

  const miners = readLocal<MinerProfile[]>(STORAGE_KEYS.miners, SEED_MINERS);
  const bpByDiscord = new Map<string, number>();
  const bpByName = new Map<string, number>();
  for (const m of miners) {
    if (m.discordId) {
      bpByDiscord.set(m.discordId, Math.max(bpByDiscord.get(m.discordId) ?? 0, m.blueprintIds.length));
    }
    const key = m.name.trim().toLowerCase();
    bpByName.set(key, Math.max(bpByName.get(key) ?? 0, m.blueprintIds.length));
  }

  const members: OrgMemberInfo[] = users
    .filter((u) => !u.banned && u.orgIds.includes(orgId))
    .map((u) => {
      const role: OrgMemberInfo['role'] =
        u.discordId === target.ownerDiscordId
          ? 'founder'
          : adminSet.has(u.discordId)
            ? 'admin'
            : 'member';
      const blueprintCount =
        bpByDiscord.get(u.discordId) ?? bpByName.get(u.username.trim().toLowerCase()) ?? 0;
      return {
        id: u.id,
        discordId: u.discordId,
        username: u.username,
        avatarUrl: u.avatarUrl,
        role,
        blueprintCount,
        crafterScore: u.crafterScore ?? 0,
        createdAt: u.createdAt,
      };
    })
    .sort((a, b) => {
      const rank = { founder: 0, admin: 1, member: 2 };
      if (rank[a.role] !== rank[b.role]) return rank[a.role] - rank[b.role];
      return a.username.localeCompare(b.username);
    });

  const orders = readLocal<CraftingOrder[]>(STORAGE_KEYS.orders, SEED_ORDERS).filter(
    (o) => !o.orgId || o.orgId === orgId,
  );
  const wishlist = readLocal<WishlistEntry[]>(STORAGE_KEYS.wishlist, SEED_WISHLIST).filter(
    (w) => !w.orgId || w.orgId === orgId,
  );
  const catalog = dedupeCatalogById(readLocal<BlueprintItem[]>(STORAGE_KEYS.catalog, SEED_CATALOG));
  const memberDiscordSet = new Set(members.map((m) => m.discordId).filter(Boolean));
  const memberNameSet = new Set(members.map((m) => m.username.trim().toLowerCase()));
  const coveredBps = new Set<string>();
  for (const m of miners) {
    if (
      (m.discordId && memberDiscordSet.has(m.discordId)) ||
      memberNameSet.has(m.name.trim().toLowerCase())
    ) {
      for (const bpId of m.blueprintIds) coveredBps.add(bpId);
    }
  }
  const crafterStatsMap = new Map<
    string,
    { username: string; discordId?: string; deliveredCount: number; thumbsUpCount: number; crafterScore: number }
  >();
  for (const m of members) {
    crafterStatsMap.set(m.username.trim().toLowerCase(), {
      username: m.username,
      discordId: m.discordId,
      deliveredCount: 0,
      thumbsUpCount: 0,
      crafterScore: m.crafterScore ?? 0,
    });
  }
  for (const o of orders) {
    if (o.status === 'Delivered' && o.assignedCrafter) {
      const key = o.assignedCrafter.trim().toLowerCase();
      const entry = crafterStatsMap.get(key) ?? {
        username: o.assignedCrafter,
        discordId: o.assignedCrafterDiscordId,
        deliveredCount: 0,
        thumbsUpCount: 0,
        crafterScore: 0,
      };
      entry.deliveredCount += 1;
      if (o.thumbsUpGiven) entry.thumbsUpCount += 1;
      crafterStatsMap.set(key, entry);
    }
  }
  const topCrafters = Array.from(crafterStatsMap.values())
    .filter((c) => c.deliveredCount > 0 || c.crafterScore > 0)
    .sort((a, b) => b.crafterScore - a.crafterScore || b.deliveredCount - a.deliveredCount)
    .slice(0, 6);

  return {
    org: toPublicOrg(target, members.length),
    inviteCode: target.inviteCode!,
    discordWebhookUrl: target.discordWebhookUrl ?? '',
    members,
    stats: {
      totalOrders: orders.length,
      activeOrders: orders.filter((o) => o.status === 'Queued' || o.status === 'Claimed').length,
      craftedOrders: orders.filter((o) => o.status === 'Crafted').length,
      deliveredOrders: orders.filter((o) => o.status === 'Delivered').length,
      wishlistCount: wishlist.length,
      blueprintCoverageCount: coveredBps.size,
      totalCatalogCount: catalog.length,
      topCrafters,
    },
    isFounder,
    canManage,
  };
}

export async function confirmOrderDelivery(
  orderId: string,
  thumbsUp: boolean,
  orgId?: string,
): Promise<CraftingOrder> {
  if (isNetlifyApiMode()) {
    const res = await apiFetch<{ order: CraftingOrder }>('/api/ops', {
      method: 'POST',
      body: JSON.stringify({ action: 'confirmDelivery', orgId, orderId, thumbsUp }),
    });
    return res.order;
  }

  const orders = readLocal<CraftingOrder[]>(STORAGE_KEYS.orders, SEED_ORDERS);
  const idx = orders.findIndex((o) => o.id === orderId);
  if (idx === -1) throw new Error('Order not found.');
  if (orders[idx].deliveryConfirmed) return orders[idx];

  const existing = orders[idx];
  const actorName = getRememberedUsername() || existing.requesterName;
  const users = readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
  const actorUser = users.find((u) => u.username.toLowerCase() === actorName.toLowerCase());
  const isSelfCrafted = Boolean(
    (existing.assignedCrafterDiscordId &&
      ((actorUser?.discordId && existing.assignedCrafterDiscordId === actorUser.discordId) ||
        (existing.requesterDiscordId &&
          existing.assignedCrafterDiscordId === existing.requesterDiscordId))) ||
      (existing.assignedCrafter &&
        (existing.assignedCrafter.trim().toLowerCase() === actorName.trim().toLowerCase() ||
          existing.assignedCrafter.trim().toLowerCase() ===
            existing.requesterName.trim().toLowerCase())),
  );
  const effectiveThumbsUp = thumbsUp && !isSelfCrafted && Boolean(existing.assignedCrafter);

  const updated: CraftingOrder = {
    ...existing,
    status: 'Delivered',
    deliveryConfirmed: true,
    thumbsUpGiven: effectiveThumbsUp,
    updatedAt: new Date().toISOString(),
  };
  const nextOrders = [...orders];
  nextOrders[idx] = updated;
  writeLocal(STORAGE_KEYS.orders, nextOrders);

  if (effectiveThumbsUp && updated.assignedCrafter) {
    const nextUsers = users.map((u) => {
      const match =
        (updated.assignedCrafterDiscordId && u.discordId === updated.assignedCrafterDiscordId) ||
        u.username.trim().toLowerCase() === updated.assignedCrafter!.trim().toLowerCase();
      return match ? { ...u, crafterScore: (u.crafterScore ?? 0) + 1 } : u;
    });
    writeLocal(STORAGE_KEYS.users, nextUsers);

    pushLocalNotifications(
      {
        discordIds: updated.assignedCrafterDiscordId ? [updated.assignedCrafterDiscordId] : [],
        usernames: !updated.assignedCrafterDiscordId ? [updated.assignedCrafter] : [],
      },
      {
        kind: 'delivery_confirmed',
        message: `${actorName} confirmed delivery of ${updated.quantity}× ${updated.itemName} and gave you a 👍!`,
        orgId: updated.orgId,
      },
      actorUser?.discordId,
    );
  }

  return updated;
}

export async function updateOrgSettings(
  orgId: string,
  settings: {
    bio?: string;
    logoUrl?: string;
    discordWebhookUrl?: string;
    newPassword?: string;
  },
): Promise<OrgManageData> {
  if (isNetlifyApiMode()) {
    return apiFetch<OrgManageData>('/api/orgs', {
      method: 'POST',
      body: JSON.stringify({ action: 'updateOrgSettings', orgId, ...settings }),
    });
  }

  const orgs = readLocal<LocalOrgRecord[]>(STORAGE_KEYS.orgs, SEED_ORGS);
  if (settings.newPassword && settings.newPassword.trim().length > 0 && settings.newPassword.trim().length < 4) {
    throw new Error('Org password must be at least 4 characters.');
  }
  writeLocal(
    STORAGE_KEYS.orgs,
    orgs.map((o) => {
      if (o.id !== orgId) return o;
      return {
        ...o,
        bio: settings.bio !== undefined ? settings.bio.trim() : o.bio,
        logoUrl: settings.logoUrl !== undefined ? settings.logoUrl.trim() : o.logoUrl,
        discordWebhookUrl:
          settings.discordWebhookUrl !== undefined
            ? settings.discordWebhookUrl.trim()
            : o.discordWebhookUrl,
        password:
          settings.newPassword && settings.newPassword.trim()
            ? settings.newPassword.trim()
            : o.password,
      };
    }),
  );
  return buildLocalOrgManageData(orgId);
}

export async function testOrgWebhook(orgId: string): Promise<void> {
  if (isNetlifyApiMode()) {
    await apiFetch('/api/orgs', {
      method: 'POST',
      body: JSON.stringify({ action: 'testWebhook', orgId }),
    });
    return;
  }
  const orgs = readLocal<LocalOrgRecord[]>(STORAGE_KEYS.orgs, SEED_ORGS);
  const target = orgs.find((o) => o.id === orgId);
  if (!target?.discordWebhookUrl?.trim()) {
    throw new Error('Save a Discord Webhook URL first before testing.');
  }
}

export async function adminUpdateBlueprintRecipe(
  blueprintId: string,
  recipe: RecipeSlot[],
): Promise<BlueprintItem> {
  if (isNetlifyApiMode()) {
    const res = await apiFetch<{ blueprint: BlueprintItem }>('/api/admin', {
      method: 'POST',
      body: JSON.stringify({ action: 'updateBlueprintRecipe', blueprintId, recipe }),
    });
    return res.blueprint;
  }

  const catalog = await getCatalog();
  const idx = catalog.findIndex((c) => c.id === blueprintId);
  if (idx === -1) throw new Error('Blueprint not found.');
  const updated: BlueprintItem = { ...catalog[idx], recipe };
  const next = [...catalog];
  next[idx] = updated;
  writeLocal(STORAGE_KEYS.catalog, next);
  return updated;
}

export async function joinOrgByInvite(
  inviteCode: string,
): Promise<{ org: OrgSummary; user: OrgUser }> {
  if (isNetlifyApiMode()) {
    return apiFetch<{ org: OrgSummary; user: OrgUser }>('/api/orgs', {
      method: 'POST',
      body: JSON.stringify({ action: 'joinByInvite', inviteCode }),
    });
  }

  const currentName = getRememberedUsername();
  if (!currentName) throw new Error('Sign in first.');
  const users = readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
  const userIdx = users.findIndex((u) => u.username.toLowerCase() === currentName.toLowerCase());
  if (userIdx === -1) throw new Error('Sign in first.');

  const orgs = readLocal<LocalOrgRecord[]>(STORAGE_KEYS.orgs, SEED_ORGS);
  const target = orgs.find((o) => o.inviteCode === inviteCode.trim());
  if (!target) {
    throw new Error('This org invite link is invalid or has been reset by an admin.');
  }

  const wasAlreadyMember = users[userIdx].orgIds.includes(target.id);
  const updatedUser: OrgUser = {
    ...users[userIdx],
    orgIds: Array.from(new Set([...users[userIdx].orgIds, target.id])),
    activeOrgId: target.id,
  };
  const nextUsers = [...users];
  nextUsers[userIdx] = updatedUser;
  writeLocal(STORAGE_KEYS.users, nextUsers);

  if (!wasAlreadyMember) {
    const recipients = [target.ownerDiscordId, ...(target.adminDiscordIds ?? [])].filter(Boolean);
    pushLocalNotifications(
      { discordIds: recipients },
      {
        kind: 'member_joined',
        message: `${updatedUser.username} joined ${target.name} via invite link.`,
        orgId: target.id,
        orgName: target.name,
      },
      updatedUser.discordId,
    );
  }

  return { org: toPublicOrg(target), user: updatedUser };
}

export async function getOrgManageData(orgId: string): Promise<OrgManageData> {
  if (isNetlifyApiMode()) {
    return apiFetch<OrgManageData>(`/api/orgs?action=manage&orgId=${encodeURIComponent(orgId)}`);
  }
  const data = buildLocalOrgManageData(orgId);
  if (!data.canManage) {
    throw new Error('Only the Org Founder or Org Admins can manage this org.');
  }
  return data;
}

export async function regenerateOrgInvite(orgId: string): Promise<OrgManageData> {
  if (isNetlifyApiMode()) {
    return apiFetch<OrgManageData>('/api/orgs', {
      method: 'POST',
      body: JSON.stringify({ action: 'regenerateInvite', orgId }),
    });
  }
  const orgs = readLocal<LocalOrgRecord[]>(STORAGE_KEYS.orgs, SEED_ORGS);
  writeLocal(
    STORAGE_KEYS.orgs,
    orgs.map((o) =>
      o.id === orgId ? { ...o, inviteCode: `inv-${Math.random().toString(36).slice(2, 10)}` } : o,
    ),
  );
  return buildLocalOrgManageData(orgId);
}

export async function kickOrgMember(orgId: string, userId: string): Promise<OrgManageData> {
  if (isNetlifyApiMode()) {
    return apiFetch<OrgManageData>('/api/orgs', {
      method: 'POST',
      body: JSON.stringify({ action: 'kickMember', orgId, userId }),
    });
  }
  const orgs = readLocal<LocalOrgRecord[]>(STORAGE_KEYS.orgs, SEED_ORGS);
  const targetOrg = orgs.find((o) => o.id === orgId);
  if (!targetOrg) throw new Error('Org not found.');

  const users = readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
  const targetUser = users.find((u) => u.id === userId);
  if (!targetUser) throw new Error('Member not found.');
  if (targetUser.discordId === targetOrg.ownerDiscordId) {
    throw new Error('Cannot boot the Org Founder.');
  }

  writeLocal(
    STORAGE_KEYS.users,
    users.map((u) => {
      if (u.id !== userId) return u;
      const nextOrgIds = u.orgIds.filter((id) => id !== orgId);
      const nextActive = u.activeOrgId === orgId ? nextOrgIds[0] : u.activeOrgId;
      return { ...u, orgIds: nextOrgIds, activeOrgId: nextActive };
    }),
  );
  writeLocal(
    STORAGE_KEYS.orgs,
    orgs.map((o) =>
      o.id === orgId
        ? {
            ...o,
            adminDiscordIds: (o.adminDiscordIds ?? []).filter((id) => id !== targetUser.discordId),
          }
        : o,
    ),
  );
  reconcileLocalOrphanedOrgOrders([orgId]);
  return buildLocalOrgManageData(orgId);
}

export async function setOrgMemberAdmin(
  orgId: string,
  discordId: string,
  isOrgAdmin: boolean,
): Promise<OrgManageData> {
  if (isNetlifyApiMode()) {
    return apiFetch<OrgManageData>('/api/orgs', {
      method: 'POST',
      body: JSON.stringify({ action: 'setOrgAdmin', orgId, discordId, isOrgAdmin }),
    });
  }
  const orgs = readLocal<LocalOrgRecord[]>(STORAGE_KEYS.orgs, SEED_ORGS);
  writeLocal(
    STORAGE_KEYS.orgs,
    orgs.map((o) => {
      if (o.id !== orgId) return o;
      const prev = o.adminDiscordIds ?? [];
      const next = isOrgAdmin
        ? Array.from(new Set([...prev, discordId]))
        : prev.filter((id) => id !== discordId);
      return { ...o, adminDiscordIds: next };
    }),
  );
  return buildLocalOrgManageData(orgId);
}

export async function transferOrgOwnership(
  orgId: string,
  targetDiscordId: string,
): Promise<OrgManageData> {
  if (isNetlifyApiMode()) {
    return apiFetch<OrgManageData>('/api/orgs', {
      method: 'POST',
      body: JSON.stringify({ action: 'transferOwnership', orgId, targetDiscordId }),
    });
  }
  const orgs = readLocal<LocalOrgRecord[]>(STORAGE_KEYS.orgs, SEED_ORGS);
  writeLocal(
    STORAGE_KEYS.orgs,
    orgs.map((o) => {
      if (o.id !== orgId) return o;
      const prevOwner = o.ownerDiscordId;
      const prevAdmins = o.adminDiscordIds ?? [];
      const nextAdmins = Array.from(
        new Set([...prevAdmins.filter((id) => id !== targetDiscordId), ...(prevOwner ? [prevOwner] : [])]),
      );
      return { ...o, ownerDiscordId: targetDiscordId, adminDiscordIds: nextAdmins };
    }),
  );
  return buildLocalOrgManageData(orgId);
}

function pushLocalNotifications(
  targets: { discordIds?: string[]; usernames?: string[] },
  payload: { kind: NotificationKind; message: string; orgId?: string; orgName?: string },
  excludeDiscordId?: string,
): void {
  const discordSet = new Set(
    (targets.discordIds ?? []).map((id) => id.trim()).filter((id) => id && id !== excludeDiscordId),
  );
  const nameSet = new Set(
    (targets.usernames ?? []).map((n) => n.trim().toLowerCase()).filter(Boolean),
  );
  if (discordSet.size === 0 && nameSet.size === 0) return;

  const users = readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
  const now = new Date().toISOString();
  let changed = false;
  const nextUsers = users.map((u) => {
    if (excludeDiscordId && u.discordId === excludeDiscordId) return u;
    const match =
      (u.discordId && discordSet.has(u.discordId)) ||
      nameSet.has(u.username.trim().toLowerCase());
    if (!match) return u;
    changed = true;
    const entry: UserNotification = {
      id: `ntf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      kind: payload.kind,
      message: payload.message,
      orgId: payload.orgId,
      orgName: payload.orgName,
      createdAt: now,
      read: false,
    };
    return {
      ...u,
      notifications: [entry, ...(u.notifications ?? [])].slice(0, 40),
    };
  });
  if (changed) writeLocal(STORAGE_KEYS.users, nextUsers);
}

export async function markNotificationsRead(
  notificationIds?: string[],
): Promise<UserNotification[]> {
  if (isNetlifyApiMode()) {
    const res = await apiFetch<{ notifications: UserNotification[] }>('/api/ops', {
      method: 'POST',
      body: JSON.stringify({ action: 'markNotificationsRead', notificationIds }),
    });
    return res.notifications;
  }

  const currentName = getRememberedUsername();
  const users = readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
  const idSet = notificationIds ? new Set(notificationIds) : null;
  let result: UserNotification[] = [];
  const nextUsers = users.map((u) => {
    if (u.username.toLowerCase() !== currentName.toLowerCase()) return u;
    const nextList = (u.notifications ?? []).map((n) =>
      !idSet || idSet.has(n.id) ? { ...n, read: true } : n,
    );
    result = nextList;
    return { ...u, notifications: nextList };
  });
  writeLocal(STORAGE_KEYS.users, nextUsers);
  return result;
}

export async function clearNotifications(): Promise<UserNotification[]> {
  if (isNetlifyApiMode()) {
    const res = await apiFetch<{ notifications: UserNotification[] }>('/api/ops', {
      method: 'POST',
      body: JSON.stringify({ action: 'clearNotifications' }),
    });
    return res.notifications;
  }

  const currentName = getRememberedUsername();
  const users = readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
  const nextUsers = users.map((u) =>
    u.username.toLowerCase() === currentName.toLowerCase() ? { ...u, notifications: [] } : u,
  );
  writeLocal(STORAGE_KEYS.users, nextUsers);
  return [];
}

function reconcileLocalOrphanedOrgOrders(orgIds: string[]): void {
  const uniqueOrgIds = Array.from(new Set(orgIds.map((id) => id.trim()).filter(Boolean)));
  if (uniqueOrgIds.length === 0) return;

  const users = readLocal<OrgUser[]>(STORAGE_KEYS.users, SEED_USERS);
  const miners = readLocal<MinerProfile[]>(STORAGE_KEYS.miners, SEED_MINERS);
  let orders = readLocal<CraftingOrder[]>(STORAGE_KEYS.orders, SEED_ORDERS);
  let wishlist = readLocal<WishlistEntry[]>(STORAGE_KEYS.wishlist, SEED_WISHLIST);
  const now = new Date().toISOString();
  let ordersChanged = false;
  let wishlistChanged = false;

  for (const orgId of uniqueOrgIds) {
    const activeMembers = users.filter((u) => !u.banned && u.orgIds.includes(orgId));
    const memberDiscordIds = new Set(activeMembers.map((u) => u.discordId).filter(Boolean));
    const memberUsernames = new Set(activeMembers.map((u) => u.username.trim().toLowerCase()));

    const orgMiners = miners.filter(
      (m) =>
        (m.discordId && memberDiscordIds.has(m.discordId)) ||
        memberUsernames.has(m.name.trim().toLowerCase()),
    );

    const availableBpIds = new Set<string>();
    const holdersByBp = new Map<string, Set<string>>();
    for (const m of orgMiners) {
      for (const bpId of m.blueprintIds) {
        availableBpIds.add(bpId);
        const set = holdersByBp.get(bpId) ?? new Set<string>();
        if (m.discordId) set.add(m.discordId);
        set.add(m.name.trim().toLowerCase());
        holdersByBp.set(bpId, set);
      }
    }

    const nextOrders: CraftingOrder[] = [];
    for (const order of orders) {
      if (order.orgId !== orgId || (order.status !== 'Queued' && order.status !== 'Claimed')) {
        nextOrders.push(order);
        continue;
      }

      if (!availableBpIds.has(order.blueprintId)) {
        ordersChanged = true;
        const alreadyWishlisted = wishlist.some(
          (w) =>
            w.orgId === orgId &&
            w.blueprintId === order.blueprintId &&
            ((order.requesterDiscordId && w.requesterDiscordId === order.requesterDiscordId) ||
              w.requesterName.trim().toLowerCase() === order.requesterName.trim().toLowerCase()),
        );
        if (!alreadyWishlisted) {
          const cleanNote = order.note.replace(/\s*\(auto-ordered from wishlist\)\s*/gi, '').trim();
          const wishNote = cleanNote
            ? `${cleanNote} (moved from order — no crafter available)`
            : 'Moved from order — no crafter currently holds this BP';
          wishlist = [
            {
              id: `wish-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
              orgId,
              blueprintId: order.blueprintId,
              itemName: order.itemName,
              requesterName: order.requesterName,
              requesterDiscordId: order.requesterDiscordId,
              note: wishNote,
              createdAt: now,
            },
            ...wishlist,
          ];
          wishlistChanged = true;
        }
        pushLocalNotifications(
          {
            discordIds: order.requesterDiscordId ? [order.requesterDiscordId] : [],
            usernames: !order.requesterDiscordId ? [order.requesterName] : [],
          },
          {
            kind: 'order_wishlisted',
            message: `Your order for ${order.quantity}× ${order.itemName} was moved to the Wishlist because no crafter in your org currently holds this blueprint.`,
            orgId,
          },
        );
      } else if (order.status === 'Claimed' && order.assignedCrafter) {
        const holders = holdersByBp.get(order.blueprintId);
        const crafterStillEligible = Boolean(
          holders &&
            ((order.assignedCrafterDiscordId && holders.has(order.assignedCrafterDiscordId)) ||
              holders.has(order.assignedCrafter.trim().toLowerCase())),
        );
        if (!crafterStillEligible) {
          ordersChanged = true;
          nextOrders.push({
            ...order,
            status: 'Queued',
            assignedCrafter: undefined,
            assignedCrafterDiscordId: undefined,
            updatedAt: now,
          });
        } else {
          nextOrders.push(order);
        }
      } else {
        nextOrders.push(order);
      }
    }
    orders = nextOrders;
  }

  if (ordersChanged) writeLocal(STORAGE_KEYS.orders, orders);
  if (wishlistChanged) writeLocal(STORAGE_KEYS.wishlist, wishlist);
}

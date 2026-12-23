import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Link2,
  Loader2,
  Pickaxe,
  ShieldBan,
  ShoppingBag,
  Upload,
} from 'lucide-react';
import { AboutModal } from './components/AboutModal';
import { AuthOrgGate } from './components/AuthOrgGate';
import { ClaimedMiningTab } from './components/ClaimedMiningTab';
import { LogbookTab } from './components/LogbookTab';
import { MinersBpsTab } from './components/MinersBpsTab';
import { OrdersTab } from './components/OrdersTab';
import { OrgAdminModal } from './components/OrgAdminModal';
import { OrgsDirectoryModal } from './components/OrgsDirectoryModal';
import { TopNav } from './components/TopNav';
import { LiveSpotlightTour, TUTORIAL_STEPS } from './components/TutorialOverlay';
import { WishlistTab } from './components/WishlistTab';
import { SEED_CATALOG } from './data/seedData';
import {
  TOUR_SAMPLE_CRAFTER_SCORES,
  TOUR_SAMPLE_MINERS,
  TOUR_SAMPLE_ORDERS,
  TOUR_SAMPLE_STOCKPILE,
  TOUR_SAMPLE_USERNAME,
  TOUR_SAMPLE_WISHLIST,
} from './data/tourSampleData';
import {
  addWishlistEntry,
  claimOrder,
  clearNotifications,
  createOrder,
  createOrg,
  getAuthSession,
  getLocalStockpile,
  getOrgBoardData,
  getPublicCatalogData,
  getStoreMode,
  joinOrg,
  joinOrgByInvite,
  logoutSession,
  markNotificationsRead,
  registerMiner,
  registerUser,
  removeMinerBlueprint,
  removeWishlistEntry,
  resetLocalDemoData,
  saveLocalStockpile,
  setLocalIsAdmin,
  switchOrg,
  syncCatalogBlueprints,
  unclaimOrder,
  updateOrderStatus,
} from './data/wixStore';

const AdminTab = lazy(() =>
  import('./components/AdminTab').then((m) => ({ default: m.AdminTab })),
);
import type {
  AuthSession,
  BlueprintItem,
  CatalogSyncResult,
  CraftingOrder,
  CreateOrderInput,
  CreateWishlistInput,
  DashboardMode,
  MinerProfile,
  OrderStatus,
  RegisterMinerInput,
  StockpileMap,
  WishlistEntry,
} from './types/ops';

export function App({ onNavigate }: { onNavigate?: (path: string) => void } = {}) {
  const [mode, setMode] = useState<DashboardMode>(() => {
    try {
      const tab = new URLSearchParams(window.location.search).get('tab');
      if (tab === 'admin') return 'admin';
    } catch {
      // ignore
    }
    return 'orders';
  });
  const [session, setSession] = useState<AuthSession>({
    user: null,
    isAdmin: false,
    memberOrgs: [],
    allOrgs: [],
  });
  const [orgModalOpen, setOrgModalOpen] = useState(false);
  const [orgAdminModalOpen, setOrgAdminModalOpen] = useState(false);
  const [orgsDirectoryOpen, setOrgsDirectoryOpen] = useState(false);
  const [signInModalOpen, setSignInModalOpen] = useState(false);
  const [aboutModalOpen, setAboutModalOpen] = useState(false);
  const [tourStepIndex, setTourStepIndex] = useState<number | null>(null);
  const [tourSeen, setTourSeen] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('orgforge_tour_seen_v1') === '1';
    } catch {
      return false;
    }
  });

  const markTourSeen = () => {
    setTourSeen(true);
    try {
      window.localStorage.setItem('orgforge_tour_seen_v1', '1');
    } catch {
      // ignore storage unavailability
    }
  };

  const handleTourStepChange = (nextIndex: number) => {
    const clamped = Math.max(0, Math.min(TUTORIAL_STEPS.length - 1, nextIndex));
    const nextMode = TUTORIAL_STEPS[clamped].mode;
    const switchedTab = nextMode !== mode;
    setTourStepIndex(clamped);
    setMode(nextMode);
    if (clamped === TUTORIAL_STEPS.length - 1) {
      markTourSeen();
    }
    if (switchedTab) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };
  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get('invite')?.trim();
      if (fromUrl) {
        window.sessionStorage.setItem('orgforge_pending_invite', fromUrl);
        return fromUrl;
      }
      return window.sessionStorage.getItem('orgforge_pending_invite');
    } catch {
      return null;
    }
  });
  const [joiningInvite, setJoiningInvite] = useState(false);
  const [inviteNotice, setInviteNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const joinedOrg = params.get('joinedOrg')?.trim();
      if (joinedOrg) {
        params.delete('joinedOrg');
        const nextSearch = params.toString();
        window.history.replaceState(
          {},
          '',
          window.location.pathname + (nextSearch ? `?${nextSearch}` : '') + window.location.hash,
        );
        return { type: 'success', text: `Joined ${joinedOrg} via invite link!` };
      }
    } catch {
      // Ignore
    }
    return null;
  });

  const [catalog, setCatalog] = useState<BlueprintItem[]>([]);
  const [miners, setMiners] = useState<MinerProfile[]>([]);
  const [orders, setOrders] = useState<CraftingOrder[]>([]);
  const [wishlist, setWishlist] = useState<WishlistEntry[]>([]);
  const [crafterScores, setCrafterScores] = useState<Record<string, number>>({});
  const [stockpile, setStockpile] = useState<StockpileMap>({});
  const [tourPreviewStockpile, setTourPreviewStockpile] =
    useState<StockpileMap>(TOUR_SAMPLE_STOCKPILE);

  const [loadingSession, setLoadingSession] = useState(true);
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pollWarning, setPollWarning] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const boardAbortRef = useRef<AbortController | null>(null);
  const boardReqIdRef = useRef(0);

  const backendMode = getStoreMode();
  const activeOrg =
    session.memberOrgs.find((o) => o.id === session.user?.activeOrgId) ??
    session.memberOrgs[0] ??
    null;
  const activeOrgId = activeOrg?.id ?? '';
  const userDiscordId = session.user?.discordId ?? '';
  const userBanned = Boolean(session.user?.banned);
  const canManageActiveOrg = Boolean(
    session.user &&
      !session.user.banned &&
      activeOrg &&
      (session.isAdmin ||
        activeOrg.ownerDiscordId === session.user.discordId ||
        (activeOrg.adminDiscordIds ?? []).includes(session.user.discordId)),
  );
  const isBanned = Boolean(session.user?.banned);
  const hasActiveOrg = Boolean(session.user && !isBanned && activeOrgId);
  const currentUsername = session.user?.username ?? '';

  const isTourActive = tourStepIndex !== null;
  const activeTourMode = isTourActive
    ? TUTORIAL_STEPS[tourStepIndex]?.mode ?? mode
    : mode;
  const tabHasEmptyData =
    (activeTourMode === 'orders' && miners.length === 0) ||
    (activeTourMode === 'wishlist' && wishlist.length === 0) ||
    (activeTourMode === 'logbook' && orders.length === 0) ||
    (activeTourMode === 'claimed' && !orders.some((o) => Boolean(o.assignedCrafter))) ||
    (activeTourMode === 'miners' && miners.length === 0);
  const usingSampleTourData = isTourActive && (!hasActiveOrg || tabHasEmptyData);

  const effectiveCatalog = catalog.length > 0 ? catalog : SEED_CATALOG;
  const effectiveMiners = usingSampleTourData ? TOUR_SAMPLE_MINERS : miners;
  const effectiveOrders = usingSampleTourData ? TOUR_SAMPLE_ORDERS : orders;
  const effectiveWishlist = usingSampleTourData ? TOUR_SAMPLE_WISHLIST : wishlist;
  const effectiveCrafterScores = usingSampleTourData ? TOUR_SAMPLE_CRAFTER_SCORES : crafterScores;
  const effectiveStockpile = usingSampleTourData ? tourPreviewStockpile : stockpile;
  const effectiveUsername = usingSampleTourData ? TOUR_SAMPLE_USERNAME : currentUsername;
  const effectiveHasActiveOrg = usingSampleTourData ? true : hasActiveOrg;

  const refreshSession = useCallback(async (silent = false) => {
    if (!silent) setLoadError(null);
    try {
      const s = await getAuthSession();
      setSession(s);
      setPollWarning(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load OrgForge session.';
      if (silent) {
        setPollWarning(`Background session refresh failed: ${msg}`);
      } else {
        setLoadError(msg);
      }
    } finally {
      if (!silent) setLoadingSession(false);
    }
  }, []);

  const refreshBoard = useCallback(async (orgId: string) => {
    if (!orgId) return;
    boardAbortRef.current?.abort();
    const controller = new AbortController();
    boardAbortRef.current = controller;
    const reqId = ++boardReqIdRef.current;

    setLoadingBoard(true);
    setLoadError(null);
    try {
      const data = await getOrgBoardData(orgId, { signal: controller.signal });
      if (controller.signal.aborted || reqId !== boardReqIdRef.current) return;
      setCatalog(data.catalog);
      setMiners(data.miners);
      setOrders(data.orders);
      setWishlist(data.wishlist);
      setCrafterScores(data.crafterScores ?? {});
      setStockpile(getLocalStockpile());
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === 'AbortError')
      ) {
        return;
      }
      if (reqId === boardReqIdRef.current) {
        setLoadError(err instanceof Error ? err.message : 'Failed to load org board data.');
      }
    } finally {
      if (reqId === boardReqIdRef.current) {
        setLoadingBoard(false);
      }
    }
  }, []);

  const refreshPublicCatalog = useCallback(async () => {
    boardAbortRef.current?.abort();
    const controller = new AbortController();
    boardAbortRef.current = controller;
    const reqId = ++boardReqIdRef.current;

    setLoadingBoard(true);
    setLoadError(null);
    try {
      const publicCatalog = await getPublicCatalogData({ signal: controller.signal });
      if (controller.signal.aborted || reqId !== boardReqIdRef.current) return;
      setCatalog(publicCatalog);
      setMiners([]);
      setOrders([]);
      setWishlist([]);
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === 'AbortError')
      ) {
        return;
      }
      if (reqId === boardReqIdRef.current) {
        setLoadError(err instanceof Error ? err.message : 'Failed to load blueprint catalog.');
      }
    } finally {
      if (reqId === boardReqIdRef.current) {
        setLoadingBoard(false);
      }
    }
  }, []);

  useEffect(() => {
    void refreshSession(false);
    return () => {
      boardAbortRef.current?.abort();
    };
  }, [refreshSession]);

  // Light background poll for fresh notifications while signed in
  useEffect(() => {
    if (!userDiscordId || userBanned) return;
    const interval = window.setInterval(() => {
      void refreshSession(true);
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [userDiscordId, userBanned, refreshSession]);

  useEffect(() => {
    if (loadingSession) return;
    if (userBanned) return;
    if (userDiscordId && activeOrgId) {
      void refreshBoard(activeOrgId);
    } else {
      void refreshPublicCatalog();
    }
  }, [loadingSession, userDiscordId, userBanned, activeOrgId, refreshBoard, refreshPublicCatalog]);

  // Automatically accept ?invite=<code> once signed in
  useEffect(() => {
    if (loadingSession || !pendingInviteCode || !session.user || session.user.banned) return;
    let cancelled = false;
    const code = pendingInviteCode;
    setPendingInviteCode(null);
    setJoiningInvite(true);
    try {
      window.sessionStorage.removeItem('orgforge_pending_invite');
      const url = new URL(window.location.href);
      if (url.searchParams.has('invite')) {
        url.searchParams.delete('invite');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    } catch {
      // ignore URL cleanup errors
    }

    joinOrgByInvite(code)
      .then(async (res) => {
        if (cancelled) return;
        setInviteNotice({
          type: 'success',
          text: `Joined ${res.org.name} via invite link!`,
        });
        await refreshSession();
      })
      .catch((err) => {
        if (cancelled) return;
        setInviteNotice({
          type: 'error',
          text: err instanceof Error ? err.message : 'Could not join org from invite link.',
        });
      })
      .finally(() => {
        if (!cancelled) setJoiningInvite(false);
      });

    return () => {
      cancelled = true;
    };
  }, [loadingSession, pendingInviteCode, session.user, refreshSession]);

  // If a non-admin somehow had mode === 'admin', return them to orders
  useEffect(() => {
    if (mode === 'admin' && !session.isAdmin) {
      setMode('orders');
    }
  }, [mode, session.isAdmin]);

  async function handleLocalSignIn(username: string, asAdmin?: boolean) {
    if (typeof asAdmin === 'boolean') {
      setLocalIsAdmin(asAdmin);
    }
    await registerUser(username);
    await refreshSession();
  }

  async function handleLogout() {
    try {
      setActionError(null);
      await logoutSession();
      setMode('orders');
      setOrgModalOpen(false);
      await refreshSession();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to sign out.');
    }
  }

  async function handleJoinOrg(orgId: string, password: string) {
    await joinOrg(orgId, password);
    await refreshSession();
  }

  async function handleCreateOrg(name: string, password: string) {
    await createOrg(name, password);
    await refreshSession();
  }

  async function handleSwitchOrg(orgId: string) {
    try {
      setActionError(null);
      await switchOrg(orgId);
      await refreshSession();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to switch organization.');
    }
  }

  async function handleSaveMiner(input: RegisterMinerInput): Promise<MinerProfile> {
    if (usingSampleTourData) {
      const existing = TOUR_SAMPLE_MINERS.find(
        (m) => m.name.toLowerCase() === input.name.trim().toLowerCase(),
      );
      return (
        existing ?? {
          id: 'tour-miner-preview',
          name: input.name.trim() || TOUR_SAMPLE_USERNAME,
          blueprintIds: input.blueprintIds,
          updatedAt: new Date().toISOString(),
        }
      );
    }
    const saved = await registerMiner(input, activeOrgId);
    setMiners((prev) => {
      const idx = prev.findIndex((m) => m.id === saved.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = saved;
        return next;
      }
      return [saved, ...prev];
    });
    // Refresh board so any auto-converted wishlist -> Logbook orders appear immediately
    if (activeOrgId) {
      void refreshBoard(activeOrgId);
    }
    return saved;
  }

  async function handleRemoveMinerBlueprint(minerId: string, blueprintId: string) {
    if (usingSampleTourData) return;
    const updated = await removeMinerBlueprint(minerId, blueprintId, activeOrgId);
    setMiners((prev) => prev.map((m) => (m.id === minerId ? updated : m)));
    if (activeOrgId) {
      void refreshBoard(activeOrgId);
    }
  }

  async function handleCreateOrder(input: CreateOrderInput) {
    if (usingSampleTourData) return;
    const created = await createOrder({ ...input, orgId: activeOrgId });
    setOrders((prev) => [created, ...prev]);
  }

  async function handleAddWishlist(input: CreateWishlistInput) {
    if (usingSampleTourData) return;
    const created = await addWishlistEntry({ ...input, orgId: activeOrgId });
    setWishlist((prev) => {
      if (prev.some((w) => w.id === created.id)) return prev;
      return [created, ...prev];
    });
  }

  async function handleRemoveWishlist(entryId: string) {
    if (usingSampleTourData) return;
    await removeWishlistEntry(entryId, activeOrgId);
    setWishlist((prev) => prev.filter((w) => w.id !== entryId));
  }

  async function handleSyncCatalog(incoming: BlueprintItem[]): Promise<CatalogSyncResult> {
    const result = await syncCatalogBlueprints(incoming);
    setCatalog(result.catalog);
    return result;
  }

  async function handleClaimOrder(orderId: string, crafterId: string) {
    if (usingSampleTourData) return;
    const updated = await claimOrder(orderId, crafterId, activeOrgId);
    setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
  }

  async function handleUnclaimOrder(orderId: string) {
    if (usingSampleTourData) return;
    const updated = await unclaimOrder(orderId, activeOrgId);
    setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
  }

  async function handleUpdateOrderStatus(
    orderId: string,
    status: OrderStatus,
    assignedCrafter?: string,
    meta?: { pickupLocation?: string; crafterNote?: string },
  ) {
    if (usingSampleTourData) return;
    const updated = await updateOrderStatus(orderId, status, assignedCrafter, activeOrgId, meta);
    setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
  }

  function handleChangeStockpile(key: string, amount: number) {
    if (usingSampleTourData) {
      setTourPreviewStockpile((prev) => ({ ...prev, [key]: Math.max(0, amount) }));
      return;
    }
    setStockpile((prev) => {
      const next = { ...prev, [key]: Math.max(0, amount) };
      saveLocalStockpile(next);
      return next;
    });
  }

  function handleClearStockpile() {
    if (usingSampleTourData) {
      setTourPreviewStockpile({});
      return;
    }
    setStockpile({});
    saveLocalStockpile({});
  }

  async function handleResetDemoData() {
    resetLocalDemoData();
    setLoadingSession(true);
    await refreshSession();
  }

  async function handleMarkNotificationsRead(ids?: string[]) {
    try {
      setActionError(null);
      const updated = await markNotificationsRead(ids);
      setSession((prev) =>
        prev.user ? { ...prev, user: { ...prev.user, notifications: updated } } : prev,
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to mark notifications read.');
    }
  }

  async function handleClearNotifications() {
    try {
      setActionError(null);
      const updated = await clearNotifications();
      setSession((prev) =>
        prev.user ? { ...prev, user: { ...prev.user, notifications: updated } } : prev,
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to clear notifications.');
    }
  }

  const { totalActiveCount, unclaimedActiveCount, claimedActiveCount } = useMemo(() => {
    let total = 0;
    let unclaimed = 0;
    let claimed = 0;
    for (const o of effectiveOrders) {
      if (o.status === 'Delivered') continue;
      total += 1;
      if (o.assignedCrafter) claimed += 1;
      else unclaimed += 1;
    }
    return {
      totalActiveCount: total,
      unclaimedActiveCount: unclaimed,
      claimedActiveCount: claimed,
    };
  }, [effectiveOrders]);
  const uniqueWishlistedBpCount = useMemo(
    () => new Set(effectiveWishlist.map((w) => w.blueprintId)).size,
    [effectiveWishlist],
  );

  const tabGateDescriptions: Record<Exclude<DashboardMode, 'orders' | 'admin'>, { title: string; body: string }> = {
    wishlist: {
      title: 'Org Blueprint Wishlist',
      body: 'Track which unowned Star Citizen blueprints your org wants to hunt next and see how many teammates requested each one.',
    },
    logbook: {
      title: 'Org Order Book',
      body: 'View active crafting orders in fair-share priority order so crafters with matching blueprints can claim and build them.',
    },
    claimed: {
      title: 'Crafter Log & Mining Bill',
      body: 'See orders you have claimed, update delivery status, and automatically calculate Low-Q and High-Q ore & gem totals.',
    },
    miners: {
      title: 'Crafter Admin & Log Scanner',
      body: 'Scan your local Star Citizen logbackups folder to automatically sync your unlocked blueprints across every org you belong to.',
    },
  };

  return (
    <div className="min-h-screen flex flex-col text-slate-100">
      <TopNav
        mode={mode}
        onChangeMode={setMode}
        user={session.user}
        isAdmin={session.isAdmin}
        memberOrgs={session.memberOrgs}
        activeOrgId={activeOrgId}
        canManageActiveOrg={canManageActiveOrg}
        pendingInviteCode={pendingInviteCode}
        onSwitchOrg={(id) => void handleSwitchOrg(id)}
        onOpenOrgModal={() => setOrgModalOpen(true)}
        onOpenOrgAdminModal={() => setOrgAdminModalOpen(true)}
        onOpenOrgsDirectoryModal={() => setOrgsDirectoryOpen(true)}
        onOpenSignInModal={() => setSignInModalOpen(true)}
        onOpenAboutModal={() => setAboutModalOpen(true)}
        onStartTour={() => handleTourStepChange(0)}
        onNavigate={onNavigate}
        tourSeen={tourSeen}
        highlightedTab={
          tourStepIndex !== null ? TUTORIAL_STEPS[tourStepIndex]?.mode ?? null : null
        }
        onLogout={() => void handleLogout()}
        notifications={session.user?.notifications ?? []}
        onMarkNotificationsRead={(ids) => void handleMarkNotificationsRead(ids)}
        onClearNotifications={() => void handleClearNotifications()}
        onResetDemoData={backendMode === 'local' ? () => void handleResetDemoData() : undefined}
        backendMode={backendMode}
        totalActiveCount={totalActiveCount}
        wishlistCount={uniqueWishlistedBpCount}
        unclaimedActiveCount={unclaimedActiveCount}
        claimedActiveCount={claimedActiveCount}
        minerCount={effectiveMiners.length}
      />

      <main data-tour="prod-workspace" className="w-full flex-1 px-4 py-5 sm:px-6">
        {pollWarning && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
            <span>{pollWarning}</span>
            <button
              type="button"
              onClick={() => setPollWarning(null)}
              className="text-amber-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {actionError && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="text-rose-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {inviteNotice && (
          <div
            className={`mb-4 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
              inviteNotice.type === 'success'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{inviteNotice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setInviteNotice(null)}
              className="text-slate-400 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {pendingInviteCode && !session.user && !loadingSession && (
          <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-4 py-3 text-xs text-indigo-100">
            <Link2 className="h-4 w-4 shrink-0 text-indigo-300" />
            <span>
              You&rsquo;ve been invited to join an org! Click{' '}
              <strong className="font-semibold text-white">Sign in with Discord</strong> in the
              top-right corner to accept your invite automatically (no password required).
            </span>
          </div>
        )}

        {loadingSession ? (
          <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-slate-400">
            <Loader2 className="h-7 w-7 animate-spin text-sky-400" />
            <p className="text-sm">Loading OrgForge...</p>
          </div>
        ) : loadError ? (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-6 text-center">
            <p className="text-sm font-medium text-rose-200">{loadError}</p>
            <button
              type="button"
              onClick={() => void refreshSession()}
              className="mt-3 rounded-lg bg-rose-500 px-4 py-2 text-xs font-semibold text-slate-950"
            >
              Retry
            </button>
          </div>
        ) : isBanned ? (
          <div className="mx-auto my-12 max-w-lg rounded-xl border border-rose-500/40 bg-slate-900 p-6 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-rose-500/15 text-rose-300">
              <ShieldBan className="h-5 w-5" />
            </div>
            <h2 className="mt-3 text-lg font-semibold text-slate-100">Account Suspended</h2>
            <p className="mt-1.5 text-sm text-slate-400">
              Your OrgForge account ({session.user?.username}) has been suspended by an
              administrator.
            </p>
            {session.user?.bannedReason && (
              <p className="mt-3 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-300">
                Reason: {session.user.bannedReason}
              </p>
            )}
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="mt-5 rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500"
            >
              Sign out
            </button>
          </div>
        ) : mode === 'admin' && session.isAdmin ? (
          <Suspense
            fallback={
              <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-slate-400">
                <Loader2 className="h-6 w-6 animate-spin text-sky-400" />
                <p className="text-xs">Loading Admin Console...</p>
              </div>
            }
          >
            <AdminTab
              catalog={catalog}
              onSyncCatalog={handleSyncCatalog}
              onBlueprintUpdated={(updated) =>
                setCatalog((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
              }
              onOrgsOrUsersChanged={() => void refreshSession()}
            />
          </Suspense>
        ) : loadingBoard && catalog.length === 0 ? (
          <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-slate-400">
            <Loader2 className="h-7 w-7 animate-spin text-sky-400" />
            <p className="text-sm">Loading blueprints...</p>
          </div>
        ) : mode === 'orders' ? (
          <div className="space-y-5">
            {!usingSampleTourData && !session.user ? (
              <section className="ref-panel overflow-hidden">
                <div className="ref-strip">
                  <span>// ORGFORGE OVERVIEW · PRODUCTION &amp; FABRICATION</span>
                  <span>00</span>
                </div>
                <div className="p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#2B323E] pb-4">
                    <div>
                      <div className="flex items-center gap-3">
                        <div className="ref-hatch-olive h-3.5 w-24" />
                        <span className="font-display text-xl font-medium tracking-[0.12em] text-[#E6E8EC] uppercase sm:text-2xl">
                          ORG CRAFTING &amp; EXTRACTION TERMINAL
                        </span>
                      </div>
                      <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-[#8B929E] sm:text-sm">
                        Browse Star Citizen schematics below.{' '}
                        <span className="font-mono-tech font-bold text-[#9DA938] uppercase">
                          Sign In
                        </span>{' '}
                        with the top bar to access your workspace.
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {[
                      {
                        idx: '01',
                        icon: Building2,
                        accent: 'text-[#C86428]',
                        title: 'Link Station / Org',
                        desc: 'Authenticate with Discord, join an org via invite or password, or open a private org console.',
                      },
                      {
                        idx: '02',
                        icon: ShoppingBag,
                        accent: 'text-[#9DA938]',
                        title: 'Setup Work Orders',
                        desc: 'Order from org owned blueprints, or wishlist missing blueprints.',
                      },
                      {
                        idx: '03',
                        icon: Upload,
                        accent: 'text-[#C86428]',
                        title: 'Sync Game Logs',
                        desc: 'Scan your local Star Citizen logbackups folder in-browser to sync unlocked blueprints.',
                      },
                      {
                        idx: '04',
                        icon: Pickaxe,
                        accent: 'text-[#9DA938]',
                        title: 'Claim & Produce',
                        desc: 'Claim fair-share work orders and pull an aggregated High-Q / Low-Q ore & gem manifest.',
                      },
                    ].map((step) => {
                      const Icon = step.icon;
                      return (
                        <div key={step.title} className="border border-[#2B323E] bg-[#131519]">
                          <div className="ref-strip-dark">
                            <span>// {step.title}</span>
                            <span>{step.idx}</span>
                          </div>
                          <div className="p-3.5">
                            <Icon className={`h-4 w-4 ${step.accent}`} />
                            <p className="mt-2 text-xs leading-relaxed text-[#8B929E]">
                              {step.desc}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            ) : !usingSampleTourData && joiningInvite ? (
              <div className="ref-panel flex items-center justify-center gap-3 p-8 text-xs text-[#9DA938]">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span className="font-mono-tech uppercase">
                  Accepting org invite link (no password required)...
                </span>
              </div>
            ) : !usingSampleTourData && session.user && !hasActiveOrg ? (
              <div className="ref-panel overflow-hidden">
                <div className="ref-strip">
                  <span>// STATION ASSIGNMENT REQUIRED</span>
                  <span>00</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-4 p-5">
                  <div className="max-w-2xl">
                    <h2 className="font-display text-lg font-medium tracking-[0.1em] text-[#E6E8EC] uppercase">
                      Welcome, {session.user.username} — Link an Organization
                    </h2>
                    <p className="mt-1 text-xs text-[#8B929E]">
                      Join an existing org with its password or create your own workspace to setup
                      work orders, track wishlists, and sync blueprints.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOrgModalOpen(true)}
                    className="ref-btn-olive font-mono-tech inline-flex items-center gap-2 px-4 py-2 text-[11px] tracking-wider uppercase"
                  >
                    <Building2 className="h-4 w-4" />
                    <span>Setup Org Workspace</span>
                  </button>
                </div>
              </div>
            ) : null}

            <OrdersTab
              catalog={effectiveCatalog}
              miners={effectiveMiners}
              wishlist={effectiveWishlist}
              currentUsername={effectiveUsername}
              crafterScores={effectiveCrafterScores}
              hasActiveOrg={effectiveHasActiveOrg}
              onOpenOrgModal={() => setOrgModalOpen(true)}
              onCreateOrder={handleCreateOrder}
              onAddWishlist={handleAddWishlist}
              onGoToWishlistTab={() => setMode('wishlist')}
            />
          </div>
        ) : !effectiveHasActiveOrg ? (
          <div className="mx-auto my-8 max-w-xl rounded-xl border border-slate-800 bg-slate-900 p-6 text-center">
            <h2 className="text-lg font-semibold text-slate-100">
              {mode !== 'admin' ? tabGateDescriptions[mode].title : 'OrgForge'}
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              {mode !== 'admin' ? tabGateDescriptions[mode].body : ''}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              {!session.user ? (
                <p className="w-full text-xs text-slate-400">
                  Use <span className="font-medium text-indigo-300">Sign in with Discord</span> in
                  the top-right corner to access this section.
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => setOrgModalOpen(true)}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-500 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-400"
                >
                  <Building2 className="h-4 w-4" />
                  <span>Join or Create an Org</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setMode('orders')}
                className="rounded-lg border border-slate-700 bg-slate-950 px-4 py-2.5 text-xs font-medium text-slate-300 hover:text-white"
              >
                Browse Blueprints
              </button>
            </div>
          </div>
        ) : mode === 'wishlist' ? (
          <WishlistTab
            catalog={effectiveCatalog}
            miners={effectiveMiners}
            wishlist={effectiveWishlist}
            currentUsername={effectiveUsername}
            onRemoveWishlistEntry={handleRemoveWishlist}
            onGoToOrdersTab={() => setMode('orders')}
          />
        ) : mode === 'logbook' ? (
          <LogbookTab
            catalog={effectiveCatalog}
            miners={effectiveMiners}
            orders={effectiveOrders}
            currentUsername={effectiveUsername}
            onClaimOrder={handleClaimOrder}
            onUnclaimOrder={handleUnclaimOrder}
            onGoToClaimedTab={() => setMode('claimed')}
            onGoToMinersTab={() => setMode('miners')}
          />
        ) : mode === 'claimed' ? (
          <ClaimedMiningTab
            catalog={effectiveCatalog}
            miners={effectiveMiners}
            orders={effectiveOrders}
            currentUsername={effectiveUsername}
            crafterScores={effectiveCrafterScores}
            stockpile={effectiveStockpile}
            onUpdateOrderStatus={handleUpdateOrderStatus}
            onUnclaimOrder={handleUnclaimOrder}
            onChangeStockpile={handleChangeStockpile}
            onClearStockpile={handleClearStockpile}
            onGoToLogbook={() => setMode('logbook')}
            onNavigate={onNavigate}
            isPreview={usingSampleTourData}
          />
        ) : mode === 'miners' ? (
          <MinersBpsTab
            catalog={effectiveCatalog}
            miners={effectiveMiners}
            wishlist={effectiveWishlist}
            currentUsername={effectiveUsername}
            onSaveMiner={handleSaveMiner}
            onRemoveMinerBlueprint={handleRemoveMinerBlueprint}
          />
        ) : null}
      </main>

      {signInModalOpen && !session.user && (
        <AuthOrgGate
          backendMode={backendMode}
          signedInUsername={null}
          allOrgs={session.allOrgs}
          memberOrgIds={[]}
          isModal
          onClose={() => setSignInModalOpen(false)}
          onLocalSignIn={handleLocalSignIn}
          onJoinOrg={handleJoinOrg}
          onCreateOrg={handleCreateOrg}
        />
      )}

      {orgModalOpen && session.user && !isBanned && (
        <AuthOrgGate
          backendMode={backendMode}
          signedInUsername={session.user.username}
          allOrgs={session.allOrgs}
          memberOrgIds={session.user.orgIds}
          isModal
          onClose={() => setOrgModalOpen(false)}
          onLocalSignIn={handleLocalSignIn}
          onJoinOrg={handleJoinOrg}
          onCreateOrg={handleCreateOrg}
        />
      )}
      {orgAdminModalOpen && session.user && activeOrg && canManageActiveOrg && (
        <OrgAdminModal
          orgId={activeOrg.id}
          orgName={activeOrg.name}
          currentDiscordId={session.user.discordId}
          onClose={() => setOrgAdminModalOpen(false)}
          onOrgUpdated={() => {
            void refreshSession();
            if (activeOrgId) void refreshBoard(activeOrgId);
          }}
        />
      )}
      {orgsDirectoryOpen && (
        <OrgsDirectoryModal
          orgs={session.allOrgs}
          memberOrgIds={session.user?.orgIds ?? []}
          isSignedIn={Boolean(session.user)}
          onClose={() => setOrgsDirectoryOpen(false)}
          onSelectJoinOrg={() => setOrgModalOpen(true)}
        />
      )}

      {aboutModalOpen && <AboutModal onClose={() => setAboutModalOpen(false)} />}

      {tourStepIndex !== null && (
        <LiveSpotlightTour
          stepIndex={tourStepIndex}
          isSignedIn={Boolean(session.user)}
          sampleDataActive={usingSampleTourData}
          onChangeStep={handleTourStepChange}
          onClose={() => {
            if (tourStepIndex > 0) markTourSeen();
            setTourStepIndex(null);
            setTourPreviewStockpile(TOUR_SAMPLE_STOCKPILE);
          }}
          onOpenAuth={() => setSignInModalOpen(true)}
        />
      )}
    </div>
  );
}

export default App;

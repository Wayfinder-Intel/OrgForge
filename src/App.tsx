import { useCallback, useEffect, useState } from 'react';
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
import { AdminTab } from './components/AdminTab';
import { AuthOrgGate } from './components/AuthOrgGate';
import { ClaimedMiningTab } from './components/ClaimedMiningTab';
import { LogbookTab } from './components/LogbookTab';
import { MinersBpsTab } from './components/MinersBpsTab';
import { OrdersTab } from './components/OrdersTab';
import { OrgAdminModal } from './components/OrgAdminModal';
import { OrgsDirectoryModal } from './components/OrgsDirectoryModal';
import { TopNav } from './components/TopNav';
import { WishlistTab } from './components/WishlistTab';
import {
  addWishlistEntry,
  claimOrder,
  clearNotifications,
  confirmOrderDelivery,
  createOrder,
  createOrg,
  deleteOrder,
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

export function App() {
  const [mode, setMode] = useState<DashboardMode>('orders');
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
  const [inviteNotice, setInviteNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  const [catalog, setCatalog] = useState<BlueprintItem[]>([]);
  const [miners, setMiners] = useState<MinerProfile[]>([]);
  const [orders, setOrders] = useState<CraftingOrder[]>([]);
  const [wishlist, setWishlist] = useState<WishlistEntry[]>([]);
  const [crafterScores, setCrafterScores] = useState<Record<string, number>>({});
  const [stockpile, setStockpile] = useState<StockpileMap>({});

  const [loadingSession, setLoadingSession] = useState(true);
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const backendMode = getStoreMode();
  const activeOrg =
    session.memberOrgs.find((o) => o.id === session.user?.activeOrgId) ??
    session.memberOrgs[0] ??
    null;
  const activeOrgId = activeOrg?.id ?? '';
  const canManageActiveOrg = Boolean(
    session.user &&
      !session.user.banned &&
      activeOrg &&
      (session.isAdmin ||
        activeOrg.ownerDiscordId === session.user.discordId ||
        (activeOrg.adminDiscordIds ?? []).includes(session.user.discordId)),
  );

  const refreshSession = useCallback(async () => {
    setLoadError(null);
    try {
      const s = await getAuthSession();
      setSession(s);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load OrgForge session.');
    } finally {
      setLoadingSession(false);
    }
  }, []);

  const refreshBoard = useCallback(async (orgId: string) => {
    if (!orgId) return;
    setLoadingBoard(true);
    setLoadError(null);
    try {
      const data = await getOrgBoardData(orgId);
      setCatalog(data.catalog);
      setMiners(data.miners);
      setOrders(data.orders);
      setWishlist(data.wishlist);
      setCrafterScores(data.crafterScores ?? {});
      setStockpile(getLocalStockpile());
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load org board data.');
    } finally {
      setLoadingBoard(false);
    }
  }, []);

  const refreshPublicCatalog = useCallback(async () => {
    setLoadingBoard(true);
    setLoadError(null);
    try {
      const publicCatalog = await getPublicCatalogData();
      setCatalog(publicCatalog);
      setMiners([]);
      setOrders([]);
      setWishlist([]);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load blueprint catalog.');
    } finally {
      setLoadingBoard(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  // Light background poll for fresh notifications while signed in
  useEffect(() => {
    if (!session.user || session.user.banned) return;
    const interval = window.setInterval(() => {
      void refreshSession();
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [session.user, refreshSession]);

  useEffect(() => {
    if (loadingSession) return;
    if (session.user?.banned) return;
    if (session.user && activeOrgId) {
      void refreshBoard(activeOrgId);
    } else {
      void refreshPublicCatalog();
    }
  }, [loadingSession, session.user, activeOrgId, refreshBoard, refreshPublicCatalog]);

  // Automatically accept ?invite=<code> once signed in
  useEffect(() => {
    if (loadingSession || !pendingInviteCode || !session.user || session.user.banned) return;
    let cancelled = false;
    const code = pendingInviteCode;
    setPendingInviteCode(null);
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
    await logoutSession();
    setMode('orders');
    setOrgModalOpen(false);
    await refreshSession();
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
    await switchOrg(orgId);
    await refreshSession();
  }

  async function handleSaveMiner(input: RegisterMinerInput): Promise<MinerProfile> {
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
    const updated = await removeMinerBlueprint(minerId, blueprintId, activeOrgId);
    setMiners((prev) => prev.map((m) => (m.id === minerId ? updated : m)));
    if (activeOrgId) {
      void refreshBoard(activeOrgId);
    }
  }

  async function handleCreateOrder(input: CreateOrderInput) {
    const created = await createOrder({ ...input, orgId: activeOrgId });
    setOrders((prev) => [created, ...prev]);
  }

  async function handleDeleteOrder(orderId: string) {
    await deleteOrder(orderId, activeOrgId);
    setOrders((prev) => prev.filter((o) => o.id !== orderId));
  }

  async function handleAddWishlist(input: CreateWishlistInput) {
    const created = await addWishlistEntry({ ...input, orgId: activeOrgId });
    setWishlist((prev) => {
      if (prev.some((w) => w.id === created.id)) return prev;
      return [created, ...prev];
    });
  }

  async function handleRemoveWishlist(entryId: string) {
    await removeWishlistEntry(entryId, activeOrgId);
    setWishlist((prev) => prev.filter((w) => w.id !== entryId));
  }

  async function handleSyncCatalog(incoming: BlueprintItem[]): Promise<CatalogSyncResult> {
    const result = await syncCatalogBlueprints(incoming);
    setCatalog(result.catalog);
    return result;
  }

  async function handleClaimOrder(orderId: string, crafterId: string) {
    const updated = await claimOrder(orderId, crafterId, activeOrgId);
    setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
  }

  async function handleUnclaimOrder(orderId: string) {
    const updated = await unclaimOrder(orderId, activeOrgId);
    setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
  }

  async function handleUpdateOrderStatus(
    orderId: string,
    status: OrderStatus,
    assignedCrafter?: string,
    meta?: { pickupLocation?: string; crafterNote?: string },
  ) {
    const updated = await updateOrderStatus(orderId, status, assignedCrafter, activeOrgId, meta);
    setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
  }

  async function handleConfirmDelivery(orderId: string, thumbsUp: boolean) {
    const updated = await confirmOrderDelivery(orderId, thumbsUp, activeOrgId);
    setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
    if (thumbsUp && activeOrgId) {
      void refreshBoard(activeOrgId);
    }
  }

  function handleChangeStockpile(key: string, amount: number) {
    setStockpile((prev) => {
      const next = { ...prev, [key]: Math.max(0, amount) };
      saveLocalStockpile(next);
      return next;
    });
  }

  function handleClearStockpile() {
    setStockpile({});
    saveLocalStockpile({});
  }

  async function handleResetDemoData() {
    resetLocalDemoData();
    setLoadingSession(true);
    await refreshSession();
  }

  async function handleMarkNotificationsRead(ids?: string[]) {
    const updated = await markNotificationsRead(ids);
    setSession((prev) =>
      prev.user ? { ...prev, user: { ...prev.user, notifications: updated } } : prev,
    );
  }

  async function handleClearNotifications() {
    const updated = await clearNotifications();
    setSession((prev) =>
      prev.user ? { ...prev, user: { ...prev.user, notifications: updated } } : prev,
    );
  }

  const isBanned = Boolean(session.user?.banned);
  const hasActiveOrg = Boolean(session.user && !isBanned && activeOrgId);
  const currentUsername = session.user?.username ?? '';
  const totalActiveCount = orders.filter((o) => o.status !== 'Delivered').length;
  const unclaimedActiveCount = orders.filter(
    (o) => o.status !== 'Delivered' && !o.assignedCrafter,
  ).length;
  const claimedActiveCount = orders.filter(
    (o) => o.status !== 'Delivered' && Boolean(o.assignedCrafter),
  ).length;
  const uniqueWishlistedBpCount = new Set(wishlist.map((w) => w.blueprintId)).size;

  const tabGateDescriptions: Record<Exclude<DashboardMode, 'orders' | 'admin'>, { title: string; body: string }> = {
    wishlist: {
      title: 'Org Blueprint Wishlist',
      body: 'Track which unowned Star Citizen blueprints your org wants to hunt next and see how many teammates requested each one.',
    },
    logbook: {
      title: 'Org Crafting Logbook',
      body: 'View active crafting orders in fair-share priority order so crafters with matching blueprints can claim and build them.',
    },
    claimed: {
      title: 'Crafter Dashboard & Mining Bill',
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
        minerCount={miners.length}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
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
          <AdminTab
            catalog={catalog}
            onSyncCatalog={handleSyncCatalog}
            onBlueprintUpdated={(updated) =>
              setCatalog((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
            }
            onOrgsOrUsersChanged={() => void refreshSession()}
          />
        ) : loadingBoard && catalog.length === 0 ? (
          <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-slate-400">
            <Loader2 className="h-7 w-7 animate-spin text-sky-400" />
            <p className="text-sm">Loading blueprints...</p>
          </div>
        ) : mode === 'orders' ? (
          <div className="space-y-5">
            {!session.user ? (
              <section className="belt-panel overflow-hidden">
                <div className="belt-bar">
                  <span className="flex items-center gap-2 text-[#EFE9DD]">
                    <span className="belt-led bg-[#EA580C]" />
                    BELT-NET // FABRICATION &amp; SALVAGE OPS
                  </span>
                  <span className="text-[#EAB308]">{catalog.length} SCHEMATICS</span>
                </div>
                <div className="p-5 sm:p-6">
                  <div className="border-b border-[#D6BD9E]/15 pb-4">
                    <h2 className="font-display text-2xl font-bold tracking-[0.08em] text-[#EFE9DD] uppercase sm:text-3xl">
                      Crew Crafting, Blueprints &amp; Ore Manifests
                    </h2>
                    <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[#9B8F80] sm:text-sm">
                      Browse {catalog.length} Star Citizen schematics below — or hit{' '}
                      <span className="font-mono-tech font-bold text-[#F97316] uppercase">
                        Link Discord
                      </span>{' '}
                      at the top right to connect your crew workspace.
                    </p>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {[
                      {
                        idx: '01',
                        icon: Building2,
                        accent: 'text-[#F97316]',
                        title: 'Link Your Crew',
                        desc: 'Auth with Discord, join via invite or password, or spin up a private crew deck.',
                      },
                      {
                        idx: '02',
                        icon: ShoppingBag,
                        accent: 'text-[#A3E635]',
                        title: 'Place Orders',
                        desc: 'Order any owned schematic in Standard or High-Q (800+q), or wishlist missing BPs.',
                      },
                      {
                        idx: '03',
                        icon: Upload,
                        accent: 'text-[#EAB308]',
                        title: 'Sync Game Logs',
                        desc: 'Scan your local Star Citizen logbackups folder in-browser to sync unlocked blueprints.',
                      },
                      {
                        idx: '04',
                        icon: Pickaxe,
                        accent: 'text-[#F97316]',
                        title: 'Claim & Rock-Hop',
                        desc: 'Claim fair-share orders and get a live High-Q / Low-Q ore & gem extraction manifest.',
                      },
                    ].map((step) => {
                      const Icon = step.icon;
                      return (
                        <div
                          key={step.title}
                          className="rounded-[2px] border border-[#D6BD9E]/14 border-t-2 border-t-[#EA580C]/60 bg-[#0F0C0A] p-3.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono-tech text-[10px] font-bold tracking-widest text-[#574E44]">
                              OP // {step.idx}
                            </span>
                            <Icon className={`h-4 w-4 ${step.accent}`} />
                          </div>
                          <h3 className="font-display mt-2 text-base font-bold tracking-[0.08em] text-[#EFE9DD] uppercase">
                            {step.title}
                          </h3>
                          <p className="mt-1 text-xs leading-relaxed text-[#9B8F80]">
                            {step.desc}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            ) : !hasActiveOrg ? (
              <div className="belt-panel flex flex-wrap items-center justify-between gap-4 border-l-4 border-l-[#EA580C] px-5 py-4">
                <div className="max-w-2xl">
                  <div className="font-mono-tech text-[10px] font-bold tracking-widest text-[#F97316] uppercase">
                    NO ACTIVE CREW LINKED
                  </div>
                  <h2 className="font-display mt-1 text-xl font-bold tracking-[0.08em] text-[#EFE9DD] uppercase">
                    Welcome, {session.user.username} — Join or Start a Crew
                  </h2>
                  <p className="mt-1 text-xs text-[#9B8F80]">
                    Join an existing crew with its password or create your own private workspace to
                    place orders, track wishlists, and sync schematics.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOrgModalOpen(true)}
                  className="belt-btn-rust font-mono-tech inline-flex items-center gap-2 px-4 py-2 text-[11px] tracking-wider uppercase"
                >
                  <Building2 className="h-4 w-4" />
                  <span>Join or Create Crew</span>
                </button>
              </div>
            ) : null}

            <OrdersTab
              catalog={catalog}
              miners={miners}
              orders={orders}
              wishlist={wishlist}
              currentUsername={currentUsername}
              crafterScores={crafterScores}
              hasActiveOrg={hasActiveOrg}
              onOpenOrgModal={() => setOrgModalOpen(true)}
              onRegisterUsername={(name) => handleLocalSignIn(name)}
              onCreateOrder={handleCreateOrder}
              onDeleteOrder={handleDeleteOrder}
              onConfirmDelivery={handleConfirmDelivery}
              onAddWishlist={handleAddWishlist}
              onGoToWishlistTab={() => setMode('wishlist')}
            />
          </div>
        ) : !hasActiveOrg ? (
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
            catalog={catalog}
            miners={miners}
            wishlist={wishlist}
            currentUsername={currentUsername}
            onRemoveWishlistEntry={handleRemoveWishlist}
            onGoToOrdersTab={() => setMode('orders')}
          />
        ) : mode === 'logbook' ? (
          <LogbookTab
            catalog={catalog}
            miners={miners}
            orders={orders}
            currentUsername={currentUsername}
            onClaimOrder={handleClaimOrder}
            onUnclaimOrder={handleUnclaimOrder}
            onGoToClaimedTab={() => setMode('claimed')}
            onGoToMinersTab={() => setMode('miners')}
          />
        ) : mode === 'claimed' ? (
          <ClaimedMiningTab
            catalog={catalog}
            miners={miners}
            orders={orders}
            currentUsername={currentUsername}
            crafterScores={crafterScores}
            stockpile={stockpile}
            onUpdateOrderStatus={handleUpdateOrderStatus}
            onUnclaimOrder={handleUnclaimOrder}
            onChangeStockpile={handleChangeStockpile}
            onClearStockpile={handleClearStockpile}
            onGoToLogbook={() => setMode('logbook')}
          />
        ) : mode === 'miners' ? (
          <MinersBpsTab
            catalog={catalog}
            miners={miners}
            wishlist={wishlist}
            currentUsername={currentUsername}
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
    </div>
  );
}

export default App;

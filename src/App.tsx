import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AdminTab } from './components/AdminTab';
import { AuthOrgGate } from './components/AuthOrgGate';
import { ClaimedMiningTab } from './components/ClaimedMiningTab';
import { LogbookTab } from './components/LogbookTab';
import { MinersBpsTab } from './components/MinersBpsTab';
import { OrdersTab } from './components/OrdersTab';
import { TopNav } from './components/TopNav';
import { WishlistTab } from './components/WishlistTab';
import {
  addWishlistEntry,
  claimOrder,
  createOrder,
  createOrg,
  deleteOrder,
  getAuthSession,
  getLocalStockpile,
  getOrgBoardData,
  getStoreMode,
  joinOrg,
  logoutSession,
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

  const [catalog, setCatalog] = useState<BlueprintItem[]>([]);
  const [miners, setMiners] = useState<MinerProfile[]>([]);
  const [orders, setOrders] = useState<CraftingOrder[]>([]);
  const [wishlist, setWishlist] = useState<WishlistEntry[]>([]);
  const [stockpile, setStockpile] = useState<StockpileMap>({});

  const [loadingSession, setLoadingSession] = useState(true);
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const backendMode = getStoreMode();
  const activeOrgId =
    session.user?.activeOrgId &&
    session.memberOrgs.some((o) => o.id === session.user?.activeOrgId)
      ? session.user.activeOrgId
      : session.memberOrgs[0]?.id ?? '';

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
      setStockpile(getLocalStockpile());
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load org board data.');
    } finally {
      setLoadingBoard(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    if (session.user && activeOrgId) {
      void refreshBoard(activeOrgId);
    }
  }, [session.user, activeOrgId, refreshBoard]);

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
    return saved;
  }

  async function handleRemoveMinerBlueprint(minerId: string, blueprintId: string) {
    const updated = await removeMinerBlueprint(minerId, blueprintId, activeOrgId);
    setMiners((prev) => prev.map((m) => (m.id === minerId ? updated : m)));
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
  ) {
    const updated = await updateOrderStatus(orderId, status, assignedCrafter, activeOrgId);
    setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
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

  const currentUsername = session.user?.username ?? '';
  const totalActiveCount = orders.filter((o) => o.status !== 'Delivered').length;
  const unclaimedActiveCount = orders.filter(
    (o) => o.status !== 'Delivered' && !o.assignedCrafter,
  ).length;
  const claimedActiveCount = orders.filter(
    (o) => o.status !== 'Delivered' && Boolean(o.assignedCrafter),
  ).length;
  const uniqueWishlistedBpCount = new Set(wishlist.map((w) => w.blueprintId)).size;

  return (
    <div className="min-h-screen flex flex-col text-slate-100">
      <TopNav
        mode={mode}
        onChangeMode={setMode}
        user={session.user}
        isAdmin={session.isAdmin}
        memberOrgs={session.memberOrgs}
        activeOrgId={activeOrgId}
        onSwitchOrg={(id) => void handleSwitchOrg(id)}
        onOpenOrgModal={() => setOrgModalOpen(true)}
        onLogout={() => void handleLogout()}
        onResetDemoData={backendMode === 'local' ? () => void handleResetDemoData() : undefined}
        backendMode={backendMode}
        totalActiveCount={totalActiveCount}
        wishlistCount={uniqueWishlistedBpCount}
        unclaimedActiveCount={unclaimedActiveCount}
        claimedActiveCount={claimedActiveCount}
        minerCount={miners.length}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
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
        ) : !session.user || session.memberOrgs.length === 0 ? (
          <AuthOrgGate
            backendMode={backendMode}
            signedInUsername={session.user?.username ?? null}
            allOrgs={session.allOrgs}
            memberOrgIds={session.user?.orgIds ?? []}
            onLocalSignIn={handleLocalSignIn}
            onJoinOrg={handleJoinOrg}
            onCreateOrg={handleCreateOrg}
          />
        ) : loadingBoard ? (
          <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-slate-400">
            <Loader2 className="h-7 w-7 animate-spin text-sky-400" />
            <p className="text-sm">Loading org board...</p>
          </div>
        ) : mode === 'orders' ? (
          <OrdersTab
            catalog={catalog}
            miners={miners}
            orders={orders}
            wishlist={wishlist}
            currentUsername={currentUsername}
            onRegisterUsername={(name) => handleLocalSignIn(name)}
            onCreateOrder={handleCreateOrder}
            onDeleteOrder={handleDeleteOrder}
            onAddWishlist={handleAddWishlist}
            onGoToWishlistTab={() => setMode('wishlist')}
          />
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
            currentUsername={currentUsername}
            onSaveMiner={handleSaveMiner}
            onRemoveMinerBlueprint={handleRemoveMinerBlueprint}
          />
        ) : session.isAdmin ? (
          <AdminTab catalog={catalog} onSyncCatalog={handleSyncCatalog} />
        ) : null}
      </main>

      {orgModalOpen && session.user && (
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
    </div>
  );
}

export default App;

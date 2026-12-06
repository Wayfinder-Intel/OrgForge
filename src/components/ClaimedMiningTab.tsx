import { useMemo, useState } from 'react';
import { CheckCircle2, Eraser } from 'lucide-react';
import type {
  BlueprintItem,
  CraftingOrder,
  MinerProfile,
  MiningBillRow,
  OrderStatus,
  StockpileMap,
} from '../types/ops';
import { computeMiningBill, formatMaterialAmount } from '../utils/miningBill';
import { StatusBadge } from './StatusPipeline';

interface ClaimedMiningTabProps {
  catalog: BlueprintItem[];
  miners: MinerProfile[];
  orders: CraftingOrder[];
  currentUsername: string;
  stockpile: StockpileMap;
  onUpdateOrderStatus: (
    orderId: string,
    status: OrderStatus,
    assignedCrafter?: string,
  ) => Promise<void>;
  onUnclaimOrder: (orderId: string) => Promise<void>;
  onChangeStockpile: (key: string, scuOrUnitAmount: number) => void;
  onClearStockpile: () => void;
  onGoToLogbook: () => void;
}

type BillScope = 'all-claimed' | 'selected-crafter' | 'entire-queue';

export function ClaimedMiningTab({
  catalog,
  miners,
  orders,
  currentUsername,
  stockpile,
  onUpdateOrderStatus,
  onUnclaimOrder,
  onChangeStockpile,
  onClearStockpile,
  onGoToLogbook,
}: ClaimedMiningTabProps) {
  const [crafterFilter, setCrafterFilter] = useState<'all' | 'mine'>('all');
  const [showDelivered, setShowDelivered] = useState(false);
  const [billScope, setBillScope] = useState<BillScope>('all-claimed');
  const [useCscu, setUseCscu] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  const activeCrafter = useMemo(
    () =>
      currentUsername
        ? miners.find(
            (m) => m.name.trim().toLowerCase() === currentUsername.trim().toLowerCase(),
          ) ?? null
        : null,
    [miners, currentUsername],
  );

  const claimedOrders = useMemo(() => {
    return orders.filter((order) => {
      if (!order.assignedCrafter) return false;
      if (!showDelivered && order.status === 'Delivered') return false;
      if (crafterFilter === 'mine' && activeCrafter) {
        return order.assignedCrafter.toLowerCase() === activeCrafter.name.toLowerCase();
      }
      return true;
    });
  }, [orders, showDelivered, crafterFilter, activeCrafter]);

  const groupedByCrafter = useMemo(() => {
    const groups = new Map<string, CraftingOrder[]>();
    for (const order of claimedOrders) {
      const crafter = order.assignedCrafter ?? 'Unassigned';
      const list = groups.get(crafter) ?? [];
      list.push(order);
      groups.set(crafter, list);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [claimedOrders]);

  const activeClaimedOrders = useMemo(
    () => orders.filter((o) => o.status !== 'Delivered' && Boolean(o.assignedCrafter)),
    [orders],
  );
  const activeUnclaimedCount = useMemo(
    () => orders.filter((o) => o.status !== 'Delivered' && !o.assignedCrafter).length,
    [orders],
  );
  const selectedCrafterActiveOrders = useMemo(() => {
    if (!activeCrafter) return [];
    return activeClaimedOrders.filter(
      (o) => o.assignedCrafter?.toLowerCase() === activeCrafter.name.toLowerCase(),
    );
  }, [activeClaimedOrders, activeCrafter]);

  const activeClaimedCrafterCount = useMemo(
    () => new Set(activeClaimedOrders.map((o) => o.assignedCrafter)).size,
    [activeClaimedOrders],
  );

  const billSourceOrders = useMemo(() => {
    if (billScope === 'entire-queue') {
      return orders.filter((o) => o.status !== 'Delivered');
    }
    if (billScope === 'selected-crafter') {
      return selectedCrafterActiveOrders;
    }
    return activeClaimedOrders;
  }, [orders, billScope, activeClaimedOrders, selectedCrafterActiveOrders]);

  const scopeExplanation = useMemo(() => {
    if (billScope === 'entire-queue') {
      return `Summing all ${billSourceOrders.length} active orders (${activeClaimedOrders.length} claimed + ${activeUnclaimedCount} unclaimed in Logbook).`;
    }
    if (billScope === 'selected-crafter') {
      return activeCrafter
        ? `Summing only ${activeCrafter.name}'s ${selectedCrafterActiveOrders.length} active claimed order(s).`
        : 'Select a crafter on the left to isolate their claimed orders.';
    }
    return `Summing ${activeClaimedOrders.length} claimed order(s) across ${activeClaimedCrafterCount} crafter(s). ${activeUnclaimedCount} unclaimed order(s) in Logbook are excluded.`;
  }, [
    billScope,
    billSourceOrders.length,
    activeClaimedOrders.length,
    activeUnclaimedCount,
    activeCrafter,
    selectedCrafterActiveOrders.length,
    activeClaimedCrafterCount,
  ]);

  const miningBillRows = useMemo(
    () => computeMiningBill(billSourceOrders, catalog, stockpile),
    [billSourceOrders, catalog, stockpile],
  );

  const highQualityRows = useMemo(
    () => miningBillRows.filter((row) => row.qualityBucket === 'high'),
    [miningBillRows],
  );
  const lowQualityRows = useMemo(
    () => miningBillRows.filter((row) => row.qualityBucket === 'low'),
    [miningBillRows],
  );

  async function handleStatusChange(orderId: string, status: OrderStatus) {
    setBusyOrderId(orderId);
    try {
      await onUpdateOrderStatus(orderId, status);
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleUnclaim(orderId: string) {
    setBusyOrderId(orderId);
    try {
      await onUnclaimOrder(orderId);
    } finally {
      setBusyOrderId(null);
    }
  }

  function renderBillRow(row: MiningBillRow) {
    const isCovered = row.remainingAmount <= 0;
    const isOre = row.materialType === 'ore';
    const displayStockValue =
      isOre && useCscu ? Math.round(row.stockpileAmount * 100) : row.stockpileAmount;

    return (
      <div
        key={row.key}
        className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2.5 ${
          isCovered
            ? 'border-emerald-500/30 bg-emerald-950/15'
            : 'border-slate-800 bg-slate-950/70'
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-slate-100">{row.material}</span>
            <span className="text-[11px] text-slate-500">
              {isOre ? 'Ore' : 'Gem'}
              {row.hasEstimate ? ' · ~est.' : ''}
            </span>
          </div>
          <div className="mt-0.5 text-xs text-slate-400">
            Need{' '}
            <span className="font-mono-tech text-slate-200">
              {formatMaterialAmount(row.requiredAmount, row.unit, useCscu)}
            </span>{' '}
            ({row.contributingOrders.map((c) => `${c.quantity}× ${c.itemName}`).join(', ')})
          </div>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="number"
            min={0}
            step={isOre ? (useCscu ? 1 : 0.01) : 1}
            aria-label={`Stockpile ${row.material}`}
            value={displayStockValue === 0 ? '' : displayStockValue}
            placeholder={`Stock (${isOre ? (useCscu ? 'cSCU' : 'SCU') : 'units'})`}
            onChange={(e) => {
              const raw = Math.max(0, Number(e.target.value) || 0);
              const normalized = isOre && useCscu ? raw / 100 : raw;
              onChangeStockpile(row.key, normalized);
            }}
            className="font-mono-tech w-24 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
          />

          <div className="min-w-[86px] text-right">
            {isCovered ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Covered
              </span>
            ) : (
              <span className="font-mono-tech text-xs font-semibold text-slate-100">
                {formatMaterialAmount(row.remainingAmount, row.unit, useCscu)}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Left: Claimed Orders by Crafter (clean text status — no Mining/Crafting icons) */}
      <section className="space-y-4 xl:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4">
          <h2 className="text-base font-semibold text-slate-100">Claimed Orders by Crafter</h2>

          <div className="flex flex-wrap items-center gap-2">
            {activeCrafter && (
              <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setCrafterFilter('all')}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    crafterFilter === 'all' ? 'bg-slate-800 text-slate-100' : 'text-slate-400'
                  }`}
                >
                  All Crafters
                </button>
                <button
                  type="button"
                  onClick={() => setCrafterFilter('mine')}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    crafterFilter === 'mine' ? 'bg-slate-800 text-slate-100' : 'text-slate-400'
                  }`}
                >
                  {activeCrafter.name} Only
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowDelivered((v) => !v)}
              className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
            >
              {showDelivered ? 'Showing Delivered' : 'Hide Delivered'}
            </button>
          </div>
        </div>

        {groupedByCrafter.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center">
            <p className="text-sm text-slate-400">No claimed orders yet.</p>
            <button
              type="button"
              onClick={onGoToLogbook}
              className="mt-3 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600"
            >
              Go to Logbook to Claim Orders
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {groupedByCrafter.map(([crafterName, crafterOrders]) => (
              <section
                key={crafterName}
                className="rounded-xl border border-slate-800 bg-slate-900 p-4"
              >
                <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2.5">
                  <h3 className="font-semibold text-slate-100">{crafterName}</h3>
                  <span className="text-xs text-slate-400">
                    {crafterOrders.length} order(s)
                  </span>
                </div>

                <div className="space-y-2.5">
                  {crafterOrders.map((order) => {
                    const isBusy = busyOrderId === order.id;
                    return (
                      <div
                        key={order.id}
                        className={`rounded-lg border border-slate-800 bg-slate-950/70 p-3 ${
                          order.status === 'Delivered' ? 'opacity-65' : ''
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono-tech text-xs font-semibold text-sky-300">
                                {order.quantity}×
                              </span>
                              <span className="text-sm font-semibold text-slate-100">
                                {order.itemName}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-slate-400">
                              For {order.requesterName}
                              {order.note ? ` · “${order.note}”` : ''}
                            </p>
                          </div>
                          <StatusBadge status={order.status} showIcon={false} />
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                          {order.status !== 'Delivered' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleUnclaim(order.id)}
                              className="rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
                            >
                              Release to Queue
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleStatusChange(
                                order.id,
                                order.status === 'Delivered' ? 'Claimed' : 'Delivered',
                              )
                            }
                            className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                              order.status === 'Delivered'
                                ? 'border border-slate-700 bg-slate-800 text-slate-200'
                                : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                            }`}
                          >
                            {order.status === 'Delivered' ? 'Reopen (Claimed)' : 'Mark Delivered'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </section>

      {/* Right: Totalized Ingredients (High-Q vs Low-Q) with clear Scope Selector */}
      <section className="xl:col-span-5">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Totalized Ingredients</h2>
              <p className="text-xs text-slate-400">1 SCU = 100 cSCU · Gems in units</p>
            </div>

            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setUseCscu(false)}
                  className={`rounded-md px-2 py-1 font-medium ${
                    !useCscu ? 'bg-slate-800 text-slate-100' : 'text-slate-400'
                  }`}
                >
                  SCU
                </button>
                <button
                  type="button"
                  onClick={() => setUseCscu(true)}
                  className={`rounded-md px-2 py-1 font-medium ${
                    useCscu ? 'bg-slate-800 text-slate-100' : 'text-slate-400'
                  }`}
                >
                  cSCU
                </button>
              </div>

              {Object.values(stockpile).some((v) => v > 0) && (
                <button
                  type="button"
                  onClick={onClearStockpile}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 px-2 py-1 text-xs text-slate-300 hover:text-white"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Clear Scope Selector with explicit breakdown */}
          <div className="mt-3 space-y-2">
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => setBillScope('all-claimed')}
                className={`rounded-lg border px-2.5 py-2 text-left transition ${
                  billScope === 'all-claimed'
                    ? 'border-sky-500/60 bg-sky-500/15 text-slate-100'
                    : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                <div className="text-xs font-semibold">All Claimed</div>
                <div className="text-[11px] opacity-80">
                  {activeClaimedOrders.length} order(s) · {activeClaimedCrafterCount} crafter(s)
                </div>
              </button>

              <button
                type="button"
                disabled={!activeCrafter}
                onClick={() => setBillScope('selected-crafter')}
                className={`rounded-lg border px-2.5 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  billScope === 'selected-crafter'
                    ? 'border-sky-500/60 bg-sky-500/15 text-slate-100'
                    : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                <div className="truncate text-xs font-semibold">
                  {activeCrafter ? `${activeCrafter.name} Only` : 'Single Crafter'}
                </div>
                <div className="text-[11px] opacity-80">
                  {selectedCrafterActiveOrders.length} claimed order(s)
                </div>
              </button>

              <button
                type="button"
                onClick={() => setBillScope('entire-queue')}
                className={`rounded-lg border px-2.5 py-2 text-left transition ${
                  billScope === 'entire-queue'
                    ? 'border-sky-500/60 bg-sky-500/15 text-slate-100'
                    : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                <div className="text-xs font-semibold">Entire Queue</div>
                <div className="text-[11px] opacity-80">
                  +{activeUnclaimedCount} unclaimed
                </div>
              </button>
            </div>

            <p className="rounded-lg bg-slate-950/80 px-3 py-2 text-xs text-slate-300">
              {scopeExplanation}
            </p>
          </div>

          {miningBillRows.length === 0 ? (
            <div className="mt-4 rounded-lg border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
              No active orders in this scope.
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              <div>
                <h3 className="mb-2 text-xs font-semibold tracking-wider text-sky-300 uppercase">
                  High Quality (800+q)
                </h3>
                <div className="space-y-2">
                  {highQualityRows.length > 0 ? (
                    highQualityRows.map(renderBillRow)
                  ) : (
                    <p className="text-xs text-slate-500">None required.</p>
                  )}
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-semibold tracking-wider text-amber-300 uppercase">
                  Low Quality (500–800q)
                </h3>
                <div className="space-y-2">
                  {lowQualityRows.length > 0 ? (
                    lowQualityRows.map(renderBillRow)
                  ) : (
                    <p className="text-xs text-slate-500">None required.</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

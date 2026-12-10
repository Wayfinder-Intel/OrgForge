import { useMemo, useState } from 'react';
import { CheckCircle2, Hand, Layers, ListOrdered, Lock, UserCheck } from 'lucide-react';
import type { BlueprintItem, CraftingOrder, MinerProfile } from '../types/ops';
import { computeRequesterFairShare, sortOrdersByFairShare } from '../utils/fairShare';
import { StatusBadge } from './StatusPipeline';

interface LogbookTabProps {
  catalog: BlueprintItem[];
  miners: MinerProfile[];
  orders: CraftingOrder[];
  currentUsername: string;
  onClaimOrder: (orderId: string, crafterId: string) => Promise<void>;
  onUnclaimOrder: (orderId: string) => Promise<void>;
  onGoToClaimedTab: () => void;
  onGoToMinersTab: () => void;
}

type LogbookView = 'sequential' | 'by-blueprint';

export function LogbookTab({
  catalog,
  miners,
  orders,
  currentUsername,
  onClaimOrder,
  onUnclaimOrder,
  onGoToClaimedTab,
  onGoToMinersTab,
}: LogbookTabProps) {
  const [viewMode, setViewMode] = useState<LogbookView>('sequential');
  const [sortByFairShare, setSortByFairShare] = useState(true);
  const [showDelivered, setShowDelivered] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [claimBanner, setClaimBanner] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);

  const activeCrafter = useMemo(
    () =>
      currentUsername
        ? miners.find(
            (m) => m.name.trim().toLowerCase() === currentUsername.trim().toLowerCase(),
          ) ?? null
        : null,
    [miners, currentUsername],
  );

  const fairShareMap = useMemo(() => computeRequesterFairShare(orders), [orders]);

  const eligibleCraftersByBp = useMemo(() => {
    const map = new Map<string, MinerProfile[]>();
    for (const miner of miners) {
      for (const bpId of miner.blueprintIds) {
        const list = map.get(bpId) ?? [];
        list.push(miner);
        map.set(bpId, list);
      }
    }
    return map;
  }, [miners]);

  const sequentialOrders = useMemo(() => {
    const filtered = showDelivered
      ? orders
      : orders.filter((o) => o.status !== 'Delivered');
    if (sortByFairShare) {
      return sortOrdersByFairShare(filtered, fairShareMap);
    }
    return [...filtered].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );
  }, [orders, showDelivered, sortByFairShare, fairShareMap]);

  const ordersByBlueprint = useMemo(() => {
    const filtered = showDelivered
      ? orders
      : orders.filter((o) => o.status !== 'Delivered');

    const groups = new Map<
      string,
      {
        blueprintId: string;
        itemName: string;
        blueprint?: BlueprintItem;
        orders: CraftingOrder[];
        totalQuantity: number;
      }
    >();

    for (const order of filtered) {
      const existing = groups.get(order.blueprintId);
      if (existing) {
        existing.orders.push(order);
        existing.totalQuantity += order.quantity;
      } else {
        groups.set(order.blueprintId, {
          blueprintId: order.blueprintId,
          itemName: order.itemName,
          blueprint: catalog.find((c) => c.id === order.blueprintId),
          orders: [order],
          totalQuantity: order.quantity,
        });
      }
    }

    return Array.from(groups.values()).sort((a, b) => b.totalQuantity - a.totalQuantity);
  }, [orders, showDelivered, catalog]);

  async function handleClaim(order: CraftingOrder) {
    setClaimError(null);
    setClaimBanner(null);

    if (!activeCrafter) {
      setClaimError('Select a crafter profile above first.');
      return;
    }

    if (!activeCrafter.blueprintIds.includes(order.blueprintId)) {
      setClaimError(
        `${activeCrafter.name} cannot claim ${order.itemName} — missing blueprint.`,
      );
      return;
    }

    setBusyOrderId(order.id);
    try {
      await onClaimOrder(order.id, activeCrafter.id);
      setClaimBanner(
        `${activeCrafter.name} claimed ${order.quantity}× ${order.itemName} for ${order.requesterName}.`,
      );
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : 'Failed to claim order.');
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleUnclaim(order: CraftingOrder) {
    setClaimError(null);
    setClaimBanner(null);
    setBusyOrderId(order.id);
    try {
      await onUnclaimOrder(order.id);
      setClaimBanner(`Released claim on ${order.quantity}× ${order.itemName}.`);
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : 'Failed to release claim.');
    } finally {
      setBusyOrderId(null);
    }
  }

  const catalogById = useMemo(() => {
    const map = new Map<string, BlueprintItem>();
    for (const bp of catalog) map.set(bp.id, bp);
    return map;
  }, [catalog]);

  function renderIngredientsBill(blueprintId: string, quantity: number) {
    const bp = catalogById.get(blueprintId);
    if (!bp) return null;
    if (bp.recipe.length === 0) {
      return (
        <div className="mt-1.5 flex items-center gap-1.5 text-[11px]">
          <span className="font-medium text-slate-500">Ingredients:</span>
          <span className="rounded border border-slate-800 bg-slate-950 px-1.5 py-0.5 text-slate-400">
            Unknown
          </span>
        </div>
      );
    }

    // Combine identical (qualityBucket + material + unit) rows for this order
    const combined = new Map<
      string,
      { material: string; qualityBucket: 'low' | 'high'; amount: number; unit: 'SCU' | 'units' }
    >();
    for (const slot of bp.recipe) {
      const key = `${slot.qualityBucket}::${slot.material.toLowerCase()}::${slot.unit}`;
      const scaled = Math.round(slot.amount * quantity * 1000) / 1000;
      const existing = combined.get(key);
      if (existing) {
        existing.amount = Math.round((existing.amount + scaled) * 1000) / 1000;
      } else {
        combined.set(key, {
          material: slot.material,
          qualityBucket: slot.qualityBucket,
          amount: scaled,
          unit: slot.unit,
        });
      }
    }

    const rows = Array.from(combined.values());
    return (
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="font-medium text-slate-500">Ingredients:</span>
        {rows.map((row) => (
          <span
            key={`${row.qualityBucket}-${row.material}`}
            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 ${
              row.qualityBucket === 'high'
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                : 'border-slate-700/80 bg-slate-950/80 text-slate-300'
            }`}
          >
            <span className="text-[10px] uppercase opacity-75">
              {row.qualityBucket === 'high' ? 'High-Q' : 'Low-Q'}
            </span>
            <span className="font-medium">{row.material}</span>
            <span className="font-mono-tech text-slate-200">
              {row.unit === 'SCU' ? `${Number(row.amount.toFixed(2))} SCU` : `${row.amount} ${row.unit}`}
            </span>
          </span>
        ))}
      </div>
    );
  }

  function renderClaimControl(order: CraftingOrder) {
    if (order.status === 'Delivered') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Delivered{order.assignedCrafter ? ` (${order.assignedCrafter})` : ''}
        </span>
      );
    }

    const isBusy = busyOrderId === order.id;

    if (order.assignedCrafter) {
      const claimedByActive =
        activeCrafter &&
        order.assignedCrafter.toLowerCase() === activeCrafter.name.toLowerCase();

      return (
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-2.5 py-1 text-xs font-medium text-sky-200">
            <UserCheck className="h-3.5 w-3.5" />
            Claimed: {order.assignedCrafter}
          </span>
          {claimedByActive && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleUnclaim(order)}
              className="rounded-md border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:text-white"
            >
              Release
            </button>
          )}
        </div>
      );
    }

    if (!activeCrafter) {
      return (
        <button
          type="button"
          disabled
          className="inline-flex cursor-not-allowed items-center gap-1 rounded-md border border-slate-800 bg-slate-950 px-2.5 py-1 text-xs text-slate-500"
        >
          <Lock className="h-3 w-3" />
          Select crafter
        </button>
      );
    }

    const hasBlueprint = activeCrafter.blueprintIds.includes(order.blueprintId);
    if (!hasBlueprint) {
      return (
        <button
          type="button"
          disabled
          title={`${activeCrafter.name} does not hold the ${order.itemName} blueprint`}
          className="inline-flex cursor-not-allowed items-center gap-1 rounded-md border border-slate-800 bg-slate-950 px-2.5 py-1 text-xs text-slate-500"
        >
          <Lock className="h-3 w-3" />
          Missing {order.itemName} BP
        </button>
      );
    }

    return (
      <button
        type="button"
        disabled={isBusy}
        onClick={() => void handleClaim(order)}
        className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
      >
        <Hand className="h-3.5 w-3.5" />
        <span>{isBusy ? 'Claiming...' : 'Claim'}</span>
      </button>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Crafter Logbook</h2>
            <p className="text-xs text-slate-400">
              Claim orders sequentially or grouped by blueprint (requires holding the blueprint).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeCrafter ? (
              <span className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-300">
                Crafter: <strong className="text-slate-100">{activeCrafter.name}</strong> (
                {activeCrafter.blueprintIds.length} BPs)
              </span>
            ) : (
              <span className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-400">
                {currentUsername
                  ? `${currentUsername} has no synced blueprints yet`
                  : 'Set your username to claim orders'}
              </span>
            )}

            <button
              type="button"
              onClick={onGoToMinersTab}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
            >
              Sync BPs
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
          <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('sequential')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium ${
                viewMode === 'sequential'
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ListOrdered className="h-3.5 w-3.5" />
              <span>Sequential ({sequentialOrders.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('by-blueprint')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium ${
                viewMode === 'by-blueprint'
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>By Blueprint ({ordersByBlueprint.length})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {viewMode === 'sequential' && (
              <button
                type="button"
                onClick={() => setSortByFairShare((v) => !v)}
                className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-slate-300 hover:text-white"
              >
                {sortByFairShare ? 'Sort: Fair-Share' : 'Sort: Chronological'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowDelivered((v) => !v)}
              className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-slate-300 hover:text-white"
            >
              {showDelivered ? 'Showing Delivered' : 'Hide Delivered'}
            </button>
          </div>
        </div>
      </div>

      {claimError && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          {claimError}
        </div>
      )}

      {claimBanner && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
          <span>{claimBanner}</span>
          <button
            type="button"
            onClick={onGoToClaimedTab}
            className="font-semibold underline hover:text-white"
          >
            View Crafter Dashboard →
          </button>
        </div>
      )}

      {viewMode === 'sequential' ? (
        sequentialOrders.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center text-sm text-slate-400">
            No matching orders in the logbook.
          </div>
        ) : (
          <div className="divide-y divide-slate-800 overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
            {sequentialOrders.map((order, idx) => {
              const stats = fairShareMap.get(order.requesterName.trim().toLowerCase());
              const isPriority =
                order.status !== 'Delivered' &&
                (stats?.tier === 'first-in-line' || stats?.tier === 'low-volume');
              const eligibleCrafters = eligibleCraftersByBp.get(order.blueprintId) ?? [];

              return (
                <div
                  key={order.id}
                  className={`flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between ${
                    order.status === 'Delivered' ? 'opacity-65' : ''
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tech text-xs text-slate-500">#{idx + 1}</span>
                      <span className="font-mono-tech text-xs font-semibold text-sky-300">
                        {order.quantity}×
                      </span>
                      <span className="font-semibold text-slate-100">{order.itemName}</span>
                      <StatusBadge status={order.status} />
                      {order.qualityPreference === 'High-Q (800+q)' && (
                        <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                          High-Q
                        </span>
                      )}
                      {isPriority && (
                        <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                          Fair-Share Priority
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-slate-400">
                      For <strong className="text-slate-200">{order.requesterName}</strong>
                      {stats ? ` (${stats.deliveredOrders} done, ${stats.activeOrders} active)` : ''}
                      {' · '}
                      BPs:{' '}
                      {eligibleCrafters.length > 0
                        ? eligibleCrafters.map((c) => c.name).join(', ')
                        : 'Unclaimed BP'}
                    </p>

                    {order.note && (
                      <p className="text-xs text-slate-300">“{order.note}”</p>
                    )}

                    {renderIngredientsBill(order.blueprintId, order.quantity)}
                  </div>

                  <div className="shrink-0">{renderClaimControl(order)}</div>
                </div>
              );
            })}
          </div>
        )
      ) : ordersByBlueprint.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center text-sm text-slate-400">
          No matching orders grouped by blueprint.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {ordersByBlueprint.map((group) => {
            const eligibleCrafters = eligibleCraftersByBp.get(group.blueprintId) ?? [];
            const actingHoldsBp = activeCrafter
              ? activeCrafter.blueprintIds.includes(group.blueprintId)
              : false;

            return (
              <section
                key={group.blueprintId}
                className="rounded-xl border border-slate-800 bg-slate-900 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold text-slate-100">{group.itemName}</h3>
                      <span className="font-mono-tech rounded bg-slate-800 px-2 py-0.5 text-xs text-sky-300">
                        {group.totalQuantity} total · {group.orders.length} order(s)
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      Holders:{' '}
                      {eligibleCrafters.length > 0
                        ? eligibleCrafters.map((c) => c.name).join(', ')
                        : 'None yet'}
                    </p>
                    {renderIngredientsBill(group.blueprintId, group.totalQuantity)}
                  </div>

                  {activeCrafter && (
                    <span
                      className={`text-xs font-medium ${
                        actingHoldsBp ? 'text-emerald-300' : 'text-slate-500'
                      }`}
                    >
                      {actingHoldsBp ? 'You hold BP' : 'Missing BP'}
                    </span>
                  )}
                </div>

                <div className="mt-3 space-y-2">
                  {group.orders.map((order) => (
                    <div
                      key={order.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono-tech font-semibold text-sky-300">
                            {order.quantity}×
                          </span>
                          <span className="font-medium text-slate-100">{order.requesterName}</span>
                          <StatusBadge status={order.status} />
                        </div>
                        {order.note && (
                          <p className="mt-1 truncate text-xs text-slate-400">“{order.note}”</p>
                        )}
                      </div>
                      <div className="shrink-0">{renderClaimControl(order)}</div>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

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
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
        <span className="font-mono-tech tracking-[0.14em] text-sky-200/40 uppercase">Mats</span>
        {rows.map((row) => (
          <span
            key={`${row.qualityBucket}-${row.material}`}
            className={`font-mono-tech inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 ${
              row.qualityBucket === 'high'
                ? 'border-[#FF8A3D]/35 bg-[#FF8A3D]/10 text-[#FFC196]'
                : 'border-sky-200/15 bg-sky-950/35 text-sky-100/80'
            }`}
          >
            <span className="text-[9px] uppercase opacity-70">
              {row.qualityBucket === 'high' ? 'HQ' : 'LQ'}
            </span>
            <span>{row.material}</span>
            <span className="text-[#F0F9FF]">
              {row.unit === 'SCU'
                ? `${Number(row.amount.toFixed(2))} SCU`
                : `${row.amount} ${row.unit}`}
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
          <span className="font-mono-tech inline-flex items-center gap-1.5 rounded-full border border-sky-300/35 bg-sky-300/10 px-2.5 py-1 text-[10px] tracking-[0.12em] text-sky-200 uppercase">
            <UserCheck className="h-3 w-3" />
            {order.assignedCrafter}
          </span>
          {claimedByActive && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleUnclaim(order)}
              className="exp-btn-ghost font-mono-tech px-2.5 py-1 text-[10px] tracking-[0.12em] uppercase"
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
          className="font-mono-tech inline-flex cursor-not-allowed items-center gap-1 rounded-full border border-sky-200/10 bg-sky-950/20 px-2.5 py-1 text-[10px] tracking-[0.12em] text-sky-200/35 uppercase"
        >
          <Lock className="h-3 w-3" />
          No Crafter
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
          className="font-mono-tech inline-flex cursor-not-allowed items-center gap-1 rounded-full border border-sky-200/10 bg-sky-950/20 px-2.5 py-1 text-[10px] tracking-[0.12em] text-sky-200/35 uppercase"
        >
          <Lock className="h-3 w-3" />
          Missing BP
        </button>
      );
    }

    return (
      <button
        type="button"
        disabled={isBusy}
        onClick={() => void handleClaim(order)}
        className="exp-btn-amber font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-medium tracking-[0.14em] uppercase disabled:opacity-60"
      >
        <Hand className="h-3.5 w-3.5" />
        <span>{isBusy ? 'Claiming...' : 'Claim'}</span>
      </button>
    );
  }

  return (
    <div className="space-y-4">
      <div className="exp-glass overflow-hidden">
        <div className="exp-bar">
          <span className="flex items-center gap-2">
            <span className="optical-dot bg-sky-300 text-sky-300" />
            LOGBOOK · FAIR-SHARE QUEUE
          </span>
          <div className="flex items-center gap-2.5">
            {activeCrafter ? (
              <span className="text-sky-200/80">
                {activeCrafter.name} ({activeCrafter.blueprintIds.length} BPs)
              </span>
            ) : (
              <span className="text-[#FFB07C]">
                {currentUsername ? 'No synced BPs' : 'Unlinked'}
              </span>
            )}
            <button
              type="button"
              onClick={onGoToMinersTab}
              className="exp-btn-ghost px-2.5 py-0.5 text-[9px] tracking-[0.14em] uppercase"
            >
              Sync BPs
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 p-3.5">
          <div className="inline-flex rounded-full border border-sky-200/15 bg-sky-950/35 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('sequential')}
              className={`font-mono-tech inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] tracking-[0.12em] uppercase ${
                viewMode === 'sequential'
                  ? 'bg-sky-300/20 text-sky-100'
                  : 'text-sky-200/50 hover:text-sky-100'
              }`}
            >
              <ListOrdered className="h-3.5 w-3.5" />
              <span>Sequential ({sequentialOrders.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('by-blueprint')}
              className={`font-mono-tech inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] tracking-[0.12em] uppercase ${
                viewMode === 'by-blueprint'
                  ? 'bg-sky-300/20 text-sky-100'
                  : 'text-sky-200/50 hover:text-sky-100'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>By Schematic ({ordersByBlueprint.length})</span>
            </button>
          </div>

          <div className="font-mono-tech flex flex-wrap items-center gap-2 text-[10px] tracking-[0.12em] uppercase">
            {viewMode === 'sequential' && (
              <button
                type="button"
                onClick={() => setSortByFairShare((v) => !v)}
                className="exp-btn-ghost px-2.5 py-1"
              >
                {sortByFairShare ? 'Sort · Fair-Share' : 'Sort · Chrono'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowDelivered((v) => !v)}
              className="exp-btn-ghost px-2.5 py-1"
            >
              {showDelivered ? 'Delivered · On' : 'Delivered · Off'}
            </button>
          </div>
        </div>
      </div>

      {claimError && (
        <div className="rounded border border-rose-400/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          {claimError}
        </div>
      )}

      {claimBanner && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-teal-300/35 bg-teal-400/10 px-3.5 py-2.5 text-xs text-teal-200">
          <span>{claimBanner}</span>
          <button
            type="button"
            onClick={onGoToClaimedTab}
            className="font-mono-tech text-[10px] tracking-[0.14em] uppercase underline hover:text-white"
          >
            Crafter Ops →
          </button>
        </div>
      )}

      {viewMode === 'sequential' ? (
        sequentialOrders.length === 0 ? (
          <div className="exp-glass p-10 text-center font-mono-tech text-xs tracking-[0.14em] text-sky-200/40 uppercase">
            No matching orders in logbook.
          </div>
        ) : (
          <div className="exp-glass divide-y divide-sky-200/10 overflow-hidden">
            {sequentialOrders.map((order, idx) => {
              const stats = fairShareMap.get(order.requesterName.trim().toLowerCase());
              const isPriority =
                order.status !== 'Delivered' &&
                (stats?.tier === 'first-in-line' || stats?.tier === 'low-volume');
              const eligibleCrafters = eligibleCraftersByBp.get(order.blueprintId) ?? [];

              return (
                <div
                  key={order.id}
                  className={`flex flex-col gap-3 px-4 py-3.5 transition hover:bg-sky-300/[0.03] sm:flex-row sm:items-center sm:justify-between ${
                    order.status === 'Delivered' ? 'opacity-60' : ''
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tech text-[11px] text-sky-200/35">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="font-mono-tech text-xs text-sky-300">
                        {order.quantity}×
                      </span>
                      <span className="font-display text-base font-medium tracking-[0.08em] text-[#F0F9FF] uppercase">
                        {order.itemName}
                      </span>
                      <StatusBadge status={order.status} />
                      {order.qualityPreference === 'High-Q (800+q)' && (
                        <span className="font-mono-tech rounded-full border border-[#FF8A3D]/40 bg-[#FF8A3D]/12 px-2 py-0.5 text-[9px] tracking-[0.12em] text-[#FFB07C] uppercase">
                          800+Q
                        </span>
                      )}
                      {isPriority && (
                        <span className="font-mono-tech rounded-full border border-teal-300/40 bg-teal-400/10 px-2 py-0.5 text-[9px] tracking-[0.12em] text-teal-200 uppercase">
                          Priority
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-sky-100/55">
                      For <strong className="font-medium text-[#F0F9FF]">{order.requesterName}</strong>
                      {stats ? (
                        <span className="font-mono-tech text-[10px] text-sky-200/40">
                          {' '}
                          ({stats.deliveredOrders} done · {stats.activeOrders} active)
                        </span>
                      ) : (
                        ''
                      )}
                      {' · '}
                      Holders:{' '}
                      <span className="text-sky-100/80">
                        {eligibleCrafters.length > 0
                          ? eligibleCrafters.map((c) => c.name).join(', ')
                          : 'None'}
                      </span>
                    </p>

                    {order.note && (
                      <p className="text-xs text-sky-100/70">“{order.note}”</p>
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
        <div className="exp-glass p-10 text-center font-mono-tech text-xs tracking-[0.14em] text-sky-200/40 uppercase">
          No matching orders grouped by schematic.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {ordersByBlueprint.map((group) => {
            const eligibleCrafters = eligibleCraftersByBp.get(group.blueprintId) ?? [];
            const actingHoldsBp = activeCrafter
              ? activeCrafter.blueprintIds.includes(group.blueprintId)
              : false;

            return (
              <section key={group.blueprintId} className="exp-glass overflow-hidden">
                <div className="exp-bar">
                  <span className="text-[#F0F9FF]">
                    {group.itemName} · {group.totalQuantity}×
                  </span>
                  {activeCrafter && (
                    <span className={actingHoldsBp ? 'text-teal-300' : 'text-sky-200/35'}>
                      {actingHoldsBp ? 'BP Verified' : 'Missing BP'}
                    </span>
                  )}
                </div>

                <div className="p-4">
                  <p className="font-mono-tech text-[10px] tracking-[0.12em] text-sky-200/50 uppercase">
                    Holders:{' '}
                    <span className="text-sky-100/85">
                      {eligibleCrafters.length > 0
                        ? eligibleCrafters.map((c) => c.name).join(', ')
                        : 'None'}
                    </span>
                  </p>
                  {renderIngredientsBill(group.blueprintId, group.totalQuantity)}

                  <div className="mt-3 divide-y divide-sky-200/10 border-t border-sky-200/10 pt-2">
                    {group.orders.map((order) => (
                      <div
                        key={order.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-mono-tech text-sky-300">{order.quantity}×</span>
                            <span className="font-medium text-[#F0F9FF]">
                              {order.requesterName}
                            </span>
                            <StatusBadge status={order.status} />
                          </div>
                          {order.note && (
                            <p className="mt-1 truncate text-xs text-sky-100/55">“{order.note}”</p>
                          )}
                        </div>
                        <div className="shrink-0">{renderClaimControl(order)}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

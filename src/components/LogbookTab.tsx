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
        <span className="font-mono-tech font-bold tracking-wider text-[#574E44] uppercase">
          MATS:
        </span>
        {rows.map((row) => (
          <span
            key={`${row.qualityBucket}-${row.material}`}
            className={`font-mono-tech inline-flex items-center gap-1.5 rounded-[2px] border px-1.5 py-0.5 ${
              row.qualityBucket === 'high'
                ? 'border-[#EAB308]/45 bg-[#EAB308]/12 text-[#FEF08A]'
                : 'border-[#D6BD9E]/20 bg-[#0E0C0A] text-[#C8BBA8]'
            }`}
          >
            <span className="text-[9px] font-bold uppercase opacity-75">
              {row.qualityBucket === 'high' ? 'HQ' : 'LQ'}
            </span>
            <span>{row.material}</span>
            <span className="font-bold text-[#EFE9DD]">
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
          <span className="font-mono-tech inline-flex items-center gap-1 rounded-[2px] border border-[#EA580C]/45 bg-[#EA580C]/15 px-2.5 py-1 text-[10px] font-bold tracking-wider text-[#FDBA74] uppercase">
            <UserCheck className="h-3 w-3" />
            {order.assignedCrafter}
          </span>
          {claimedByActive && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleUnclaim(order)}
              className="belt-btn-ghost font-mono-tech px-2.5 py-1 text-[10px] font-bold tracking-wider uppercase"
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
          className="font-mono-tech inline-flex cursor-not-allowed items-center gap-1 rounded-[2px] border border-[#D6BD9E]/12 bg-[#0E0C0A] px-2.5 py-1 text-[10px] tracking-wider text-[#574E44] uppercase"
        >
          <Lock className="h-3 w-3" />
          NO CRAFTER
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
          className="font-mono-tech inline-flex cursor-not-allowed items-center gap-1 rounded-[2px] border border-[#D6BD9E]/12 bg-[#0E0C0A] px-2.5 py-1 text-[10px] tracking-wider text-[#574E44] uppercase"
        >
          <Lock className="h-3 w-3" />
          MISSING BP
        </button>
      );
    }

    return (
      <button
        type="button"
        disabled={isBusy}
        onClick={() => void handleClaim(order)}
        className="belt-btn-ochre font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] tracking-wider uppercase disabled:opacity-60"
      >
        <Hand className="h-3.5 w-3.5" />
        <span>{isBusy ? 'CLAIMING...' : 'CLAIM JOB'}</span>
      </button>
    );
  }

  return (
    <div className="space-y-4">
      <div className="belt-panel overflow-hidden">
        <div className="belt-bar">
          <span className="flex items-center gap-2 text-[#EFE9DD]">
            <span className="belt-led bg-[#EA580C]" />
            LOGBOOK // FAIR-SHARE JOB BOARD
          </span>
          <div className="flex items-center gap-2.5">
            {activeCrafter ? (
              <span className="text-[#A3E635]">
                {activeCrafter.name} [{activeCrafter.blueprintIds.length} BPS]
              </span>
            ) : (
              <span className="text-[#EAB308]">
                {currentUsername ? 'NO SYNCED BPS' : 'UNLINKED'}
              </span>
            )}
            <button
              type="button"
              onClick={onGoToMinersTab}
              className="belt-btn-ghost px-2 py-0.5 text-[9px] font-bold tracking-wider uppercase"
            >
              SYNC BPS
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 p-3.5">
          <div className="inline-flex border border-[#D6BD9E]/20 bg-[#0B0907]">
            <button
              type="button"
              onClick={() => setViewMode('sequential')}
              className={`font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-bold tracking-wider uppercase ${
                viewMode === 'sequential'
                  ? 'bg-[#EA580C] text-[#0B0907]'
                  : 'text-[#9B8F80] hover:text-[#EFE9DD]'
              }`}
            >
              <ListOrdered className="h-3.5 w-3.5" />
              <span>SEQUENTIAL [{sequentialOrders.length}]</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('by-blueprint')}
              className={`font-mono-tech inline-flex items-center gap-1.5 border-l border-[#D6BD9E]/20 px-3 py-1.5 text-[10px] font-bold tracking-wider uppercase ${
                viewMode === 'by-blueprint'
                  ? 'bg-[#EA580C] text-[#0B0907]'
                  : 'text-[#9B8F80] hover:text-[#EFE9DD]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>BY SCHEMATIC [{ordersByBlueprint.length}]</span>
            </button>
          </div>

          <div className="font-mono-tech flex flex-wrap items-center gap-2 text-[10px] font-bold tracking-wider uppercase">
            {viewMode === 'sequential' && (
              <button
                type="button"
                onClick={() => setSortByFairShare((v) => !v)}
                className="belt-btn-ghost px-2.5 py-1.5"
              >
                {sortByFairShare ? 'SORT // FAIR-SHARE' : 'SORT // CHRONO'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowDelivered((v) => !v)}
              className="belt-btn-ghost px-2.5 py-1.5"
            >
              {showDelivered ? 'DELIVERED: ON' : 'DELIVERED: OFF'}
            </button>
          </div>
        </div>
      </div>

      {claimError && (
        <div className="rounded-[2px] border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          {claimError}
        </div>
      )}

      {claimBanner && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#84CC16]/45 bg-[#84CC16]/12 px-3.5 py-2.5 text-xs text-[#D9F99D]">
          <span>{claimBanner}</span>
          <button
            type="button"
            onClick={onGoToClaimedTab}
            className="font-mono-tech text-[10px] font-bold tracking-wider uppercase underline hover:text-white"
          >
            OPEN CRAFTER OPS →
          </button>
        </div>
      )}

      {viewMode === 'sequential' ? (
        sequentialOrders.length === 0 ? (
          <div className="belt-panel border-dashed p-8 text-center font-mono-tech text-xs tracking-wider text-[#574E44] uppercase">
            NO MATCHING JOBS IN LOGBOOK.
          </div>
        ) : (
          <div className="belt-panel divide-y divide-[#D6BD9E]/12 overflow-hidden">
            {sequentialOrders.map((order, idx) => {
              const stats = fairShareMap.get(order.requesterName.trim().toLowerCase());
              const isPriority =
                order.status !== 'Delivered' &&
                (stats?.tier === 'first-in-line' || stats?.tier === 'low-volume');
              const eligibleCrafters = eligibleCraftersByBp.get(order.blueprintId) ?? [];

              return (
                <div
                  key={order.id}
                  className={`flex flex-col gap-3 border-l-[3px] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between ${
                    order.status === 'Delivered'
                      ? 'border-l-[#84CC16]/60 opacity-60'
                      : isPriority
                        ? 'border-l-[#A3E635] bg-[#84CC16]/[0.04]'
                        : 'border-l-[#EA580C]/50'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tech text-[11px] font-bold text-[#574E44]">
                        #{String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="font-mono-tech text-xs font-bold text-[#F97316]">
                        {order.quantity}×
                      </span>
                      <span className="font-display text-lg font-bold tracking-[0.06em] text-[#EFE9DD] uppercase">
                        {order.itemName}
                      </span>
                      <StatusBadge status={order.status} />
                      {order.qualityPreference === 'High-Q (800+q)' && (
                        <span className="font-mono-tech rounded-[2px] border border-[#EAB308]/50 bg-[#EAB308]/15 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-[#FDE047] uppercase">
                          800+Q
                        </span>
                      )}
                      {isPriority && (
                        <span className="font-mono-tech rounded-[2px] bg-[#84CC16] px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-[#0B0907] uppercase">
                          PRIORITY
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-[#9B8F80]">
                      FOR <strong className="text-[#EFE9DD]">{order.requesterName}</strong>
                      {stats ? (
                        <span className="font-mono-tech text-[10px] text-[#574E44]">
                          {' '}
                          [{stats.deliveredOrders} DONE · {stats.activeOrders} ACTIVE]
                        </span>
                      ) : (
                        ''
                      )}
                      {' // '}
                      HOLDERS:{' '}
                      <span className="text-[#C8BBA8]">
                        {eligibleCrafters.length > 0
                          ? eligibleCrafters.map((c) => c.name).join(', ')
                          : 'NONE'}
                      </span>
                    </p>

                    {order.note && (
                      <p className="text-xs text-[#B4A796]">“{order.note}”</p>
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
        <div className="belt-panel border-dashed p-8 text-center font-mono-tech text-xs tracking-wider text-[#574E44] uppercase">
          NO MATCHING JOBS GROUPED BY SCHEMATIC.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {ordersByBlueprint.map((group) => {
            const eligibleCrafters = eligibleCraftersByBp.get(group.blueprintId) ?? [];
            const actingHoldsBp = activeCrafter
              ? activeCrafter.blueprintIds.includes(group.blueprintId)
              : false;

            return (
              <section key={group.blueprintId} className="belt-panel overflow-hidden">
                <div className="belt-bar">
                  <span className="text-[#EFE9DD]">
                    {group.itemName} · {group.totalQuantity}×
                  </span>
                  {activeCrafter && (
                    <span className={actingHoldsBp ? 'text-[#A3E635]' : 'text-[#574E44]'}>
                      {actingHoldsBp ? '● BP OWNED' : '○ MISSING BP'}
                    </span>
                  )}
                </div>

                <div className="p-3.5">
                  <p className="font-mono-tech text-[10px] tracking-wider text-[#9B8F80] uppercase">
                    HOLDERS:{' '}
                    <span className="text-[#EFE9DD]">
                      {eligibleCrafters.length > 0
                        ? eligibleCrafters.map((c) => c.name).join(', ')
                        : 'NONE'}
                    </span>
                  </p>
                  {renderIngredientsBill(group.blueprintId, group.totalQuantity)}

                  <div className="mt-3 space-y-2 border-t border-[#D6BD9E]/12 pt-3">
                    {group.orders.map((order) => (
                      <div
                        key={order.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#D6BD9E]/15 bg-[#0E0C0A] px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-mono-tech font-bold text-[#F97316]">
                              {order.quantity}×
                            </span>
                            <span className="font-semibold text-[#EFE9DD]">
                              {order.requesterName}
                            </span>
                            <StatusBadge status={order.status} />
                          </div>
                          {order.note && (
                            <p className="mt-1 truncate text-xs text-[#9B8F80]">“{order.note}”</p>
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

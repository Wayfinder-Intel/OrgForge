import { useMemo, useState } from 'react';
import { CheckCircle2, Hand, Layers, ListOrdered, Lock, UserCheck } from 'lucide-react';
import type { BlueprintItem, CraftingOrder, MinerProfile } from '../types/ops';
import { computeRequesterFairShare, sortOrdersByFairShare } from '../utils/fairShare';
import { ComponentWireframe } from './ComponentWireframe';
import { StatusBadge, StatusPipeline } from './StatusPipeline';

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
        <span className="font-mono-tech font-semibold tracking-wider text-[#6E7685] uppercase">
          MATS:
        </span>
        {rows.map((row) => (
          <span
            key={`${row.qualityBucket}-${row.material}`}
            className={`font-mono-tech inline-flex items-center gap-1.5 rounded-[2px] border px-1.5 py-0.5 ${
              row.qualityBucket === 'high'
                ? 'border-[#C86428]/60 bg-[#C86428]/15 text-[#F2A679]'
                : 'border-[#3B4352] bg-[#131519] text-[#B8C0CC]'
            }`}
          >
            <span className="text-[9px] font-bold uppercase opacity-75">
              {row.qualityBucket === 'high' ? 'HQ' : 'LQ'}
            </span>
            <span>{row.material}</span>
            <span className="font-bold text-[#E6E8EC]">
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
          <span className="font-mono-tech inline-flex items-center gap-1 rounded-[2px] border border-[#C86428] bg-[#C86428]/18 px-2.5 py-1 text-[10px] font-bold tracking-wider text-[#F2A679] uppercase">
            <UserCheck className="h-3 w-3" />
            {order.assignedCrafter}
          </span>
          {claimedByActive && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleUnclaim(order)}
              className="ref-btn-crimson font-mono-tech px-2.5 py-1 text-[10px] tracking-wider uppercase"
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
          className="font-mono-tech inline-flex cursor-not-allowed items-center gap-1 rounded-[2px] border border-[#2B323E] bg-[#131519] px-2.5 py-1 text-[10px] tracking-wider text-[#5F6673] uppercase"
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
          className="font-mono-tech inline-flex cursor-not-allowed items-center gap-1 rounded-[2px] border border-[#2B323E] bg-[#131519] px-2.5 py-1 text-[10px] tracking-wider text-[#5F6673] uppercase"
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
        className="ref-btn-olive font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] tracking-wider uppercase disabled:opacity-60"
      >
        <Hand className="h-3.5 w-3.5" />
        <span>{isBusy ? 'CLAIMING...' : 'CLAIM ORDER'}</span>
      </button>
    );
  }

  return (
    <div className="space-y-4">
      <div className="relative border border-[#525D70]/70 bg-[#17191E]">
        {/* Subtle steel corner anchors matching SCHEMATIC CATALOG */}
        <span className="pointer-events-none absolute -top-px -left-px h-2.5 w-2.5 border-t-2 border-l-2 border-[#B8C0CC]/80" />
        <span className="pointer-events-none absolute -top-px -right-px h-2.5 w-2.5 border-t-2 border-r-2 border-[#B8C0CC]/80" />
        <span className="pointer-events-none absolute -bottom-px -left-px h-2.5 w-2.5 border-b-2 border-l-2 border-[#B8C0CC]/80" />
        <span className="pointer-events-none absolute -right-px -bottom-px h-2.5 w-2.5 border-r-2 border-b-2 border-[#B8C0CC]/80" />

        {/* Unified Top Header */}
        <div className="px-4 pt-3.5 pb-2">
          <div className="flex items-center gap-3.5">
            <div className="ref-hatch-steel h-3.5 flex-1" />
            <span className="font-display shrink-0 text-xl font-medium tracking-[0.14em] text-[#F0F2F5] uppercase">
              LOGBOOK
            </span>
          </div>
          <div className="font-mono-tech mt-1 flex items-center justify-between text-[10px] tracking-[0.12em] text-[#8B929E] uppercase">
            <span>WORK ORDER QUEUE</span>
            <span>{sequentialOrders.length} LISTED</span>
          </div>
        </div>

        <div className="ref-strip">
          <span>// FAIR-SHARE QUEUE &amp; CRAFTER STATUS</span>
          <div className="flex items-center gap-2.5">
            {activeCrafter ? (
              <span className="text-[#DCE67A]">
                {activeCrafter.name} [{activeCrafter.blueprintIds.length} BPS]
              </span>
            ) : (
              <span className="text-[#F2A679]">
                {currentUsername ? 'NO SYNCED BPS' : 'UNLINKED'}
              </span>
            )}
            <button
              type="button"
              onClick={onGoToMinersTab}
              className="ref-btn-steel px-2 py-0.5 text-[9px] tracking-wider uppercase"
            >
              SYNC BPS
            </button>
            <span className="text-[#B8C0CC]">01</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 p-3.5">
          <div className="inline-flex border border-[#3B4352] bg-[#121316]">
            <button
              type="button"
              onClick={() => setViewMode('sequential')}
              className={`font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-bold tracking-wider uppercase ${
                viewMode === 'sequential'
                  ? 'bg-[#9DA938] text-[#121316]'
                  : 'text-[#8B929E] hover:text-white'
              }`}
            >
              <ListOrdered className="h-3.5 w-3.5" />
              <span>SEQUENTIAL [{sequentialOrders.length}]</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('by-blueprint')}
              className={`font-mono-tech inline-flex items-center gap-1.5 border-l border-[#3B4352] px-3 py-1.5 text-[10px] font-bold tracking-wider uppercase ${
                viewMode === 'by-blueprint'
                  ? 'bg-[#9DA938] text-[#121316]'
                  : 'text-[#8B929E] hover:text-white'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>BY SCHEMATIC [{ordersByBlueprint.length}]</span>
            </button>
          </div>

          <div className="font-mono-tech flex flex-wrap items-center gap-2 text-[10px] tracking-wider uppercase">
            {viewMode === 'sequential' && (
              <button
                type="button"
                onClick={() => setSortByFairShare((v) => !v)}
                className="ref-btn-steel px-2.5 py-1.5"
              >
                {sortByFairShare ? 'SORT // FAIR-SHARE' : 'SORT // CHRONO'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowDelivered((v) => !v)}
              className="ref-btn-steel px-2.5 py-1.5"
            >
              {showDelivered ? 'DELIVERED: ON' : 'DELIVERED: OFF'}
            </button>
          </div>
        </div>
      </div>

      {claimError && (
        <div className="rounded-[2px] border border-[#963830] bg-[#963830]/20 px-3.5 py-2.5 text-xs text-[#FFD5D1]">
          {claimError}
        </div>
      )}

      {claimBanner && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#9DA938] bg-[#9DA938]/15 px-3.5 py-2.5 text-xs text-[#E4EE88]">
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
          <div className="ref-panel p-8 text-center font-mono-tech text-xs tracking-wider text-[#6E7685] uppercase">
            NO MATCHING WORK ORDERS IN LOGBOOK.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
            {sequentialOrders.map((order, idx) => {
              const stats = fairShareMap.get(order.requesterName.trim().toLowerCase());
              const isPriority =
                order.status !== 'Delivered' &&
                (stats?.tier === 'first-in-line' || stats?.tier === 'low-volume');
              const eligibleCrafters = eligibleCraftersByBp.get(order.blueprintId) ?? [];

              return (
                <div
                  key={order.id}
                  className={`ref-panel flex flex-col justify-between border-l-[3px] px-4 py-3.5 ${
                    order.status === 'Delivered'
                      ? 'border-l-[#9DA938]/60 opacity-60'
                      : isPriority
                        ? 'border-l-[#9DA938] bg-[#9DA938]/[0.04]'
                        : 'border-l-[#C86428]/70'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-start gap-3.5">
                      <ComponentWireframe
                        item={
                          catalogById.get(order.blueprintId) ?? {
                            name: order.itemName,
                            category: '',
                          }
                        }
                        size="card"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-tech text-[11px] font-bold text-[#6E7685]">
                            #{String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="font-mono-tech text-xs font-bold text-[#9DA938]">
                            {order.quantity}×
                          </span>
                          <span className="font-display text-base font-semibold tracking-[0.06em] text-[#E6E8EC] uppercase">
                            {order.itemName}
                          </span>
                          {order.qualityPreference === 'High-Q (800+q)' && (
                            <span className="font-mono-tech rounded-[2px] border border-[#C86428] bg-[#C86428]/18 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-[#F2A679] uppercase">
                              800+Q
                            </span>
                          )}
                          {isPriority && (
                            <span className="font-mono-tech rounded-[2px] bg-[#9DA938] px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-[#121316] uppercase">
                              PRIORITY
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-[#8B929E]">
                          REQ: <strong className="text-[#E6E8EC]">{order.requesterName}</strong>
                          {stats ? (
                            <span className="font-mono-tech text-[10px] text-[#6E7685]">
                              {' '}
                              [{stats.deliveredOrders} DONE · {stats.activeOrders} ACTIVE]
                            </span>
                          ) : (
                            ''
                          )}
                          {' // '}
                          HOLDERS:{' '}
                          <span className="text-[#B8C0CC]">
                            {eligibleCrafters.length > 0
                              ? eligibleCrafters.map((c) => c.name).join(', ')
                              : 'NONE'}
                          </span>
                        </p>

                        {order.note && (
                          <p className="text-xs text-[#A0A7B4]">“{order.note}”</p>
                        )}

                        {renderIngredientsBill(order.blueprintId, order.quantity)}
                      </div>
                    </div>

                    <StatusBadge status={order.status} showIcon={false} />
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#2B323E] pt-2.5">
                    <StatusPipeline status={order.status} />
                    <div className="shrink-0">{renderClaimControl(order)}</div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : ordersByBlueprint.length === 0 ? (
        <div className="ref-panel p-8 text-center font-mono-tech text-xs tracking-wider text-[#6E7685] uppercase">
          NO MATCHING WORK ORDERS GROUPED BY SCHEMATIC.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {ordersByBlueprint.map((group) => {
            const eligibleCrafters = eligibleCraftersByBp.get(group.blueprintId) ?? [];
            const actingHoldsBp = activeCrafter
              ? activeCrafter.blueprintIds.includes(group.blueprintId)
              : false;

            return (
              <section key={group.blueprintId} className="ref-panel overflow-hidden">
                <div className="ref-strip">
                  <span>
                    // {group.itemName} · {group.totalQuantity}×
                  </span>
                  {activeCrafter && (
                    <span className={actingHoldsBp ? 'text-[#DCE67A]' : 'text-[#8B929E]'}>
                      {actingHoldsBp ? 'BP OWNED' : 'MISSING BP'}
                    </span>
                  )}
                </div>

                <div className="p-3.5">
                  <div className="flex items-start gap-3">
                    <ComponentWireframe
                      item={
                        catalogById.get(group.blueprintId) ?? {
                          name: group.itemName,
                          category: '',
                        }
                      }
                      size="list"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-mono-tech text-[10px] tracking-wider text-[#8B929E] uppercase">
                        HOLDERS:{' '}
                        <span className="text-[#E6E8EC]">
                          {eligibleCrafters.length > 0
                            ? eligibleCrafters.map((c) => c.name).join(', ')
                            : 'NONE'}
                        </span>
                      </p>
                      {renderIngredientsBill(group.blueprintId, group.totalQuantity)}
                    </div>
                  </div>

                  <div className="mt-3 space-y-2 border-t border-[#2B323E] pt-3">
                    {group.orders.map((order) => (
                      <div
                        key={order.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#2B323E] bg-[#131519] px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-mono-tech font-bold text-[#9DA938]">
                              {order.quantity}×
                            </span>
                            <span className="font-semibold text-[#E6E8EC]">
                              {order.requesterName}
                            </span>
                            <StatusBadge status={order.status} />
                          </div>
                          {order.note && (
                            <p className="mt-1 truncate text-xs text-[#8B929E]">“{order.note}”</p>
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

import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eraser,
  Globe,
  Hammer,
  MapPin,
  ShoppingBag,
  X,
} from 'lucide-react';
import { getMineralLocationInfo, type MineralLocationInfo } from '../data/mineralLocations';
import type {
  BlueprintItem,
  CraftingOrder,
  MinerProfile,
  MiningBillRow,
  OrderStatus,
  StockpileMap,
} from '../types/ops';
import { computeMiningBill, formatMaterialAmount } from '../utils/miningBill';
import { CrafterRankBadge } from './CrafterRankBadge';
import { StatusBadge, StatusPipeline } from './StatusPipeline';

const PICKUP_STATION_PRESETS = [
  'Seraphim',
  'Everus Harbor',
  'Baijini Point',
  'Port Tressler',
  'Checkmate',
  'Orbituary',
  'Ruin Station',
];

const HANGAR_STORAGE_KEY = 'orgforge_hangar_ready_v1';

function readHangarKeys(): Set<string> {
  try {
    const raw = window.localStorage.getItem(HANGAR_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveHangarKeys(keys: Set<string>): void {
  try {
    window.localStorage.setItem(HANGAR_STORAGE_KEY, JSON.stringify(Array.from(keys)));
  } catch {
    // ignore storage errors
  }
}

interface ClaimedMiningTabProps {
  catalog: BlueprintItem[];
  miners: MinerProfile[];
  orders: CraftingOrder[];
  currentUsername: string;
  crafterScores?: Record<string, number>;
  stockpile: StockpileMap;
  onUpdateOrderStatus: (
    orderId: string,
    status: OrderStatus,
    assignedCrafter?: string,
    meta?: { pickupLocation?: string; crafterNote?: string },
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
  crafterScores = {},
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
  const [craftingPromptOrderId, setCraftingPromptOrderId] = useState<string | null>(null);
  const [pickupInput, setPickupInput] = useState('');
  const [crafterNoteInput, setCrafterNoteInput] = useState('');
  const [hangarKeys, setHangarKeys] = useState<Set<string>>(() => readHangarKeys());
  const [locationModal, setLocationModal] = useState<MineralLocationInfo | null>(null);

  function toggleHangarKey(key: string) {
    setHangarKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      saveHangarKeys(next);
      return next;
    });
  }

  function clearHangarKeys() {
    const empty = new Set<string>();
    setHangarKeys(empty);
    saveHangarKeys(empty);
  }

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

  // Orders that still need materials mined/gathered (Claimed only; Crafted & Delivered are excluded)
  const activeClaimedOrders = useMemo(
    () => orders.filter((o) => o.status === 'Claimed' && Boolean(o.assignedCrafter)),
    [orders],
  );
  const activeUnclaimedCount = useMemo(
    () => orders.filter((o) => o.status === 'Queued' && !o.assignedCrafter).length,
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
      return orders.filter((o) => o.status === 'Queued' || o.status === 'Claimed');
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

  async function handleStatusChange(
    orderId: string,
    status: OrderStatus,
    meta?: { pickupLocation?: string; crafterNote?: string },
  ) {
    setBusyOrderId(orderId);
    try {
      await onUpdateOrderStatus(orderId, status, undefined, meta);
      if (craftingPromptOrderId === orderId) {
        setCraftingPromptOrderId(null);
        setPickupInput('');
        setCrafterNoteInput('');
      }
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

  const catalogById = useMemo(() => {
    const map = new Map<string, BlueprintItem>();
    for (const bp of catalog) map.set(bp.id, bp);
    return map;
  }, [catalog]);

  function renderOrderIngredients(order: CraftingOrder) {
    if (order.status === 'Crafted' || order.status === 'Delivered') return null;
    const bp = catalogById.get(order.blueprintId);
    if (!bp) return null;
    if (bp.recipe.length === 0) {
      return (
        <div className="mt-2 flex items-center gap-1.5 text-[11px]">
          <span className="font-medium text-slate-500">Ingredients:</span>
          <span className="rounded border border-slate-800 bg-slate-900 px-1.5 py-0.5 text-slate-400">
            Unknown
          </span>
        </div>
      );
    }

    const combined = new Map<
      string,
      {
        material: string;
        materialType: 'ore' | 'gem';
        qualityBucket: 'low' | 'high';
        amount: number;
        unit: 'SCU' | 'units';
      }
    >();
    for (const slot of bp.recipe) {
      const key = `${slot.qualityBucket}::${slot.material.toLowerCase()}::${slot.unit}`;
      const scaled = Math.round(slot.amount * order.quantity * 1000) / 1000;
      const existing = combined.get(key);
      if (existing) {
        existing.amount = Math.round((existing.amount + scaled) * 1000) / 1000;
      } else {
        combined.set(key, {
          material: slot.material,
          materialType: slot.materialType,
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
          <button
            key={`${row.qualityBucket}-${row.material}`}
            type="button"
            onClick={() => setLocationModal(getMineralLocationInfo(row.material, row.materialType))}
            title={`Click to view ${row.material} mining locations (Stanton / Pyro / Nyx)`}
            className={`font-mono-tech inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 transition hover:brightness-125 ${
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
              {formatMaterialAmount(row.amount, row.unit, useCscu)}
            </span>
          </button>
        ))}
      </div>
    );
  }

  function renderBillRow(row: MiningBillRow) {
    const isCovered = row.remainingAmount <= 0;
    const isInHangar = hangarKeys.has(row.key);
    const isOre = row.materialType === 'ore';
    const displayStockValue =
      isOre && useCscu ? Math.round(row.stockpileAmount * 100) : row.stockpileAmount;

    return (
      <div
        key={row.key}
        className={`flex flex-wrap items-center justify-between gap-2.5 py-2.5 transition ${
          isInHangar ? 'opacity-45' : ''
        }`}
      >
        {/* Left: Universe (Locations) + Bag (In Hangar) icons */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setLocationModal(getMineralLocationInfo(row.material, row.materialType))}
            aria-label={`Where to find ${row.material}`}
            title={`Where to mine ${row.material} (Stanton / Pyro / Nyx)`}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-sky-200/15 bg-sky-950/30 text-sky-300 transition hover:border-sky-300/60 hover:bg-sky-300/15"
          >
            <Globe className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => toggleHangarKey(row.key)}
            aria-label={
              isInHangar
                ? `Unmark ${row.material} as in hangar`
                : `Mark ${row.material} as in my hangar`
            }
            aria-pressed={isInHangar}
            title={
              isInHangar
                ? 'In your hangar (click to unmark)'
                : 'I have this ingredient in my hangar (greys out item)'
            }
            className={`inline-flex h-7 w-7 items-center justify-center rounded-full border transition ${
              isInHangar
                ? 'border-teal-300/60 bg-teal-400/20 text-teal-200'
                : 'border-sky-200/15 bg-sky-950/30 text-sky-200/50 hover:border-teal-300/50 hover:text-teal-200'
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`font-display text-base font-medium tracking-[0.06em] uppercase ${
                isInHangar ? 'text-sky-200/45 line-through' : 'text-[#F0F9FF]'
              }`}
            >
              {row.material}
            </span>
            <span className="font-mono-tech text-[9px] tracking-[0.14em] text-sky-200/40 uppercase">
              {isOre ? 'Ore' : 'Gem'}
              {row.hasEstimate ? ' · ~est' : ''}
            </span>
            {isInHangar && (
              <span className="font-mono-tech rounded-full border border-teal-300/40 bg-teal-400/10 px-2 py-0.5 text-[9px] tracking-[0.12em] text-teal-200 uppercase">
                In Hangar
              </span>
            )}
          </div>
          <div className="mt-0.5 text-[11px] text-sky-100/55">
            Need{' '}
            <span className="font-mono-tech text-[#F0F9FF]">
              {formatMaterialAmount(row.requiredAmount, row.unit, useCscu)}
            </span>{' '}
            <span className="text-sky-200/40">
              ({row.contributingOrders.map((c) => `${c.quantity}× ${c.itemName}`).join(', ')})
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <input
            type="number"
            min={0}
            step={isOre ? (useCscu ? 1 : 0.01) : 1}
            aria-label={`Stockpile ${row.material}`}
            value={displayStockValue === 0 ? '' : displayStockValue}
            placeholder={isOre ? (useCscu ? 'cSCU' : 'SCU') : 'Units'}
            onChange={(e) => {
              const raw = Math.max(0, Number(e.target.value) || 0);
              const normalized = isOre && useCscu ? raw / 100 : raw;
              onChangeStockpile(row.key, normalized);
            }}
            className="exp-input font-mono-tech w-24 px-2.5 py-1 text-xs placeholder:text-sky-200/30"
          />

          <div className="min-w-[84px] text-right">
            {isInHangar ? (
              <span className="font-mono-tech text-[10px] tracking-[0.14em] text-teal-300 uppercase">
                Ready
              </span>
            ) : isCovered ? (
              <span className="font-mono-tech inline-flex items-center gap-1 text-[10px] tracking-[0.14em] text-teal-300 uppercase">
                <CheckCircle2 className="h-3 w-3" />
                Covered
              </span>
            ) : (
              <span className="font-mono-tech text-sm font-light text-[#FFB07C]">
                {formatMaterialAmount(row.remainingAmount, row.unit, useCscu)}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      {/* Left: Claimed Orders by Crafter */}
      <section className="space-y-4 xl:col-span-7">
        <div className="exp-glass overflow-hidden">
          <div className="exp-bar">
            <span className="flex items-center gap-2">
              <span className="optical-dot bg-[#FF8A3D] text-[#FF8A3D]" />
              CRAFTER OPS · ACTIVE PIPELINE
            </span>
            <span className="text-sky-200/80">{claimedOrders.length} active</span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 p-3.5">
            {activeCrafter ? (
              <div className="inline-flex rounded-full border border-sky-200/15 bg-sky-950/35 p-0.5">
                <button
                  type="button"
                  onClick={() => setCrafterFilter('all')}
                  className={`font-mono-tech rounded-full px-3 py-1 text-[10px] tracking-[0.12em] uppercase ${
                    crafterFilter === 'all'
                      ? 'bg-sky-300/20 text-sky-100'
                      : 'text-sky-200/50 hover:text-sky-100'
                  }`}
                >
                  All Crafters
                </button>
                <button
                  type="button"
                  onClick={() => setCrafterFilter('mine')}
                  className={`font-mono-tech rounded-full px-3 py-1 text-[10px] tracking-[0.12em] uppercase ${
                    crafterFilter === 'mine'
                      ? 'bg-sky-300/20 text-sky-100'
                      : 'text-sky-200/50 hover:text-sky-100'
                  }`}
                >
                  {activeCrafter.name} Only
                </button>
              </div>
            ) : (
              <span className="font-mono-tech text-[10px] tracking-[0.14em] text-sky-200/45 uppercase">
                All Org Crafters
              </span>
            )}

            <button
              type="button"
              onClick={() => setShowDelivered((v) => !v)}
              className="exp-btn-ghost font-mono-tech px-2.5 py-1 text-[10px] tracking-[0.12em] uppercase"
            >
              {showDelivered ? 'Delivered · On' : 'Delivered · Off'}
            </button>
          </div>
        </div>

        {groupedByCrafter.length === 0 ? (
          <div className="exp-glass p-10 text-center">
            <p className="font-mono-tech text-xs tracking-[0.14em] text-sky-200/45 uppercase">
              No claimed orders yet.
            </p>
            <button
              type="button"
              onClick={onGoToLogbook}
              className="exp-btn-cyan font-mono-tech mt-4 px-4 py-2 text-[10px] tracking-[0.16em] uppercase"
            >
              Open Logbook →
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {groupedByCrafter.map(([crafterName, crafterOrders]) => (
              <section key={crafterName} className="exp-glass overflow-hidden">
                <div className="exp-bar">
                  <div className="flex items-center gap-2">
                    <span className="font-display text-sm font-medium tracking-[0.12em] text-[#F0F9FF] uppercase">
                      {crafterName}
                    </span>
                    <CrafterRankBadge
                      score={crafterScores[crafterName.trim().toLowerCase()]}
                      showTitle
                    />
                  </div>
                  <span className="text-sky-300/80">{crafterOrders.length} order(s)</span>
                </div>

                <div className="divide-y divide-sky-200/10 p-4">
                  {crafterOrders.map((order) => {
                    const isBusy = busyOrderId === order.id;
                    return (
                      <div
                        key={order.id}
                        className={`py-3.5 first:pt-0 last:pb-0 ${
                          order.status === 'Delivered' ? 'opacity-60' : ''
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono-tech text-xs text-sky-300">
                                {order.quantity}×
                              </span>
                              <span className="font-display text-base font-medium tracking-[0.08em] text-[#F0F9FF] uppercase">
                                {order.itemName}
                              </span>
                              {order.qualityPreference === 'High-Q (800+q)' && (
                                <span className="font-mono-tech rounded-full border border-[#FF8A3D]/40 bg-[#FF8A3D]/12 px-2 py-0.5 text-[9px] tracking-[0.12em] text-[#FFB07C] uppercase">
                                  800+Q
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-sky-100/55">
                              For <span className="text-[#F0F9FF]">{order.requesterName}</span>
                              {order.note ? ` · “${order.note}”` : ''}
                            </p>
                            {(order.pickupLocation || order.crafterNote) && (
                              <p className="font-mono-tech mt-1 text-[11px] text-[#FFB07C]">
                                {order.pickupLocation ? `Pickup · ${order.pickupLocation}` : ''}
                                {order.pickupLocation && order.crafterNote ? ' · ' : ''}
                                {order.crafterNote ? `“${order.crafterNote}”` : ''}
                              </p>
                            )}
                            {renderOrderIngredients(order)}
                          </div>
                          <StatusBadge status={order.status} showIcon={false} />
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 border-t border-sky-200/10 pt-2.5">
                          <StatusPipeline status={order.status} />

                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {order.status === 'Claimed' && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleUnclaim(order.id)}
                                  className="exp-btn-ghost font-mono-tech px-2.5 py-1 text-[10px] tracking-[0.12em] uppercase"
                                >
                                  Release
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    if (craftingPromptOrderId === order.id) {
                                      setCraftingPromptOrderId(null);
                                    } else {
                                      setCraftingPromptOrderId(order.id);
                                      setPickupInput(order.pickupLocation ?? '');
                                      setCrafterNoteInput(order.crafterNote ?? '');
                                    }
                                  }}
                                  className="exp-btn-amber font-mono-tech inline-flex items-center gap-1.5 px-3 py-1 text-[10px] font-medium tracking-[0.12em] uppercase"
                                >
                                  <Hammer className="h-3 w-3" />
                                  <span>Mark Crafted</span>
                                </button>
                              </>
                            )}
                            {order.status === 'Crafted' && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleStatusChange(order.id, 'Claimed')}
                                  className="exp-btn-ghost font-mono-tech px-2.5 py-1 text-[10px] tracking-[0.12em] uppercase"
                                >
                                  Revert
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleStatusChange(order.id, 'Delivered')}
                                  className="exp-btn-teal font-mono-tech px-3 py-1 text-[10px] font-medium tracking-[0.12em] uppercase"
                                >
                                  Mark Delivered
                                </button>
                              </>
                            )}
                            {order.status === 'Delivered' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleStatusChange(order.id, 'Claimed')}
                                className="exp-btn-ghost font-mono-tech px-2.5 py-1 text-[10px] tracking-[0.12em] uppercase"
                              >
                                Reopen
                              </button>
                            )}
                          </div>
                        </div>

                        {craftingPromptOrderId === order.id && order.status === 'Claimed' && (
                          <div className="exp-pane mt-3 space-y-2.5 border-[#FF8A3D]/30 p-3.5">
                            <div className="font-mono-tech text-[10px] tracking-[0.14em] text-[#FFB07C] uppercase">
                              Pickup Station &amp; Crafter Note
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {PICKUP_STATION_PRESETS.map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() => setPickupInput(st)}
                                  className={`font-mono-tech rounded-full border px-2.5 py-0.5 text-[10px] tracking-[0.1em] uppercase transition ${
                                    pickupInput === st
                                      ? 'border-[#FF8A3D]/70 bg-[#FF8A3D]/20 text-[#FFE4D1]'
                                      : 'border-sky-200/15 bg-sky-950/30 text-sky-200/65 hover:border-[#FF8A3D]/40'
                                  }`}
                                >
                                  {st}
                                </button>
                              ))}
                            </div>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <input
                                type="text"
                                value={pickupInput}
                                onChange={(e) => setPickupInput(e.target.value)}
                                placeholder="Pickup station (e.g. Seraphim)"
                                className="exp-input px-3 py-1.5 text-xs placeholder:text-sky-200/30"
                              />
                              <input
                                type="text"
                                value={crafterNoteInput}
                                onChange={(e) => setCrafterNoteInput(e.target.value)}
                                placeholder="Optional note"
                                className="exp-input px-3 py-1.5 text-xs placeholder:text-sky-200/30"
                              />
                            </div>
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setCraftingPromptOrderId(null)}
                                className="exp-btn-ghost font-mono-tech px-2.5 py-1 text-[10px] tracking-[0.12em] uppercase"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleStatusChange(order.id, 'Crafted', {
                                    pickupLocation: pickupInput,
                                    crafterNote: crafterNoteInput,
                                  })
                                }
                                className="exp-btn-amber font-mono-tech px-3 py-1 text-[10px] font-medium tracking-[0.12em] uppercase disabled:opacity-50"
                              >
                                Confirm Crafted
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </section>

      {/* Right: Optical Extraction Manifest (High-Q vs Low-Q) */}
      <section className="xl:col-span-5">
        <div className="exp-glass overflow-hidden">
          <div className="exp-bar">
            <span>EXTRACTION MANIFEST</span>
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-full border border-sky-200/15 bg-sky-950/35 p-0.5">
                <button
                  type="button"
                  onClick={() => setUseCscu(false)}
                  className={`rounded-full px-2 py-0.5 text-[9px] tracking-[0.12em] uppercase ${
                    !useCscu ? 'bg-sky-300/20 text-sky-100' : 'text-sky-200/45'
                  }`}
                >
                  SCU
                </button>
                <button
                  type="button"
                  onClick={() => setUseCscu(true)}
                  className={`rounded-full px-2 py-0.5 text-[9px] tracking-[0.12em] uppercase ${
                    useCscu ? 'bg-sky-300/20 text-sky-100' : 'text-sky-200/45'
                  }`}
                >
                  cSCU
                </button>
              </div>

              {(Object.values(stockpile).some((v) => v > 0) || hangarKeys.size > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    onClearStockpile();
                    clearHangarKeys();
                  }}
                  title="Clear stockpile numbers and hangar checkmarks"
                  className="inline-flex items-center gap-1 rounded-full border border-sky-200/15 px-2 py-0.5 text-[9px] text-sky-200/55 hover:text-white"
                >
                  <Eraser className="h-3 w-3" />
                  <span>CLR</span>
                </button>
              )}
            </div>
          </div>

          <div className="p-4 sm:p-5">
            <p className="font-mono-tech text-[10px] tracking-[0.12em] text-sky-200/45 uppercase">
              1 SCU = 100 cSCU · <span className="text-sky-300">Globe</span> locations ·{' '}
              <span className="text-teal-300">Bag</span> in hangar
            </p>

            {/* Clear Scope Selector */}
            <div className="mt-3 space-y-2">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setBillScope('all-claimed')}
                  className={`exp-pane px-3 py-2 text-left transition ${
                    billScope === 'all-claimed'
                      ? 'exp-selected-cyan text-[#F0F9FF]'
                      : 'text-sky-200/55 hover:text-sky-100'
                  }`}
                >
                  <div className="font-mono-tech text-[10px] tracking-[0.14em] uppercase">
                    All Claimed
                  </div>
                  <div className="font-mono-tech mt-0.5 text-[10px] opacity-70">
                    {activeClaimedOrders.length} ord · {activeClaimedCrafterCount} opr
                  </div>
                </button>

                <button
                  type="button"
                  disabled={!activeCrafter}
                  onClick={() => setBillScope('selected-crafter')}
                  className={`exp-pane px-3 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-35 ${
                    billScope === 'selected-crafter'
                      ? 'exp-selected-cyan text-[#F0F9FF]'
                      : 'text-sky-200/55 hover:text-sky-100'
                  }`}
                >
                  <div className="font-mono-tech truncate text-[10px] tracking-[0.14em] uppercase">
                    {activeCrafter ? activeCrafter.name : 'Single'}
                  </div>
                  <div className="font-mono-tech mt-0.5 text-[10px] opacity-70">
                    {selectedCrafterActiveOrders.length} claimed
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setBillScope('entire-queue')}
                  className={`exp-pane px-3 py-2 text-left transition ${
                    billScope === 'entire-queue'
                      ? 'exp-selected-cyan text-[#F0F9FF]'
                      : 'text-sky-200/55 hover:text-sky-100'
                  }`}
                >
                  <div className="font-mono-tech text-[10px] tracking-[0.14em] uppercase">
                    Full Queue
                  </div>
                  <div className="font-mono-tech mt-0.5 text-[10px] opacity-70">
                    +{activeUnclaimedCount} queued
                  </div>
                </button>
              </div>

              <p className="text-[11px] text-sky-100/55">{scopeExplanation}</p>
            </div>

            {miningBillRows.length === 0 ? (
              <div className="mt-5 py-8 text-center font-mono-tech text-[11px] tracking-[0.14em] text-sky-200/40 uppercase">
                No active materials in scope.
              </div>
            ) : (
              <div className="mt-5 space-y-5">
                <div>
                  <div className="mb-1.5 flex items-center justify-between border-b border-[#FF8A3D]/25 pb-1.5">
                    <h3 className="font-mono-tech text-[10px] tracking-[0.18em] text-[#FFB07C] uppercase">
                      High-Q Extraction · 800+q
                    </h3>
                    <span className="font-mono-tech text-[10px] text-sky-200/40">
                      {highQualityRows.length}
                    </span>
                  </div>
                  <div className="divide-y divide-sky-200/10">
                    {highQualityRows.length > 0 ? (
                      highQualityRows.map(renderBillRow)
                    ) : (
                      <p className="py-2 font-mono-tech text-[11px] text-sky-200/35">None required.</p>
                    )}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between border-b border-sky-300/20 pb-1.5">
                    <h3 className="font-mono-tech text-[10px] tracking-[0.18em] text-sky-300 uppercase">
                      Low-Q Structural · 500–800q
                    </h3>
                    <span className="font-mono-tech text-[10px] text-sky-200/40">
                      {lowQualityRows.length}
                    </span>
                  </div>
                  <div className="divide-y divide-sky-200/10">
                    {lowQualityRows.length > 0 ? (
                      lowQualityRows.map(renderBillRow)
                    ) : (
                      <p className="py-2 font-mono-tech text-[11px] text-sky-200/35">None required.</p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Mineral Mining Locations Popup (Stanton / Pyro / Nyx) */}
      {locationModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#02050A]/80 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-label={`Where to mine ${locationModal.name}`}
          onClick={() => setLocationModal(null)}
        >
          <div
            className="exp-glass w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="exp-bar">
              <span>MINERAL SURVEY · {locationModal.method}</span>
              <button
                type="button"
                onClick={() => setLocationModal(null)}
                aria-label="Close"
                className="rounded-full border border-sky-200/15 p-1 text-sky-200/60 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="p-5">
              <div className="border-b border-sky-200/10 pb-3">
                <h3 className="font-display text-2xl font-light tracking-[0.12em] text-[#F0F9FF] uppercase">
                  {locationModal.name}
                </h3>
                <p className="mt-1 text-xs text-sky-100/65">{locationModal.tip}</p>
              </div>

              <div className="mt-4 space-y-3">
                {(
                  [
                    {
                      system: 'Stanton',
                      accent: 'text-sky-300',
                      spots: locationModal.stanton,
                    },
                    {
                      system: 'Pyro',
                      accent: 'text-[#FFB07C]',
                      spots: locationModal.pyro,
                    },
                    {
                      system: 'Nyx',
                      accent: 'text-indigo-300',
                      spots: locationModal.nyx,
                    },
                  ] as const
                ).map((sys) => (
                  <div key={sys.system} className="exp-pane p-3.5">
                    <div
                      className={`font-mono-tech flex items-center gap-1.5 text-[10px] tracking-[0.16em] uppercase ${sys.accent}`}
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      <span>{sys.system} System</span>
                    </div>
                    <ul className="mt-1.5 space-y-1 text-xs text-[#E4F2FC]">
                      {sys.spots.map((spot) => (
                        <li key={spot} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-sky-300/60" />
                          <span>{spot}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

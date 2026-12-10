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
import { StatusBadge } from './StatusPipeline';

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
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="font-medium text-slate-500">Ingredients:</span>
        {rows.map((row) => (
          <button
            key={`${row.qualityBucket}-${row.material}`}
            type="button"
            onClick={() => setLocationModal(getMineralLocationInfo(row.material, row.materialType))}
            title={`Click to view ${row.material} mining locations (Stanton / Pyro / Nyx)`}
            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 transition hover:brightness-125 ${
              row.qualityBucket === 'high'
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                : 'border-slate-700/80 bg-slate-900/90 text-slate-300'
            }`}
          >
            <span className="text-[10px] uppercase opacity-75">
              {row.qualityBucket === 'high' ? 'High-Q' : 'Low-Q'}
            </span>
            <span className="font-medium">{row.material}</span>
            <span className="font-mono-tech text-slate-100">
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
        className={`flex flex-wrap items-center justify-between gap-2.5 rounded-lg border px-2.5 py-2.5 transition ${
          isInHangar
            ? 'border-slate-800/70 bg-slate-950/40 opacity-50'
            : isCovered
              ? 'border-emerald-500/30 bg-emerald-950/15'
              : 'border-slate-800 bg-slate-950/70'
        }`}
      >
        {/* Left: Universe (Locations) + Bag (In Hangar) icons */}
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setLocationModal(getMineralLocationInfo(row.material, row.materialType))}
            aria-label={`Where to find ${row.material}`}
            title={`Where to mine ${row.material} (Stanton / Pyro / Nyx)`}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-800 bg-slate-900 text-sky-400 transition hover:border-sky-500/50 hover:bg-sky-500/15 hover:text-sky-200"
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
            className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition ${
              isInHangar
                ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
                : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-emerald-500/40 hover:text-emerald-200'
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`text-sm font-medium ${
                isInHangar ? 'text-slate-400 line-through' : 'text-slate-100'
              }`}
            >
              {row.material}
            </span>
            <span className="text-[11px] text-slate-500">
              {isOre ? 'Ore' : 'Gem'}
              {row.hasEstimate ? ' · ~est.' : ''}
            </span>
            {isInHangar && (
              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                In Hangar
              </span>
            )}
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

          <div className="min-w-[82px] text-right">
            {isInHangar ? (
              <span className="text-xs font-medium text-slate-400">Ready</span>
            ) : isCovered ? (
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
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-slate-100">{crafterName}</h3>
                    <CrafterRankBadge
                      score={crafterScores[crafterName.trim().toLowerCase()]}
                      showTitle
                    />
                  </div>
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
                              {order.qualityPreference === 'High-Q (800+q)' && (
                                <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                                  High-Q
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-slate-400">
                              For {order.requesterName}
                              {order.note ? ` · “${order.note}”` : ''}
                            </p>
                            {(order.pickupLocation || order.crafterNote) && (
                              <p className="mt-1 text-xs text-amber-200/90">
                                {order.pickupLocation ? `Pickup: ${order.pickupLocation}` : ''}
                                {order.pickupLocation && order.crafterNote ? ' · ' : ''}
                                {order.crafterNote ? `“${order.crafterNote}”` : ''}
                              </p>
                            )}
                            {renderOrderIngredients(order)}
                          </div>
                          <StatusBadge status={order.status} showIcon={false} />
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                          <div className="text-[11px] text-slate-500">
                            {order.status === 'Crafted' && (
                              <span className="text-amber-300/90">
                                Crafted — ingredients removed from mining bill
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {order.status === 'Claimed' && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleUnclaim(order.id)}
                                  className="rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
                                >
                                  Release to Queue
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
                                  className="inline-flex items-center gap-1 rounded-md bg-amber-500 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                                >
                                  <Hammer className="h-3.5 w-3.5" />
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
                                  className="rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
                                >
                                  Back to Claimed
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleStatusChange(order.id, 'Delivered')}
                                  className="rounded-md bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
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
                                className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-slate-600"
                              >
                                Reopen (Claimed)
                              </button>
                            )}
                          </div>
                        </div>

                        {craftingPromptOrderId === order.id && order.status === 'Claimed' && (
                          <div className="mt-3 space-y-2.5 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
                            <div className="text-xs font-semibold text-amber-200">
                              Mark as Crafted — Optional Pickup Location &amp; Note
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {PICKUP_STATION_PRESETS.map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() => setPickupInput(st)}
                                  className={`rounded px-2 py-0.5 text-[11px] transition ${
                                    pickupInput === st
                                      ? 'bg-amber-500 text-slate-950 font-semibold'
                                      : 'border border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-500/50'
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
                                placeholder="Pickup location (e.g. Seraphim)"
                                className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                              />
                              <input
                                type="text"
                                value={crafterNoteInput}
                                onChange={(e) => setCrafterNoteInput(e.target.value)}
                                placeholder="Optional note (e.g. Come grab it Friday night)"
                                className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                              />
                            </div>
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setCraftingPromptOrderId(null)}
                                className="rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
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
                                className="rounded-md bg-amber-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                              >
                                Confirm Crafted &amp; Notify Buyer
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

      {/* Right: Totalized Ingredients (High-Q vs Low-Q) with clear Scope Selector */}
      <section className="xl:col-span-5">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Totalized Ingredients</h2>
              <p className="text-xs text-slate-400">
                1 SCU = 100 cSCU · Gems in units ·{' '}
                <span className="text-sky-300">Globe</span> = locations ·{' '}
                <span className="text-emerald-300">Bag</span> = in hangar
              </p>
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

              {(Object.values(stockpile).some((v) => v > 0) || hangarKeys.size > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    onClearStockpile();
                    clearHangarKeys();
                  }}
                  title="Clear stockpile numbers and hangar checkmarks"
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

      {/* Mineral Mining Locations Popup (Stanton / Pyro / Nyx) */}
      {locationModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Where to mine ${locationModal.name}`}
          onClick={() => setLocationModal(null)}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-slate-800 bg-slate-900 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30">
                  <Globe className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold text-slate-100">
                      {locationModal.name}
                    </h3>
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                      {locationModal.method}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-400">{locationModal.tip}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLocationModal(null)}
                aria-label="Close"
                className="rounded-lg border border-slate-800 bg-slate-950 p-1.5 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {(
                [
                  {
                    system: 'Stanton',
                    accent: 'border-sky-500/30 bg-sky-500/5 text-sky-300',
                    spots: locationModal.stanton,
                  },
                  {
                    system: 'Pyro',
                    accent: 'border-amber-500/30 bg-amber-500/5 text-amber-300',
                    spots: locationModal.pyro,
                  },
                  {
                    system: 'Nyx',
                    accent: 'border-indigo-500/30 bg-indigo-500/5 text-indigo-300',
                    spots: locationModal.nyx,
                  },
                ] as const
              ).map((sys) => (
                <div
                  key={sys.system}
                  className={`rounded-lg border p-3 ${sys.accent}`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider">
                    <MapPin className="h-3.5 w-3.5" />
                    <span>{sys.system}</span>
                  </div>
                  <ul className="mt-1.5 space-y-1 text-xs text-slate-200">
                    {sys.spots.map((spot) => (
                      <li key={spot} className="flex items-start gap-1.5">
                        <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-current opacity-60" />
                        <span>{spot}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

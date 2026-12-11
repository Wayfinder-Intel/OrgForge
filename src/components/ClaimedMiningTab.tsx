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
        <span className="font-mono-tech font-bold tracking-wider text-[#574E44] uppercase">
          MATS:
        </span>
        {rows.map((row) => (
          <button
            key={`${row.qualityBucket}-${row.material}`}
            type="button"
            onClick={() => setLocationModal(getMineralLocationInfo(row.material, row.materialType))}
            title={`Click to view ${row.material} mining locations (Stanton / Pyro / Nyx)`}
            className={`font-mono-tech inline-flex items-center gap-1.5 rounded-[2px] border px-1.5 py-0.5 transition hover:brightness-125 ${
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
        className={`flex flex-wrap items-center justify-between gap-2.5 rounded-[2px] border border-l-[3px] px-2.5 py-2 transition ${
          isInHangar
            ? 'border-[#D6BD9E]/10 border-l-[#84CC16]/40 bg-[#0E0C0A]/60 opacity-45'
            : isCovered
              ? 'border-[#84CC16]/35 border-l-[#A3E635] bg-[#84CC16]/[0.06]'
              : 'border-[#D6BD9E]/16 border-l-[#EA580C] bg-[#0E0C0A]'
        }`}
      >
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setLocationModal(getMineralLocationInfo(row.material, row.materialType))}
            aria-label={`Where to find ${row.material}`}
            title={`Where to mine ${row.material} (Stanton / Pyro / Nyx)`}
            className="inline-flex h-7 w-7 items-center justify-center rounded-[2px] border border-[#D6BD9E]/20 bg-[#171310] text-[#F97316] transition hover:border-[#F97316] hover:bg-[#EA580C]/20"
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
            className={`inline-flex h-7 w-7 items-center justify-center rounded-[2px] border transition ${
              isInHangar
                ? 'border-[#A3E635] bg-[#84CC16]/25 text-[#BEF264]'
                : 'border-[#D6BD9E]/20 bg-[#171310] text-[#9B8F80] hover:border-[#A3E635]/60 hover:text-[#BEF264]'
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`font-display text-base font-bold tracking-[0.06em] uppercase ${
                isInHangar ? 'text-[#786D60] line-through' : 'text-[#EFE9DD]'
              }`}
            >
              {row.material}
            </span>
            <span className="font-mono-tech text-[9px] font-bold tracking-wider text-[#574E44] uppercase">
              {isOre ? 'ORE' : 'GEM'}
              {row.hasEstimate ? ' · ~EST' : ''}
            </span>
            {isInHangar && (
              <span className="font-mono-tech rounded-[2px] bg-[#84CC16] px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-[#0B0907] uppercase">
                IN HANGAR
              </span>
            )}
          </div>
          <div className="mt-0.5 text-[11px] text-[#9B8F80]">
            REQ{' '}
            <span className="font-mono-tech font-semibold text-[#EFE9DD]">
              {formatMaterialAmount(row.requiredAmount, row.unit, useCscu)}
            </span>{' '}
            <span className="text-[#574E44]">
              ({row.contributingOrders.map((c) => `${c.quantity}× ${c.itemName}`).join(', ')})
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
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
            className="belt-input font-mono-tech w-24 px-2 py-1 text-xs placeholder:text-[#574E44]"
          />

          <div className="min-w-[84px] text-right">
            {isInHangar ? (
              <span className="font-mono-tech text-[10px] font-bold tracking-wider text-[#A3E635] uppercase">
                READY
              </span>
            ) : isCovered ? (
              <span className="font-mono-tech inline-flex items-center gap-1 text-[10px] font-bold tracking-wider text-[#A3E635] uppercase">
                <CheckCircle2 className="h-3 w-3" />
                COVERED
              </span>
            ) : (
              <span className="font-mono-tech text-xs font-bold text-[#FDE047]">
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
        <div className="belt-panel overflow-hidden">
          <div className="belt-bar">
            <span className="flex items-center gap-2 text-[#EFE9DD]">
              <span className="belt-led bg-[#EAB308]" />
              CRAFTER OPS // ACTIVE PIPELINE
            </span>
            <span className="text-[#F97316]">{claimedOrders.length} ACTIVE</span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 p-3.5">
            {activeCrafter ? (
              <div className="inline-flex border border-[#D6BD9E]/20 bg-[#0B0907]">
                <button
                  type="button"
                  onClick={() => setCrafterFilter('all')}
                  className={`font-mono-tech px-2.5 py-1 text-[10px] font-bold tracking-wider uppercase ${
                    crafterFilter === 'all'
                      ? 'bg-[#EA580C] text-[#0B0907]'
                      : 'text-[#9B8F80] hover:text-[#EFE9DD]'
                  }`}
                >
                  ALL CRAFTERS
                </button>
                <button
                  type="button"
                  onClick={() => setCrafterFilter('mine')}
                  className={`font-mono-tech border-l border-[#D6BD9E]/20 px-2.5 py-1 text-[10px] font-bold tracking-wider uppercase ${
                    crafterFilter === 'mine'
                      ? 'bg-[#EA580C] text-[#0B0907]'
                      : 'text-[#9B8F80] hover:text-[#EFE9DD]'
                  }`}
                >
                  {activeCrafter.name} ONLY
                </button>
              </div>
            ) : (
              <span className="font-mono-tech text-[10px] tracking-wider text-[#786D60] uppercase">
                ALL CREW CRAFTERS
              </span>
            )}

            <button
              type="button"
              onClick={() => setShowDelivered((v) => !v)}
              className="belt-btn-ghost font-mono-tech px-2.5 py-1 text-[10px] font-bold tracking-wider uppercase"
            >
              {showDelivered ? 'DELIVERED: ON' : 'DELIVERED: OFF'}
            </button>
          </div>
        </div>

        {groupedByCrafter.length === 0 ? (
          <div className="belt-panel border-dashed p-8 text-center">
            <p className="font-mono-tech text-xs tracking-wider text-[#574E44] uppercase">
              NO CLAIMED JOBS YET.
            </p>
            <button
              type="button"
              onClick={onGoToLogbook}
              className="belt-btn-rust font-mono-tech mt-3 px-4 py-2 text-[10px] tracking-wider uppercase"
            >
              OPEN LOGBOOK →
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {groupedByCrafter.map(([crafterName, crafterOrders]) => (
              <section key={crafterName} className="belt-panel overflow-hidden">
                <div className="belt-bar">
                  <div className="flex items-center gap-2">
                    <span className="font-display text-sm font-bold tracking-[0.08em] text-[#EFE9DD] uppercase">
                      {crafterName}
                    </span>
                    <CrafterRankBadge
                      score={crafterScores[crafterName.trim().toLowerCase()]}
                      showTitle
                    />
                  </div>
                  <span className="text-[#F97316]">{crafterOrders.length} JOB(S)</span>
                </div>

                <div className="space-y-2.5 p-3.5">
                  {crafterOrders.map((order) => {
                    const isBusy = busyOrderId === order.id;
                    return (
                      <div
                        key={order.id}
                        className={`rounded-[2px] border border-[#D6BD9E]/15 border-l-[3px] bg-[#0E0C0A] p-3 ${
                          order.status === 'Delivered'
                            ? 'border-l-[#84CC16] opacity-65'
                            : order.status === 'Crafted'
                              ? 'border-l-[#EAB308]'
                              : 'border-l-[#EA580C]'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono-tech text-xs font-bold text-[#F97316]">
                                {order.quantity}×
                              </span>
                              <span className="font-display text-lg font-bold tracking-[0.06em] text-[#EFE9DD] uppercase">
                                {order.itemName}
                              </span>
                              {order.qualityPreference === 'High-Q (800+q)' && (
                                <span className="font-mono-tech rounded-[2px] border border-[#EAB308]/50 bg-[#EAB308]/15 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-[#FDE047] uppercase">
                                  800+Q
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-[#9B8F80]">
                              FOR <span className="text-[#EFE9DD]">{order.requesterName}</span>
                              {order.note ? ` · “${order.note}”` : ''}
                            </p>
                            {(order.pickupLocation || order.crafterNote) && (
                              <p className="font-mono-tech mt-1 text-[11px] text-[#FDE047]">
                                {order.pickupLocation ? `PICKUP // ${order.pickupLocation}` : ''}
                                {order.pickupLocation && order.crafterNote ? ' · ' : ''}
                                {order.crafterNote ? `“${order.crafterNote}”` : ''}
                              </p>
                            )}
                            {renderOrderIngredients(order)}
                          </div>
                          <StatusBadge status={order.status} showIcon={false} />
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#D6BD9E]/12 pt-2.5">
                          <StatusPipeline status={order.status} />

                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {order.status === 'Claimed' && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleUnclaim(order.id)}
                                  className="belt-btn-ghost font-mono-tech px-2.5 py-1 text-[10px] font-bold tracking-wider uppercase"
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
                                  className="belt-btn-ochre font-mono-tech inline-flex items-center gap-1 px-2.5 py-1 text-[10px] tracking-wider uppercase"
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
                                  className="belt-btn-ghost font-mono-tech px-2.5 py-1 text-[10px] font-bold tracking-wider uppercase"
                                >
                                  Revert
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleStatusChange(order.id, 'Delivered')}
                                  className="belt-btn-lime font-mono-tech px-2.5 py-1 text-[10px] tracking-wider uppercase"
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
                                className="belt-btn-ghost font-mono-tech px-2.5 py-1 text-[10px] font-bold tracking-wider uppercase"
                              >
                                Reopen
                              </button>
                            )}
                          </div>
                        </div>

                        {craftingPromptOrderId === order.id && order.status === 'Claimed' && (
                          <div className="mt-3 space-y-2.5 rounded-[2px] border border-[#EAB308]/40 bg-[#EAB308]/[0.07] p-3">
                            <div className="font-mono-tech text-[10px] font-bold tracking-wider text-[#FDE047] uppercase">
                              PICKUP STATION &amp; CRAFTER NOTE
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {PICKUP_STATION_PRESETS.map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() => setPickupInput(st)}
                                  className={`font-mono-tech rounded-[2px] px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase transition ${
                                    pickupInput === st
                                      ? 'bg-[#EAB308] text-[#0B0907]'
                                      : 'border border-[#D6BD9E]/20 bg-[#0E0C0A] text-[#C8BBA8] hover:border-[#EAB308]'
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
                                className="belt-input px-2.5 py-1.5 text-xs placeholder:text-[#574E44]"
                              />
                              <input
                                type="text"
                                value={crafterNoteInput}
                                onChange={(e) => setCrafterNoteInput(e.target.value)}
                                placeholder="Optional note"
                                className="belt-input px-2.5 py-1.5 text-xs placeholder:text-[#574E44]"
                              />
                            </div>
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setCraftingPromptOrderId(null)}
                                className="belt-btn-ghost font-mono-tech px-2.5 py-1 text-[10px] font-bold tracking-wider uppercase"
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
                                className="belt-btn-ochre font-mono-tech px-3 py-1 text-[10px] tracking-wider uppercase disabled:opacity-50"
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

      {/* Right: Belter Rock-Hopper Extraction Manifest */}
      <section className="xl:col-span-5">
        <div className="belt-panel overflow-hidden">
          <div className="belt-hazard-ochre w-full" />
          <div className="belt-bar">
            <span className="text-[#EFE9DD]">ORE &amp; GEM MANIFEST</span>
            <div className="flex items-center gap-2">
              <div className="inline-flex border border-[#D6BD9E]/20 bg-[#0B0907]">
                <button
                  type="button"
                  onClick={() => setUseCscu(false)}
                  className={`px-2 py-0.5 text-[9px] font-bold tracking-wider uppercase ${
                    !useCscu ? 'bg-[#EA580C] text-[#0B0907]' : 'text-[#9B8F80]'
                  }`}
                >
                  SCU
                </button>
                <button
                  type="button"
                  onClick={() => setUseCscu(true)}
                  className={`border-l border-[#D6BD9E]/20 px-2 py-0.5 text-[9px] font-bold tracking-wider uppercase ${
                    useCscu ? 'bg-[#EA580C] text-[#0B0907]' : 'text-[#9B8F80]'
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
                  className="belt-btn-ghost inline-flex items-center gap-1 px-1.5 py-0.5 text-[9px] font-bold"
                >
                  <Eraser className="h-3 w-3" />
                  <span>CLR</span>
                </button>
              )}
            </div>
          </div>

          <div className="p-4">
            <p className="font-mono-tech text-[10px] tracking-wider text-[#9B8F80] uppercase">
              1 SCU = 100 cSCU · <span className="text-[#F97316]">GLOBE</span> LOCATIONS ·{' '}
              <span className="text-[#A3E635]">BAG</span> IN HANGAR
            </p>

            {/* Clear Scope Selector */}
            <div className="mt-3 space-y-2">
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setBillScope('all-claimed')}
                  className={`rounded-[2px] border border-l-[3px] px-2.5 py-2 text-left transition ${
                    billScope === 'all-claimed'
                      ? 'border-[#EA580C]/60 border-l-[#EA580C] bg-[#EA580C]/15 text-[#EFE9DD]'
                      : 'border-[#D6BD9E]/15 border-l-transparent bg-[#0E0C0A] text-[#9B8F80] hover:text-[#EFE9DD]'
                  }`}
                >
                  <div className="font-mono-tech text-[10px] font-bold tracking-wider uppercase">
                    ALL CLAIMED
                  </div>
                  <div className="font-mono-tech mt-0.5 text-[10px] opacity-80">
                    {activeClaimedOrders.length} ORD · {activeClaimedCrafterCount} OPR
                  </div>
                </button>

                <button
                  type="button"
                  disabled={!activeCrafter}
                  onClick={() => setBillScope('selected-crafter')}
                  className={`rounded-[2px] border border-l-[3px] px-2.5 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-40 ${
                    billScope === 'selected-crafter'
                      ? 'border-[#EA580C]/60 border-l-[#EA580C] bg-[#EA580C]/15 text-[#EFE9DD]'
                      : 'border-[#D6BD9E]/15 border-l-transparent bg-[#0E0C0A] text-[#9B8F80] hover:text-[#EFE9DD]'
                  }`}
                >
                  <div className="font-mono-tech truncate text-[10px] font-bold tracking-wider uppercase">
                    {activeCrafter ? activeCrafter.name : 'SINGLE'}
                  </div>
                  <div className="font-mono-tech mt-0.5 text-[10px] opacity-80">
                    {selectedCrafterActiveOrders.length} CLAIMED
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setBillScope('entire-queue')}
                  className={`rounded-[2px] border border-l-[3px] px-2.5 py-2 text-left transition ${
                    billScope === 'entire-queue'
                      ? 'border-[#EA580C]/60 border-l-[#EA580C] bg-[#EA580C]/15 text-[#EFE9DD]'
                      : 'border-[#D6BD9E]/15 border-l-transparent bg-[#0E0C0A] text-[#9B8F80] hover:text-[#EFE9DD]'
                  }`}
                >
                  <div className="font-mono-tech text-[10px] font-bold tracking-wider uppercase">
                    FULL QUEUE
                  </div>
                  <div className="font-mono-tech mt-0.5 text-[10px] opacity-80">
                    +{activeUnclaimedCount} QUEUED
                  </div>
                </button>
              </div>

              <p className="rounded-[2px] border border-[#D6BD9E]/12 bg-[#0E0C0A] px-3 py-1.5 text-[11px] text-[#9B8F80]">
                {scopeExplanation}
              </p>
            </div>

            {miningBillRows.length === 0 ? (
              <div className="mt-4 border border-dashed border-[#D6BD9E]/15 p-6 text-center font-mono-tech text-[11px] tracking-wider text-[#574E44] uppercase">
                NO ACTIVE MATERIALS IN SCOPE.
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div>
                  <div className="mb-2 flex items-center justify-between border-b border-[#EAB308]/35 pb-1">
                    <h3 className="font-mono-tech text-[10px] font-bold tracking-widest text-[#FDE047] uppercase">
                      HIGH-Q EXTRACTION // 800+Q
                    </h3>
                    <span className="font-mono-tech text-[10px] text-[#786D60]">
                      [{highQualityRows.length}]
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {highQualityRows.length > 0 ? (
                      highQualityRows.map(renderBillRow)
                    ) : (
                      <p className="font-mono-tech text-[11px] text-[#574E44]">NONE REQUIRED.</p>
                    )}
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between border-b border-[#D6BD9E]/20 pb-1">
                    <h3 className="font-mono-tech text-[10px] font-bold tracking-widest text-[#FDBA74] uppercase">
                      LOW-Q STRUCTURAL // 500–800Q
                    </h3>
                    <span className="font-mono-tech text-[10px] text-[#786D60]">
                      [{lowQualityRows.length}]
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {lowQualityRows.length > 0 ? (
                      lowQualityRows.map(renderBillRow)
                    ) : (
                      <p className="font-mono-tech text-[11px] text-[#574E44]">NONE REQUIRED.</p>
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0907]/85 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Where to mine ${locationModal.name}`}
          onClick={() => setLocationModal(null)}
        >
          <div
            className="belt-panel w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="belt-hazard-stripe w-full" />
            <div className="belt-bar">
              <span className="text-[#EFE9DD]">MINERAL SURVEY // {locationModal.method}</span>
              <button
                type="button"
                onClick={() => setLocationModal(null)}
                aria-label="Close"
                className="belt-btn-ghost p-1"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="p-5">
              <div className="border-b border-[#D6BD9E]/15 pb-3">
                <h3 className="font-display text-2xl font-bold tracking-[0.08em] text-[#EFE9DD] uppercase">
                  {locationModal.name}
                </h3>
                <p className="mt-1 text-xs text-[#B4A796]">{locationModal.tip}</p>
              </div>

              <div className="mt-4 space-y-2.5">
                {(
                  [
                    {
                      system: 'Stanton',
                      accent: 'border-l-[#F97316] text-[#FDBA74]',
                      spots: locationModal.stanton,
                    },
                    {
                      system: 'Pyro',
                      accent: 'border-l-[#EAB308] text-[#FDE047]',
                      spots: locationModal.pyro,
                    },
                    {
                      system: 'Nyx',
                      accent: 'border-l-[#A3E635] text-[#BEF264]',
                      spots: locationModal.nyx,
                    },
                  ] as const
                ).map((sys) => (
                  <div
                    key={sys.system}
                    className={`rounded-[2px] border border-[#D6BD9E]/15 border-l-[3px] bg-[#0E0C0A] p-3 ${sys.accent}`}
                  >
                    <div className="font-mono-tech flex items-center gap-1.5 text-[10px] font-bold tracking-widest uppercase">
                      <MapPin className="h-3.5 w-3.5" />
                      <span>{sys.system} SYSTEM</span>
                    </div>
                    <ul className="mt-1.5 space-y-1 text-xs text-[#EFE9DD]">
                      {sys.spots.map((spot) => (
                        <li key={spot} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1 w-1 shrink-0 bg-current opacity-70" />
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

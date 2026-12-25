import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  Eraser,
  Globe,
  Hammer,
  MapPin,
  Share2,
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
import {
  renderMiningOpManifestPng,
  renderWorkOrderManifestPng,
} from '../utils/manifestCard';
import { ComponentWireframe, resolveWireframeImage } from './ComponentWireframe';
import { CrafterRankBadge } from './CrafterRankBadge';
import { ManifestCardModal, type ManifestCardModalData } from './ManifestCardModal';
import { StatusBadge, StatusPipeline } from './StatusPipeline';
import { formatShortQuantity } from '../vault/data/materialsCatalog';
import { loadVaultState, saveVaultState } from '../vault/data/vaultStore';
import type {
  CraftRequirementInput,
  DeductionStrategy,
  VaultHistoryEntry,
  VaultLot,
} from '../vault/types/vault';
import {
  applyDeductionPlan,
  getVaultMaterialCoverage,
  planCraftDeduction,
} from '../vault/utils/vaultLedger';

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
  onNavigate?: (path: string) => void;
  isPreview?: boolean;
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
  onNavigate,
  isPreview = false,
}: ClaimedMiningTabProps) {
  const activeCrafter = useMemo(
    () =>
      currentUsername
        ? miners.find(
            (m) => m.name.trim().toLowerCase() === currentUsername.trim().toLowerCase(),
          ) ?? null
        : null,
    [miners, currentUsername],
  );

  const [crafterFilter, setCrafterFilter] = useState<'all' | 'mine'>(() =>
    activeCrafter ? 'mine' : 'all',
  );
  const [showDelivered, setShowDelivered] = useState(false);
  const [manifestCard, setManifestCard] = useState<ManifestCardModalData | null>(null);
  const [exportingCard, setExportingCard] = useState(false);
  const [billScope, setBillScope] = useState<BillScope>(() =>
    activeCrafter ? 'selected-crafter' : 'all-claimed',
  );
  const userTouchedScopeRef = useRef(false);

  useEffect(() => {
    if (!userTouchedScopeRef.current) {
      setCrafterFilter(activeCrafter ? 'mine' : 'all');
      setBillScope(activeCrafter ? 'selected-crafter' : 'all-claimed');
    } else if (!activeCrafter && billScope === 'selected-crafter') {
      setBillScope('all-claimed');
    }
  }, [activeCrafter, billScope]);

  const [useCscu, setUseCscu] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [craftingPromptOrderId, setCraftingPromptOrderId] = useState<string | null>(null);
  const [pickupInput, setPickupInput] = useState('');
  const [crafterNoteInput, setCrafterNoteInput] = useState('');
  const [vaultDeductMode, setVaultDeductMode] = useState<'skip' | DeductionStrategy>('optimal');
  const [vaultLots, setVaultLots] = useState<VaultLot[]>([]);
  const [vaultHistory, setVaultHistory] = useState<VaultHistoryEntry[]>([]);
  const [hangarKeys, setHangarKeys] = useState<Set<string>>(() => readHangarKeys());
  const [locationModal, setLocationModal] = useState<MineralLocationInfo | null>(null);

  useEffect(() => {
    void loadVaultState().then(({ state }) => {
      setVaultLots(state.lots);
      setVaultHistory(state.history);
    });
  }, []);

  function toggleHangarKey(key: string) {
    setHangarKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      if (!isPreview) saveHangarKeys(next);
      return next;
    });
  }

  function clearHangarKeys() {
    const empty = new Set<string>();
    setHangarKeys(empty);
    if (!isPreview) saveHangarKeys(empty);
  }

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
      return `Summing all ${billSourceOrders.length} active orders (${activeClaimedOrders.length} claimed + ${activeUnclaimedCount} unclaimed in Order Book).`;
    }
    if (billScope === 'selected-crafter') {
      return activeCrafter
        ? `Summing only ${activeCrafter.name}'s ${selectedCrafterActiveOrders.length} active claimed order(s).`
        : 'Select a crafter on the left to isolate their claimed orders.';
    }
    return `Summing ${activeClaimedOrders.length} claimed order(s) across ${activeClaimedCrafterCount} crafter(s). ${activeUnclaimedCount} unclaimed order(s) in Order Book are excluded.`;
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

  function buildVaultRequirementsForOrder(order: CraftingOrder): CraftRequirementInput[] {
    const bp = catalogById.get(order.blueprintId);
    if (!bp) return [];
    const bill = computeMiningBill([order], [bp], {});
    return bill.map((row) => ({
      material: row.material,
      unit: row.materialType === 'gem' ? 'units' : 'cSCU',
      amount:
        row.materialType === 'gem'
          ? Math.max(1, Math.round(row.requiredAmount))
          : Math.max(1, Math.round(row.requiredAmount * 100)),
      qualityTier: row.qualityBucket === 'high' ? 'High-Q' : 'Low-Q',
    }));
  }

  async function handleStatusChange(
    orderId: string,
    status: OrderStatus,
    meta?: { pickupLocation?: string; crafterNote?: string; deductStrategy?: 'skip' | DeductionStrategy },
  ) {
    setBusyOrderId(orderId);
    setActionError(null);
    try {
      await onUpdateOrderStatus(orderId, status, undefined, {
        pickupLocation: meta?.pickupLocation,
        crafterNote: meta?.crafterNote,
      });

      // Optionally auto-deduct consumed materials from the pilot's personal Material Vault
      if (status === 'Crafted' && meta?.deductStrategy && meta.deductStrategy !== 'skip' && vaultLots.length > 0) {
        const order = orders.find((o) => o.id === orderId);
        if (order) {
          const reqs = buildVaultRequirementsForOrder(order);
          const plan = planCraftDeduction(vaultLots, reqs, meta.deductStrategy);
          if (plan.allocations.length > 0) {
            const nowIso = new Date().toISOString();
            const nextLots = applyDeductionPlan(vaultLots, plan.allocations, nowIso);
            const entry: VaultHistoryEntry = {
              id: `vh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
              kind: 'craft',
              summary: `Crafted ${order.quantity}× ${order.itemName} (Crafter Log · ${meta.deductStrategy})`,
              itemName: order.itemName,
              deltas: plan.allocations.map((a) => ({
                material: a.material,
                unit: a.unit,
                quality: a.quality,
                delta: -a.deductAmount,
              })),
              createdAt: nowIso,
            };
            const nextHistory = [entry, ...vaultHistory];
            setVaultLots(nextLots);
            setVaultHistory(nextHistory);
            void saveVaultState(nextLots, nextHistory);
          }
        }
      }

      if (craftingPromptOrderId === orderId) {
        setCraftingPromptOrderId(null);
        setPickupInput('');
        setCrafterNoteInput('');
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update order status.');
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleUnclaim(orderId: string) {
    setBusyOrderId(orderId);
    setActionError(null);
    try {
      await onUnclaimOrder(orderId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to release order.');
    } finally {
      setBusyOrderId(null);
    }
  }

  const catalogById = useMemo(() => {
    const map = new Map<string, BlueprintItem>();
    for (const bp of catalog) map.set(bp.id, bp);
    return map;
  }, [catalog]);

  async function handleExportOrderCard(order: CraftingOrder) {
    setExportingCard(true);
    try {
      const bp = catalogById.get(order.blueprintId);
      const wireframeSrc = resolveWireframeImage(
        bp ?? { name: order.itemName, category: '' },
      );
      const blob = await renderWorkOrderManifestPng({
        order,
        blueprint: bp,
        wireframeSrc,
      });
      const slug = order.itemName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      setManifestCard({
        title: `WORK ORDER MANIFEST · ${order.itemName.toUpperCase()}`,
        filename: `orgforge-order-${slug}.png`,
        blob,
      });
    } catch {
      // Non-fatal: canvas rendering unavailable
    } finally {
      setExportingCard(false);
    }
  }

  async function handleExportMiningOpCard() {
    setExportingCard(true);
    try {
      const scopeLabel =
        billScope === 'selected-crafter' && activeCrafter
          ? `${activeCrafter.name} Extraction Bill`
          : billScope === 'entire-queue'
            ? 'Full Queue Extraction Bill'
            : 'All Claimed Extraction Bill';
      const blob = await renderMiningOpManifestPng({
        rows: miningBillRows,
        useCscu,
        scopeLabel,
        operatorName: activeCrafter?.name || currentUsername || 'Crew',
      });
      setManifestCard({
        title: `EXTRACTION OP MANIFEST · ${scopeLabel.toUpperCase()}`,
        filename: `orgforge-mining-op.png`,
        blob,
      });
    } catch {
      // Non-fatal: canvas rendering unavailable
    } finally {
      setExportingCard(false);
    }
  }

  function handlePlanMiningOp() {
    const neededRows = miningBillRows.filter(
      (r) => !hangarKeys.has(r.key) && r.remainingAmount > 0,
    );
    const activeRows = neededRows.length > 0 ? neededRows : miningBillRows;
    if (activeRows.length === 0) return;

    const hqRows = activeRows.filter((r) => r.qualityBucket === 'high');
    const lqRows = activeRows.filter((r) => r.qualityBucket === 'low');
    const topNames = activeRows
      .slice(0, 3)
      .map((r) => r.material)
      .join(', ');
    const title =
      activeRows.length > 3
        ? `Org Mining Op — ${topNames} +${activeRows.length - 3} more`
        : `Org Mining Op — ${topNames}`;

    const lines: string[] = ['Materials required for active Production Center work orders:'];
    if (hqRows.length > 0) {
      lines.push('');
      lines.push('HIGH-Q (800+q):');
      for (const r of hqRows) {
        const amt = formatMaterialAmount(
          r.remainingAmount > 0 ? r.remainingAmount : r.requiredAmount,
          r.unit,
          useCscu,
        );
        lines.push(`• ${r.material} (${r.materialType.toUpperCase()}): ${amt}`);
      }
    }
    if (lqRows.length > 0) {
      lines.push('');
      lines.push('STANDARD / LOW-Q:');
      for (const r of lqRows) {
        const amt = formatMaterialAmount(
          r.remainingAmount > 0 ? r.remainingAmount : r.requiredAmount,
          r.unit,
          useCscu,
        );
        lines.push(`• ${r.material} (${r.materialType.toUpperCase()}): ${amt}`);
      }
    }

    const prefill = {
      title,
      opType: 'Mining' as const,
      location: 'Aaron Halo / Stanton / Pyro',
      description: lines.join('\n'),
      durationMinutes: 120,
      discordNotify: true,
      targets: [
        {
          id: `tgt-mining-${Date.now()}`,
          label: 'Mining Ships',
          roleTag: 'Miner' as const,
          slotMatch: 'ship_role' as const,
          min: 1,
          max: null,
        },
      ],
    };

    try {
      window.sessionStorage.setItem('orgforge_planner_prefill_op_v1', JSON.stringify(prefill));
    } catch {
      // ignore storage errors
    }

    if (onNavigate) {
      onNavigate('/planner');
    } else {
      window.location.href = '/planner';
    }
  }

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
        <span className="font-mono-tech font-semibold tracking-wider text-[#6E7685] uppercase">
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
                ? 'border-[#C86428]/60 bg-[#C86428]/15 text-[#F2A679]'
                : 'border-[#3B4352] bg-[#131519] text-[#B8C0CC]'
            }`}
          >
            <span className="text-[9px] font-bold uppercase opacity-75">
              {row.qualityBucket === 'high' ? 'HQ' : 'LQ'}
            </span>
            <span>{row.material}</span>
            <span className="font-bold text-[#E6E8EC]">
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
    const vaultCov = getVaultMaterialCoverage(vaultLots, row.material);
    const neededRaw = isOre ? Math.round(row.requiredAmount * 100) : Math.round(row.requiredAmount);
    const vaultAvailForTier =
      row.qualityBucket === 'high' ? vaultCov.highQAvailable : vaultCov.totalAvailable;
    const vaultCoversNeed = vaultAvailForTier >= neededRaw && neededRaw > 0;

    return (
      <div
        key={row.key}
        className={`flex flex-wrap items-center justify-between gap-2.5 border-b border-[#252A34] py-2.5 transition last:border-b-0 ${
          isInHangar ? 'opacity-45' : ''
        }`}
      >
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setLocationModal(getMineralLocationInfo(row.material, row.materialType))}
            aria-label={`Where to find ${row.material}`}
            title={`Where to mine ${row.material} (Stanton / Pyro / Nyx)`}
            className="inline-flex h-7 w-7 items-center justify-center rounded-[2px] border border-[#3B4352] bg-[#1D2129] text-[#C86428] transition hover:border-[#C86428] hover:bg-[#C86428]/20"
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
                ? 'border-[#9DA938] bg-[#9DA938] text-[#121316]'
                : 'border-[#3B4352] bg-[#1D2129] text-[#8B929E] hover:border-[#9DA938] hover:text-[#DCE67A]'
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`font-display text-sm font-semibold tracking-[0.06em] uppercase ${
                isInHangar ? 'text-[#6E7685] line-through' : 'text-[#E6E8EC]'
              }`}
            >
              {row.material}
            </span>
            <span className="font-mono-tech text-[9px] tracking-wider text-[#6E7685] uppercase">
              {isOre ? 'ORE' : 'GEM'}
              {row.hasEstimate ? ' · ~EST' : ''}
            </span>
            {isInHangar && (
              <span className="font-mono-tech rounded-[2px] bg-[#9DA938] px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-[#121316] uppercase">
                IN HANGAR
              </span>
            )}
            {vaultCov.totalAvailable > 0 && (
              <span
                title={`Personal Material Vault: ${formatShortQuantity(vaultCov.totalAvailable, vaultCov.unit)} total${vaultCov.highQAvailable > 0 ? ` · ${formatShortQuantity(vaultCov.highQAvailable, vaultCov.unit)} at 800+q` : ''}${vaultCov.locations.length > 0 ? ` (${vaultCov.locations.join(', ')})` : ''}`}
                className={`font-mono-tech rounded-[2px] border px-1.5 py-0.5 text-[9px] font-bold tracking-wider uppercase ${
                  vaultCoversNeed
                    ? 'border-[#9DA938]/70 bg-[#9DA938]/15 text-[#DCE67A]'
                    : 'border-[#525D70] bg-[#1C2028] text-[#B8C0CC]'
                }`}
              >
                VAULT: {formatShortQuantity(vaultCov.totalAvailable, vaultCov.unit)}
                {vaultCov.bestQuality > 0 ? ` (${vaultCov.bestQuality}q)` : ''}
              </span>
            )}
          </div>
          <div className="mt-0.5 text-[11px] text-[#8B929E]">
            NEED{' '}
            <span className="font-mono-tech font-semibold text-[#E6E8EC]">
              {formatMaterialAmount(row.requiredAmount, row.unit, useCscu)}
            </span>{' '}
            <span className="text-[#5F6673]">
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
            className="ref-input font-mono-tech w-24 px-2 py-1 text-xs placeholder:text-[#5F6673]"
          />

          <div className="min-w-[84px] text-right">
            {isInHangar ? (
              <span className="font-mono-tech text-[10px] font-bold tracking-wider text-[#9DA938] uppercase">
                READY
              </span>
            ) : isCovered ? (
              <span className="font-mono-tech inline-flex items-center gap-1 text-[10px] font-bold tracking-wider text-[#9DA938] uppercase">
                <CheckCircle2 className="h-3 w-3" />
                COMPLETE
              </span>
            ) : (
              <span className="font-mono-tech text-xs font-bold text-[#F2A679]">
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
      {/* Left: Active Refinery Work Orders by Crafter */}
      <section className="space-y-4 xl:col-span-7">
        <div
          data-tour="prod-claimed-orders"
          className="relative border border-[#525D70]/70 bg-[#17191E]"
        >
          <div className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-2">
            <div className="ref-hatch-orange h-3.5 flex-1" />
            <span className="font-display text-lg font-medium tracking-[0.12em] text-[#E6E8EC] uppercase">
              CRAFTER LOG
            </span>
          </div>
          <div className="ref-strip flex-wrap gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span>// ACTIVE WORK ORDERS</span>
              {activeCrafter && (
                <div className="inline-flex border border-[#525D70] bg-[#121316]">
                  <button
                    type="button"
                    onClick={() => {
                      userTouchedScopeRef.current = true;
                      setCrafterFilter('mine');
                    }}
                    className={`font-mono-tech px-2 py-0.5 text-[9px] font-bold tracking-wider uppercase ${
                      crafterFilter === 'mine'
                        ? 'bg-[#9DA938] text-[#121316]'
                        : 'text-[#8B929E] hover:text-white'
                    }`}
                  >
                    {activeCrafter.name} ONLY
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      userTouchedScopeRef.current = true;
                      setCrafterFilter('all');
                    }}
                    className={`font-mono-tech border-l border-[#525D70] px-2 py-0.5 text-[9px] font-bold tracking-wider uppercase ${
                      crafterFilter === 'all'
                        ? 'bg-[#9DA938] text-[#121316]'
                        : 'text-[#8B929E] hover:text-white'
                    }`}
                  >
                    ALL CRAFTERS
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[#DCE67A]">{claimedOrders.length} PROCESSING</span>
              <button
                type="button"
                onClick={() => setShowDelivered((v) => !v)}
                className="ref-btn-steel font-mono-tech px-2 py-0.5 text-[9px] tracking-wider uppercase"
              >
                {showDelivered ? 'DELIVERED: ON' : 'DELIVERED: OFF'}
              </button>
              <span className="text-[#B8C0CC]">01</span>
            </div>
          </div>

          {/* Seamless Crafter Work Orders Body */}
          <div>
        {actionError && (
          <div className="mx-3.5 mt-3 flex items-center justify-between gap-2 rounded-[2px] border border-[#963830] bg-[#963830]/15 px-3 py-2 text-xs text-[#FFD5D1]">
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="font-mono-tech text-[10px] underline uppercase hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}
        {groupedByCrafter.length === 0 ? (
          <div className="p-8 text-center">
            <p className="font-mono-tech text-xs tracking-wider text-[#6E7685] uppercase">
              NO ACTIVE WORK ORDERS.
            </p>
            <button
              type="button"
              onClick={onGoToLogbook}
              className="ref-btn-olive font-mono-tech mt-3 px-4 py-2 text-[10px] tracking-wider uppercase"
            >
              OPEN ORDER BOOK →
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#2B323E]">
            {groupedByCrafter.map(([crafterName, crafterOrders]) => (
              <section key={crafterName} className="overflow-hidden">
                {crafterFilter === 'all' && groupedByCrafter.length > 1 && (
                  <div className="ref-strip">
                    <div className="flex items-center gap-2">
                      <span>// WORK ORDERS · {crafterName}</span>
                      <CrafterRankBadge
                        score={crafterScores[crafterName.trim().toLowerCase()]}
                        showTitle
                      />
                    </div>
                    <span>01</span>
                  </div>
                )}

                  <div className="grid grid-cols-1 gap-2.5 p-3.5 2xl:grid-cols-2">
                    {crafterOrders.map((order) => {
                      const isBusy = busyOrderId === order.id;
                      return (
                        <div
                          key={order.id}
                          className={`rounded-[2px] border border-[#2B323E] border-l-[3px] bg-[#131519] p-3 ${
                            order.status === 'Delivered'
                              ? 'border-l-[#9DA938] opacity-65'
                              : order.status === 'Crafted'
                                ? 'border-l-[#9DA938]'
                                : 'border-l-[#C86428]'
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
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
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
                                </div>
                                <p className="mt-0.5 text-xs text-[#8B929E]">
                                  REQ: <span className="text-[#E6E8EC]">{order.requesterName}</span>
                                  {order.note ? ` · “${order.note}”` : ''}
                                </p>
                                {(order.pickupLocation || order.crafterNote) && (
                                  <p className="font-mono-tech mt-1 text-[11px] text-[#DCE67A]">
                                    {order.pickupLocation ? `PICKUP // ${order.pickupLocation}` : ''}
                                    {order.pickupLocation && order.crafterNote ? ' · ' : ''}
                                    {order.crafterNote ? `“${order.crafterNote}”` : ''}
                                  </p>
                                )}
                                {renderOrderIngredients(order)}
                              </div>
                            </div>
                            <StatusBadge status={order.status} showIcon={false} />
                          </div>

                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#2B323E] pt-2.5">
                            <StatusPipeline status={order.status} />

                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              {order.status === 'Claimed' && (
                                <>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleUnclaim(order.id)}
                                    className="ref-btn-crimson font-mono-tech px-2.5 py-1 text-[10px] tracking-wider uppercase"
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
                                    className="ref-btn-olive font-mono-tech inline-flex items-center gap-1 px-2.5 py-1 text-[10px] tracking-wider uppercase"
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
                                    disabled={isBusy || exportingCard}
                                    onClick={() => void handleExportOrderCard(order)}
                                    title="Generate shareable Pickup Manifest PNG for Discord"
                                    className="ref-btn-steel font-mono-tech inline-flex items-center gap-1 px-2.5 py-1 text-[10px] tracking-wider uppercase"
                                  >
                                    <Share2 className="h-3 w-3" />
                                    <span>Card</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleStatusChange(order.id, 'Claimed')}
                                    className="ref-btn-steel font-mono-tech px-2.5 py-1 text-[10px] tracking-wider uppercase"
                                  >
                                    Revert
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleStatusChange(order.id, 'Delivered')}
                                    className="ref-btn-olive font-mono-tech px-2.5 py-1 text-[10px] tracking-wider uppercase"
                                  >
                                    Collect / Delivered
                                  </button>
                                </>
                              )}
                              {order.status === 'Delivered' && (
                                <>
                                  <button
                                    type="button"
                                    disabled={isBusy || exportingCard}
                                    onClick={() => void handleExportOrderCard(order)}
                                    title="Generate shareable Delivery Manifest PNG"
                                    className="ref-btn-steel font-mono-tech inline-flex items-center gap-1 px-2.5 py-1 text-[10px] tracking-wider uppercase"
                                  >
                                    <Share2 className="h-3 w-3" />
                                    <span>Card</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleStatusChange(order.id, 'Claimed')}
                                    className="ref-btn-steel font-mono-tech px-2.5 py-1 text-[10px] tracking-wider uppercase"
                                  >
                                    Reopen
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          {craftingPromptOrderId === order.id && order.status === 'Claimed' && (
                            <div className="mt-3 space-y-2.5 rounded-[2px] border border-[#C86428] bg-[#C86428]/[0.08] p-3">
                              <div className="font-mono-tech text-[10px] font-bold tracking-wider text-[#F2A679] uppercase">
                                // PICKUP STATION &amp; CRAFTER NOTE
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {PICKUP_STATION_PRESETS.map((st) => (
                                  <button
                                    key={st}
                                    type="button"
                                    onClick={() => setPickupInput(st)}
                                    className={`font-mono-tech rounded-[2px] px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase transition ${
                                      pickupInput === st
                                        ? 'bg-[#9DA938] text-[#121316]'
                                        : 'border border-[#3B4352] bg-[#131519] text-[#B8C0CC] hover:border-[#C86428]'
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
                                  className="ref-input px-2.5 py-1.5 text-xs placeholder:text-[#5F6673]"
                                />
                                <input
                                  type="text"
                                  value={crafterNoteInput}
                                  onChange={(e) => setCrafterNoteInput(e.target.value)}
                                  placeholder="Optional note"
                                  className="ref-input px-2.5 py-1.5 text-xs placeholder:text-[#5F6673]"
                                />
                              </div>
                              {vaultLots.length > 0 && (() => {
                                const previewPlan =
                                  vaultDeductMode === 'skip'
                                    ? null
                                    : planCraftDeduction(
                                        vaultLots,
                                        buildVaultRequirementsForOrder(order),
                                        vaultDeductMode,
                                      );
                                return (
                                  <div className="space-y-1.5 rounded-[2px] border border-[#2B323E] bg-[#121316] p-2">
                                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                                      <span className="font-mono-tech text-[9px] font-bold tracking-wider text-[#8B929E] uppercase">
                                        MATERIAL VAULT AUTO-DEDUCT:
                                      </span>
                                      <div className="inline-flex border border-[#3B4352] bg-[#17191E]">
                                        {(
                                          [
                                            { id: 'optimal', label: 'OPTIMAL (BEST CORE / WORST SHELL)' },
                                            { id: 'best', label: 'BEST Q' },
                                            { id: 'worst', label: 'WORST Q' },
                                            { id: 'skip', label: 'SKIP' },
                                          ] as const
                                        ).map((opt) => (
                                          <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() => setVaultDeductMode(opt.id)}
                                            className={`font-mono-tech px-1.5 py-0.5 text-[9px] font-bold tracking-wider uppercase ${
                                              vaultDeductMode === opt.id
                                                ? 'bg-[#9DA938] text-[#121316]'
                                                : 'text-[#8B929E] hover:text-white'
                                            }`}
                                          >
                                            {opt.label}
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                    {previewPlan && previewPlan.allocations.length > 0 && (
                                      <div className="font-mono-tech text-[10px] text-[#DCE67A]">
                                        Will deduct:{' '}
                                        {previewPlan.allocations
                                          .map(
                                            (a) =>
                                              `−${formatShortQuantity(a.deductAmount, a.unit)} ${a.material} (${a.quality}q)`,
                                          )
                                          .join(' · ')}
                                      </div>
                                    )}
                                    {previewPlan && previewPlan.allocations.length === 0 && (
                                      <div className="font-mono-tech text-[10px] text-[#6E7685]">
                                        No matching lots in your Material Vault.
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setCraftingPromptOrderId(null)}
                                  className="ref-btn-steel font-mono-tech px-2.5 py-1 text-[10px] tracking-wider uppercase"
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
                                      deductStrategy: vaultDeductMode,
                                    })
                                  }
                                  className="ref-btn-olive font-mono-tech px-3 py-1 text-[10px] tracking-wider uppercase disabled:opacity-50"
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
          </div>
        </div>
      </section>

      {/* Right: SC Refinery Materials Yield Manifest */}
      <section className="xl:col-span-5">
        <div
          data-tour="prod-claimed-materials"
          className="relative border border-[#525D70]/70 bg-[#17191E]"
        >
          <div className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-2">
            <div className="ref-hatch-olive h-3.5 flex-1" />
            <span className="font-display text-lg font-medium tracking-[0.12em] text-[#E6E8EC] uppercase">
              MATERIAL NEEDS
            </span>
          </div>

          <div className="ref-strip">
            <span>// MATERIALS REQUIRED ({useCscu ? 'CSCU' : 'SCU'})</span>
            <div className="flex items-center gap-2">
              <div className="inline-flex border border-[#525D70] bg-[#121316]">
                <button
                  type="button"
                  onClick={() => setUseCscu(false)}
                  className={`px-2 py-0.5 text-[9px] font-bold tracking-wider uppercase ${
                    !useCscu ? 'bg-[#9DA938] text-[#121316]' : 'text-[#8B929E]'
                  }`}
                >
                  SCU
                </button>
                <button
                  type="button"
                  onClick={() => setUseCscu(true)}
                  className={`border-l border-[#525D70] px-2 py-0.5 text-[9px] font-bold tracking-wider uppercase ${
                    useCscu ? 'bg-[#9DA938] text-[#121316]' : 'text-[#8B929E]'
                  }`}
                >
                  cSCU
                </button>
              </div>

              {miningBillRows.length > 0 && (
                <>
                  <button
                    type="button"
                    disabled={exportingCard}
                    onClick={() => void handleExportMiningOpCard()}
                    title="Generate shareable Extraction Op Manifest PNG for Discord"
                    className="ref-btn-steel inline-flex items-center gap-1 px-1.5 py-0.5 text-[9px] tracking-wider uppercase"
                  >
                    <Share2 className="h-3 w-3" />
                    <span>OP CARD</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePlanMiningOp}
                    title="Send this mineral manifest straight into Ops Planner to schedule a Mining Op"
                    className="ref-btn-olive inline-flex items-center gap-1 px-1.5 py-0.5 text-[9px] tracking-wider uppercase"
                  >
                    <CalendarPlus className="h-3 w-3" />
                    <span>PLAN OP</span>
                  </button>
                </>
              )}

              {(Object.values(stockpile).some((v) => v > 0) || hangarKeys.size > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    onClearStockpile();
                    clearHangarKeys();
                  }}
                  title="Clear stockpile numbers and hangar checkmarks"
                  className="ref-btn-steel inline-flex items-center gap-1 px-1.5 py-0.5 text-[9px]"
                >
                  <Eraser className="h-3 w-3" />
                  <span>CLR</span>
                </button>
              )}
              <span className="text-[#B8C0CC]">02</span>
            </div>
          </div>

          <div className="p-4">
            <div className="flex items-center gap-3">
              <div
                aria-hidden="true"
                className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[2px] border border-[#3B4352]/70 bg-[#101216]"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(139,146,158,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(139,146,158,0.07) 1px, transparent 1px)',
                  backgroundSize: '10px 10px',
                }}
              >
                <span className="pointer-events-none absolute top-0.5 left-0.5 h-1 w-1 border-t border-l border-[#9DA938]/70" />
                <span className="pointer-events-none absolute top-0.5 right-0.5 h-1 w-1 border-t border-r border-[#9DA938]/70" />
                <span className="pointer-events-none absolute bottom-0.5 left-0.5 h-1 w-1 border-b border-l border-[#9DA938]/70" />
                <span className="pointer-events-none absolute right-0.5 bottom-0.5 h-1 w-1 border-r border-b border-[#9DA938]/70" />
                <img
                  src="/wireframes/scu-box.png"
                  alt=""
                  loading="lazy"
                  className="h-[90%] w-[90%] object-contain drop-shadow-[0_0_5px_rgba(34,211,238,0.28)]"
                />
              </div>
              <p className="font-mono-tech text-[10px] leading-relaxed tracking-wider text-[#8B929E] uppercase">
                1 SCU = 100 cSCU · <span className="text-[#C86428]">GLOBE</span> LOCATIONS ·{' '}
                <span className="text-[#9DA938]">BAG</span> IN HANGAR
              </p>
            </div>

            {/* Outlined Orange Scope Selector */}
            <div className="mt-3 space-y-2">
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                <button
                  type="button"
                  disabled={!activeCrafter}
                  onClick={() => {
                    userTouchedScopeRef.current = true;
                    setBillScope('selected-crafter');
                  }}
                  className={`rounded-[2px] border px-2.5 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-40 ${
                    billScope === 'selected-crafter'
                      ? 'border-[#C86428] bg-[#C86428]/18 text-[#E6E8EC]'
                      : 'border-[#2B323E] bg-[#131519] text-[#8B929E] hover:border-[#525D70] hover:text-white'
                  }`}
                >
                  <div className="font-mono-tech truncate text-[10px] font-bold tracking-wider uppercase">
                    {activeCrafter ? `${activeCrafter.name} (MY NEEDS)` : 'MY NEEDS'}
                  </div>
                  <div className="font-mono-tech mt-0.5 text-[10px] opacity-80">
                    {selectedCrafterActiveOrders.length} CLAIMED
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    userTouchedScopeRef.current = true;
                    setBillScope('all-claimed');
                  }}
                  className={`rounded-[2px] border px-2.5 py-2 text-left transition ${
                    billScope === 'all-claimed'
                      ? 'border-[#C86428] bg-[#C86428]/18 text-[#E6E8EC]'
                      : 'border-[#2B323E] bg-[#131519] text-[#8B929E] hover:border-[#525D70] hover:text-white'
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
                  onClick={() => {
                    userTouchedScopeRef.current = true;
                    setBillScope('entire-queue');
                  }}
                  className={`rounded-[2px] border px-2.5 py-2 text-left transition ${
                    billScope === 'entire-queue'
                      ? 'border-[#C86428] bg-[#C86428]/18 text-[#E6E8EC]'
                      : 'border-[#2B323E] bg-[#131519] text-[#8B929E] hover:border-[#525D70] hover:text-white'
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

              <p className="border border-[#2B323E] bg-[#131519] px-3 py-1.5 text-[11px] text-[#8B929E]">
                {scopeExplanation}
              </p>
            </div>

            {miningBillRows.length === 0 ? (
              <div className="mt-4 border border-[#2B323E] bg-[#131519] p-6 text-center font-mono-tech text-[11px] tracking-wider text-[#6E7685] uppercase">
                NO ACTIVE MATERIALS IN SCOPE.
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div>
                  <div className="ref-strip-dark">
                    <span className="text-[#F2A679]">// HIGH-Q EXTRACTION (800+Q)</span>
                    <span>[{highQualityRows.length}]</span>
                  </div>
                  <div className="px-1">
                    {highQualityRows.length > 0 ? (
                      highQualityRows.map(renderBillRow)
                    ) : (
                      <p className="py-2 font-mono-tech text-[11px] text-[#5F6673]">
                        NONE REQUIRED.
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <div className="ref-strip-dark">
                    <span className="text-[#DCE67A]">// LOW-Q STRUCTURAL (500–800Q)</span>
                    <span>[{lowQualityRows.length}]</span>
                  </div>
                  <div className="px-1">
                    {lowQualityRows.length > 0 ? (
                      lowQualityRows.map(renderBillRow)
                    ) : (
                      <p className="py-2 font-mono-tech text-[11px] text-[#5F6673]">
                        NONE REQUIRED.
                      </p>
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#121316]/85 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Where to mine ${locationModal.name}`}
          onClick={() => setLocationModal(null)}
        >
          <div
            className="ref-panel w-full max-w-lg overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ref-strip">
              <span>// MINERAL SURVEY · {locationModal.method}</span>
              <button
                type="button"
                onClick={() => setLocationModal(null)}
                aria-label="Close"
                className="ref-btn-steel p-1"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="p-5">
              <div className="border-b border-[#2B323E] pb-3">
                <h3 className="font-display text-2xl font-medium tracking-[0.1em] text-[#E6E8EC] uppercase">
                  {locationModal.name}
                </h3>
                <p className="mt-1 text-xs text-[#A0A7B4]">{locationModal.tip}</p>
              </div>

              <div className="mt-4 space-y-2.5">
                {(
                  [
                    {
                      system: 'Stanton',
                      accent: 'border-l-[#9DA938] text-[#DCE67A]',
                      spots: locationModal.stanton,
                    },
                    {
                      system: 'Pyro',
                      accent: 'border-l-[#C86428] text-[#F2A679]',
                      spots: locationModal.pyro,
                    },
                    {
                      system: 'Nyx',
                      accent: 'border-l-[#525D70] text-[#B8C0CC]',
                      spots: locationModal.nyx,
                    },
                  ] as const
                ).map((sys) => (
                  <div
                    key={sys.system}
                    className={`rounded-[2px] border border-[#2B323E] border-l-[3px] bg-[#131519] p-3 ${sys.accent}`}
                  >
                    <div className="font-mono-tech flex items-center gap-1.5 text-[10px] font-bold tracking-widest uppercase">
                      <MapPin className="h-3.5 w-3.5" />
                      <span>{sys.system} SYSTEM</span>
                    </div>
                    <ul className="mt-1.5 space-y-1 text-xs text-[#E6E8EC]">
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
      {manifestCard && (
        <ManifestCardModal card={manifestCard} onClose={() => setManifestCard(null)} />
      )}
    </div>
  );
}

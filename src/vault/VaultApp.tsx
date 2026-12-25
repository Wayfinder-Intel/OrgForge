import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  ClipboardPaste,
  Hammer,
  History,
  Layers,
  Loader2,
  MapPin,
  Minus,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { AboutModal } from '../components/AboutModal';
import { AuthOrgGate } from '../components/AuthOrgGate';
import { OrgAdminModal } from '../components/OrgAdminModal';
import { OrgsDirectoryModal } from '../components/OrgsDirectoryModal';
import {
  clearNotifications,
  createOrg,
  getAuthSession,
  getOrgBoardData,
  getPublicCatalogData,
  getStoreMode,
  joinOrg,
  logoutSession,
  markNotificationsRead,
  registerUser,
  setLocalIsAdmin,
  switchOrg,
  updateOrderStatus,
} from '../data/wixStore';
import type { AuthSession, BlueprintItem, CraftingOrder } from '../types/ops';
import { formatRelativeTime } from '../utils/timeFormat';
import { LogCraftModal } from './components/LogCraftModal';
import { VaultIngestModal } from './components/VaultIngestModal';
import { VaultTopNav } from './components/VaultTopNav';
import {
  KNOWN_REFINERY_STATIONS,
  MATERIALS_CATALOG,
  QUALITY_TIER_LABELS,
  formatShortQuantity,
  formatVaultQuantity,
  getMaterialEntry,
} from './data/materialsCatalog';
import { loadVaultState, saveVaultState } from './data/vaultStore';
import type {
  DeductionPlan,
  DeductionStrategy,
  MaterialCategory,
  ParsedFabricatorCraft,
  ParsedRefineryCard,
  VaultHistoryEntry,
  VaultLot,
} from './types/vault';
import {
  addLotsToVault,
  applyDeductionPlan,
  moveLotsToStation,
  removeLotsAtStation,
} from './utils/vaultLedger';
import { mergeRefineryCards } from './utils/vaultParser';
import { scanVaultScreenshotWithVision, type VaultScanProgress } from './utils/vaultVision';

type VaultViewTab = 'stockpile' | 'history';
type StockpileGroupBy = 'material' | 'station';
type CategoryFilter = 'all' | MaterialCategory;

function formatCategoryLabel(category: MaterialCategory): string {
  if (category === 'ore') return 'REFINED';
  if (category === 'gem') return 'GEM';
  return 'SALVAGE';
}

interface ActiveRefineryModalState {
  mode: 'refinery';
  station: string;
  cards: ParsedRefineryCard[];
  skippedProcessingCount: number;
  skippedSetupCount: number;
  hasMoreCardsRight: boolean;
  confirmDeliveryDetected: boolean;
  stitchBanner: string | null;
  modelBadge?: string;
}

interface ActiveFabricatorModalState {
  mode: 'fabricator';
  craft: ParsedFabricatorCraft;
  modelBadge?: string;
}

type ActiveIngestModalState = ActiveRefineryModalState | ActiveFabricatorModalState | null;

function qualityBadgeClass(q: number): string {
  if (q === 0) return 'border-[#3B4352] bg-[#1C2028] text-[#8B929E]';
  if (q >= 800) return 'border-[#9DA938]/70 bg-[#9DA938]/15 text-[#DCE67A]';
  if (q >= 500) return 'border-[#C86428]/60 bg-[#C86428]/15 text-[#F2A679]';
  return 'border-[#3B4352] bg-[#1C2028] text-[#B8C0CC]';
}

export function VaultApp({ onNavigate }: { onNavigate: (path: string) => void }) {
  const backendMode = getStoreMode();
  const [session, setSession] = useState<AuthSession>({
    user: null,
    isAdmin: false,
    memberOrgs: [],
    allOrgs: [],
  });
  const [orgOrders, setOrgOrders] = useState<CraftingOrder[]>([]);
  const [catalog, setCatalog] = useState<BlueprintItem[]>([]);
  const [lots, setLots] = useState<VaultLot[]>([]);
  const [history, setHistory] = useState<VaultHistoryEntry[]>([]);
  const [syncedToCloud, setSyncedToCloud] = useState(false);

  // Modals
  const [orgModalOpen, setOrgModalOpen] = useState(false);
  const [orgAdminModalOpen, setOrgAdminModalOpen] = useState(false);
  const [orgsDirectoryOpen, setOrgsDirectoryOpen] = useState(false);
  const [signInModalOpen, setSignInModalOpen] = useState(false);
  const [aboutModalOpen, setAboutModalOpen] = useState(false);
  const [logCraftOpen, setLogCraftOpen] = useState(false);

  // Vision Scan State
  const [scanProgress, setScanProgress] = useState<VaultScanProgress | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [ingestModal, setIngestModal] = useState<ActiveIngestModalState>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const ingestModalRef = useRef<ActiveIngestModalState>(null);
  ingestModalRef.current = ingestModal;

  // Stockpile Filters & Station Management
  const [viewTab, setViewTab] = useState<VaultViewTab>('stockpile');
  const [groupBy, setGroupBy] = useState<StockpileGroupBy>('material');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [highQOnly, setHighQOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [movingLotId, setMovingLotId] = useState<string | null>(null);
  const [movingStationKey, setMovingStationKey] = useState<string | null>(null);
  const [moveTargetStation, setMoveTargetStation] = useState<string>('');
  const [confirmClearStationKey, setConfirmClearStationKey] = useState<string | null>(null);

  // Quick Manual Add Form
  const [manualCategory, setManualCategory] = useState<MaterialCategory>('gem');
  const [manualMaterial, setManualMaterial] = useState<string>('Feynmaline');
  const [manualQuality, setManualQuality] = useState<string>('750');
  const [manualQuantity, setManualQuantity] = useState<string>('10');
  const [manualLocation, setManualLocation] = useState<string>('');
  const manualQtyRef = useRef<HTMLInputElement | null>(null);

  const activeOrgId = session.user?.activeOrgId || session.memberOrgs[0]?.id || '';
  const activeOrg = session.memberOrgs.find((o) => o.id === activeOrgId) ?? null;
  const canManageActiveOrg = Boolean(
    session.user &&
      activeOrg &&
      (session.isAdmin ||
        activeOrg.ownerDiscordId === session.user.discordId ||
        activeOrg.adminDiscordIds?.includes(session.user.discordId)),
  );

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  const refreshAll = useCallback(async () => {
    const [nextSession, vaultRes, pubCatalog] = await Promise.all([
      getAuthSession(),
      loadVaultState(),
      getPublicCatalogData().catch(() => null),
    ]);
    setSession(nextSession);
    setLots(vaultRes.state.lots);
    setHistory(vaultRes.state.history);
    setSyncedToCloud(vaultRes.synced);
    if (pubCatalog && pubCatalog.length > 0) {
      setCatalog(pubCatalog);
    }

    const orgId = nextSession.user?.activeOrgId || nextSession.memberOrgs[0]?.id;
    if (orgId) {
      try {
        const board = await getOrgBoardData(orgId);
        setOrgOrders(board.orders);
        if (board.catalog?.length) setCatalog(board.catalog);
      } catch {
        setOrgOrders([]);
      }
    } else {
      setOrgOrders([]);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const persistVault = useCallback(
    async (nextLots: VaultLot[], nextHistory: VaultHistoryEntry[]) => {
      setLots(nextLots);
      setHistory(nextHistory);
      const res = await saveVaultState(nextLots, nextHistory);
      setSyncedToCloud(res.synced);
    },
    [],
  );

  const knownFingerprints = useMemo(() => {
    const set = new Set<string>();
    for (const h of history) {
      if (h.fingerprint) set.add(h.fingerprint);
    }
    return set;
  }, [history]);

  // Handle Screenshot Vision Scan (supports pasting while modal is closed OR open for scroll stitching)
  const handleImageBlob = useCallback(
    async (blob: Blob) => {
      setScanError(null);
      setScanProgress({ stage: 'preparing', message: 'Preparing screenshot...' });
      try {
        const result = await scanVaultScreenshotWithVision(blob, knownFingerprints, (u) => {
          setScanProgress(u);
        });

        const shortModel = result.modelUsed.includes('lite')
          ? 'FLASH-LITE'
          : result.escalated
            ? 'FLASH · VERIFIED'
            : 'FLASH';
        const secs = result.elapsedMs > 0 ? ` · ${(result.elapsedMs / 1000).toFixed(1)}s` : '';
        const modelBadge = `${shortModel}${secs}`;

        if (result.mode === 'unknown') {
          const currentModal = ingestModalRef.current;
          if (currentModal && currentModal.mode === 'refinery') {
            setIngestModal({ ...currentModal, stitchBanner: result.reason });
          } else {
            setScanError(result.reason);
          }
          return;
        }

        if (result.mode === 'fabricator') {
          setIngestModal({ mode: 'fabricator', craft: result.craft, modelBadge });
          return;
        }

        // Refinery result: if a Refinery Ingest Modal is already open, stitch / append seamlessly!
        const currentModal = ingestModalRef.current;
        if (currentModal && currentModal.mode === 'refinery') {
          const { merged, stitchedCount, addedCount, dedupedCount } = mergeRefineryCards(
            currentModal.cards,
            result.cards,
          );
          const parts: string[] = [];
          if (stitchedCount > 0) parts.push(`merged ${stitchedCount} scrolled order(s)`);
          if (addedCount > 0) parts.push(`added ${addedCount} new order(s)`);
          if (dedupedCount > 0) parts.push(`skipped ${dedupedCount} overlapping duplicate(s)`);

          setIngestModal({
            ...currentModal,
            station: currentModal.station || result.station || '',
            cards: merged,
            skippedProcessingCount:
              currentModal.skippedProcessingCount + result.skippedProcessingCount,
            skippedSetupCount: currentModal.skippedSetupCount + result.skippedSetupCount,
            hasMoreCardsRight: result.hasMoreCardsRight,
            confirmDeliveryDetected:
              currentModal.confirmDeliveryDetected || result.confirmDeliveryDetected,
            modelBadge,
            stitchBanner:
              parts.length > 0
                ? `Merged screenshot: ${parts.join(', ')}.`
                : 'No new rows found in pasted screenshot.',
          });
          return;
        }

        // Fresh Refinery modal
        if (result.cards.length === 0) {
          if (result.skippedProcessingCount > 0 || result.skippedSetupCount > 0) {
            setScanError(
              `Ignored ${result.skippedProcessingCount} in-progress and ${result.skippedSetupCount} setup order(s). Only COMPLETED refinery work orders are ingested.`,
            );
            return;
          }
          setScanError('No completed refinery work orders found in this screenshot.');
          return;
        }

        setIngestModal({
          mode: 'refinery',
          station: result.station || '',
          cards: result.cards,
          skippedProcessingCount: result.skippedProcessingCount,
          skippedSetupCount: result.skippedSetupCount,
          hasMoreCardsRight: result.hasMoreCardsRight,
          confirmDeliveryDetected: result.confirmDeliveryDetected,
          modelBadge,
          stitchBanner: null,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Screenshot scan failed.';
        const currentModal = ingestModalRef.current;
        if (currentModal && currentModal.mode === 'refinery') {
          setIngestModal({ ...currentModal, stitchBanner: msg });
        } else {
          setScanError(msg);
        }
      } finally {
        setScanProgress(null);
      }
    },
    [knownFingerprints],
  );

  // Global Ctrl+V listener
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void handleImageBlob(blob);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleImageBlob]);

  // Confirm Refinery Ingest
  const handleConfirmRefinery = async (selectedCards: ParsedRefineryCard[], station: string) => {
    const nowIso = new Date().toISOString();
    const additions = selectedCards.flatMap((c) =>
      c.rows.map((r) => ({
        material: r.material,
        quality: r.quality,
        quantity: r.quantity,
        unit: r.unit,
        location: station || undefined,
      })),
    );
    const nextLots = addLotsToVault(lots, additions, nowIso);
    const newEntries: VaultHistoryEntry[] = selectedCards.map((c) => ({
      id: `vh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'refinery',
      summary: `Refinery${station ? ` @ ${station}` : ''}${c.workOrderNumber ? ` (WO #${c.workOrderNumber})` : ''}`,
      station: station || undefined,
      deltas: c.rows.map((r) => ({
        material: r.material,
        unit: r.unit,
        quality: r.quality,
        delta: r.quantity,
      })),
      fingerprint: c.fingerprint,
      createdAt: nowIso,
    }));

    await persistVault(nextLots, [...newEntries, ...history]);
    setIngestModal(null);
    showToast(
      `Added ${additions.length} lot(s) from ${selectedCards.length} refinery order(s) to Material Vault.`,
    );
  };

  // Matching Production Orders for Fabricator Popup (prioritize orders Claimed by current user)
  const matchingOrdersForCraft = useMemo(() => {
    if (!ingestModal || ingestModal.mode !== 'fabricator') return [];
    const target = ingestModal.craft.itemName.trim().toLowerCase();
    if (!target || target === 'fabricated item') return [];
    const tokens = target.split(/\s+/).filter((t) => t.length >= 2);
    const me = session.user?.username?.toLowerCase();

    return orgOrders
      .filter((o) => {
        if (o.status === 'Crafted' || o.status === 'Delivered') return false;
        const name = o.itemName.trim().toLowerCase();
        if (name === target || name.includes(target) || target.includes(name)) return true;
        if (tokens.length >= 2) {
          const hits = tokens.filter((t) => name.includes(t)).length;
          return hits >= Math.min(2, tokens.length);
        }
        return false;
      })
      .sort((a, b) => {
        const aMine = Boolean(me && a.status === 'Claimed' && a.assignedCrafter?.toLowerCase() === me);
        const bMine = Boolean(me && b.status === 'Claimed' && b.assignedCrafter?.toLowerCase() === me);
        if (aMine !== bMine) return aMine ? -1 : 1;
        if (a.status === 'Claimed' && b.status !== 'Claimed') return -1;
        if (b.status === 'Claimed' && a.status !== 'Claimed') return 1;
        return 0;
      });
  }, [ingestModal, orgOrders, session.user?.username]);

  // Confirm Fabricator Craft Deduction (+ optional Mark Order Crafted)
  const handleConfirmFabricator = async ({
    craft,
    plan,
    fulfillOrderId,
    pickupLocation,
    crafterNote,
  }: {
    craft: ParsedFabricatorCraft;
    plan: DeductionPlan;
    fulfillOrderId?: string;
    pickupLocation?: string;
    crafterNote?: string;
  }) => {
    const nowIso = new Date().toISOString();
    const nextLots = applyDeductionPlan(lots, plan.allocations, nowIso);
    const entry: VaultHistoryEntry = {
      id: `vh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'craft',
      summary: `Crafted ${craft.quantity}× ${craft.itemName}`,
      itemName: craft.itemName,
      deltas:
        plan.allocations.length > 0
          ? plan.allocations.map((a) => ({
              material: a.material,
              unit: a.unit,
              quality: a.quality,
              delta: -a.deductAmount,
            }))
          : craft.slots.map((s) => ({
              material: s.material,
              unit: s.unit,
              quality: s.avgQuality,
              delta: -s.amount,
            })),
      createdAt: nowIso,
    };

    await persistVault(nextLots, [entry, ...history]);

    let orderUpdatedMsg = '';
    if (fulfillOrderId) {
      try {
        await updateOrderStatus(
          fulfillOrderId,
          'Crafted',
          session.user?.username,
          activeOrgId || undefined,
          { pickupLocation, crafterNote },
        );
        setOrgOrders((prev) =>
          prev.map((o) => (o.id === fulfillOrderId ? { ...o, status: 'Crafted' } : o)),
        );
        orderUpdatedMsg = ' & marked Production Order Crafted';
      } catch {
        orderUpdatedMsg = ' (could not update Production Order status)';
      }
    }

    setIngestModal(null);
    showToast(`Deducted materials for ${craft.quantity}× ${craft.itemName}${orderUpdatedMsg}.`);
  };

  // Confirm Manual Craft (LogCraftModal)
  const handleConfirmManualCraft = async ({
    blueprint,
    quantity,
    plan,
    fulfillOrderId,
    pickupLocation,
    crafterNote,
  }: {
    blueprint: BlueprintItem;
    quantity: number;
    strategy: DeductionStrategy;
    plan: DeductionPlan;
    fulfillOrderId?: string;
    pickupLocation?: string;
    crafterNote?: string;
  }) => {
    const nowIso = new Date().toISOString();
    const nextLots = applyDeductionPlan(lots, plan.allocations, nowIso);
    const entry: VaultHistoryEntry = {
      id: `vh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'craft',
      summary: `Logged Craft: ${quantity}× ${blueprint.name}`,
      itemName: blueprint.name,
      deltas: plan.allocations.map((a) => ({
        material: a.material,
        unit: a.unit,
        quality: a.quality,
        delta: -a.deductAmount,
      })),
      createdAt: nowIso,
    };

    await persistVault(nextLots, [entry, ...history]);

    let orderUpdatedMsg = '';
    if (fulfillOrderId) {
      try {
        await updateOrderStatus(
          fulfillOrderId,
          'Crafted',
          session.user?.username,
          activeOrgId || undefined,
          { pickupLocation, crafterNote },
        );
        setOrgOrders((prev) =>
          prev.map((o) => (o.id === fulfillOrderId ? { ...o, status: 'Crafted' } : o)),
        );
        orderUpdatedMsg = ' & marked Production Order Crafted';
      } catch {
        orderUpdatedMsg = ' (could not update Production Order status)';
      }
    }

    setLogCraftOpen(false);
    showToast(`Logged ${quantity}× ${blueprint.name}${orderUpdatedMsg}.`);
  };

  // Move single lot to another station
  const handleMoveSingleLot = async (lot: VaultLot, destination: string) => {
    const cleanDest = destination.trim();
    const currentLoc = (lot.location || '').trim();
    if (cleanDest.toLowerCase() === currentLoc.toLowerCase()) {
      setMovingLotId(null);
      return;
    }
    const nowIso = new Date().toISOString();
    const nextLots = moveLotsToStation(lots, new Set([lot.id]), cleanDest || undefined, nowIso);
    const hist: VaultHistoryEntry = {
      id: `vh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'adjustment',
      summary: `Moved ${formatShortQuantity(lot.quantity, lot.unit)} ${lot.material}${lot.quality > 0 ? ` (${lot.quality}q)` : ''} from ${currentLoc || 'Unassigned'} → ${cleanDest || 'Unassigned'}`,
      station: cleanDest || undefined,
      deltas: [],
      createdAt: nowIso,
    };
    await persistVault(nextLots, [hist, ...history]);
    setMovingLotId(null);
    showToast(`Moved ${lot.material} to ${cleanDest || 'Unassigned'}.`);
  };

  // Move all lots at a station to another station
  const handleMoveAllAtStation = async (sourceStationName: string, destination: string) => {
    const cleanDest = destination.trim();
    if (cleanDest.toLowerCase() === sourceStationName.trim().toLowerCase()) {
      setMovingStationKey(null);
      return;
    }
    const sourceKey = sourceStationName.trim().toLowerCase();
    const matching = lots.filter((l) => (l.location || '').trim().toLowerCase() === sourceKey);
    if (matching.length === 0) {
      setMovingStationKey(null);
      return;
    }
    const nowIso = new Date().toISOString();
    const nextLots = moveLotsToStation(
      lots,
      new Set(matching.map((l) => l.id)),
      cleanDest || undefined,
      nowIso,
    );
    const hist: VaultHistoryEntry = {
      id: `vh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'adjustment',
      summary: `Moved ${matching.length} lot(s) from ${sourceStationName || 'Unassigned'} → ${cleanDest || 'Unassigned'}`,
      station: cleanDest || undefined,
      deltas: [],
      createdAt: nowIso,
    };
    await persistVault(nextLots, [hist, ...history]);
    setMovingStationKey(null);
    showToast(
      `Moved ${matching.length} lot(s) from ${sourceStationName || 'Unassigned'} to ${cleanDest || 'Unassigned'}.`,
    );
  };

  // Clear all lots at a station
  const handleClearStation = async (stationName: string) => {
    const { remaining, removed } = removeLotsAtStation(lots, stationName);
    if (removed.length === 0) {
      setConfirmClearStationKey(null);
      return;
    }
    const nowIso = new Date().toISOString();
    const hist: VaultHistoryEntry = {
      id: `vh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'adjustment',
      summary: `Cleared ${removed.length} lot(s) from ${stationName || 'Unassigned'}`,
      station: stationName || undefined,
      deltas: removed.map((l) => ({
        material: l.material,
        unit: l.unit,
        quality: l.quality,
        delta: -l.quantity,
      })),
      createdAt: nowIso,
    };
    await persistVault(remaining, [hist, ...history]);
    setConfirmClearStationKey(null);
    showToast(`Cleared ${removed.length} lot(s) from ${stationName || 'Unassigned'}.`);
  };

  // Manual Quick-Add Submit
  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const entry = getMaterialEntry(manualMaterial);
    const qty = Math.max(1, Math.round(Number(manualQuantity) || 0));
    const qual =
      entry.category === 'salvage'
        ? 0
        : Math.min(1000, Math.max(0, Math.round(Number(manualQuality) || 0)));
    if (qty <= 0) return;

    const nowIso = new Date().toISOString();
    const nextLots = addLotsToVault(
      lots,
      [
        {
          material: entry.name,
          quality: qual,
          quantity: qty,
          unit: entry.unit,
          location: manualLocation.trim() || undefined,
        },
      ],
      nowIso,
    );

    const hist: VaultHistoryEntry = {
      id: `vh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'manual_add',
      summary: `Added ${formatShortQuantity(qty, entry.unit)} ${entry.name}${qual > 0 ? ` (${qual}q)` : ''}${manualLocation.trim() ? ` @ ${manualLocation.trim()}` : ''}`,
      station: manualLocation.trim() || undefined,
      deltas: [{ material: entry.name, unit: entry.unit, quality: qual, delta: qty }],
      createdAt: nowIso,
    };

    await persistVault(nextLots, [hist, ...history]);
    showToast(`Added ${formatShortQuantity(qty, entry.unit)} ${entry.name} to Vault.`);
    manualQtyRef.current?.select();
  };

  const handleAdjustLot = async (lot: VaultLot, delta: number) => {
    const nextQty = lot.quantity + delta;
    const nowIso = new Date().toISOString();
    const nextLots =
      nextQty <= 0
        ? lots.filter((l) => l.id !== lot.id)
        : lots.map((l) => (l.id === lot.id ? { ...l, quantity: nextQty, updatedAt: nowIso } : l));
    await persistVault(nextLots, history);
  };

  const handleDeleteLot = async (lot: VaultLot) => {
    const nowIso = new Date().toISOString();
    const nextLots = lots.filter((l) => l.id !== lot.id);
    const hist: VaultHistoryEntry = {
      id: `vh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'adjustment',
      summary: `Removed ${formatShortQuantity(lot.quantity, lot.unit)} ${lot.material} (${lot.quality}q)`,
      deltas: [
        { material: lot.material, unit: lot.unit, quality: lot.quality, delta: -lot.quantity },
      ],
      createdAt: nowIso,
    };
    await persistVault(nextLots, [hist, ...history]);
  };

  // Summary Stats
  const stats = useMemo(() => {
    let totalOreCscu = 0;
    let highQCscu = 0;
    let totalGemUnits = 0;
    const highQMaterials = new Set<string>();
    const gemMaterials = new Set<string>();

    for (const l of lots) {
      if (l.unit === 'units') {
        totalGemUnits += l.quantity;
        gemMaterials.add(l.material);
      } else {
        totalOreCscu += l.quantity;
        if (l.quality >= 800) {
          highQCscu += l.quantity;
          highQMaterials.add(l.material);
        }
      }
    }
    return {
      totalOreCscu,
      highQCscu,
      highQMatCount: highQMaterials.size,
      totalGemUnits,
      gemMatCount: gemMaterials.size,
    };
  }, [lots]);

  // Filtered Lots (shared by Material & Station groupings)
  const filteredLots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return lots.filter((l) => {
      if (categoryFilter !== 'all' && l.category !== categoryFilter) return false;
      if (highQOnly && l.quality < 800) return false;
      if (q) {
        const matchMat = l.material.toLowerCase().includes(q);
        const matchLoc = (l.location || '').toLowerCase().includes(q);
        if (!matchMat && !matchLoc) return false;
      }
      return true;
    });
  }, [lots, categoryFilter, highQOnly, searchQuery]);

  // Grouped by Material
  const groupedLots = useMemo(() => {
    const map = new Map<string, VaultLot[]>();
    for (const l of filteredLots) {
      const list = map.get(l.material) ?? [];
      list.push(l);
      map.set(l.material, list);
    }

    return Array.from(map.entries())
      .map(([material, matLots]) => {
        const sorted = [...matLots].sort((a, b) => b.quality - a.quality);
        const totalQty = sorted.reduce((s, l) => s + l.quantity, 0);
        const bestQ = sorted.reduce((m, l) => Math.max(m, l.quality), 0);
        return {
          material,
          category: sorted[0].category,
          unit: sorted[0].unit,
          totalQty,
          bestQ,
          lots: sorted,
        };
      })
      .sort((a, b) => a.material.localeCompare(b.material));
  }, [filteredLots]);

  // Grouped by Station
  const groupedByStation = useMemo(() => {
    const map = new Map<string, { label: string; lots: VaultLot[] }>();
    for (const l of filteredLots) {
      const rawLoc = (l.location || '').trim();
      const key = rawLoc.toLowerCase();
      const bucket = map.get(key) ?? { label: rawLoc, lots: [] };
      bucket.lots.push(l);
      map.set(key, bucket);
    }

    return Array.from(map.entries())
      .map(([key, bucket]) => {
        const sorted = [...bucket.lots].sort((a, b) => {
          const matCmp = a.material.localeCompare(b.material);
          if (matCmp !== 0) return matCmp;
          return b.quality - a.quality;
        });
        const totalCscu = sorted
          .filter((l) => l.unit === 'cSCU')
          .reduce((s, l) => s + l.quantity, 0);
        const totalUnits = sorted
          .filter((l) => l.unit === 'units')
          .reduce((s, l) => s + l.quantity, 0);
        return {
          key,
          stationName: bucket.label,
          displayName: bucket.label || 'Unassigned / In Transit',
          totalCscu,
          totalUnits,
          lots: sorted,
        };
      })
      .sort((a, b) => {
        if (!a.stationName && b.stationName) return 1;
        if (a.stationName && !b.stationName) return -1;
        return a.displayName.localeCompare(b.displayName);
      });
  }, [filteredLots]);

  const knownStationOptions = useMemo(() => {
    const set = new Set<string>(KNOWN_REFINERY_STATIONS);
    for (const l of lots) {
      if (l.location?.trim()) set.add(l.location.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [lots]);

  const manualCategoryMaterials = useMemo(
    () => MATERIALS_CATALOG.filter((m) => m.category === manualCategory),
    [manualCategory],
  );

  return (
    <div className="min-h-screen flex flex-col text-slate-100">
      <VaultTopNav
        user={session.user}
        isAdmin={session.isAdmin}
        memberOrgs={session.memberOrgs}
        activeOrgId={activeOrgId}
        canManageActiveOrg={canManageActiveOrg}
        backendMode={backendMode}
        notifications={session.user?.notifications ?? []}
        lotCount={lots.length}
        syncedToCloud={syncedToCloud}
        onNavigate={onNavigate}
        onSwitchOrg={async (id) => {
          await switchOrg(id);
          await refreshAll();
        }}
        onOpenOrgModal={() => setOrgModalOpen(true)}
        onOpenOrgAdminModal={() => setOrgAdminModalOpen(true)}
        onOpenOrgsDirectoryModal={() => setOrgsDirectoryOpen(true)}
        onOpenSignInModal={() => setSignInModalOpen(true)}
        onOpenAboutModal={() => setAboutModalOpen(true)}
        onLogout={async () => {
          await logoutSession();
          await refreshAll();
        }}
        onMarkNotificationsRead={async () => {
          await markNotificationsRead();
          await refreshAll();
        }}
        onClearNotifications={async () => {
          await clearNotifications();
          await refreshAll();
        }}
      />

      <main className="mx-auto w-full max-w-[1680px] flex-1 space-y-4 px-4 py-4 sm:px-6">
        {/* Top Summary Metric Cards (matching Cargo Route Planner top strip) */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="ref-panel overflow-hidden">
            <div className="ref-hatch-olive h-1 w-full opacity-90" />
            <div className="px-3.5 py-2.5">
              <div className="font-mono-tech text-[9px] tracking-[0.14em] text-[#8B929E] uppercase">
                REFINED &amp; SALVAGE
              </div>
              <div className="font-mono-tech mt-1 text-lg font-bold text-[#DCE67A]">
                {(stats.totalOreCscu / 100).toFixed(2)} SCU
              </div>
              <div className="font-mono-tech text-[10px] text-[#6E7685]">
                {stats.totalOreCscu} cSCU across {lots.filter((l) => l.unit === 'cSCU').length} lots
              </div>
            </div>
          </div>

          <div className="ref-panel overflow-hidden">
            <div className="ref-hatch-orange h-1 w-full opacity-90" />
            <div className="px-3.5 py-2.5">
              <div className="font-mono-tech text-[9px] tracking-[0.14em] text-[#8B929E] uppercase">
                HIGH-Q RESERVE (800+Q)
              </div>
              <div className="font-mono-tech mt-1 text-lg font-bold text-[#F2A679]">
                {(stats.highQCscu / 100).toFixed(2)} SCU
              </div>
              <div className="font-mono-tech text-[10px] text-[#6E7685]">
                {stats.highQMatCount} distinct high-Q materials
              </div>
            </div>
          </div>

          <div className="ref-panel overflow-hidden">
            <div className="ref-hatch-steel h-1 w-full opacity-90" />
            <div className="px-3.5 py-2.5">
              <div className="font-mono-tech text-[9px] tracking-[0.14em] text-[#8B929E] uppercase">
                GEMS &amp; CRYSTALS
              </div>
              <div className="font-mono-tech mt-1 text-lg font-bold text-[#E6E8EC]">
                {stats.totalGemUnits} units
              </div>
              <div className="font-mono-tech text-[10px] text-[#6E7685]">
                {stats.gemMatCount} gem types logged
              </div>
            </div>
          </div>

          <div className="ref-panel overflow-hidden">
            <div className="ref-hatch-steel h-1 w-full opacity-90" />
            <div className="px-3.5 py-2.5">
              <div className="font-mono-tech text-[9px] tracking-[0.14em] text-[#8B929E] uppercase">
                LEDGER ACTIVITY
              </div>
              <div className="font-mono-tech mt-1 text-lg font-bold text-[#E6E8EC]">
                {history.length}
              </div>
              <div className="font-mono-tech text-[10px] text-[#6E7685]">
                {history.filter((h) => h.kind === 'refinery').length} refinery ·{' '}
                {history.filter((h) => h.kind === 'craft').length} crafts
              </div>
            </div>
          </div>
        </section>

        {toastMessage && (
          <div className="flex items-center gap-2 rounded-[2px] border border-[#9DA938]/70 bg-[#9DA938]/15 px-3.5 py-2 text-xs text-[#DCE67A]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{toastMessage}</span>
          </div>
        )}

        {scanError && (
          <div className="flex items-center justify-between gap-2 rounded-[2px] border border-[#963830] bg-[#963830]/20 px-3.5 py-2 text-xs text-[#FFD5D1]">
            <span>{scanError}</span>
            <button
              type="button"
              onClick={() => setScanError(null)}
              className="font-mono-tech text-[10px] uppercase underline hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Main 2-Column Workspace */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* Left Column: OCR Ingest + Fast Manual Entry */}
          <aside className="space-y-4 xl:col-span-4">
            {/* 01. Screenshot Ingest */}
            <section className="border border-[#525D70]/70 bg-[#17191E]">
              <div className="flex items-center gap-3 px-4 pt-3.5 pb-2">
                <div className="ref-hatch-orange h-3.5 flex-1" />
                <span className="font-display shrink-0 text-base font-medium tracking-[0.14em] text-[#F0F2F5] uppercase">
                  SCREENSHOT INGEST
                </span>
              </div>
              <div className="ref-strip">
                <span>// 01. VISION SCAN · AUTO ADD / DEDUCT</span>
                <span className="text-[#DCE67A]">CTRL+V ANYWHERE</span>
              </div>

              <div className="p-3.5">
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const file = e.dataTransfer.files?.[0];
                    if (file && file.type.startsWith('image/')) {
                      void handleImageBlob(file);
                    }
                  }}
                  className="flex flex-col items-center justify-center rounded-[2px] border border-dashed border-[#3B4352] bg-[#121316] px-4 py-5 text-center"
                >
                  {scanProgress && !ingestModal ? (
                    <div className="w-full space-y-2 py-2">
                      <div className="flex items-center justify-center gap-2 font-mono-tech text-xs text-[#DCE67A]">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>{scanProgress.message}</span>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="font-mono-tech flex items-center gap-1.5 text-xs font-bold tracking-wider text-[#DCE67A] uppercase">
                        <ClipboardPaste className="h-4 w-4" />
                        <span>Press Ctrl+V to Paste Screenshot</span>
                      </div>
                      <p className="mt-1.5 max-w-xs text-[11px] leading-relaxed text-[#8B929E]">
                        Use <strong>PrintScreen</strong> or <strong>Win+Shift+S</strong> on any{' '}
                        <span className="text-[#DCE67A]">Refinery Completed Order</span> (+ Add) or{' '}
                        <span className="text-[#F2A679]">Fabrication Kiosk</span> (− Deduct). Powered
                        by Gemini Flash-Lite with Flash auto-verify.
                      </p>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleImageBlob(file);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="ref-btn-steel font-mono-tech mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] tracking-wider uppercase"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>Choose Image File</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </section>

            {/* 02. Fast Manual Add (Gems, RMC, Ores) */}
            <section className="border border-[#525D70]/70 bg-[#17191E]">
              <div className="ref-strip flex-wrap gap-2">
                <span>// 02. QUICK MANUAL ADD</span>
                <div className="inline-flex border border-[#525D70] bg-[#121316]">
                  {(['gem', 'ore', 'salvage'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setManualCategory(cat);
                        const first = MATERIALS_CATALOG.find((m) => m.category === cat);
                        if (first) setManualMaterial(first.name);
                        if (cat === 'salvage') setManualQuality('0');
                        else if (manualQuality === '0') setManualQuality('750');
                      }}
                      className={`font-mono-tech px-2 py-0.5 text-[9px] font-bold tracking-wider uppercase ${
                        manualCategory === cat
                          ? 'bg-[#9DA938] text-[#121316]'
                          : 'text-[#8B929E] hover:text-white'
                      }`}
                    >
                      {cat === 'gem' ? 'GEMS' : cat === 'ore' ? 'REFINED' : 'SALVAGE'}
                    </button>
                  ))}
                </div>
              </div>

              <form onSubmit={(e) => void handleManualAdd(e)} className="space-y-3 p-3.5">
                <div>
                  <label className="font-mono-tech mb-1 block text-[9px] tracking-wider text-[#8B929E] uppercase">
                    MATERIAL
                  </label>
                  <select
                    value={manualMaterial}
                    onChange={(e) => setManualMaterial(e.target.value)}
                    className="ref-input w-full px-2.5 py-1.5 text-xs"
                  >
                    {manualCategoryMaterials.map((m) => (
                      <option key={m.name} value={m.name} className="bg-[#17191E]">
                        {m.name} ({m.unit})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-mono-tech mb-1 block text-[9px] tracking-wider text-[#8B929E] uppercase">
                      QUALITY (0–1000)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      disabled={manualCategory === 'salvage'}
                      value={manualQuality}
                      onChange={(e) => setManualQuality(e.target.value)}
                      className="ref-input w-full px-2.5 py-1.5 font-mono-tech text-xs disabled:opacity-50"
                    />
                  </div>
                  <div>
                    <label className="font-mono-tech mb-1 block text-[9px] tracking-wider text-[#8B929E] uppercase">
                      QTY ({manualCategory === 'gem' ? 'UNITS' : 'CSCU'})
                    </label>
                    <input
                      ref={manualQtyRef}
                      type="number"
                      min={1}
                      max={999999}
                      value={manualQuantity}
                      onChange={(e) => setManualQuantity(e.target.value)}
                      className="ref-input w-full px-2.5 py-1.5 font-mono-tech text-xs"
                    />
                  </div>
                </div>

                {(() => {
                  const selEntry = getMaterialEntry(manualMaterial);
                  if (!selEntry.validQualities || selEntry.validQualities.length === 0) return null;
                  return (
                    <div className="flex flex-wrap gap-1">
                      {selEntry.validQualities.map((qVal, idx) => {
                        const active = Number(manualQuality) === qVal;
                        return (
                          <button
                            key={qVal}
                            type="button"
                            onClick={() => setManualQuality(String(qVal))}
                            title={`${QUALITY_TIER_LABELS[idx] ?? ''} Tier (${qVal}q)`}
                            className={`font-mono-tech rounded-[2px] border px-1.5 py-0.5 text-[9px] font-bold transition ${
                              active
                                ? 'border-[#9DA938] bg-[#9DA938] text-[#121316]'
                                : 'border-[#3B4352] bg-[#121316] text-[#B8C0CC] hover:border-[#9DA938] hover:text-white'
                            }`}
                          >
                            {qVal}
                          </button>
                        );
                      })}
                    </div>
                  );
                })()}

                <div>
                  <label className="font-mono-tech mb-1 block text-[9px] tracking-wider text-[#8B929E] uppercase">
                    STATION / HANGAR (OPTIONAL)
                  </label>
                  <input
                    list="vault-manual-stations"
                    type="text"
                    value={manualLocation}
                    onChange={(e) => setManualLocation(e.target.value)}
                    placeholder="e.g. Levski, Pyro Gateway, Orison..."
                    className="ref-input w-full px-2.5 py-1.5 text-xs placeholder:text-[#5F6673]"
                  />
                  <datalist id="vault-manual-stations">
                    {knownStationOptions.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>

                <button
                  type="submit"
                  className="ref-btn-olive font-mono-tech flex w-full items-center justify-center gap-1.5 px-3 py-2 text-[10px] tracking-wider uppercase"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add to Material Vault</span>
                </button>
              </form>
            </section>
          </aside>

          {/* Right Column: Unified Material Vault Stockpile & History */}
          <section className="xl:col-span-8">
            <div className="border border-[#525D70]/70 bg-[#17191E]">
              <div className="flex items-center gap-3.5 px-4 pt-3.5 pb-2">
                <div className="ref-hatch-olive h-3.5 flex-1" />
                <span className="font-display shrink-0 text-xl font-medium tracking-[0.14em] text-[#F0F2F5] uppercase">
                  MATERIAL VAULT
                </span>
              </div>

              {/* Unified Grey Controls Strip */}
              <div className="ref-strip flex-wrap gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex border border-[#525D70] bg-[#121316]">
                    <button
                      type="button"
                      onClick={() => setViewTab('stockpile')}
                      className={`font-mono-tech inline-flex items-center gap-1 px-2.5 py-0.5 text-[9px] font-bold tracking-wider uppercase ${
                        viewTab === 'stockpile'
                          ? 'bg-[#9DA938] text-[#121316]'
                          : 'text-[#8B929E] hover:text-white'
                      }`}
                    >
                      <Layers className="h-3 w-3" />
                      <span>STOCKPILE [{lots.length}]</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewTab('history')}
                      className={`font-mono-tech inline-flex items-center gap-1 border-l border-[#525D70] px-2.5 py-0.5 text-[9px] font-bold tracking-wider uppercase ${
                        viewTab === 'history'
                          ? 'bg-[#9DA938] text-[#121316]'
                          : 'text-[#8B929E] hover:text-white'
                      }`}
                    >
                      <History className="h-3 w-3" />
                      <span>HISTORY [{history.length}]</span>
                    </button>
                  </div>

                  {viewTab === 'stockpile' && (
                    <>
                      <div className="relative">
                        <Search className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-[#6E7685]" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Filter material or station..."
                          className="ref-input w-44 py-0.5 pr-2 pl-6 text-[10px] placeholder:text-[#5F6673]"
                        />
                      </div>

                      <div className="inline-flex border border-[#525D70] bg-[#121316]">
                        <button
                          type="button"
                          onClick={() => setGroupBy('material')}
                          className={`font-mono-tech px-2 py-0.5 text-[9px] font-bold tracking-wider uppercase ${
                            groupBy === 'material'
                              ? 'bg-[#475163] text-white'
                              : 'text-[#8B929E] hover:text-white'
                          }`}
                        >
                          BY MATERIAL
                        </button>
                        <button
                          type="button"
                          onClick={() => setGroupBy('station')}
                          className={`font-mono-tech inline-flex items-center gap-1 border-l border-[#525D70] px-2 py-0.5 text-[9px] font-bold tracking-wider uppercase ${
                            groupBy === 'station'
                              ? 'bg-[#475163] text-white'
                              : 'text-[#8B929E] hover:text-white'
                          }`}
                        >
                          <MapPin className="h-2.5 w-2.5" />
                          <span>BY STATION</span>
                        </button>
                      </div>

                      <div className="inline-flex border border-[#525D70] bg-[#121316]">
                        {(['all', 'ore', 'gem', 'salvage'] as const).map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setCategoryFilter(cat)}
                            className={`font-mono-tech px-2 py-0.5 text-[9px] font-bold tracking-wider uppercase ${
                              categoryFilter === cat
                                ? 'bg-[#475163] text-white'
                                : 'text-[#8B929E] hover:text-white'
                            }`}
                          >
                            {cat === 'all'
                              ? 'ALL'
                              : cat === 'ore'
                                ? 'REFINED'
                                : cat === 'gem'
                                  ? 'GEMS'
                                  : 'SALVAGE'}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {viewTab === 'stockpile' && (
                    <button
                      type="button"
                      onClick={() => setHighQOnly((v) => !v)}
                      className={`font-mono-tech rounded-[2px] border px-2 py-0.5 text-[9px] font-bold tracking-wider uppercase transition ${
                        highQOnly
                          ? 'border-[#9DA938] bg-[#9DA938] text-[#121316]'
                          : 'border-[#525D70] bg-[#121316] text-[#B8C0CC] hover:text-white'
                      }`}
                    >
                      {highQOnly ? '800+Q ONLY: ON' : '800+Q ONLY'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setLogCraftOpen(true)}
                    disabled={catalog.length === 0}
                    className="ref-btn-orange font-mono-tech inline-flex items-center gap-1 px-2.5 py-0.5 text-[9px] font-bold tracking-wider uppercase disabled:opacity-40"
                  >
                    <Hammer className="h-3 w-3" />
                    <span>LOG CRAFT</span>
                  </button>
                </div>
              </div>

              {/* Body */}
              <div className="p-3.5">
                {viewTab === 'stockpile' ? (
                  filteredLots.length === 0 ? (
                    <div className="border border-[#262C36] bg-[#121316] px-6 py-12 text-center">
                      <p className="font-display text-sm font-semibold tracking-[0.14em] text-[#E6E8EC] uppercase">
                        {lots.length === 0
                          ? 'MATERIAL VAULT EMPTY'
                          : 'NO MATERIALS MATCH CURRENT FILTER'}
                      </p>
                      <p className="mx-auto mt-2 max-w-md text-xs text-[#8B929E]">
                        {lots.length === 0
                          ? 'Press PrintScreen or Win+Shift+S on a Completed Refinery Order and hit Ctrl+V anywhere on this page to start building your personal mineral ledger.'
                          : 'Clear the search or 800+Q filter to see all stored lots.'}
                      </p>
                    </div>
                  ) : groupBy === 'material' ? (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {groupedLots.map((group) => (
                        <div
                          key={group.material}
                          className="border border-[#2B323E] bg-[#13151A]"
                        >
                          <div className="flex items-center justify-between border-b border-[#232832] bg-[#1B1F27] px-3 py-2">
                            <div className="flex items-center gap-2">
                              <span className="font-display text-sm font-semibold tracking-wider text-[#F0F2F5] uppercase">
                                {group.material}
                              </span>
                              <span className="font-mono-tech rounded-[2px] border border-[#3B4352] bg-[#121316] px-1.5 py-px text-[9px] text-[#8B929E] uppercase">
                                {formatCategoryLabel(group.category)}
                              </span>
                            </div>
                            <span className="font-mono-tech text-xs font-bold text-[#DCE67A]">
                              {formatVaultQuantity(group.totalQty, group.unit)}
                            </span>
                          </div>

                          <div className="divide-y divide-[#1E232C] px-3 py-1">
                            {group.lots.map((lot) => {
                              const isMoving = movingLotId === lot.id;
                              return (
                                <div key={lot.id} className="py-1.5 text-xs">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span
                                        className={`font-mono-tech rounded-[2px] border px-1.5 py-0.5 text-[10px] font-bold ${qualityBadgeClass(lot.quality)}`}
                                      >
                                        {lot.quality === 0 ? 'STD' : `${lot.quality}q`}
                                      </span>
                                      <span className="font-mono-tech text-xs text-[#E6E8EC]">
                                        {formatVaultQuantity(lot.quantity, lot.unit)}
                                      </span>
                                      {lot.location && (
                                        <span className="font-mono-tech rounded-[2px] border border-[#2E3542] bg-[#181B22] px-1.5 py-0.5 text-[9px] text-[#8B929E]">
                                          {lot.location}
                                        </span>
                                      )}
                                    </div>

                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (isMoving) {
                                            setMovingLotId(null);
                                          } else {
                                            setMovingLotId(lot.id);
                                            setMovingStationKey(null);
                                            setMoveTargetStation(lot.location || '');
                                          }
                                        }}
                                        title="Move lot to another station"
                                        className={`rounded-[2px] border p-1 transition ${
                                          isMoving
                                            ? 'border-[#9DA938] bg-[#9DA938]/20 text-[#DCE67A]'
                                            : 'border-[#2E3542] bg-[#17191E] text-[#8B929E] hover:border-[#9DA938] hover:text-white'
                                        }`}
                                      >
                                        <ArrowRightLeft className="h-3 w-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handleAdjustLot(lot, lot.unit === 'units' ? -1 : -10)
                                        }
                                        title={lot.unit === 'units' ? 'Subtract 1' : 'Subtract 10 cSCU'}
                                        className="rounded-[2px] border border-[#2E3542] bg-[#17191E] p-1 text-[#8B929E] transition hover:border-[#C86428] hover:text-white"
                                      >
                                        <Minus className="h-3 w-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handleAdjustLot(lot, lot.unit === 'units' ? 1 : 10)
                                        }
                                        title={lot.unit === 'units' ? 'Add 1' : 'Add 10 cSCU'}
                                        className="rounded-[2px] border border-[#2E3542] bg-[#17191E] p-1 text-[#8B929E] transition hover:border-[#9DA938] hover:text-white"
                                      >
                                        <Plus className="h-3 w-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void handleDeleteLot(lot)}
                                        title="Remove lot"
                                        className="p-1 text-[#6E7685] transition hover:text-[#FF8A80]"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </div>

                                  {isMoving && (
                                    <form
                                      onSubmit={(e) => {
                                        e.preventDefault();
                                        void handleMoveSingleLot(lot, moveTargetStation);
                                      }}
                                      className="mt-2 flex items-center gap-1.5 border border-[#3B4352] bg-[#181B22] p-1.5"
                                    >
                                      <input
                                        list="vault-manual-stations"
                                        type="text"
                                        value={moveTargetStation}
                                        onChange={(e) => setMoveTargetStation(e.target.value)}
                                        placeholder="Destination station (blank = Unassigned)"
                                        autoFocus
                                        className="ref-input flex-1 px-2 py-1 text-[10px] placeholder:text-[#5F6673]"
                                      />
                                      <button
                                        type="submit"
                                        className="ref-btn-olive font-mono-tech px-2 py-1 text-[9px] font-bold uppercase"
                                      >
                                        MOVE
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setMovingLotId(null)}
                                        className="font-mono-tech px-1.5 py-1 text-[9px] text-[#8B929E] uppercase hover:text-white"
                                      >
                                        CANCEL
                                      </button>
                                    </form>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    /* By-Station View */
                    <div className="space-y-3">
                      {groupedByStation.map((station) => {
                        const isMovingStation = movingStationKey === station.key;
                        const isConfirmingClear = confirmClearStationKey === station.key;
                        return (
                          <div
                            key={station.key || '__unassigned__'}
                            className="border border-[#2B323E] bg-[#13151A]"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#232832] bg-[#1B1F27] px-3 py-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <MapPin className="h-3.5 w-3.5 text-[#DCE67A]" />
                                <span className="font-display text-sm font-semibold tracking-wider text-[#F0F2F5] uppercase">
                                  {station.displayName}
                                </span>
                                <span className="font-mono-tech rounded-[2px] border border-[#3B4352] bg-[#121316] px-1.5 py-px text-[9px] text-[#8B929E] uppercase">
                                  {station.lots.length} LOT{station.lots.length === 1 ? '' : 'S'}
                                </span>
                                {station.totalCscu > 0 && (
                                  <span className="font-mono-tech text-[11px] font-bold text-[#DCE67A]">
                                    {(station.totalCscu / 100).toFixed(2)} SCU
                                  </span>
                                )}
                                {station.totalUnits > 0 && (
                                  <span className="font-mono-tech text-[11px] text-[#B8C0CC]">
                                    {station.totalUnits} gems
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isMovingStation) {
                                      setMovingStationKey(null);
                                    } else {
                                      setMovingStationKey(station.key);
                                      setMovingLotId(null);
                                      setConfirmClearStationKey(null);
                                      setMoveTargetStation('');
                                    }
                                  }}
                                  className={`font-mono-tech inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[9px] font-bold tracking-wider uppercase transition ${
                                    isMovingStation
                                      ? 'border-[#9DA938] bg-[#9DA938] text-[#121316]'
                                      : 'border-[#3B4352] bg-[#121316] text-[#B8C0CC] hover:border-[#9DA938] hover:text-white'
                                  }`}
                                >
                                  <ArrowRightLeft className="h-2.5 w-2.5" />
                                  <span>MOVE ALL</span>
                                </button>

                                {isConfirmingClear ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => void handleClearStation(station.stationName)}
                                      className="font-mono-tech rounded-[2px] border border-[#963830] bg-[#963830] px-2 py-0.5 text-[9px] font-bold text-white uppercase"
                                    >
                                      CONFIRM CLEAR
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmClearStationKey(null)}
                                      className="font-mono-tech rounded-[2px] border border-[#3B4352] bg-[#121316] px-1.5 py-0.5 text-[9px] text-[#8B929E] uppercase hover:text-white"
                                    >
                                      CANCEL
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setConfirmClearStationKey(station.key);
                                      setMovingStationKey(null);
                                    }}
                                    className="font-mono-tech inline-flex items-center gap-1 rounded-[2px] border border-[#3B4352] bg-[#121316] px-2 py-0.5 text-[9px] font-bold tracking-wider text-[#8B929E] uppercase transition hover:border-[#963830] hover:text-[#FF8A80]"
                                  >
                                    <Trash2 className="h-2.5 w-2.5" />
                                    <span>CLEAR</span>
                                  </button>
                                )}
                              </div>
                            </div>

                            {isMovingStation && (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  void handleMoveAllAtStation(station.stationName, moveTargetStation);
                                }}
                                className="flex flex-wrap items-center gap-2 border-b border-[#232832] bg-[#171A21] px-3 py-2"
                              >
                                <span className="font-mono-tech text-[10px] tracking-wider text-[#DCE67A] uppercase">
                                  TRANSFER ALL {station.lots.length} LOT(S) TO:
                                </span>
                                <input
                                  list="vault-manual-stations"
                                  type="text"
                                  value={moveTargetStation}
                                  onChange={(e) => setMoveTargetStation(e.target.value)}
                                  placeholder="Target station (e.g. Orison, Seraphim, Levski...)"
                                  autoFocus
                                  className="ref-input min-w-[200px] flex-1 px-2.5 py-1 text-xs placeholder:text-[#5F6673]"
                                />
                                <button
                                  type="submit"
                                  className="ref-btn-olive font-mono-tech px-3 py-1 text-[10px] font-bold uppercase"
                                >
                                  TRANSFER
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setMovingStationKey(null)}
                                  className="font-mono-tech px-2 py-1 text-[10px] text-[#8B929E] uppercase hover:text-white"
                                >
                                  CANCEL
                                </button>
                              </form>
                            )}

                            <div className="divide-y divide-[#1E232C] px-3 py-1">
                              {station.lots.map((lot) => {
                                const isMoving = movingLotId === lot.id;
                                return (
                                  <div key={lot.id} className="py-1.5 text-xs">
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-display text-xs font-semibold tracking-wider text-[#F0F2F5] uppercase">
                                          {lot.material}
                                        </span>
                                        <span className="font-mono-tech rounded-[2px] border border-[#3B4352] bg-[#121316] px-1.5 py-px text-[9px] text-[#8B929E] uppercase">
                                          {formatCategoryLabel(lot.category)}
                                        </span>
                                        <span
                                          className={`font-mono-tech rounded-[2px] border px-1.5 py-0.5 text-[10px] font-bold ${qualityBadgeClass(lot.quality)}`}
                                        >
                                          {lot.quality === 0 ? 'STD' : `${lot.quality}q`}
                                        </span>
                                        <span className="font-mono-tech text-xs text-[#DCE67A]">
                                          {formatVaultQuantity(lot.quantity, lot.unit)}
                                        </span>
                                      </div>

                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (isMoving) {
                                              setMovingLotId(null);
                                            } else {
                                              setMovingLotId(lot.id);
                                              setMovingStationKey(null);
                                              setMoveTargetStation(lot.location || '');
                                            }
                                          }}
                                          title="Move lot to another station"
                                          className={`rounded-[2px] border p-1 transition ${
                                            isMoving
                                              ? 'border-[#9DA938] bg-[#9DA938]/20 text-[#DCE67A]'
                                              : 'border-[#2E3542] bg-[#17191E] text-[#8B929E] hover:border-[#9DA938] hover:text-white'
                                          }`}
                                        >
                                          <ArrowRightLeft className="h-3 w-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleAdjustLot(lot, lot.unit === 'units' ? -1 : -10)
                                          }
                                          title={lot.unit === 'units' ? 'Subtract 1' : 'Subtract 10 cSCU'}
                                          className="rounded-[2px] border border-[#2E3542] bg-[#17191E] p-1 text-[#8B929E] transition hover:border-[#C86428] hover:text-white"
                                        >
                                          <Minus className="h-3 w-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleAdjustLot(lot, lot.unit === 'units' ? 1 : 10)
                                          }
                                          title={lot.unit === 'units' ? 'Add 1' : 'Add 10 cSCU'}
                                          className="rounded-[2px] border border-[#2E3542] bg-[#17191E] p-1 text-[#8B929E] transition hover:border-[#9DA938] hover:text-white"
                                        >
                                          <Plus className="h-3 w-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => void handleDeleteLot(lot)}
                                          title="Remove lot"
                                          className="p-1 text-[#6E7685] transition hover:text-[#FF8A80]"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      </div>
                                    </div>

                                    {isMoving && (
                                      <form
                                        onSubmit={(e) => {
                                          e.preventDefault();
                                          void handleMoveSingleLot(lot, moveTargetStation);
                                        }}
                                        className="mt-2 flex items-center gap-1.5 border border-[#3B4352] bg-[#181B22] p-1.5"
                                      >
                                        <input
                                          list="vault-manual-stations"
                                          type="text"
                                          value={moveTargetStation}
                                          onChange={(e) => setMoveTargetStation(e.target.value)}
                                          placeholder="Destination station (blank = Unassigned)"
                                          autoFocus
                                          className="ref-input flex-1 px-2 py-1 text-[10px] placeholder:text-[#5F6673]"
                                        />
                                        <button
                                          type="submit"
                                          className="ref-btn-olive font-mono-tech px-2 py-1 text-[9px] font-bold uppercase"
                                        >
                                          MOVE
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setMovingLotId(null)}
                                          className="font-mono-tech px-1.5 py-1 text-[9px] text-[#8B929E] uppercase hover:text-white"
                                        >
                                          CANCEL
                                        </button>
                                      </form>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )
                ) : history.length === 0 ? (
                  <div className="border border-[#262C36] bg-[#121316] px-6 py-10 text-center font-mono-tech text-xs text-[#6E7685] uppercase">
                    No vault transactions logged yet.
                  </div>
                ) : (
                  <div className="divide-y divide-[#232832] border border-[#2B323E] bg-[#13151A]">
                    {history.map((h) => (
                      <div key={h.id} className="px-3.5 py-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-mono-tech rounded-[2px] border px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                                h.kind === 'craft' || h.kind === 'manual_deduct'
                                  ? 'border-[#C86428]/60 bg-[#C86428]/15 text-[#F2A679]'
                                  : h.kind === 'refinery'
                                    ? 'border-[#9DA938]/60 bg-[#9DA938]/15 text-[#DCE67A]'
                                    : 'border-[#3B4352] bg-[#1C2028] text-[#B8C0CC]'
                              }`}
                            >
                              {h.kind.replace('_', ' ')}
                            </span>
                            <span className="text-xs font-medium text-[#E6E8EC]">{h.summary}</span>
                          </div>
                          <span className="font-mono-tech text-[10px] text-[#6E7685]">
                            {formatRelativeTime(h.createdAt)}
                          </span>
                        </div>
                        {h.deltas.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {h.deltas.map((d, i) => (
                              <span
                                key={`${h.id}-d-${i}`}
                                className={`font-mono-tech rounded-[2px] border px-1.5 py-0.5 text-[10px] ${
                                  d.delta > 0
                                    ? 'border-[#9DA938]/40 bg-[#9DA938]/10 text-[#DCE67A]'
                                    : 'border-[#C86428]/40 bg-[#C86428]/10 text-[#F2A679]'
                                }`}
                              >
                                {d.delta > 0 ? '+' : '−'}
                                {formatShortQuantity(Math.abs(d.delta), d.unit)} {d.material}
                                {d.quality > 0 ? ` (${d.quality}q)` : ''}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* Ingest Confirmation Modal */}
      {ingestModal?.mode === 'refinery' && (
        <VaultIngestModal
          mode="refinery"
          station={ingestModal.station}
          cards={ingestModal.cards}
          skippedProcessingCount={ingestModal.skippedProcessingCount}
          skippedSetupCount={ingestModal.skippedSetupCount}
          hasMoreCardsRight={ingestModal.hasMoreCardsRight}
          confirmDeliveryDetected={ingestModal.confirmDeliveryDetected}
          scanningAdditional={Boolean(scanProgress)}
          stitchBanner={ingestModal.stitchBanner}
          modelBadge={ingestModal.modelBadge}
          onStationChange={(st) =>
            setIngestModal((prev) => (prev?.mode === 'refinery' ? { ...prev, station: st } : prev))
          }
          onUpdateCards={(nextCards) =>
            setIngestModal((prev) =>
              prev?.mode === 'refinery' ? { ...prev, cards: nextCards } : prev,
            )
          }
          onConfirm={(selected, st) => void handleConfirmRefinery(selected, st)}
          onClose={() => setIngestModal(null)}
        />
      )}

      {ingestModal?.mode === 'fabricator' && (
        <VaultIngestModal
          mode="fabricator"
          craft={ingestModal.craft}
          currentLots={lots}
          matchingOrders={matchingOrdersForCraft}
          currentUsername={session.user?.username}
          modelBadge={ingestModal.modelBadge}
          onConfirm={(payload) => void handleConfirmFabricator(payload)}
          onClose={() => setIngestModal(null)}
        />
      )}

      {logCraftOpen && (
        <LogCraftModal
          catalog={catalog}
          currentLots={lots}
          orgOrders={orgOrders}
          currentUsername={session.user?.username}
          onConfirm={(payload) => void handleConfirmManualCraft(payload)}
          onClose={() => setLogCraftOpen(false)}
        />
      )}

      {/* Shared Suite Modals */}
      {(signInModalOpen || orgModalOpen) && (
        <AuthOrgGate
          isModal
          backendMode={backendMode}
          signedInUsername={session.user?.username ?? null}
          allOrgs={session.allOrgs}
          memberOrgIds={session.user?.orgIds ?? []}
          onClose={() => {
            setSignInModalOpen(false);
            setOrgModalOpen(false);
          }}
          onLocalSignIn={async (username, isAdmin) => {
            await registerUser(username);
            if (typeof isAdmin === 'boolean') setLocalIsAdmin(isAdmin);
            await refreshAll();
          }}
          onCreateOrg={async (name, password) => {
            await createOrg(name, password);
            await refreshAll();
            setOrgModalOpen(false);
          }}
          onJoinOrg={async (orgId, password) => {
            await joinOrg(orgId, password);
            await refreshAll();
            setOrgModalOpen(false);
          }}
        />
      )}

      {orgAdminModalOpen && activeOrg && session.user && canManageActiveOrg && (
        <OrgAdminModal
          orgId={activeOrg.id}
          orgName={activeOrg.name}
          currentDiscordId={session.user.discordId}
          onClose={() => setOrgAdminModalOpen(false)}
          onOrgUpdated={() => {
            void refreshAll();
          }}
        />
      )}

      {orgsDirectoryOpen && (
        <OrgsDirectoryModal
          orgs={session.allOrgs}
          memberOrgIds={session.user?.orgIds ?? []}
          isSignedIn={Boolean(session.user)}
          onClose={() => setOrgsDirectoryOpen(false)}
          onSelectJoinOrg={() => setOrgModalOpen(true)}
        />
      )}

      {aboutModalOpen && <AboutModal onClose={() => setAboutModalOpen(false)} />}
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clipboard,
  Layers,
  Loader2,
  Navigation,
  Play,
  Route,
  Ship,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Warehouse,
  Wand2,
} from 'lucide-react';
import { AboutModal } from '../components/AboutModal';
import { AuthOrgGate } from '../components/AuthOrgGate';
import { OrgAdminModal } from '../components/OrgAdminModal';
import { OrgsDirectoryModal } from '../components/OrgsDirectoryModal';
import {
  clearNotifications,
  createOrg,
  getAuthSession,
  getStoreMode,
  joinOrg,
  logoutSession,
  markNotificationsRead,
  registerUser,
  switchOrg,
} from '../data/wixStore';
import { getHangarBootstrap } from '../hangar/data/hangarStore';
import type { AuthSession } from '../types/ops';
import { CARGO_LOCATIONS, type CargoLocation } from './data/cargoLocations';
import { buildHangarCargoShips, CARGO_SHIP_CATALOG } from './data/cargoShips';
import { buildSampleContracts } from './data/sampleContracts';
import { CargoTourOverlay } from './components/CargoTourOverlay';
import { ContractStopsView } from './components/ContractStopsView';
import { LocationPicker } from './components/LocationPicker';
import { SystemRouteMap } from './components/SystemRouteMap';
import { CargoTopNav } from './components/TopNav';
import type { CargoContract, CargoLeg, CargoShipSpec } from './types/cargo';
import {
  mergeIncomingContract,
  scanContractScreenshot,
  terminateOcrWorker,
  type OcrProgressUpdate,
} from './utils/contractOcr';
import {
  buildDiscordRouteBrief,
  CONTRACT_COLORS,
  optimizeContractSelection,
  planCargoRoute,
  STOP_COLORS,
  summarizeContractRoute,
} from './utils/routePlanner';

interface CargoAppProps {
  onNavigate: (path: string) => void;
}

type ShipSourceTab = 'hangar' | 'catalog' | 'custom';

const SYSTEM_BADGE: Record<string, string> = {
  stanton: 'border-[#5B84B1]/50 bg-[#5B84B1]/15 text-[#A8CBEF]',
  pyro: 'border-[#C86428]/50 bg-[#C86428]/15 text-[#F2A679]',
  nyx: 'border-[#9DA938]/50 bg-[#9DA938]/15 text-[#DCE67A]',
};

/** Smoothly animates a numeric counter (e.g. aUEC earned) when its target value changes */
function useAnimatedNumber(target: number, durationMs = 420): number {
  const [display, setDisplay] = useState(target);
  const displayRef = useRef(target);

  useEffect(() => {
    const start = displayRef.current;
    const delta = target - start;
    if (delta === 0) return;

    let rafId = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const elapsed = now - t0;
      const p = Math.min(1, elapsed / durationMs);
      // Ease-out cubic
      const eased = 1 - Math.pow(1 - p, 3);
      const next = Math.round(start + delta * eased);
      displayRef.current = next;
      setDisplay(next);
      if (p < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        displayRef.current = target;
        setDisplay(target);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, durationMs]);

  return display;
}

/** Isolated leaf component so 60fps aUEC counter ticks do not re-render CargoApp */
function AnimatedAuec({ value }: { value: number }) {
  const animated = useAnimatedNumber(value);
  return <>¤ {animated.toLocaleString()}</>;
}

export function CargoApp({ onNavigate }: CargoAppProps) {
  // Unified OrgForge Suite auth & org session
  const [session, setSession] = useState<AuthSession>({
    user: null,
    isAdmin: false,
    allOrgs: [],
    memberOrgs: [],
  });
  const [orgModalOpen, setOrgModalOpen] = useState(false);
  const [orgAdminModalOpen, setOrgAdminModalOpen] = useState(false);
  const [orgsDirectoryOpen, setOrgsDirectoryOpen] = useState(false);
  const [aboutModalOpen, setAboutModalOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [tourStep, setTourStep] = useState(0);
  const [usingSampleTourData, setUsingSampleTourData] = useState(false);
  const tourSnapshotRef = useRef<{
    shipSource: ShipSourceTab;
    selectedCatalogId: string;
    startLocId: string | null;
    disabledContracts: Record<string, boolean>;
    expandedContracts: Record<string, boolean>;
    optimizeSummary: string | null;
    routeLocked: boolean;
    completedStops: Record<number, boolean>;
  } | null>(null);
  const [tourSeen, setTourSeen] = useState<boolean>(() => {
    try {
      return localStorage.getItem('orgforge.cargo.tourSeen.v1') === '1';
    } catch {
      return false;
    }
  });

  const markTourSeen = () => {
    setTourSeen(true);
    try {
      localStorage.setItem('orgforge.cargo.tourSeen.v1', '1');
    } catch {
      // ignore storage quota errors
    }
  };

  const backendMode = getStoreMode();
  const activeOrg =
    session.memberOrgs.find((o) => o.id === session.user?.activeOrgId) ??
    session.memberOrgs[0] ??
    null;
  const activeOrgId = activeOrg?.id ?? '';
  const canManageActiveOrg = Boolean(
    session.user &&
      !session.user.banned &&
      activeOrg &&
      (session.isAdmin ||
        activeOrg.ownerDiscordId === session.user.discordId ||
        (activeOrg.adminDiscordIds ?? []).includes(session.user.discordId)),
  );

  // Hangar integration
  const [hangarShips, setHangarShips] = useState<CargoShipSpec[]>([]);
  const [hangarLoaded, setHangarLoaded] = useState(false);
  const initialHangarAutoSelectedRef = useRef(false);

  // Active ship selection
  const [shipSource, setShipSource] = useState<ShipSourceTab>('catalog');
  const [selectedHangarId, setSelectedHangarId] = useState<string>('');
  const [selectedCatalogId, setSelectedCatalogId] = useState<string>('c2-hercules');
  const [customShipName, setCustomShipName] = useState('Custom Hauler');
  const [customScu, setCustomScu] = useState(256);
  const [customMaxBox, setCustomMaxBox] = useState(32);

  // Starting location override (optional)
  const [startLocId, setStartLocId] = useState<string | null>(null);

  // Contracts pool + selection + run lock state
  const [contracts, setContracts] = useState<CargoContract[]>([]);
  const [disabledContracts, setDisabledContracts] = useState<Record<string, boolean>>({});
  const [expandedContracts, setExpandedContracts] = useState<Record<string, boolean>>({});
  const [hoveredContractId, setHoveredContractId] = useState<string | null>(null);
  const [mapHoveredContractIds, setMapHoveredContractIds] = useState<string[]>([]);
  const [optimizeSummary, setOptimizeSummary] = useState<string | null>(null);
  const [routeLocked, setRouteLocked] = useState(false);
  const [completedStops, setCompletedStops] = useState<Record<number, boolean>>({});

  // OCR state
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<OcrProgressUpdate | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [lastOcrMeta, setLastOcrMeta] = useState<{
    elapsedMs: number;
    confidence: number;
    legsFound: number;
    rawText: string;
    mergeNote?: string;
  } | null>(null);
  const [showRawOcr, setShowRawOcr] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Right-column view
  const [copiedBrief, setCopiedBrief] = useState(false);

  const refreshSession = useCallback(async () => {
    try {
      const s = await getAuthSession();
      setSession(s);
    } catch {
      // stay gracefully in preview
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  // Terminate idle/active Tesseract OCR worker when leaving CargoApp
  useEffect(() => {
    return () => {
      void terminateOcrWorker();
    };
  }, []);

  // Load My Hangar cargo ships whenever session/org updates
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const boot = await getHangarBootstrap(activeOrgId, session.user);
        if (!active) return;
        const myEntries = boot.myHangar?.ships ?? [];
        const cargoCapable = buildHangarCargoShips(myEntries, boot.shipTemplates);
        setHangarShips(cargoCapable);
        if (cargoCapable.length > 0) {
          setSelectedHangarId((prev) => prev || cargoCapable[0].id);
          if (!initialHangarAutoSelectedRef.current) {
            initialHangarAutoSelectedRef.current = true;
            setShipSource('hangar');
          }
        }
      } catch {
        // Fallback silently to catalog
      } finally {
        if (active) setHangarLoaded(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [activeOrgId, session.user]);

  // Resolve active ship spec
  const activeShip: CargoShipSpec = useMemo(() => {
    if (shipSource === 'hangar') {
      const found = hangarShips.find((s) => s.id === selectedHangarId) ?? hangarShips[0];
      if (found) return found;
    }
    if (shipSource === 'custom') {
      return {
        id: 'custom-ship',
        name: customShipName.trim() || 'Custom Hauler',
        manufacturer: 'Custom',
        scu: Math.max(1, Number(customScu) || 1),
        maxBoxScu: Math.max(1, Number(customMaxBox) || 1),
      };
    }
    return (
      CARGO_SHIP_CATALOG.find((s) => s.id === selectedCatalogId) ??
      CARGO_SHIP_CATALOG[2]
    );
  }, [
    shipSource,
    hangarShips,
    selectedHangarId,
    selectedCatalogId,
    customShipName,
    customScu,
    customMaxBox,
  ]);

  const enabledContracts = useMemo(
    () => contracts.filter((c) => !disabledContracts[c.id]),
    [contracts, disabledContracts],
  );

  const hoveredContract = useMemo(
    () => contracts.find((c) => c.id === hoveredContractId) ?? null,
    [contracts, hoveredContractId],
  );

  const contractColors = useMemo(() => {
    const map: Record<string, string> = {};
    contracts.forEach((c, idx) => {
      map[c.id] = CONTRACT_COLORS[idx % CONTRACT_COLORS.length];
    });
    return map;
  }, [contracts]);

  const contractRouteSummaries = useMemo(() => {
    const map: Record<string, { origins: string[]; dests: string[] }> = {};
    for (const c of contracts) {
      map[c.id] = summarizeContractRoute(c);
    }
    return map;
  }, [contracts]);

  const route = useMemo(
    () => planCargoRoute(enabledContracts, activeShip, startLocId),
    [enabledContracts, activeShip, startLocId],
  );

  const overlapLegIdSet = useMemo(() => new Set(route.overlapLegIds), [route.overlapLegIds]);

  // Track per-contract drop-off completion & live earned aUEC as stops are ticked off
  const { contractProgress, earnedAuec, completedContractCount } = useMemo(() => {
    const dropStopsByContract = new Map<string, Set<number>>();
    for (const stop of route.stops) {
      if (stop.isJumpGate) continue;
      for (const act of stop.actions) {
        if (act.kind === 'dropoff') {
          let set = dropStopsByContract.get(act.contractId);
          if (!set) {
            set = new Set<number>();
            dropStopsByContract.set(act.contractId, set);
          }
          set.add(stop.stopIndex);
        }
      }
    }

    const progress: Record<string, { doneDrops: number; totalDrops: number; completed: boolean }> =
      {};
    let earned = 0;
    let doneCount = 0;

    for (const c of enabledContracts) {
      const stopSet = dropStopsByContract.get(c.id);
      const totalDrops = stopSet ? stopSet.size : 0;
      let doneDrops = 0;
      if (routeLocked && stopSet) {
        for (const idx of stopSet) {
          if (completedStops[idx]) doneDrops++;
        }
      }
      const completed = routeLocked && totalDrops > 0 && doneDrops === totalDrops;
      progress[c.id] = { doneDrops, totalDrops, completed };
      if (completed) {
        doneCount++;
        if (c.rewardAuec) earned += c.rewardAuec;
      }
    }

    return {
      contractProgress: progress,
      earnedAuec: earned,
      completedContractCount: doneCount,
    };
  }, [route.stops, enabledContracts, completedStops, routeLocked]);

  const toggleStopCompleted = useCallback((stopIndex: number) => {
    setCompletedStops((prev) => ({
      ...prev,
      [stopIndex]: !prev[stopIndex],
    }));
  }, []);

  const handleToggleContract = (contractId: string) => {
    setDisabledContracts((prev) => ({ ...prev, [contractId]: !prev[contractId] }));
    setOptimizeSummary(null);
    setRouteLocked(false);
    setCompletedStops({});
  };

  const handleOptimizeRoute = (noCargoOverlap = false) => {
    const result = optimizeContractSelection(contracts, activeShip, 'shortest', startLocId, {
      noCargoOverlap,
    });
    const chosen = new Set(result.selectedIds);
    const nextDisabled: Record<string, boolean> = {};
    for (const c of contracts) {
      if (!chosen.has(c.id)) nextDisabled[c.id] = true;
    }
    setDisabledContracts(nextDisabled);
    setOptimizeSummary(result.summary);
    setRouteLocked(false);
    setCompletedStops({});
  };

  const handleEnableAllContracts = () => {
    setDisabledContracts({});
    setOptimizeSummary(null);
    setRouteLocked(false);
    setCompletedStops({});
  };

  const handleScanBlob = useCallback(async (blob: Blob) => {
    setOcrBusy(true);
    setOcrError(null);
    setOcrProgress({ stage: 'loading', percent: 8, message: 'Preparing screenshot...' });
    try {
      const res = await scanContractScreenshot(blob, (u) => setOcrProgress(u));
      if (res.contract.legs.length === 0) {
        setLastOcrMeta({
          elapsedMs: res.elapsedMs,
          confidence: res.confidence,
          legsFound: 0,
          rawText: res.rawText,
        });
        setOcrError(
          'No hauling objectives found in that screenshot. Make sure the PRIMARY OBJECTIVES column is visible, or inspect Raw OCR text below.',
        );
      } else {
        let mergeNote: string | undefined;
        setContracts((prev) => {
          const base = usingSampleTourData ? prev.filter((c) => c.source !== 'sample') : prev;
          const merged = mergeIncomingContract(base, res.contract);
          if (merged.merged) {
            mergeNote =
              merged.addedLegs > 0
                ? `Merged into existing contract (+${merged.addedLegs} new leg${merged.addedLegs === 1 ? '' : 's'}, ${merged.skippedDuplicates} duplicate${merged.skippedDuplicates === 1 ? '' : 's'} skipped)`
                : `Already in pool (${merged.skippedDuplicates} duplicate leg${merged.skippedDuplicates === 1 ? '' : 's'} skipped)`;
          }
          return merged.contracts;
        });
        if (usingSampleTourData) {
          setUsingSampleTourData(false);
          tourSnapshotRef.current = null;
        }
        setTimeout(() => {
          setLastOcrMeta({
            elapsedMs: res.elapsedMs,
            confidence: res.confidence,
            legsFound: res.contract.legs.length,
            rawText: res.rawText,
            mergeNote,
          });
        }, 0);
        setOptimizeSummary(null);
        setRouteLocked(false);
        setCompletedStops({});
      }
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : 'OCR scan failed.');
    } finally {
      setOcrBusy(false);
      setOcrProgress(null);
    }
  }, [usingSampleTourData]);

  // Global Ctrl+V clipboard paste listener for instant screenshot ingest
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (ocrBusy) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void handleScanBlob(blob);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [ocrBusy, handleScanBlob]);

  const updateLeg = (contractId: string, legId: string, patch: Partial<CargoLeg>) => {
    setContracts((prev) =>
      prev.map((c) =>
        c.id !== contractId
          ? c
          : {
              ...c,
              legs: c.legs.map((l) => (l.id === legId ? { ...l, ...patch } : l)),
            },
      ),
    );
  };

  const updateGroupLocation = (
    contractId: string,
    legIds: string[],
    field: 'origin' | 'dest',
    loc: CargoLocation | null,
  ) => {
    const idSet = new Set(legIds);
    setContracts((prev) =>
      prev.map((c) =>
        c.id !== contractId
          ? c
          : {
              ...c,
              legs: c.legs.map((l) => {
                if (!idSet.has(l.id)) return l;
                return field === 'origin'
                  ? {
                      ...l,
                      originId: loc?.id ?? null,
                      originRaw: loc?.name ?? '',
                      originConfidence: loc ? 1 : 0,
                    }
                  : {
                      ...l,
                      destId: loc?.id ?? null,
                      destRaw: loc?.name ?? '',
                      destConfidence: loc ? 1 : 0,
                    };
              }),
            },
      ),
    );
  };

  const removeLeg = (contractId: string, legId: string) => {
    setContracts((prev) =>
      prev
        .map((c) =>
          c.id !== contractId
            ? c
            : { ...c, legs: c.legs.filter((l) => l.id !== legId) },
        )
        .filter((c) => c.legs.length > 0),
    );
  };

  const removeContract = (contractId: string) => {
    setContracts((prev) => prev.filter((c) => c.id !== contractId));
  };

  const handleStartTour = () => {
    if (tourOpen) {
      setTourStep(0);
      if (usingSampleTourData) setRouteLocked(false);
      return;
    }
    if (contracts.length === 0) {
      tourSnapshotRef.current = {
        shipSource,
        selectedCatalogId,
        startLocId,
        disabledContracts,
        expandedContracts,
        optimizeSummary,
        routeLocked,
        completedStops,
      };
      setUsingSampleTourData(true);
      setContracts(buildSampleContracts());
      setDisabledContracts({});
      setExpandedContracts({});
      setOptimizeSummary(null);
      setRouteLocked(false);
      setCompletedStops({});
      if (activeShip.scu < 400 || activeShip.maxBoxScu < 16 || activeShip.orbitalOnly) {
        setShipSource('catalog');
        setSelectedCatalogId('c2-hercules');
      }
    } else {
      tourSnapshotRef.current = null;
      setUsingSampleTourData(false);
    }
    setTourStep(0);
    setTourOpen(true);
    markTourSeen();
  };

  const handleChangeTourStep = (nextIndex: number) => {
    setTourStep(nextIndex);
    if (usingSampleTourData) {
      if (nextIndex === 5) {
        setRouteLocked(true);
      } else if (nextIndex === 4) {
        setRouteLocked(false);
      }
    }
  };

  const handleCloseTour = () => {
    setTourOpen(false);
    if (usingSampleTourData) {
      const snap = tourSnapshotRef.current;
      setUsingSampleTourData(false);
      tourSnapshotRef.current = null;
      setContracts([]);
      setDisabledContracts(snap?.disabledContracts ?? {});
      setExpandedContracts(snap?.expandedContracts ?? {});
      setOptimizeSummary(snap?.optimizeSummary ?? null);
      setRouteLocked(snap?.routeLocked ?? false);
      setCompletedStops(snap?.completedStops ?? {});
      if (snap) {
        setShipSource(snap.shipSource);
        setSelectedCatalogId(snap.selectedCatalogId);
        setStartLocId(snap.startLocId);
      }
    }
  };

  const handleClearAll = () => {
    if (usingSampleTourData) {
      setUsingSampleTourData(false);
      tourSnapshotRef.current = null;
    }
    setContracts([]);
    setDisabledContracts({});
    setOptimizeSummary(null);
    setRouteLocked(false);
    setCompletedStops({});
    setLastOcrMeta(null);
  };

  const handleCopyBrief = async () => {
    const text = buildDiscordRouteBrief(route, activeShip);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedBrief(true);
      setTimeout(() => setCopiedBrief(false), 2000);
    } catch {
      // ignore clipboard denial on non-HTTPS LAN
    }
  };

  const auecPerScu =
    route.totalCargoScu > 0 && route.totalRewardAuec > 0
      ? Math.round(route.totalRewardAuec / route.totalCargoScu)
      : 0;

  return (
    <div className="min-h-screen text-[#E6E8EC]">
      {/* Unified OrgForge Suite TopNav */}
      <CargoTopNav
        user={session.user}
        isAdmin={session.isAdmin}
        memberOrgs={session.memberOrgs}
        activeOrgId={activeOrgId}
        canManageActiveOrg={canManageActiveOrg}
        backendMode={backendMode}
        notifications={session.user?.notifications ?? []}
        contractCount={contracts.length}
        copiedBrief={copiedBrief}
        tourSeen={tourSeen}
        onStartTour={handleStartTour}
        onCopyBrief={() => void handleCopyBrief()}
        onClearAll={handleClearAll}
        onNavigate={onNavigate}
        onSwitchOrg={async (orgId) => {
          await switchOrg(orgId);
          await refreshSession();
        }}
        onOpenOrgModal={() => setOrgModalOpen(true)}
        onOpenOrgAdminModal={() => setOrgAdminModalOpen(true)}
        onOpenOrgsDirectoryModal={() => setOrgsDirectoryOpen(true)}
        onOpenSignInModal={() => setOrgModalOpen(true)}
        onOpenAboutModal={() => setAboutModalOpen(true)}
        onLogout={async () => {
          await logoutSession();
          await refreshSession();
        }}
        onMarkNotificationsRead={async () => {
          await markNotificationsRead();
          await refreshSession();
        }}
        onClearNotifications={async () => {
          await clearNotifications();
          await refreshSession();
        }}
      />

      {/* Main Full-Width Refinery Console Deck (extra widescreen space goes to the Starmaps) */}
      <main className="grid w-full grid-cols-1 gap-5 px-4 py-5 sm:px-5 lg:grid-cols-[460px_minmax(0,1fr)] xl:grid-cols-[500px_minmax(0,1fr)] 2xl:grid-cols-[530px_minmax(0,1fr)]">
        {/* LEFT COLUMN: Active Hauler + OCR Ingest + Contract Pool */}
        <section className="space-y-4">
          {/* 01. Active Hauler & Hold Capacity */}
          <div data-tour="cargo-ship" className="relative border border-[#525D70]/70 bg-[#17191E]">
            <div className="flex items-center justify-between gap-3 px-3.5 pt-3 pb-1.5">
              <div className="ref-hatch-steel h-3.5 flex-1" />
              <span className="font-display shrink-0 text-base font-medium tracking-[0.12em] text-[#E6E8EC] uppercase">
                HAULER SETUP
              </span>
            </div>
            <div className="ref-strip">
              <span>// 01. ACTIVE HAULER &amp; HOLD</span>
              <span className="flex items-center gap-1.5 text-[10px] text-[#DCE67A]">
                {activeShip.orbitalOnly && (
                  <span className="rounded-[2px] border border-[#C86428]/70 bg-[#C86428]/25 px-1.5 py-px text-[9px] text-[#F2A679]">
                    ORBITAL ONLY
                  </span>
                )}
                {activeShip.scu} SCU · MAX {activeShip.maxBoxScu}
              </span>
            </div>

            <div className="space-y-3 p-3.5">
              {/* Ship Source Tabs */}
              <div className="grid grid-cols-3 gap-1 rounded-[2px] border border-[#2C3340] bg-[#111317] p-1">
                <button
                  type="button"
                  onClick={() => setShipSource('hangar')}
                  className={`font-display flex items-center justify-center gap-1.5 rounded-[2px] px-2 py-1.5 text-[11px] font-semibold tracking-[0.08em] uppercase transition ${
                    shipSource === 'hangar'
                      ? 'bg-[#89A7C7] text-[#121316]'
                      : 'text-[#8B929E] hover:text-[#ECEEF2]'
                  }`}
                >
                  <Warehouse className="h-3 w-3" />
                  Hangar ({hangarShips.length})
                </button>
                <button
                  type="button"
                  onClick={() => setShipSource('catalog')}
                  className={`font-display flex items-center justify-center gap-1.5 rounded-[2px] px-2 py-1.5 text-[11px] font-semibold tracking-[0.08em] uppercase transition ${
                    shipSource === 'catalog'
                      ? 'bg-[#9DA938] text-[#121316]'
                      : 'text-[#8B929E] hover:text-[#ECEEF2]'
                  }`}
                >
                  <Ship className="h-3 w-3" />
                  All Ships
                </button>
                <button
                  type="button"
                  onClick={() => setShipSource('custom')}
                  className={`font-display flex items-center justify-center gap-1.5 rounded-[2px] px-2 py-1.5 text-[11px] font-semibold tracking-[0.08em] uppercase transition ${
                    shipSource === 'custom'
                      ? 'bg-[#C86428] text-[#121316]'
                      : 'text-[#8B929E] hover:text-[#ECEEF2]'
                  }`}
                >
                  <Box className="h-3 w-3" />
                  Custom
                </button>
              </div>

              {/* My Hangar selector */}
              {shipSource === 'hangar' && (
                <div className="space-y-2">
                  {!hangarLoaded ? (
                    <div className="flex items-center gap-2 py-2 font-mono-tech text-xs text-[#8B929E]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#C86428]" />
                      Loading Hangar registry...
                    </div>
                  ) : hangarShips.length === 0 ? (
                    <div className="rounded-[2px] border border-[#2C3340] bg-[#121419] p-3 text-xs text-[#9BA3B0]">
                      <p className="mb-2">
                        {session.user ? (
                          <>
                            No cargo-capable hulls found in{' '}
                            <span className="text-[#ECEEF2]">{session.user.username}&apos;s</span>{' '}
                            Hangar yet.
                          </>
                        ) : (
                          <>
                            Sign-in is <strong className="text-[#DCE67A]">optional</strong>—pick any
                            hull in <strong>All Ships</strong> or <strong>Custom</strong> right now,
                            or sign in to pull your personal Hangar ships.
                          </>
                        )}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => onNavigate('/hangar')}
                          className="ref-btn-steel font-mono-tech px-2.5 py-1 text-[10px] uppercase"
                        >
                          Open Hangar
                        </button>
                        <button
                          type="button"
                          onClick={() => setShipSource('catalog')}
                          className="ref-btn-olive font-mono-tech px-2.5 py-1 text-[10px] uppercase"
                        >
                          Browse All Ships
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {hangarShips.map((s) => {
                        const isSel = activeShip.id === s.id;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => setSelectedHangarId(s.id)}
                            className={`flex items-center justify-between gap-2 rounded-[2px] border px-2.5 py-2 text-left transition ${
                              isSel
                                ? 'ref-bp-owned-selected'
                                : 'border-[#2B313D] bg-[#121419] hover:border-[#5A6577]'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="truncate font-display text-xs font-semibold tracking-wide text-[#ECEEF2] uppercase">
                                {s.name}
                              </div>
                              <div className="truncate font-mono-tech text-[10px] text-[#8B929E]">
                                {s.callsign ? `"${s.callsign}" · ` : ''}
                                {s.scu} SCU · max {s.maxBoxScu}
                              </div>
                            </div>
                            {isSel && (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#B5C244]" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* All Cargo Ships selector */}
              {shipSource === 'catalog' && (
                <select
                  value={selectedCatalogId}
                  onChange={(e) => setSelectedCatalogId(e.target.value)}
                  className="ref-input w-full px-2.5 py-2 font-mono-tech text-xs"
                >
                  {CARGO_SHIP_CATALOG.map((s) => (
                    <option key={s.id} value={s.id} className="bg-[#17191E]">
                      {s.name} ({s.manufacturer}) — {s.scu} SCU · Max {s.maxBoxScu} SCU box
                      {s.orbitalOnly ? ' · ORBITAL ONLY' : ''}
                    </option>
                  ))}
                </select>
              )}

              {/* Custom SCU override */}
              {shipSource === 'custom' && (
                <div className="grid grid-cols-3 gap-2">
                  <label className="block">
                    <span className="font-mono-tech text-[10px] text-[#8B929E] uppercase">
                      Hull Name
                    </span>
                    <input
                      type="text"
                      value={customShipName}
                      onChange={(e) => setCustomShipName(e.target.value)}
                      className="ref-input mt-1 w-full px-2 py-1.5 text-xs"
                    />
                  </label>
                  <label className="block">
                    <span className="font-mono-tech text-[10px] text-[#8B929E] uppercase">
                      Grid SCU
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={customScu}
                      onChange={(e) => setCustomScu(Number(e.target.value))}
                      className="ref-input mt-1 w-full px-2 py-1.5 font-mono-tech text-xs"
                    />
                  </label>
                  <label className="block">
                    <span className="font-mono-tech text-[10px] text-[#8B929E] uppercase">
                      Max Box SCU
                    </span>
                    <select
                      value={customMaxBox}
                      onChange={(e) => setCustomMaxBox(Number(e.target.value))}
                      className="ref-input mt-1 w-full px-2 py-1.5 font-mono-tech text-xs"
                    >
                      {[1, 2, 4, 8, 16, 24, 32].map((b) => (
                        <option key={b} value={b} className="bg-[#17191E]">
                          {b} SCU
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              {/* Starting Location Picker */}
              <div className="border-t border-[#262C36] pt-2.5">
                <div className="mb-1 flex items-center justify-between">
                  <span className="font-mono-tech text-[10px] tracking-wider text-[#8B929E] uppercase">
                    Starting Location (Optional)
                  </span>
                  <span className="font-mono-tech text-[10px] text-[#6E7685]">
                    {startLocId ? 'Fixed origin' : `${CARGO_LOCATIONS.length} starmap nodes`}
                  </span>
                </div>
                <LocationPicker
                  valueId={startLocId}
                  onChange={(loc) => {
                    setStartLocId(loc?.id ?? null);
                    setCompletedStops({});
                  }}
                  placeholder="Auto-select optimal starting hub..."
                  allowClear
                />
              </div>
            </div>
          </div>

          {/* 02. Screenshot OCR Ingest */}
          <div data-tour="cargo-ingest" className="ref-panel overflow-hidden">
            <div className="ref-strip">
              <span>// 02. CONTRACT INGEST (GEMINI VISION)</span>
              <span className="text-[10px] text-[#DCE67A]">CTRL+V ANYWHERE</span>
            </div>

            <div className="space-y-3 p-3.5">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file && file.type.startsWith('image/')) {
                    void handleScanBlob(file);
                  }
                }}
                onClick={() => !ocrBusy && fileInputRef.current?.click()}
                className={`cursor-pointer rounded-[2px] border border-dashed p-4 text-center transition ${
                  dragActive
                    ? 'border-[#9DA938] bg-[#9DA938]/12'
                    : 'border-[#3B4352] bg-[#111317] hover:border-[#9DA938]/70'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleScanBlob(file);
                    e.target.value = '';
                  }}
                />

                {ocrBusy ? (
                  <div className="space-y-2 py-1">
                    <div className="flex items-center justify-center gap-2 font-mono-tech text-xs text-[#DCE67A]">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{ocrProgress?.message ?? 'Scanning contract...'}</span>
                    </div>
                    <div className="mx-auto h-1.5 w-full max-w-xs overflow-hidden bg-[#222630]">
                      <div
                        className="h-full bg-[#9DA938] transition-all duration-300"
                        style={{ width: `${ocrProgress?.percent ?? 15}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-center gap-2 text-[#DCE67A]">
                      <Clipboard className="h-4 w-4" />
                      <span className="font-display text-xs font-semibold tracking-[0.1em] uppercase">
                        Press Ctrl+V to Paste Contract Snip
                      </span>
                    </div>
                    <p className="font-mono-tech text-[10px] text-[#8B929E]">
                      Use PrintScreen or Win+Shift+S, then Ctrl+V. Supports hauling, Covalex,
                      courier boxes &amp; scrolled multi-snips. 100% local in browser.
                    </p>
                    <div className="ref-btn-steel font-mono-tech inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] uppercase">
                      <Upload className="h-3 w-3" /> Choose Image File
                    </div>
                  </div>
                )}
              </div>

              {ocrError && (
                <div className="flex items-start gap-2 rounded-[2px] border border-[#C86428]/60 bg-[#C86428]/12 px-2.5 py-2 text-xs text-[#F2A679]">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{ocrError}</span>
                </div>
              )}

              {lastOcrMeta && (
                <div className="space-y-1.5 rounded-[2px] border border-[#2A303C] bg-[#111317] px-2.5 py-2">
                  <div className="flex items-center justify-between font-mono-tech text-[10px] text-[#9BA3B0]">
                    <span>
                      Last scan: <strong className="text-[#DCE67A]">{lastOcrMeta.legsFound}</strong>{' '}
                      legs · {(lastOcrMeta.elapsedMs / 1000).toFixed(1)}s · {lastOcrMeta.confidence}%
                      conf
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowRawOcr((v) => !v)}
                      className="text-[#89A7C7] hover:underline"
                    >
                      {showRawOcr ? 'Hide Vision JSON' : 'Inspect Vision JSON'}
                    </button>
                  </div>
                  {lastOcrMeta.mergeNote && (
                    <div className="rounded-[2px] border border-[#9DA938]/40 bg-[#9DA938]/12 px-2 py-1 font-mono-tech text-[10px] text-[#DCE67A]">
                      ✓ {lastOcrMeta.mergeNote}
                    </div>
                  )}
                  {showRawOcr && (
                    <pre className="max-h-40 overflow-auto border border-[#1E222B] bg-[#0D0F13] p-2 font-mono-tech text-[10px] text-[#9BA3B0] whitespace-pre-wrap">
                      {lastOcrMeta.rawText}
                    </pre>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* 03. Contract Pool + SET ROUTE & GO */}
          <div data-tour="cargo-pool" className="ref-panel">
            <div className="ref-strip">
              <span>// 03. CONTRACT POOL ({enabledContracts.length}/{contracts.length} ACTIVE)</span>
              {enabledContracts.length < contracts.length ? (
                <button
                  type="button"
                  onClick={handleEnableAllContracts}
                  className="text-[10px] text-[#DCE67A] hover:underline"
                >
                  ENABLE ALL
                </button>
              ) : (
                <span className="text-[10px] text-[#E6E8EC]">TOGGLE &amp; LOCK</span>
              )}
            </div>

            {/* Route Action Bar: Optimize Route + No Mix + SET ROUTE & GO */}
            {contracts.length > 0 && (
              <div className="space-y-2 border-b border-[#262C36] bg-[#13151A] px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleOptimizeRoute(false)}
                    title="Auto-selects the most contracts with the fewest stops that fit your active ship"
                    className="ref-btn-steel font-display flex items-center justify-center gap-1.5 px-2.5 py-2 text-[11px] tracking-[0.09em] uppercase"
                  >
                    <Wand2 className="h-3.5 w-3.5 text-[#DCE67A]" />
                    Optimize
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOptimizeRoute(true)}
                    title="Optimize route while ensuring duplicate commodities are never in your hold at the same time"
                    className="ref-btn-steel font-display flex items-center justify-center gap-1.5 px-2.5 py-2 text-[11px] tracking-[0.09em] uppercase"
                  >
                    <Layers className="h-3.5 w-3.5 text-[#F2A679]" />
                    No Mix
                  </button>
                  {!routeLocked ? (
                    <button
                      data-tour="cargo-set-route"
                      type="button"
                      disabled={route.stops.length === 0}
                      onClick={() => {
                        setRouteLocked(true);
                        setCompletedStops({});
                      }}
                      className="ref-btn-olive font-display flex min-w-[140px] flex-1 items-center justify-center gap-2 px-3 py-2 text-xs tracking-[0.12em] uppercase disabled:opacity-40"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      SET ROUTE &amp; GO ({route.stops.filter((s) => !s.isJumpGate).length})
                    </button>
                  ) : (
                    <button
                      data-tour="cargo-set-route"
                      type="button"
                      onClick={() => setRouteLocked(false)}
                      className="ref-btn-steel font-display flex min-w-[140px] flex-1 items-center justify-center gap-2 px-3 py-2 text-xs tracking-[0.1em] uppercase"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      Locked · Edit
                    </button>
                  )}
                </div>
                {optimizeSummary && (
                  <div className="rounded-[2px] border border-[#9DA938]/40 bg-[#9DA938]/10 px-2 py-1 font-mono-tech text-[10px] text-[#DCE67A]">
                    {optimizeSummary}
                  </div>
                )}
              </div>
            )}

            <div className="divide-y divide-[#232833]">
              {contracts.length === 0 ? (
                <div className="p-4 text-center">
                  <p className="font-mono-tech text-[11px] text-[#8B929E]">
                    Paste candidate contracts above, toggle which ones to fly while previewing the
                    color-coded starmaps, then hit{' '}
                    <span className="text-[#DCE67A]">SET ROUTE &amp; GO</span>.
                  </p>
                </div>
              ) : (
                contracts.map((c) => {
                  const isEnabled = !disabledContracts[c.id];
                  const prog = contractProgress[c.id];
                  const isCompleted = Boolean(prog?.completed);
                  const colorHex = contractColors[c.id] ?? CONTRACT_COLORS[0];
                  const issueCount = c.legs.filter(
                    (l) => !l.originId || !l.destId || l.scu <= 0,
                  ).length;
                  const isExpanded = expandedContracts[c.id] ?? issueCount > 0;
                  const totalScu = Math.round(c.legs.reduce((s, l) => s + l.scu, 0) * 1000) / 1000;
                  const routeSummary = contractRouteSummaries[c.id] ?? { origins: [], dests: [] };
                  const originLabel =
                    routeSummary.origins.length > 1
                      ? `${routeSummary.origins[0]} +${routeSummary.origins.length - 1}`
                      : routeSummary.origins[0] ?? 'Unknown pickup';
                  const destLabel =
                    routeSummary.dests.length > 1
                      ? `${routeSummary.dests[0]} +${routeSummary.dests.length - 1}`
                      : routeSummary.dests[0] ?? 'Unknown drop-off';

                  const isMapLinked = mapHoveredContractIds.includes(c.id);
                  const dimForMapHover = mapHoveredContractIds.length > 0 && !isMapLinked;

                  return (
                    <div
                      key={c.id}
                      onMouseEnter={() => setHoveredContractId(c.id)}
                      onMouseLeave={() =>
                        setHoveredContractId((prev) => (prev === c.id ? null : prev))
                      }
                      style={{
                        borderLeft: `3px solid ${
                          isCompleted ? '#4B5563' : isEnabled ? colorHex : '#2E3440'
                        }`,
                        boxShadow: isMapLinked ? `inset 0 0 0 1px ${colorHex}` : undefined,
                      }}
                      className={`transition ${
                        isMapLinked
                          ? 'bg-[#222733]'
                          : dimForMapHover
                            ? 'bg-[#121418] opacity-40'
                            : isCompleted
                              ? 'bg-[#121418] opacity-50'
                              : isEnabled
                                ? 'bg-[#17191E]'
                                : 'bg-[#121418] opacity-55'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 px-3 py-2.5 hover:bg-[#1D2027]">
                        <button
                          type="button"
                          onClick={() => handleToggleContract(c.id)}
                          style={
                            isEnabled && !isCompleted
                              ? { borderColor: colorHex, backgroundColor: colorHex }
                              : undefined
                          }
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] border transition ${
                            isCompleted
                              ? 'border-[#9DA938]/50 bg-[#9DA938]/20 text-[#DCE67A]'
                              : isEnabled
                                ? 'text-[#121316]'
                                : 'border-[#4A5568] bg-[#121419] text-transparent hover:border-[#9DA938]'
                          }`}
                          title={
                            isCompleted
                              ? 'Completed'
                              : isEnabled
                                ? 'Exclude from route'
                                : 'Include in route'
                          }
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedContracts((prev) => ({
                              ...prev,
                              [c.id]: !isExpanded,
                            }))
                          }
                          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#8B929E]" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#8B929E]" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`truncate font-display text-xs font-bold tracking-wide ${
                                  isCompleted || !isEnabled
                                    ? 'line-through text-[#8B929E]'
                                    : 'text-[#ECEEF2]'
                                }`}
                              >
                                {originLabel} <span className="text-[#8B929E]">→</span> {destLabel}
                              </span>
                              {isCompleted ? (
                                <span className="rounded-[2px] border border-[#9DA938]/60 bg-[#9DA938]/20 px-1.5 py-0.5 font-mono-tech text-[9px] text-[#DCE67A] uppercase">
                                  ✓ Done
                                </span>
                              ) : issueCount > 0 ? (
                                <span className="rounded-[2px] border border-[#C86428]/70 bg-[#C86428]/20 px-1.5 py-0.5 font-mono-tech text-[9px] text-[#F2A679] uppercase">
                                  ⚠ {issueCount} needs fix
                                </span>
                              ) : !isEnabled ? (
                                <span className="rounded-[2px] border border-[#333A47] bg-[#181B22] px-1.5 py-0.5 font-mono-tech text-[9px] text-[#8B929E] uppercase">
                                  Off
                                </span>
                              ) : prog && prog.doneDrops > 0 && prog.totalDrops > 1 ? (
                                <span className="rounded-[2px] border border-[#5B84B1]/50 bg-[#5B84B1]/15 px-1.5 py-0.5 font-mono-tech text-[9px] text-[#A8CBEF] uppercase">
                                  {prog.doneDrops}/{prog.totalDrops} drops
                                </span>
                              ) : null}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono-tech text-[10px] text-[#8B929E]">
                              {c.rewardAuec ? (
                                <span className="text-[#DCE67A]">
                                  ¤ {c.rewardAuec.toLocaleString()}
                                </span>
                              ) : null}
                              <span>
                                {totalScu} SCU · {c.legs.length} leg
                                {c.legs.length === 1 ? '' : 's'}
                              </span>
                              {c.maxContainerScu ? (
                                <span
                                  className={
                                    c.maxContainerScu > activeShip.maxBoxScu
                                      ? 'text-[#F2A0A0]'
                                      : 'text-[#89A7C7]'
                                  }
                                >
                                  max {c.maxContainerScu} SCU
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => removeContract(c.id)}
                          className="p-1 text-[#6B7280] transition hover:text-[#F2A0A0]"
                          title="Delete contract"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {isExpanded && (
                        <ContractStopsView
                          contract={c}
                          onUpdateLeg={updateLeg}
                          onUpdateGroupLocation={updateGroupLocation}
                          onRemoveLeg={removeLeg}
                        />
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: Telemetry + Full-Width Per-System Starmaps + Readable Flight Plan */}
        <section className="flex min-w-0 flex-col space-y-4">
          {/* Telemetry KPI Strip */}
          <div data-tour="cargo-telemetry" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div
              className={`ref-panel overflow-hidden ${
                route.overCapacity ? 'border-[#963830]' : ''
              }`}
            >
              <div
                className={`${route.overCapacity ? 'ref-hatch-crimson' : 'ref-hatch-olive'} h-1 w-full opacity-85`}
              />
              <div className="p-3">
                <div className="font-mono-tech text-[9px] tracking-[0.12em] text-[#8B929E] uppercase">
                  Peak Hold Load
                </div>
                <div
                  className={`mt-1 font-display text-lg font-bold ${
                    route.overCapacity ? 'text-[#F29F97]' : 'text-[#DCE67A]'
                  }`}
                >
                  {route.peakHoldScu}{' '}
                  <span className="font-mono-tech text-xs font-normal text-[#8B929E]">
                    / {activeShip.scu} SCU
                  </span>
                </div>
                <div className="mt-1.5 h-1 w-full overflow-hidden bg-[#262C36]">
                  <div
                    className={`h-full transition-all ${
                      route.overCapacity ? 'bg-[#963830]' : 'bg-[#9DA938]'
                    }`}
                    style={{
                      width: `${Math.min(100, Math.round((route.peakHoldScu / Math.max(1, activeShip.scu)) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            </div>

            <div
              className={`ref-panel overflow-hidden ${
                route.boxTooLarge ? 'border-[#C86428]' : ''
              }`}
            >
              <div
                className={`${route.boxTooLarge ? 'ref-hatch-orange' : 'ref-hatch-steel'} h-1 w-full opacity-85`}
              />
              <div className="p-3">
                <div className="font-mono-tech text-[9px] tracking-[0.12em] text-[#8B929E] uppercase">
                  Max Crate Fit
                </div>
                <div
                  className={`mt-1 font-display text-lg font-bold ${
                    route.boxTooLarge ? 'text-[#F2A679]' : 'text-[#ECEEF2]'
                  }`}
                >
                  {route.maxRequiredBoxScu || '—'}{' '}
                  <span className="font-mono-tech text-xs font-normal text-[#8B929E]">
                    / {activeShip.maxBoxScu} SCU
                  </span>
                </div>
                <div className="mt-0.5 truncate font-mono-tech text-[10px] text-[#8B929E]">
                  {route.boxTooLarge ? 'Exceeds hull grid!' : activeShip.name}
                </div>
              </div>
            </div>

            <div className="ref-panel overflow-hidden">
              <div className="ref-hatch-olive h-1 w-full opacity-85" />
              <div className="p-3">
                <div className="flex items-center justify-between font-mono-tech text-[9px] tracking-[0.12em] text-[#8B929E] uppercase">
                  <span>{routeLocked ? 'Cash Earned' : 'Total Payout'}</span>
                  {routeLocked && enabledContracts.length > 0 && (
                    <span className="text-[#DCE67A]">
                      {completedContractCount}/{enabledContracts.length}
                    </span>
                  )}
                </div>
                {routeLocked ? (
                  <>
                    <div className="mt-1 font-display text-lg font-bold text-[#DCE67A]">
                      <AnimatedAuec value={earnedAuec} />
                    </div>
                    <div className="mt-1 h-1 w-full overflow-hidden bg-[#262C36]">
                      <div
                        className="h-full bg-[#9DA938] transition-all duration-300"
                        style={{
                          width: `${
                            route.totalRewardAuec > 0
                              ? Math.min(100, Math.round((earnedAuec / route.totalRewardAuec) * 100))
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                    <div className="mt-1 font-mono-tech text-[10px] text-[#8B929E]">
                      of ¤ {route.totalRewardAuec.toLocaleString()} total
                    </div>
                  </>
                ) : (
                  <>
                    <div className="mt-1 font-display text-lg font-bold text-[#DCE67A]">
                      ¤ {route.totalRewardAuec.toLocaleString()}
                    </div>
                    <div className="mt-0.5 font-mono-tech text-[10px] text-[#8B929E]">
                      {auecPerScu > 0 ? `¤ ${auecPerScu.toLocaleString()} / SCU` : 'Awaiting contracts'}
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="ref-panel overflow-hidden">
              <div className="ref-hatch-steel h-1 w-full opacity-85" />
              <div className="p-3">
                <div className="font-mono-tech text-[9px] tracking-[0.12em] text-[#8B929E] uppercase">
                  Route Profile
                </div>
                <div className="mt-1 font-display text-lg font-bold text-[#A8CBEF]">
                  {route.stops.filter((s) => !s.isJumpGate).length}{' '}
                  <span className="font-mono-tech text-xs font-normal text-[#8B929E]">
                    stops · {route.jumpCount} jump{route.jumpCount === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="mt-0.5 font-mono-tech text-[10px] text-[#8B929E]">
                  ~{Math.round(route.totalEstMinutes)} min · {(route.totalDistanceMm / 1000).toFixed(1)}{' '}
                  Gm
                </div>
              </div>
            </div>
          </div>

          {/* Capacity / Box / Orbital-Only / Hold-Mix Warnings */}
          {(route.overCapacity ||
            route.boxTooLarge ||
            route.surfaceWarningStops.length > 0 ||
            route.overlappingCommodities.length > 0 ||
            route.unresolvedLegs.length > 0) && (
            <div className="space-y-2">
              {route.overlappingCommodities.length > 0 && (
                <div className="ref-panel flex items-start gap-2 border-[#C86428]/75 bg-[#C86428]/14 px-3 py-2 text-xs text-[#F2A679]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    <strong>Keep Separate in Hold ({route.overlappingCommodities.join(', ')}):</strong>{' '}
                    Carried for multiple contracts/drop-offs at the same time. Stack by contract
                    color (e.g. Port vs. Starboard) so freight elevators credit the right mission—or
                    click <strong>No Mix</strong> to avoid overlap.
                  </span>
                </div>
              )}
              {route.surfaceWarningStops.length > 0 && (
                <div className="ref-panel flex items-start gap-2 border-[#963830]/80 bg-[#963830]/15 px-3 py-2 text-xs text-[#F29F97]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    <strong>Orbital-Only Hull Warning ({activeShip.name}):</strong>{' '}
                    {activeShip.name} cannot land or unload at planetary surface / outpost freight
                    elevators:{' '}
                    <strong>{route.surfaceWarningStops.map((l) => l.name).join(', ')}</strong>.
                    Switch to a surface-capable hauler (e.g. C2 Hercules) or run orbital station
                    contracts only.
                  </span>
                </div>
              )}
              {route.overCapacity && (
                <div className="ref-panel flex items-center gap-2 border-[#963830]/80 bg-[#963830]/15 px-3 py-2 text-xs text-[#F29F97]">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    <strong>Hold Overflow:</strong> Peak cargo ({route.peakHoldScu} SCU) exceeds{' '}
                    {activeShip.name}&apos;s {activeShip.scu} SCU grid. Switch to a larger hull or
                    toggle off a contract in Panel 03.
                  </span>
                </div>
              )}
              {route.boxTooLarge && (
                <div className="ref-panel flex items-center gap-2 border-[#C86428]/80 bg-[#C86428]/15 px-3 py-2 text-xs text-[#F2A679]">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    <strong>Crate Size Warning:</strong> One or more contracts require{' '}
                    {route.maxRequiredBoxScu} SCU containers, but {activeShip.name} maxes out at{' '}
                    {activeShip.maxBoxScu} SCU boxes.
                  </span>
                </div>
              )}
              {route.unresolvedLegs.length > 0 && (
                <div className="ref-panel flex items-center gap-2 border-[#C86428]/70 bg-[#C86428]/12 px-3 py-2 text-xs text-[#F2A679]">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    <strong>{route.unresolvedLegs.length} leg(s)</strong> need a missing location or
                    SCU value fixed in Panel 03 before they appear in the route.
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Per-System Starmap Route Visualization */}
          {route.stops.length > 0 && (
            <div data-tour="cargo-maps">
              <SystemRouteMap
                route={route}
                completedStops={completedStops}
                onToggleStop={routeLocked ? toggleStopCompleted : undefined}
                hoveredContract={hoveredContract}
                contractColors={contractColors}
                onHoverStopContracts={setMapHoveredContractIds}
              />
            </div>
          )}

          {/* Flight Plan Console (full canvas when empty; readable width once stops are populated) */}
          <div
            data-tour="cargo-flight-plan"
            className={`relative border border-[#525D70]/70 bg-[#17191E] ${
              route.stops.length === 0 ? 'flex w-full flex-1 flex-col' : 'max-w-4xl'
            }`}
          >
            <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-1.5">
              <div className="ref-hatch-olive h-3.5 flex-1" />
              <span className="font-display shrink-0 text-base font-medium tracking-[0.12em] text-[#E6E8EC] uppercase">
                FLIGHT PLAN
              </span>
            </div>
            <div className="ref-strip-dark flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-display text-xs font-semibold tracking-[0.09em] text-[#DCE67A] uppercase">
                <Navigation className="h-3.5 w-3.5 text-[#9DA938]" />
                <span>Flight Plan ({route.stops.length} stops)</span>
              </div>

              {route.stops.length > 0 && (
                <div className="flex items-center gap-2">
                  {routeLocked ? (
                    <span className="rounded-[2px] border border-[#9DA938]/50 bg-[#9DA938]/15 px-2 py-0.5 font-mono-tech text-[10px] text-[#DCE67A] uppercase">
                      ● ACTIVE RUN · TICK STOPS BELOW OR ON MAP
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setRouteLocked(true);
                        setCompletedStops({});
                      }}
                      className="ref-btn-olive font-display flex items-center gap-1.5 px-3 py-1 text-[11px] tracking-[0.1em] uppercase"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      SET ROUTE &amp; GO
                    </button>
                  )}
                </div>
              )}
            </div>

            <div
              className={
                route.stops.length === 0
                  ? 'flex flex-1 flex-col items-center justify-center p-8 min-h-[460px]'
                  : 'p-4'
              }
            >
              {route.stops.length === 0 ? (
                <div className="py-10 text-center">
                  <Route className="mx-auto h-10 w-10 text-[#3B4352]" />
                  <h2 className="mt-3 font-display text-base font-semibold tracking-wider text-[#E6E8EC] uppercase">
                    {enabledContracts.length > 0 && route.unresolvedLegs.length > 0
                      ? 'Fix Highlighted Leg(s) in Panel 03'
                      : contracts.length > 0
                        ? 'No Active Contracts Selected'
                        : 'Ready for Multi-Drop Route Planning'}
                  </h2>
                  <p className="mx-auto mt-1 max-w-md font-mono-tech text-xs text-[#8B929E]">
                    {enabledContracts.length > 0 && route.unresolvedLegs.length > 0
                      ? 'Your contract is active, but one or more legs need a matched location or SCU count. Fill the amber fields on the left to plot the route.'
                      : contracts.length > 0
                        ? 'Toggle contracts on in Panel 03 to preview your route on the starmaps.'
                        : 'Press PrintScreen or Win+Shift+S on any Star Citizen hauling contract and hit Ctrl+V anywhere on this page to plot your route.'}
                  </p>
                </div>
              ) : !routeLocked ? (
                <div className="space-y-3 py-8 text-center">
                  <div className="inline-flex items-center gap-2 rounded-[2px] border border-[#9DA938]/40 bg-[#9DA938]/12 px-3 py-1 font-mono-tech text-[11px] text-[#DCE67A] uppercase">
                    <Sparkles className="h-3.5 w-3.5" />
                    Previewing {enabledContracts.length} contract
                    {enabledContracts.length === 1 ? '' : 's'} ·{' '}
                    {route.stops.filter((s) => !s.isJumpGate).length} stops · ~
                    {Math.round(route.totalEstMinutes)} min
                  </div>
                  <p className="mx-auto max-w-md font-mono-tech text-xs text-[#9BA3B0]">
                    Hover or toggle contracts in <span className="text-[#ECEEF2]">Panel 03</span> to
                    preview shared hubs and color-coded halos on the starmaps. Hit{' '}
                    <strong className="text-[#DCE67A]">SET ROUTE &amp; GO</strong> to lock in your
                    interactive Flight Plan checklist.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setRouteLocked(true);
                      setCompletedStops({});
                    }}
                    className="ref-btn-olive font-display inline-flex items-center gap-2 px-5 py-2.5 text-xs tracking-[0.14em] uppercase"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    SET ROUTE &amp; GO
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {route.startLocation && (
                    <div className="flex items-center justify-between rounded-[2px] border border-[#3B4352] bg-[#1C212C] px-3.5 py-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-5 w-5 items-center justify-center rounded-[2px] bg-[#ECEEF2] font-mono-tech text-[10px] font-bold text-[#121316]">
                          S
                        </span>
                        <span className="font-mono-tech text-[11px] text-[#D2DCE8] uppercase">
                          DEPARTING FROM:{' '}
                          <strong className="text-[#ECEEF2]">{route.startLocation.name}</strong> (
                          {route.startLocation.system})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStartLocId(null)}
                        className="font-mono-tech text-[10px] text-[#8B929E] hover:text-[#ECEEF2]"
                      >
                        Clear Start
                      </button>
                    </div>
                  )}
                  {route.stops.map((stop) => {
                    const isDone = Boolean(completedStops[stop.stopIndex]);

                    if (stop.isJumpGate) {
                      return (
                        <div
                          key={`jump-${stop.stopIndex}`}
                          className="flex items-center justify-between gap-3 rounded-[2px] border border-[#5B84B1]/60 bg-[#1B2430] px-3.5 py-2.5"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="flex h-6 w-6 items-center justify-center rounded-[2px] border border-[#89A7C7]/60 bg-[#89A7C7]/20 font-mono-tech text-xs font-bold text-[#A8CBEF]">
                              {stop.stopIndex}
                            </span>
                            <div>
                              <div className="font-display text-xs font-bold tracking-wider text-[#A8CBEF] uppercase">
                                {stop.jumpLabel}
                              </div>
                              <div className="font-mono-tech text-[10px] text-[#8B929E]">
                                {stop.location.name} · ~{stop.estMinutesFromPrev} min transit
                              </div>
                            </div>
                          </div>
                          <span className="font-mono-tech text-[10px] text-[#A8CBEF]">
                            HOLD: {stop.holdAfterScu} SCU
                          </span>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={`stop-${stop.stopIndex}`}
                        className={`rounded-[2px] border transition ${
                          isDone
                            ? 'border-[#252B36] bg-[#121418] opacity-60'
                            : stop.overCapacity
                              ? 'border-[#963830]/80 bg-[#221517]'
                              : 'border-[#2E3542] bg-[#1A1D24]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#252B36] px-3.5 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => toggleStopCompleted(stop.stopIndex)}
                              className={`flex h-6 w-6 items-center justify-center rounded-[2px] border font-mono-tech text-xs font-bold transition ${
                                isDone
                                  ? 'border-[#9DA938] bg-[#9DA938] text-[#121316]'
                                  : 'border-[#4A5568] bg-[#121419] text-[#ECEEF2] hover:border-[#9DA938]'
                              }`}
                              title="Mark stop completed"
                            >
                              {isDone ? <Check className="h-3.5 w-3.5" /> : stop.stopIndex}
                            </button>
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`font-display text-sm font-bold tracking-wide ${
                                    isDone ? 'line-through text-[#8B929E]' : 'text-[#ECEEF2]'
                                  }`}
                                >
                                  {stop.location.name}
                                </span>
                                <span
                                  className={`rounded-[2px] border px-1.5 py-0.5 font-mono-tech text-[9px] uppercase ${
                                    SYSTEM_BADGE[stop.location.system] ?? ''
                                  }`}
                                >
                                  {stop.location.system}
                                </span>
                                <span className="rounded-[2px] border border-[#2E3440] bg-[#121419] px-1.5 py-0.5 font-mono-tech text-[9px] text-[#9BA3B0] uppercase">
                                  {stop.location.kind === 'city'
                                    ? 'ATMO CITY'
                                    : stop.location.surface
                                      ? 'SURFACE'
                                      : 'ORBITAL'}
                                </span>
                              </div>
                              {stop.stopIndex > 1 && (
                                <div className="font-mono-tech text-[10px] text-[#8B929E]">
                                  +{stop.distanceFromPrevMm.toLocaleString()} Mm · ~
                                  {stop.estMinutesFromPrev} min from previous
                                  {stop.location.parentBody
                                    ? ` · ${stop.location.parentBody}`
                                    : ''}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="text-right font-mono-tech text-[11px]">
                            <div
                              className={
                                stop.overCapacity ? 'font-bold text-[#F29F97]' : 'text-[#DCE67A]'
                              }
                            >
                              HOLD: {stop.holdAfterScu} / {activeShip.scu} SCU
                            </div>
                            <div className="text-[10px] text-[#8B929E]">
                              {stop.dropoffScu > 0 && (
                                <span className="mr-2 text-[#A8CBEF]">
                                  ▼ DROP {stop.dropoffScu}
                                </span>
                              )}
                              {stop.pickupScu > 0 && (
                                <span className="text-[#DCE67A]">▲ LOAD {stop.pickupScu}</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="divide-y divide-[#222732] px-3.5 py-1.5">
                          {stop.actions.map((act, idx) => {
                            const color =
                              STOP_COLORS[(act.destColorIndex ?? 0) % STOP_COLORS.length];
                            const contractHex = contractColors[act.contractId] ?? '#DCE67A';
                            const needsSeparate = overlapLegIdSet.has(act.legId);
                            return (
                              <div
                                key={`${act.legId}-${act.kind}-${idx}`}
                                className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-xs"
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                                    style={{ backgroundColor: contractHex }}
                                    title={`Contract: ${act.contractTitle}`}
                                  />
                                  <span
                                    className={`inline-block w-16 rounded-[2px] border px-1.5 py-0.5 text-center font-mono-tech text-[9px] font-bold uppercase ${
                                      act.kind === 'pickup'
                                        ? act.scu < 1
                                          ? 'border-[#C86428]/55 bg-[#C86428]/15 text-[#F2A679]'
                                          : 'border-[#9DA938]/50 bg-[#9DA938]/15 text-[#DCE67A]'
                                        : 'border-[#5B84B1]/50 bg-[#5B84B1]/15 text-[#A8CBEF]'
                                    }`}
                                  >
                                    {act.kind === 'pickup'
                                      ? act.scu < 1
                                        ? '▲ COLLECT'
                                        : '▲ LOAD'
                                      : '▼ DROP'}
                                  </span>
                                  <span className="font-mono-tech font-semibold text-[#ECEEF2]">
                                    {act.scu} SCU
                                  </span>
                                  {act.flagged && (
                                    <span className="rounded-[2px] border border-[#C86428]/60 bg-[#C86428]/20 px-1 font-mono-tech text-[9px] font-bold text-[#F2A679]">
                                      [!]
                                    </span>
                                  )}
                                  <span className="text-[#D2DCE8]">{act.commodity}</span>
                                  {needsSeparate && (
                                    <span className="rounded-[2px] border border-[#C86428]/70 bg-[#C86428]/20 px-1.5 py-0.5 font-mono-tech text-[9px] font-semibold text-[#F2A679] uppercase">
                                      ⚠ Keep Separate
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5 font-mono-tech text-[10px]">
                                  {act.kind === 'pickup' && act.dropoffStopIndex ? (
                                    <span
                                      className={`rounded-[2px] border px-1.5 py-0.5 ${color.bg} ${color.border} ${color.text}`}
                                    >
                                      → Stop #{act.dropoffStopIndex} ({act.partnerLocationName})
                                    </span>
                                  ) : (
                                    <span className="text-[#8B929E]">
                                      from {act.partnerLocationName}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Shared OrgForge Suite Modals */}
      {orgModalOpen && (
        <AuthOrgGate
          backendMode={backendMode}
          signedInUsername={session.user?.username ?? null}
          allOrgs={session.allOrgs}
          memberOrgIds={session.user?.orgIds ?? []}
          isModal
          onClose={() => setOrgModalOpen(false)}
          onLocalSignIn={async (username) => {
            await registerUser(username);
            await refreshSession();
          }}
          onCreateOrg={async (name, password) => {
            await createOrg(name, password);
            await refreshSession();
            setOrgModalOpen(false);
          }}
          onJoinOrg={async (orgId, password) => {
            await joinOrg(orgId, password);
            await refreshSession();
            setOrgModalOpen(false);
          }}
        />
      )}

      {orgAdminModalOpen && session.user && activeOrg && canManageActiveOrg && (
        <OrgAdminModal
          orgId={activeOrg.id}
          orgName={activeOrg.name}
          currentDiscordId={session.user.discordId}
          onClose={() => setOrgAdminModalOpen(false)}
          onOrgUpdated={() => {
            void refreshSession();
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

      {tourOpen && (
        <CargoTourOverlay
          stepIndex={tourStep}
          onChangeStep={handleChangeTourStep}
          onClose={handleCloseTour}
          sampleDataActive={usingSampleTourData}
        />
      )}
    </div>
  );
}

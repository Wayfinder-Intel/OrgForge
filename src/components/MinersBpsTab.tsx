import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  BookmarkCheck,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Copy,
  FolderOpen,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import type { BlueprintItem, MinerProfile, RegisterMinerInput, WishlistEntry } from '../types/ops';
import { formatBlueprintMeta } from '../utils/blueprintCopy';
import {
  clearSavedLogFolderHandle,
  isDirectoryPickerSupported,
  loadSavedLogFolderHandle,
  pickAndSaveLogFolderHandle,
  readFilesFromDirectoryHandle,
  type ExtendedDirectoryHandle,
} from '../utils/logFolderHandle';
import { scanLogFiles, type LogParseResult, type ScanProgress } from '../utils/logParser';

const DEFAULT_LOGBACKUPS_PATH =
  'C:\\Program Files\\Roberts Space Industries\\StarCitizen\\LIVE\\logbackups';

interface MinersBpsTabProps {
  catalog: BlueprintItem[];
  miners: MinerProfile[];
  wishlist: WishlistEntry[];
  currentUsername: string;
  onSaveMiner: (input: RegisterMinerInput) => Promise<MinerProfile>;
  onRemoveMinerBlueprint: (minerId: string, blueprintId: string) => Promise<void>;
}

const FOLDER_INPUT_PROPS = {
  webkitdirectory: '',
  directory: '',
} as Record<string, string>;

export function MinersBpsTab({
  catalog,
  miners,
  wishlist,
  currentUsername,
  onSaveMiner,
  onRemoveMinerBlueprint,
}: MinersBpsTabProps) {
  const currentMiner = useMemo(
    () =>
      currentUsername
        ? miners.find(
            (m) => m.name.trim().toLowerCase() === currentUsername.trim().toLowerCase(),
          ) ?? null
        : null,
    [miners, currentUsername],
  );

  const savedBpSet = useMemo(
    () => new Set(currentMiner?.blueprintIds ?? []),
    [currentMiner],
  );

  const catalogById = useMemo(() => {
    const map = new Map<string, BlueprintItem>();
    for (const bp of catalog) map.set(bp.id, bp);
    return map;
  }, [catalog]);

  const wishlistByBpId = useMemo(() => {
    const map = new Map<string, WishlistEntry[]>();
    for (const entry of wishlist) {
      const list = map.get(entry.blueprintId) ?? [];
      list.push(entry);
      map.set(entry.blueprintId, list);
    }
    return map;
  }, [wishlist]);

  const [selectedBlueprintIds, setSelectedBlueprintIds] = useState<string[]>(
    currentMiner?.blueprintIds ?? [],
  );
  const [bpSearch, setBpSearch] = useState('');
  const [coverageSearch, setCoverageSearch] = useState('');

  // Scan results state (flat & focused on What's New)
  const [newlyFoundIds, setNewlyFoundIds] = useState<string[]>([]);
  const [unmatchedBlueprints, setUnmatchedBlueprints] = useState<string[]>([]);
  const [showUnmatched, setShowUnmatched] = useState(false);
  const [savedFolderHandle, setSavedFolderHandle] = useState<ExtendedDirectoryHandle | null>(null);
  const supportsDirectoryPicker = useMemo(() => isDirectoryPickerSupported(), []);

  useEffect(() => {
    let active = true;
    void loadSavedLogFolderHandle().then((handle) => {
      if (active && handle) setSavedFolderHandle(handle);
    });
    return () => {
      active = false;
    };
  }, []);
  const [scanSummary, setScanSummary] = useState<{
    filesScanned: number;
    matchedCount: number;
    newCount: number;
  } | null>(null);
  const [scanningProgress, setScanningProgress] = useState<ScanProgress | null>(null);

  const [copiedPath, setCopiedPath] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedBlueprintIds(currentMiner?.blueprintIds ?? []);
    setNewlyFoundIds([]);
    setUnmatchedBlueprints([]);
    setShowUnmatched(false);
    setScanSummary(null);
    setSaveSuccess(null);
  }, [currentUsername, currentMiner?.id]);

  const holdersByBlueprint = useMemo(() => {
    const map = new Map<string, MinerProfile[]>();
    for (const item of catalog) map.set(item.id, []);
    for (const miner of miners) {
      for (const bpId of miner.blueprintIds) {
        map.get(bpId)?.push(miner);
      }
    }
    return map;
  }, [catalog, miners]);

  // Any blueprints currently ticked that aren't saved on the profile yet
  const unsavedNewIds = useMemo(
    () => selectedBlueprintIds.filter((id) => !savedBpSet.has(id)),
    [selectedBlueprintIds, savedBpSet],
  );

  // Wishlist matches among newly discovered blueprints from the scan
  const newWishlistMatches = useMemo(() => {
    return newlyFoundIds
      .map((bpId) => {
        const bp = catalogById.get(bpId);
        const entries = wishlistByBpId.get(bpId) ?? [];
        if (!bp || entries.length === 0) return null;
        return {
          blueprint: bp,
          requesters: Array.from(new Set(entries.map((e) => e.requesterName))),
        };
      })
      .filter((x): x is { blueprint: BlueprintItem; requesters: string[] } => x !== null);
  }, [newlyFoundIds, catalogById, wishlistByBpId]);

  const filteredBlueprints = useMemo(() => {
    const q = bpSearch.trim().toLowerCase();
    const newSet = new Set(newlyFoundIds);
    return catalog
      .filter((item) => {
        if (!q) return true;
        return `${item.name} ${formatBlueprintMeta(item)}`.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const aNew = newSet.has(a.id) ? 0 : 1;
        const bNew = newSet.has(b.id) ? 0 : 1;
        if (aNew !== bNew) return aNew - bNew;
        const aChecked = selectedBlueprintIds.includes(a.id) ? 0 : 1;
        const bChecked = selectedBlueprintIds.includes(b.id) ? 0 : 1;
        if (aChecked !== bChecked) return aChecked - bChecked;
        return a.name.localeCompare(b.name);
      });
  }, [catalog, bpSearch, selectedBlueprintIds, newlyFoundIds]);

  const filteredCoverage = useMemo(() => {
    const q = coverageSearch.trim().toLowerCase();
    return catalog
      .filter((item) => {
        if (!q) return true;
        return `${item.name} ${formatBlueprintMeta(item)}`.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const aCount = holdersByBlueprint.get(a.id)?.length ?? 0;
        const bCount = holdersByBlueprint.get(b.id)?.length ?? 0;
        if (aCount !== bCount) return bCount - aCount;
        return a.name.localeCompare(b.name);
      });
  }, [catalog, coverageSearch, holdersByBlueprint]);

  function applyParseResult(result: LogParseResult) {
    setUnmatchedBlueprints(result.unmatchedBlueprints);
    setShowUnmatched(false);
    setSaveSuccess(null);

    const freshIds = result.matchedIds.filter((id) => !savedBpSet.has(id));
    setNewlyFoundIds(freshIds);

    if (result.matchedIds.length > 0) {
      setSelectedBlueprintIds((prev) => Array.from(new Set([...prev, ...result.matchedIds])));
    }

    setScanSummary({
      filesScanned: result.filesScanned,
      matchedCount: result.matchedIds.length,
      newCount: freshIds.length,
    });
  }

  async function runScanOnFiles(files: File[]) {
    if (files.length === 0) {
      setError('No readable .log / .txt / .json / .csv files were found in that folder.');
      return;
    }
    setError(null);
    setScanningProgress({
      scannedFiles: 0,
      totalFiles: files.length,
      currentFile: files[0]?.name ?? '',
    });

    try {
      const result = await scanLogFiles(files, catalog, (progress) => {
        setScanningProgress(progress);
      });
      applyParseResult(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not read the selected log folder locally in the browser.',
      );
    } finally {
      setScanningProgress(null);
    }
  }

  async function handleFolderSelected(e: ChangeEvent<HTMLInputElement>) {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    await runScanOnFiles(files);
    e.target.value = '';
  }

  async function handleQuickRescan(targetHandle?: ExtendedDirectoryHandle) {
    const handle = targetHandle ?? savedFolderHandle;
    if (!handle) return;
    setError(null);
    setScanningProgress({
      scannedFiles: 0,
      totalFiles: 1,
      currentFile: `Reading ${handle.name}...`,
    });
    try {
      const files = await readFilesFromDirectoryHandle(handle);
      await runScanOnFiles(files);
    } catch (err) {
      setScanningProgress(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Could not access the remembered folder. Try selecting it again.',
      );
    }
  }

  async function handlePickFolderViaApi() {
    setError(null);
    try {
      const handle = await pickAndSaveLogFolderHandle();
      if (!handle) return; // user cancelled picker
      setSavedFolderHandle(handle);
      await handleQuickRescan(handle);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not open the folder picker in this browser.',
      );
    }
  }

  async function handleForgetFolder() {
    await clearSavedLogFolderHandle();
    setSavedFolderHandle(null);
  }

  async function handleCopyPath() {
    try {
      await navigator.clipboard.writeText(DEFAULT_LOGBACKUPS_PATH);
      setCopiedPath(true);
      setTimeout(() => setCopiedPath(false), 2000);
    } catch {
      // Ignore clipboard unavailability
    }
  }

  function toggleBlueprint(id: string) {
    setSelectedBlueprintIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaveSuccess(null);

    if (!currentUsername.trim()) {
      setError('Sign in first to save your blueprints.');
      return;
    }

    const addedCount = unsavedNewIds.length;
    setSaving(true);
    try {
      const saved = await onSaveMiner({
        name: currentUsername.trim(),
        blueprintIds: selectedBlueprintIds,
      });
      setSelectedBlueprintIds(saved.blueprintIds);
      setNewlyFoundIds([]);
      setSaveSuccess(
        addedCount > 0
          ? `Saved ${addedCount} new blueprint${addedCount === 1 ? '' : 's'} (${saved.blueprintIds.length} total unlocked).`
          : `Profile up to date (${saved.blueprintIds.length} blueprints unlocked).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save blueprints.');
    } finally {
      setSaving(false);
    }
  }

  const isScanning = scanningProgress !== null;
  const coveredCount = catalog.filter(
    (item) => (holdersByBlueprint.get(item.id)?.length ?? 0) > 0,
  ).length;

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      {/* Left: Streamlined Log Sync & Your Blueprints */}
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 xl:col-span-7">
        {/* Card 1: Local Log Sync */}
        <section className="relative border border-[#9DA938]/55 bg-[#17191E] shadow-[0_0_16px_rgba(157,169,56,0.06)]">
          <span className="pointer-events-none absolute -top-px -left-px h-2.5 w-2.5 border-t-2 border-l-2 border-[#B5C244]/90" />
          <span className="pointer-events-none absolute -top-px -right-px h-2.5 w-2.5 border-t-2 border-r-2 border-[#B5C244]/90" />
          <span className="pointer-events-none absolute -bottom-px -left-px h-2.5 w-2.5 border-b-2 border-l-2 border-[#B5C244]/90" />
          <span className="pointer-events-none absolute -right-px -bottom-px h-2.5 w-2.5 border-r-2 border-b-2 border-[#B5C244]/90" />

          <div className="px-4 pt-3.5 pb-2">
            <div className="flex items-center gap-3.5">
              <div className="ref-hatch-olive h-3.5 flex-1" />
              <span className="font-display shrink-0 text-xl font-medium tracking-[0.14em] text-[#DCE67A] uppercase">
                LOG SYNC
              </span>
            </div>
            <div className="font-mono-tech mt-1 flex items-center justify-between text-[10px] tracking-[0.12em] text-[#8B929E] uppercase">
              <span>LOCAL LOGBACKUPS SCANNER</span>
              <span>CLIENT-ONLY</span>
            </div>
          </div>
          <div className="ref-strip">
            <span>// ADDITIVE BLUEPRINT SYNC</span>
            <span className="inline-flex items-center gap-1 text-[#DCE67A]">
              <Lock className="h-3 w-3" />
              LOCAL · 01
            </span>
          </div>

          <div className="p-5">
            <p className="text-xs leading-relaxed text-[#8B929E]">
              Select your Star Citizen{' '}
              <code className="font-mono-tech text-[#F2A679]">logbackups</code> folder to detect
              newly unlocked schematics. Additive sync only — existing schematics are never removed.
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              {supportsDirectoryPicker && savedFolderHandle ? (
                <>
                  <button
                    type="button"
                    disabled={isScanning}
                    onClick={() => void handleQuickRescan()}
                    className="ref-btn-olive font-mono-tech inline-flex cursor-pointer items-center gap-2 px-4 py-2 text-[10px] tracking-wider uppercase disabled:opacity-60"
                  >
                    <RefreshCw className={`h-4 w-4 ${isScanning ? 'animate-spin' : ''}`} />
                    <span>Quick Re-Scan ({savedFolderHandle.name})</span>
                  </button>
                  <label className="ref-btn-steel font-mono-tech inline-flex cursor-pointer items-center gap-1.5 px-3 py-2 text-[10px] tracking-wider uppercase">
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>Browse Folder</span>
                    <input
                      type="file"
                      multiple
                      {...FOLDER_INPUT_PROPS}
                      onChange={(e) => void handleFolderSelected(e)}
                      disabled={isScanning}
                      className="sr-only"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={isScanning}
                    onClick={() => void handleForgetFolder()}
                    title="Forget remembered folder"
                    className="font-mono-tech inline-flex items-center gap-1 px-2 py-2 text-[10px] tracking-wider text-[#6E7685] uppercase transition hover:text-[#E6E8EC]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </>
              ) : (
                <>
                  <label className="ref-btn-olive font-mono-tech inline-flex cursor-pointer items-center gap-2 px-4 py-2 text-[10px] tracking-wider uppercase">
                    <FolderOpen className="h-4 w-4" />
                    <span>Select logbackups Folder</span>
                    <input
                      type="file"
                      multiple
                      {...FOLDER_INPUT_PROPS}
                      onChange={(e) => void handleFolderSelected(e)}
                      disabled={isScanning}
                      className="sr-only"
                    />
                  </label>
                  {supportsDirectoryPicker && (
                    <button
                      type="button"
                      disabled={isScanning}
                      onClick={() => void handlePickFolderViaApi()}
                      title="Link a folder outside C:\Program Files (e.g. D:\Games\StarCitizen) for 1-click Quick Re-Scan"
                      className="ref-btn-steel font-mono-tech inline-flex items-center gap-1.5 px-3 py-2 text-[10px] tracking-wider uppercase disabled:opacity-60"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Link for 1-Click</span>
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={() => void handleCopyPath()}
                className="ref-btn-steel font-mono-tech inline-flex items-center gap-1.5 px-3 py-2 text-[10px] tracking-wider uppercase"
              >
                {copiedPath ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#9DA938]" />
                    <span>COPIED</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>COPY PATH</span>
                  </>
                )}
              </button>
            </div>

            <p className="font-mono-tech mt-3 rounded-[2px] border border-[#2B323E] bg-[#131519] px-3 py-1.5 break-all text-[10px] text-[#8B929E]">
              {DEFAULT_LOGBACKUPS_PATH}
            </p>

            {isScanning && scanningProgress && (
              <div className="font-mono-tech mt-4 flex items-center gap-2 text-xs text-[#DCE67A]">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                <span className="truncate">
                  SCANNING {scanningProgress.scannedFiles + 1} / {scanningProgress.totalFiles}:{' '}
                  {scanningProgress.currentFile}
                </span>
              </div>
            )}

            {/* What's New Report */}
            {scanSummary && (
              <div className="mt-4 space-y-3 border-t border-[#2B323E] pt-4">
                {scanSummary.newCount > 0 ? (
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-mono-tech flex items-center gap-1.5 text-xs font-bold text-[#DCE67A] uppercase">
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>
                          +{scanSummary.newCount} NEW SCHEMATIC
                          {scanSummary.newCount === 1 ? '' : 'S'} FOUND
                        </span>
                      </div>
                      <span className="font-mono-tech text-[10px] text-[#6E7685] uppercase">
                        {scanSummary.filesScanned} FILES · {scanSummary.matchedCount} MATCHED
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {newlyFoundIds.map((bpId) => {
                        const bp = catalogById.get(bpId);
                        if (!bp) return null;
                        const isWishlisted = (wishlistByBpId.get(bpId)?.length ?? 0) > 0;
                        return (
                          <span
                            key={bpId}
                            className={`font-mono-tech inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[10px] font-bold ${
                              isWishlisted
                                ? 'border-[#C86428] bg-[#C86428]/20 text-[#FFD7BE]'
                                : 'border-[#9DA938] bg-[#9DA938]/20 text-[#E4EE88]'
                            }`}
                          >
                            {isWishlisted && (
                              <BookmarkCheck className="h-3.5 w-3.5 text-[#F2A679]" />
                            )}
                            <span>{bp.name}</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <p className="font-mono-tech text-[11px] text-[#8B929E]">
                    SCANNED {scanSummary.filesScanned} LOG FILE
                    {scanSummary.filesScanned === 1 ? '' : 'S'} ({scanSummary.matchedCount}{' '}
                    MATCHED) — NO NEW SCHEMATICS.
                  </p>
                )}

                {newWishlistMatches.length > 0 && (
                  <div className="rounded-[2px] border border-[#C86428] bg-[#C86428]/15 px-3.5 py-2.5 text-xs text-[#FFD7BE]">
                    <div className="font-mono-tech flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-[#F2A679] uppercase">
                      <BookmarkCheck className="h-4 w-4 shrink-0" />
                      <span>! ORG WISHLIST MATCH — SAVING AUTO-CONVERTS TO WORK ORDERS</span>
                    </div>
                    <ul className="mt-1.5 space-y-0.5 text-[#FFD7BE]/90">
                      {newWishlistMatches.map((m) => (
                        <li key={m.blueprint.id}>
                          <strong>{m.blueprint.name}</strong> — requested by{' '}
                          {m.requesters.join(', ')}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {unmatchedBlueprints.length > 0 && (
                  <div>
                    <button
                      type="button"
                      onClick={() => setShowUnmatched((v) => !v)}
                      className="font-mono-tech inline-flex items-center gap-1 text-[10px] tracking-wider text-[#8B929E] uppercase hover:text-white"
                    >
                      {showUnmatched ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {unmatchedBlueprints.length} UNCATALOGED LOG{' '}
                        {unmatchedBlueprints.length === 1 ? 'ENTRY' : 'ENTRIES'}
                      </span>
                    </button>
                    {showUnmatched && (
                      <div className="mt-1.5 flex max-h-24 flex-wrap gap-1 overflow-y-auto">
                        {unmatchedBlueprints.map((bp) => (
                          <span
                            key={bp}
                            className="font-mono-tech rounded-[2px] border border-[#2B323E] bg-[#131519] px-2 py-0.5 text-[10px] text-[#8B929E]"
                          >
                            {bp}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {error && <p className="mt-3 text-xs text-rose-300">{error}</p>}
            {saveSuccess && (
              <p className="font-mono-tech mt-3 flex items-center gap-1.5 text-xs font-semibold text-[#9DA938]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{saveSuccess}</span>
              </p>
            )}

            <div className="mt-4 flex items-center justify-between gap-3 border-t border-[#2B323E] pt-4">
              <span className="font-mono-tech text-[11px] text-[#8B929E]">
                {unsavedNewIds.length > 0 ? (
                  <strong className="text-[#DCE67A]">
                    +{unsavedNewIds.length} UNSAVED SCHEMATIC
                    {unsavedNewIds.length === 1 ? '' : 'S'}
                  </strong>
                ) : (
                  `${selectedBlueprintIds.length} UNLOCKED // ${currentUsername || 'PROFILE'}`
                )}
              </span>
              <button
                type="submit"
                disabled={saving || isScanning}
                className="ref-btn-olive font-mono-tech px-4 py-2 text-[10px] tracking-wider uppercase disabled:opacity-60"
              >
                {saving
                  ? 'SAVING...'
                  : unsavedNewIds.length > 0
                    ? `SYNC +${unsavedNewIds.length} NEW`
                    : 'SAVE PROFILE'}
              </button>
            </div>
          </div>
        </section>

        {/* Card 2: Manual Blueprint Checklist */}
        <section className="relative border border-[#525D70]/70 bg-[#17191E]">
          <span className="pointer-events-none absolute -top-px -left-px h-2.5 w-2.5 border-t-2 border-l-2 border-[#B8C0CC]/80" />
          <span className="pointer-events-none absolute -top-px -right-px h-2.5 w-2.5 border-t-2 border-r-2 border-[#B8C0CC]/80" />
          <span className="pointer-events-none absolute -bottom-px -left-px h-2.5 w-2.5 border-b-2 border-l-2 border-[#B8C0CC]/80" />
          <span className="pointer-events-none absolute -right-px -bottom-px h-2.5 w-2.5 border-r-2 border-b-2 border-[#B8C0CC]/80" />

          <div className="px-4 pt-3.5 pb-2">
            <div className="flex items-center gap-3.5">
              <div className="ref-hatch-steel h-3.5 flex-1" />
              <span className="font-display shrink-0 text-xl font-medium tracking-[0.14em] text-[#F0F2F5] uppercase">
                YOUR SCHEMATICS
              </span>
            </div>
            <div className="font-mono-tech mt-1 flex items-center justify-between text-[10px] tracking-[0.12em] text-[#8B929E] uppercase">
              <span>MANUAL OVERRIDE CHECKLIST</span>
              <span>{selectedBlueprintIds.length} UNLOCKED</span>
            </div>
          </div>

          <div className="ref-strip">
            <span>// PERSONAL BLUEPRINT LIBRARY</span>
            <div className="flex items-center gap-2">
              <div className="relative w-44">
                <Search className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-[#6E7685]" />
                <input
                  type="text"
                  value={bpSearch}
                  onChange={(e) => setBpSearch(e.target.value)}
                  placeholder="Filter..."
                  className="ref-input w-full py-0.5 pr-2 pl-6 text-[10px] tracking-normal normal-case placeholder:text-[#5F6673]"
                />
              </div>
              <span className="text-[#B8C0CC]">02</span>
            </div>
          </div>

          <div className="p-3.5">
            <div className="grid max-h-72 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
              {filteredBlueprints.map((item) => {
                const checked = selectedBlueprintIds.includes(item.id);
                const isNew = newlyFoundIds.includes(item.id);
                return (
                  <label
                    key={item.id}
                    className={`flex cursor-pointer items-start gap-2.5 p-2.5 transition ${
                      checked ? 'ref-bp-owned' : 'ref-bp-unowned'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleBlueprint(item.id)}
                      className="sr-only"
                    />
                    <span className="mt-0.5 shrink-0 text-[#9DA938]">
                      {checked ? (
                        <CheckSquare className="h-4 w-4" />
                      ) : (
                        <Square className="h-4 w-4 text-[#525D70]" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`font-display text-sm font-semibold tracking-[0.06em] uppercase ${
                            checked ? 'text-[#E6E8EC]' : 'text-[#7C828D]'
                          }`}
                        >
                          {item.name}
                        </span>
                        {isNew && (
                          <span className="font-mono-tech rounded-[2px] bg-[#9DA938] px-1.5 py-0.5 text-[9px] font-bold text-[#121316] uppercase">
                            NEW
                          </span>
                        )}
                      </div>
                      <p className="font-mono-tech text-[10px] text-[#6E7685]">
                        {formatBlueprintMeta(item)}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        </section>
      </form>

      {/* Right: Org Blueprint Coverage */}
      <aside className="xl:col-span-5">
        <div className="relative border border-[#525D70]/70 bg-[#17191E]">
          <span className="pointer-events-none absolute -top-px -left-px h-2.5 w-2.5 border-t-2 border-l-2 border-[#B8C0CC]/80" />
          <span className="pointer-events-none absolute -top-px -right-px h-2.5 w-2.5 border-t-2 border-r-2 border-[#B8C0CC]/80" />
          <span className="pointer-events-none absolute -bottom-px -left-px h-2.5 w-2.5 border-b-2 border-l-2 border-[#B8C0CC]/80" />
          <span className="pointer-events-none absolute -right-px -bottom-px h-2.5 w-2.5 border-r-2 border-b-2 border-[#B8C0CC]/80" />

          <div className="px-4 pt-3.5 pb-2">
            <div className="flex items-center gap-3.5">
              <div className="ref-hatch-steel h-3.5 flex-1" />
              <span className="font-display shrink-0 text-xl font-medium tracking-[0.14em] text-[#F0F2F5] uppercase">
                ORG COVERAGE
              </span>
            </div>
            <div className="font-mono-tech mt-1 flex items-center justify-between text-[10px] tracking-[0.12em] text-[#8B929E] uppercase">
              <span>ROSTER CAPABILITY MATRIX</span>
              <span>
                {coveredCount} / {catalog.length} COVERED
              </span>
            </div>
          </div>

          <div className="ref-strip">
            <span>// HOLDERS BY SCHEMATIC</span>
            <span className="text-[#DCE67A]">{miners.length} CRAFTER(S)</span>
          </div>

          <div className="p-3.5">
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6E7685]" />
              <input
                type="text"
                value={coverageSearch}
                onChange={(e) => setCoverageSearch(e.target.value)}
                placeholder="Search org blueprint coverage..."
                className="ref-input w-full py-1.5 pr-2 pl-8 text-xs placeholder:text-[#5F6673]"
              />
            </div>

            <div className="max-h-[600px] space-y-1.5 overflow-y-auto pr-1">
              {filteredCoverage.map((item) => {
                const holders = holdersByBlueprint.get(item.id) ?? [];
                return (
                  <div
                    key={item.id}
                    className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 ${
                      holders.length > 0 ? 'ref-bp-owned' : 'ref-bp-unowned'
                    }`}
                  >
                    <div className="min-w-0">
                      <div
                        className={`font-display text-sm font-semibold tracking-[0.06em] uppercase ${
                          holders.length > 0 ? 'text-[#E6E8EC]' : 'text-[#6E7685]'
                        }`}
                      >
                        {item.name}
                      </div>
                      <div className="font-mono-tech text-[10px] text-[#5F6673]">
                        {formatBlueprintMeta(item)}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {holders.length === 0 ? (
                        <span className="font-mono-tech text-[10px] text-[#5F6673] uppercase">
                          UNOWNED
                        </span>
                      ) : (
                        holders.map((holder) => {
                          const isSelf =
                            currentUsername &&
                            holder.name.trim().toLowerCase() ===
                              currentUsername.trim().toLowerCase();
                          return (
                            <span
                              key={holder.id}
                              className="font-mono-tech inline-flex items-center gap-1 rounded-[2px] border border-[#9DA938]/60 bg-[#9DA938]/20 px-2 py-0.5 text-[10px] font-bold text-[#DCE67A]"
                            >
                              <span>{holder.name}</span>
                              {isSelf && (
                                <button
                                  type="button"
                                  title={`Remove ${item.name} from your blueprints`}
                                  onClick={() => void onRemoveMinerBlueprint(holder.id, item.id)}
                                  className="text-[#DCE67A]/70 hover:text-[#DF857D]"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              )}
                            </span>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}

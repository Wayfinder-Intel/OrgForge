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
  Search,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import type { BlueprintItem, MinerProfile, RegisterMinerInput, WishlistEntry } from '../types/ops';
import { formatBlueprintMeta } from '../utils/blueprintCopy';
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

  async function handleFolderSelected(e: ChangeEvent<HTMLInputElement>) {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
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
      e.target.value = '';
    }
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
        <section className="belt-panel relative overflow-hidden">
          <div className="belt-hazard-stripe w-full" />
          <div className="belt-bar">
            <span className="flex items-center gap-2 text-[#EFE9DD]">
              <span className="belt-led bg-[#A3E635]" />
              LOCAL LOG SYNC
            </span>
            <span className="inline-flex items-center gap-1 text-[#A3E635]">
              <Lock className="h-3 w-3" />
              CLIENT-ONLY
            </span>
          </div>

          <div className="p-5">
            <p className="text-xs leading-relaxed text-[#9B8F80]">
              Select your Star Citizen{' '}
              <code className="font-mono-tech text-[#F97316]">logbackups</code> folder to detect
              newly unlocked schematics. Additive sync only — existing schematics are never removed.
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <label className="belt-btn-ochre font-mono-tech inline-flex cursor-pointer items-center gap-2 px-4 py-2 text-[10px] tracking-wider uppercase">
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

              <button
                type="button"
                onClick={() => void handleCopyPath()}
                className="belt-btn-ghost font-mono-tech inline-flex items-center gap-1.5 px-3 py-2 text-[10px] font-bold tracking-wider uppercase"
              >
                {copiedPath ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#A3E635]" />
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

            <p className="font-mono-tech mt-3 rounded-[2px] border border-[#D6BD9E]/15 bg-[#0E0C0A] px-3 py-1.5 break-all text-[10px] text-[#9B8F80]">
              {DEFAULT_LOGBACKUPS_PATH}
            </p>

            {isScanning && scanningProgress && (
              <div className="font-mono-tech mt-4 flex items-center gap-2 text-xs text-[#FDE047]">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                <span className="truncate">
                  SCANNING {scanningProgress.scannedFiles + 1} / {scanningProgress.totalFiles}:{' '}
                  {scanningProgress.currentFile}
                </span>
              </div>
            )}

            {/* What's New Report */}
            {scanSummary && (
              <div className="mt-4 space-y-3 border-t border-[#D6BD9E]/15 pt-4">
                {scanSummary.newCount > 0 ? (
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-mono-tech flex items-center gap-1.5 text-xs font-bold text-[#A3E635] uppercase">
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>
                          +{scanSummary.newCount} NEW SCHEMATIC
                          {scanSummary.newCount === 1 ? '' : 'S'} FOUND
                        </span>
                      </div>
                      <span className="font-mono-tech text-[10px] text-[#786D60] uppercase">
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
                                ? 'border-[#EAB308]/60 bg-[#EAB308]/15 text-[#FEF08A]'
                                : 'border-[#84CC16]/50 bg-[#84CC16]/15 text-[#D9F99D]'
                            }`}
                          >
                            {isWishlisted && (
                              <BookmarkCheck className="h-3.5 w-3.5 text-[#FDE047]" />
                            )}
                            <span>{bp.name}</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <p className="font-mono-tech text-[11px] text-[#9B8F80]">
                    SCANNED {scanSummary.filesScanned} LOG FILE
                    {scanSummary.filesScanned === 1 ? '' : 'S'} ({scanSummary.matchedCount}{' '}
                    MATCHED) — NO NEW SCHEMATICS.
                  </p>
                )}

                {newWishlistMatches.length > 0 && (
                  <div className="rounded-[2px] border border-[#EAB308]/50 bg-[#EAB308]/12 px-3.5 py-2.5 text-xs text-[#FEF08A]">
                    <div className="font-mono-tech flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-[#FDE047] uppercase">
                      <BookmarkCheck className="h-4 w-4 shrink-0" />
                      <span>! CREW WISHLIST MATCH — SAVING AUTO-CONVERTS TO LOGBOOK JOBS</span>
                    </div>
                    <ul className="mt-1.5 space-y-0.5 text-[#FEF08A]/90">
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
                      className="font-mono-tech inline-flex items-center gap-1 text-[10px] tracking-wider text-[#9B8F80] uppercase hover:text-[#EFE9DD]"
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
                            className="font-mono-tech rounded-[2px] border border-[#D6BD9E]/15 bg-[#0E0C0A] px-2 py-0.5 text-[10px] text-[#9B8F80]"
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
              <p className="font-mono-tech mt-3 flex items-center gap-1.5 text-xs font-semibold text-[#A3E635]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{saveSuccess}</span>
              </p>
            )}

            <div className="mt-4 flex items-center justify-between gap-3 border-t border-[#D6BD9E]/15 pt-4">
              <span className="font-mono-tech text-[11px] text-[#9B8F80]">
                {unsavedNewIds.length > 0 ? (
                  <strong className="text-[#A3E635]">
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
                className="belt-btn-rust font-mono-tech px-4 py-2 text-[10px] tracking-wider uppercase disabled:opacity-60"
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
        <section className="belt-panel overflow-hidden">
          <div className="belt-bar">
            <span className="text-[#EFE9DD]">YOUR SCHEMATICS [{selectedBlueprintIds.length}]</span>
            <div className="relative w-44">
              <Search className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-[#786D60]" />
              <input
                type="text"
                value={bpSearch}
                onChange={(e) => setBpSearch(e.target.value)}
                placeholder="Filter..."
                className="belt-input w-full py-0.5 pr-2 pl-6 text-[10px] tracking-normal normal-case placeholder:text-[#574E44]"
              />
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
                      checked ? 'belt-bp-owned' : 'belt-bp-unowned'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleBlueprint(item.id)}
                      className="sr-only"
                    />
                    <span className="mt-0.5 shrink-0 text-[#A3E635]">
                      {checked ? (
                        <CheckSquare className="h-4 w-4" />
                      ) : (
                        <Square className="h-4 w-4 text-[#574E44]" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`font-display text-sm font-bold tracking-[0.06em] uppercase ${
                            checked ? 'text-[#EFE9DD]' : 'text-[#8C8073]'
                          }`}
                        >
                          {item.name}
                        </span>
                        {isNew && (
                          <span className="font-mono-tech rounded-[2px] bg-[#84CC16] px-1.5 py-0.5 text-[9px] font-bold text-[#0B0907] uppercase">
                            NEW
                          </span>
                        )}
                      </div>
                      <p className="font-mono-tech text-[10px] text-[#786D60]">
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
        <div className="belt-panel overflow-hidden">
          <div className="belt-bar">
            <span className="text-[#EFE9DD]">
              CREW COVERAGE · {coveredCount}/{catalog.length}
            </span>
            <span className="text-[#A3E635]">{miners.length} CRAFTER(S)</span>
          </div>

          <div className="p-3.5">
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#786D60]" />
              <input
                type="text"
                value={coverageSearch}
                onChange={(e) => setCoverageSearch(e.target.value)}
                placeholder="Search crew blueprint coverage..."
                className="belt-input w-full py-1.5 pr-2 pl-8 text-xs placeholder:text-[#574E44]"
              />
            </div>

            <div className="max-h-[600px] space-y-1.5 overflow-y-auto pr-1">
              {filteredCoverage.map((item) => {
                const holders = holdersByBlueprint.get(item.id) ?? [];
                return (
                  <div
                    key={item.id}
                    className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 ${
                      holders.length > 0 ? 'belt-bp-owned' : 'belt-bp-unowned'
                    }`}
                  >
                    <div className="min-w-0">
                      <div
                        className={`font-display text-sm font-bold tracking-[0.06em] uppercase ${
                          holders.length > 0 ? 'text-[#EFE9DD]' : 'text-[#786D60]'
                        }`}
                      >
                        {item.name}
                      </div>
                      <div className="font-mono-tech text-[10px] text-[#574E44]">
                        {formatBlueprintMeta(item)}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {holders.length === 0 ? (
                        <span className="font-mono-tech text-[10px] text-[#574E44] uppercase">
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
                              className="font-mono-tech inline-flex items-center gap-1 rounded-[2px] border border-[#84CC16]/50 bg-[#84CC16]/15 px-2 py-0.5 text-[10px] font-bold text-[#BEF264]"
                            >
                              <span>{holder.name}</span>
                              {isSelf && (
                                <button
                                  type="button"
                                  title={`Remove ${item.name} from your blueprints`}
                                  onClick={() => void onRemoveMinerBlueprint(holder.id, item.id)}
                                  className="text-[#BEF264]/70 hover:text-rose-300"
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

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
        <section className="exp-glass relative overflow-hidden">
          <div className="exp-bar">
            <span className="flex items-center gap-2">
              <span className="optical-dot bg-teal-300 text-teal-300" />
              LOCAL LOG SYNC
            </span>
            <span className="inline-flex items-center gap-1 text-teal-300/90">
              <Lock className="h-3 w-3" />
              CLIENT-ONLY
            </span>
          </div>

          <div className="p-5">
            <p className="text-xs leading-relaxed text-sky-100/60">
              Select your Star Citizen{' '}
              <code className="font-mono-tech text-sky-300">logbackups</code> folder to detect
              newly unlocked schematics. Additive sync only — existing schematics are never removed.
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <label className="exp-btn-amber font-mono-tech inline-flex cursor-pointer items-center gap-2 px-4 py-2 text-[10px] font-medium tracking-[0.14em] uppercase">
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
                className="exp-btn-ghost font-mono-tech inline-flex items-center gap-1.5 px-3 py-2 text-[10px] tracking-[0.14em] uppercase"
              >
                {copiedPath ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-teal-300" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy Path</span>
                  </>
                )}
              </button>
            </div>

            <p className="exp-pane font-mono-tech mt-3 px-3 py-1.5 break-all text-[10px] text-sky-200/55">
              {DEFAULT_LOGBACKUPS_PATH}
            </p>

            {isScanning && scanningProgress && (
              <div className="font-mono-tech mt-4 flex items-center gap-2 text-xs text-[#FFB07C]">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                <span className="truncate">
                  Scanning {scanningProgress.scannedFiles + 1} / {scanningProgress.totalFiles}:{' '}
                  {scanningProgress.currentFile}
                </span>
              </div>
            )}

            {/* What's New Report */}
            {scanSummary && (
              <div className="mt-4 space-y-3 border-t border-sky-200/10 pt-4">
                {scanSummary.newCount > 0 ? (
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-mono-tech flex items-center gap-1.5 text-xs text-teal-300 uppercase">
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>
                          +{scanSummary.newCount} new schematic
                          {scanSummary.newCount === 1 ? '' : 's'} detected
                        </span>
                      </div>
                      <span className="font-mono-tech text-[10px] text-sky-200/45 uppercase">
                        {scanSummary.filesScanned} files · {scanSummary.matchedCount} matched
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
                            className={`font-mono-tech inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] ${
                              isWishlisted
                                ? 'border-[#FF8A3D]/50 bg-[#FF8A3D]/15 text-[#FFC196]'
                                : 'border-teal-300/40 bg-teal-400/10 text-teal-200'
                            }`}
                          >
                            {isWishlisted && (
                              <BookmarkCheck className="h-3.5 w-3.5 text-[#FFB07C]" />
                            )}
                            <span>{bp.name}</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <p className="font-mono-tech text-[11px] text-sky-200/55">
                    Scanned {scanSummary.filesScanned} log file
                    {scanSummary.filesScanned === 1 ? '' : 's'} ({scanSummary.matchedCount}{' '}
                    matched) — no new schematics since last sync.
                  </p>
                )}

                {newWishlistMatches.length > 0 && (
                  <div className="rounded border border-[#FF8A3D]/40 bg-[#FF8A3D]/10 px-3.5 py-2.5 text-xs text-[#FFE0C8]">
                    <div className="font-mono-tech flex items-center gap-1.5 text-[10px] tracking-[0.14em] text-[#FFB07C] uppercase">
                      <BookmarkCheck className="h-4 w-4 shrink-0" />
                      <span>Org Wishlist Match — Saving auto-converts to Logbook orders</span>
                    </div>
                    <ul className="mt-1.5 space-y-0.5 text-[#FFE0C8]/90">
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
                      className="font-mono-tech inline-flex items-center gap-1 text-[10px] tracking-[0.12em] text-sky-200/55 uppercase hover:text-sky-100"
                    >
                      {showUnmatched ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {unmatchedBlueprints.length} uncataloged log{' '}
                        {unmatchedBlueprints.length === 1 ? 'entry' : 'entries'}
                      </span>
                    </button>
                    {showUnmatched && (
                      <div className="mt-1.5 flex max-h-24 flex-wrap gap-1 overflow-y-auto">
                        {unmatchedBlueprints.map((bp) => (
                          <span
                            key={bp}
                            className="font-mono-tech rounded-full border border-sky-200/15 bg-sky-950/35 px-2 py-0.5 text-[10px] text-sky-200/60"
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
              <p className="font-mono-tech mt-3 flex items-center gap-1.5 text-xs text-teal-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{saveSuccess}</span>
              </p>
            )}

            <div className="mt-4 flex items-center justify-between gap-3 border-t border-sky-200/10 pt-4">
              <span className="font-mono-tech text-[11px] text-sky-200/55">
                {unsavedNewIds.length > 0 ? (
                  <strong className="text-teal-300">
                    +{unsavedNewIds.length} unsaved schematic
                    {unsavedNewIds.length === 1 ? '' : 's'}
                  </strong>
                ) : (
                  `${selectedBlueprintIds.length} unlocked · ${currentUsername || 'profile'}`
                )}
              </span>
              <button
                type="submit"
                disabled={saving || isScanning}
                className="exp-btn-cyan font-mono-tech px-4 py-2 text-[10px] font-medium tracking-[0.16em] uppercase disabled:opacity-60"
              >
                {saving
                  ? 'Saving...'
                  : unsavedNewIds.length > 0
                    ? `Sync +${unsavedNewIds.length} New`
                    : 'Save Profile'}
              </button>
            </div>
          </div>
        </section>

        {/* Card 2: Manual Blueprint Checklist */}
        <section className="exp-glass overflow-hidden">
          <div className="exp-bar">
            <span>YOUR SCHEMATICS ({selectedBlueprintIds.length})</span>
            <div className="relative w-44">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3 w-3 -translate-y-1/2 text-sky-200/40" />
              <input
                type="text"
                value={bpSearch}
                onChange={(e) => setBpSearch(e.target.value)}
                placeholder="Filter..."
                className="exp-input w-full py-1 pr-2 pl-7 text-[10px] tracking-normal normal-case placeholder:text-sky-200/35"
              />
            </div>
          </div>

          <div className="p-4">
            <div className="grid max-h-72 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
              {filteredBlueprints.map((item) => {
                const checked = selectedBlueprintIds.includes(item.id);
                const isNew = newlyFoundIds.includes(item.id);
                return (
                  <label
                    key={item.id}
                    className={`exp-pane flex cursor-pointer items-start gap-2.5 p-2.5 transition ${
                      checked ? 'exp-selected-cyan' : 'hover:border-sky-300/30'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleBlueprint(item.id)}
                      className="sr-only"
                    />
                    <span className="mt-0.5 shrink-0 text-sky-300">
                      {checked ? (
                        <CheckSquare className="h-4 w-4" />
                      ) : (
                        <Square className="h-4 w-4 text-sky-200/30" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-display text-sm font-medium tracking-[0.06em] text-[#F0F9FF] uppercase">
                          {item.name}
                        </span>
                        {isNew && (
                          <span className="font-mono-tech rounded-full bg-teal-400/15 px-1.5 py-0.5 text-[9px] text-teal-300 uppercase">
                            New
                          </span>
                        )}
                      </div>
                      <p className="font-mono-tech text-[10px] text-sky-200/50">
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
        <div className="exp-glass overflow-hidden">
          <div className="exp-bar">
            <span>
              ORG COVERAGE · {coveredCount}/{catalog.length}
            </span>
            <span className="text-sky-300/80">{miners.length} crafter(s)</span>
          </div>

          <div className="p-4">
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-sky-200/40" />
              <input
                type="text"
                value={coverageSearch}
                onChange={(e) => setCoverageSearch(e.target.value)}
                placeholder="Search org blueprint coverage..."
                className="exp-input w-full py-1.5 pr-3 pl-9 text-xs placeholder:text-sky-200/35"
              />
            </div>

            <div className="max-h-[600px] divide-y divide-sky-200/10 overflow-y-auto pr-1">
              {filteredCoverage.map((item) => {
                const holders = holdersByBlueprint.get(item.id) ?? [];
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="font-display text-sm font-medium tracking-[0.06em] text-[#F0F9FF] uppercase">
                        {item.name}
                      </div>
                      <div className="font-mono-tech text-[10px] text-sky-200/45">
                        {formatBlueprintMeta(item)}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {holders.length === 0 ? (
                        <span className="font-mono-tech text-[10px] text-sky-200/30 uppercase">
                          Unowned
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
                              className="font-mono-tech inline-flex items-center gap-1 rounded-full border border-sky-300/35 bg-sky-300/10 px-2 py-0.5 text-[10px] text-sky-200"
                            >
                              <span>{holder.name}</span>
                              {isSelf && (
                                <button
                                  type="button"
                                  title={`Remove ${item.name} from your blueprints`}
                                  onClick={() => void onRemoveMinerBlueprint(holder.id, item.id)}
                                  className="text-sky-200/60 hover:text-rose-300"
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

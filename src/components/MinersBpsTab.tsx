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
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Left: Streamlined Log Sync & Your Blueprints */}
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5 xl:col-span-7">
        {/* Card 1: Scan Game Logs (clean, flat, no nested boxes) */}
        <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-100">Sync Blueprints from Logs</h2>
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
              <Lock className="h-3 w-3" />
              Read locally in browser
            </span>
          </div>

          <p className="mt-1 text-xs text-slate-400">
            Select your Star Citizen <code className="text-slate-300">logbackups</code> folder to
            detect newly unlocked blueprints. Scans only add blueprints and never remove existing
            ones.
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400">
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-300 hover:border-slate-600 hover:text-white"
            >
              {copiedPath ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Path Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Default Path</span>
                </>
              )}
            </button>
          </div>

          <p className="font-mono-tech mt-2 break-all text-[11px] text-slate-500">
            {DEFAULT_LOGBACKUPS_PATH}
          </p>

          {isScanning && scanningProgress && (
            <div className="mt-4 flex items-center gap-2 text-xs text-amber-300">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              <span className="truncate">
                Scanning {scanningProgress.scannedFiles + 1} / {scanningProgress.totalFiles}:{' '}
                {scanningProgress.currentFile}
              </span>
            </div>
          )}

          {/* What's New Report */}
          {scanSummary && (
            <div className="mt-4 space-y-3 border-t border-slate-800 pt-4">
              {scanSummary.newCount > 0 ? (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-sm font-semibold text-emerald-300">
                      <Sparkles className="h-4 w-4" />
                      <span>
                        What&rsquo;s New: {scanSummary.newCount} new blueprint
                        {scanSummary.newCount === 1 ? '' : 's'} found!
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500">
                      {scanSummary.filesScanned} log file{scanSummary.filesScanned === 1 ? '' : 's'}{' '}
                      · {scanSummary.matchedCount} total matched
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
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium ${
                            isWishlisted
                              ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                          }`}
                        >
                          {isWishlisted && <BookmarkCheck className="h-3.5 w-3.5 text-amber-300" />}
                          <span>{bp.name}</span>
                        </span>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-300">
                  Scanned {scanSummary.filesScanned} log file
                  {scanSummary.filesScanned === 1 ? '' : 's'} ({scanSummary.matchedCount} matched) —
                  no new blueprints since your last save.
                </p>
              )}

              {/* Wishlist Matches Callout */}
              {newWishlistMatches.length > 0 && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-100">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-200">
                    <BookmarkCheck className="h-4 w-4 shrink-0" />
                    <span>
                      Matches Org Wishlist! Saving will auto-convert{' '}
                      {newWishlistMatches.length === 1 ? 'this wish' : 'these wishes'} into Logbook
                      orders and notify{' '}
                      {newWishlistMatches.length === 1 ? 'your teammate' : 'your teammates'}:
                    </span>
                  </div>
                  <ul className="mt-1.5 space-y-0.5 text-amber-100/90">
                    {newWishlistMatches.map((m) => (
                      <li key={m.blueprint.id}>
                        <strong>{m.blueprint.name}</strong> — wishlisted by{' '}
                        {m.requesters.join(', ')}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Optional collapsible unmatched entries */}
              {unmatchedBlueprints.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowUnmatched((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200"
                  >
                    {showUnmatched ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {unmatchedBlueprints.length} other log{' '}
                      {unmatchedBlueprints.length === 1 ? 'entry' : 'entries'} outside org catalog
                    </span>
                  </button>
                  {showUnmatched && (
                    <div className="mt-1.5 flex max-h-24 flex-wrap gap-1 overflow-y-auto">
                      {unmatchedBlueprints.map((bp) => (
                        <span
                          key={bp}
                          className="rounded border border-slate-800 bg-slate-950 px-2 py-0.5 text-[11px] text-slate-400"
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
            <p className="mt-3 flex items-center gap-1.5 text-xs text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{saveSuccess}</span>
            </p>
          )}

          <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-800 pt-4">
            <span className="text-xs text-slate-400">
              {unsavedNewIds.length > 0 ? (
                <strong className="text-emerald-300">
                  {unsavedNewIds.length} unsaved new blueprint
                  {unsavedNewIds.length === 1 ? '' : 's'}
                </strong>
              ) : (
                `${selectedBlueprintIds.length} unlocked on ${currentUsername || 'your profile'}`
              )}
            </span>
            <button
              type="submit"
              disabled={saving || isScanning}
              className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-60"
            >
              {saving
                ? 'Saving...'
                : unsavedNewIds.length > 0
                  ? `Save ${unsavedNewIds.length} New Blueprint${unsavedNewIds.length === 1 ? '' : 's'}`
                  : 'Save Blueprints'}
            </button>
          </div>
        </section>

        {/* Card 2: Manual Blueprint Checklist */}
        <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Your Blueprints ({selectedBlueprintIds.length})
              </h3>
              <p className="text-xs text-slate-400">
                Manually tick any blueprint you can craft, or use the log scanner above.
              </p>
            </div>
            <div className="relative w-52">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={bpSearch}
                onChange={(e) => setBpSearch(e.target.value)}
                placeholder="Filter blueprints..."
                className="w-full rounded-md border border-slate-800 bg-slate-950 py-1.5 pr-2 pl-7 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid max-h-72 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
            {filteredBlueprints.map((item) => {
              const checked = selectedBlueprintIds.includes(item.id);
              const isNew = newlyFoundIds.includes(item.id);
              return (
                <label
                  key={item.id}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 transition ${
                    checked
                      ? 'border-sky-500/50 bg-sky-500/10'
                      : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleBlueprint(item.id)}
                    className="sr-only"
                  />
                  <span className="mt-0.5 shrink-0 text-sky-400">
                    {checked ? (
                      <CheckSquare className="h-4 w-4" />
                    ) : (
                      <Square className="h-4 w-4 text-slate-600" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-medium text-slate-100">{item.name}</span>
                      {isNew && (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                          New
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400">{formatBlueprintMeta(item)}</p>
                  </div>
                </label>
              );
            })}
          </div>
        </section>
      </form>

      {/* Right: Org Blueprint Coverage */}
      <aside className="xl:col-span-5">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Org Blueprint Coverage</h2>
              <p className="text-xs text-slate-400">
                {coveredCount} / {catalog.length} blueprints covered across {miners.length} crafter
                {miners.length === 1 ? '' : 's'}
              </p>
            </div>
            <div className="relative w-44">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={coverageSearch}
                onChange={(e) => setCoverageSearch(e.target.value)}
                placeholder="Search coverage..."
                className="w-full rounded-md border border-slate-800 bg-slate-950 py-1 pr-2 pl-7 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-3 max-h-[600px] space-y-2 overflow-y-auto pr-1">
            {filteredCoverage.map((item) => {
              const holders = holdersByBlueprint.get(item.id) ?? [];
              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/90 bg-slate-950/60 px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100">{item.name}</div>
                    <div className="text-[11px] text-slate-500">{formatBlueprintMeta(item)}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {holders.length === 0 ? (
                      <span className="text-[11px] text-slate-600">Unowned</span>
                    ) : (
                      holders.map((holder) => {
                        const isSelf =
                          currentUsername &&
                          holder.name.trim().toLowerCase() ===
                            currentUsername.trim().toLowerCase();
                        return (
                          <span
                            key={holder.id}
                            className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300"
                          >
                            <span>{holder.name}</span>
                            {isSelf && (
                              <button
                                type="button"
                                title={`Remove ${item.name} from your blueprints`}
                                onClick={() => void onRemoveMinerBlueprint(holder.id, item.id)}
                                className="text-emerald-300/70 hover:text-rose-300"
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
      </aside>
    </div>
  );
}

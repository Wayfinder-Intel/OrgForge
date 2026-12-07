import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  CheckSquare,
  Copy,
  FolderOpen,
  Loader2,
  Lock,
  Search,
  Square,
  X,
} from 'lucide-react';
import type { BlueprintItem, MinerProfile, RegisterMinerInput } from '../types/ops';
import { formatBlueprintMeta } from '../utils/blueprintCopy';
import {
  scanLogFiles,
  type LogParseResult,
  type ReconciledBlueprint,
  type ScanProgress,
} from '../utils/logParser';

const DEFAULT_LOGBACKUPS_PATH =
  'C:\\Program Files\\Roberts Space Industries\\StarCitizen\\LIVE\\logbackups';

interface MinersBpsTabProps {
  catalog: BlueprintItem[];
  miners: MinerProfile[];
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

  const [usernameInput, setUsernameInput] = useState(currentUsername);
  const [selectedBlueprintIds, setSelectedBlueprintIds] = useState<string[]>(
    currentMiner?.blueprintIds ?? [],
  );
  const [bpSearch, setBpSearch] = useState('');
  const [coverageSearch, setCoverageSearch] = useState('');
  const [detectedTerms, setDetectedTerms] = useState<Record<string, string[]>>({});
  const [reconciledEntries, setReconciledEntries] = useState<ReconciledBlueprint[]>([]);
  const [unmatchedBlueprints, setUnmatchedBlueprints] = useState<string[]>([]);
  const [ingestSummary, setIngestSummary] = useState<{
    totalIdentified: number;
    matchedCount: number;
    newlyAddedCount: number;
    unmatchedCount: number;
    filesScanned: number;
    sourceLabel: string;
  } | null>(null);
  const [scanningProgress, setScanningProgress] = useState<ScanProgress | null>(null);
  const [copiedPath, setCopiedPath] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setUsernameInput(currentUsername);
    setSelectedBlueprintIds(currentMiner?.blueprintIds ?? []);
    setDetectedTerms({});
    setReconciledEntries([]);
    setUnmatchedBlueprints([]);
    setIngestSummary(null);
    setSaveSuccess(null);
  }, [currentUsername, currentMiner?.id]);

  const holdersByBlueprint = useMemo(() => {
    const map = new Map<string, MinerProfile[]>();
    for (const item of catalog) {
      map.set(item.id, []);
    }
    for (const miner of miners) {
      for (const bpId of miner.blueprintIds) {
        map.get(bpId)?.push(miner);
      }
    }
    return map;
  }, [catalog, miners]);

  const filteredBlueprints = useMemo(() => {
    const q = bpSearch.trim().toLowerCase();
    return catalog
      .filter((item) => {
        if (!q) return true;
        return `${item.name} ${formatBlueprintMeta(item)}`.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const aChecked = selectedBlueprintIds.includes(a.id) ? 0 : 1;
        const bChecked = selectedBlueprintIds.includes(b.id) ? 0 : 1;
        if (aChecked !== bChecked) return aChecked - bChecked;
        return a.name.localeCompare(b.name);
      });
  }, [catalog, bpSearch, selectedBlueprintIds]);

  const filteredCoverage = useMemo(() => {
    const q = coverageSearch.trim().toLowerCase();
    return catalog
      .filter((item) => {
        if (!q) return true;
        return `${item.name} ${item.category}`.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const aCount = holdersByBlueprint.get(a.id)?.length ?? 0;
        const bCount = holdersByBlueprint.get(b.id)?.length ?? 0;
        if (aCount !== bCount) return bCount - aCount;
        return a.name.localeCompare(b.name);
      });
  }, [catalog, coverageSearch, holdersByBlueprint]);

  function applyParseResult(result: LogParseResult, sourceLabel: string) {
    setDetectedTerms((prev) => ({ ...prev, ...result.matchedTerms }));
    setReconciledEntries(result.reconciled);
    setUnmatchedBlueprints(result.unmatchedBlueprints);
    setSaveSuccess(null);

    const existingSet = new Set(selectedBlueprintIds);
    const newlyAddedCount = result.matchedIds.filter((id) => !existingSet.has(id)).length;
    const totalIdentified = Math.max(
      result.rawBlueprintCount,
      result.reconciled.length + result.unmatchedBlueprints.length,
    );

    if (result.matchedIds.length > 0) {
      setSelectedBlueprintIds((prev) =>
        Array.from(new Set([...prev, ...result.matchedIds])),
      );
    }

    setIngestSummary({
      totalIdentified,
      matchedCount: result.matchedIds.length,
      newlyAddedCount,
      unmatchedCount: result.unmatchedBlueprints.length,
      filesScanned: result.filesScanned,
      sourceLabel,
    });

    if (!currentUsername && !usernameInput.trim() && result.detectedHandle) {
      setUsernameInput(result.detectedHandle);
    }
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
      applyParseResult(result, `logbackups folder (${result.filesScanned} logs)`);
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

    const targetName = (currentUsername || usernameInput).trim();
    if (!targetName) {
      setError('Enter your username first.');
      return;
    }

    setSaving(true);
    try {
      const saved = await onSaveMiner({
        name: targetName,
        blueprintIds: selectedBlueprintIds,
      });
      setSelectedBlueprintIds(saved.blueprintIds);
      setSaveSuccess(
        `Saved blueprints for ${saved.name} (${saved.blueprintIds.length} unlocked).`,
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
      {/* Left: Crafter Log Sync */}
      <section className="xl:col-span-7">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Crafter Admin — Blueprint Log Sync
              </h2>
              <p className="text-xs text-slate-400">
                Scan your Star Citizen <code className="text-slate-300">logbackups</code> folder to
                add unlocked blueprints. Scans are additive and never remove existing blueprints.
              </p>
            </div>
            {currentUsername && (
              <span className="rounded-md bg-slate-800 px-2.5 py-1 text-xs text-slate-300">
                Updating <strong className="text-slate-100">{currentUsername}</strong>
              </span>
            )}
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
            {!currentUsername && (
              <div>
                <label
                  htmlFor="tab-miner-name"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Your Username
                </label>
                <input
                  id="tab-miner-name"
                  type="text"
                  required
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="Enter your username (e.g. TinyPirate)"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>
            )}

            {/* Client-side logbackups folder scanner + path guide */}
            <div className="rounded-lg border border-slate-800 bg-slate-950 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-200">
                  Scan Star Citizen Log Folder (<code className="text-sky-300">Received Blueprint:</code>)
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                  <Lock className="h-3 w-3" />
                  Read locally in browser (never uploaded)
                </span>
              </div>

              <div className="mt-2.5 rounded-md border border-slate-800/80 bg-slate-900/70 p-2.5 text-xs text-slate-400">
                <div className="font-medium text-slate-300">Where to find your logs:</div>
                <p className="mt-1">
                  Click <strong>Select logbackups Folder</strong> below and navigate to your Star
                  Citizen install folder (default Windows path):
                </p>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded bg-slate-950 px-2.5 py-1.5">
                  <code className="font-mono-tech break-all text-[11px] text-sky-300">
                    {DEFAULT_LOGBACKUPS_PATH}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyPath()}
                    className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300 hover:text-white"
                  >
                    {copiedPath ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Copy path</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-sky-500/20 px-3.5 py-2 text-xs font-semibold text-sky-200 ring-1 ring-sky-500/40 hover:bg-sky-500/30">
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
              </div>

              {isScanning && scanningProgress && (
                <div className="mt-3 flex items-center gap-2 text-xs text-sky-300">
                  <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                  <span className="truncate">
                    Scanning {scanningProgress.scannedFiles + 1} / {scanningProgress.totalFiles}:{' '}
                    {scanningProgress.currentFile}
                  </span>
                </div>
              )}

              {ingestSummary && (
                <div className="mt-3 rounded-lg border border-sky-500/30 bg-slate-900 p-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-sky-200">
                      {ingestSummary.totalIdentified}{' '}
                      {ingestSummary.totalIdentified === 1 ? 'blueprint' : 'blueprints'} identified
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {ingestSummary.filesScanned} file(s) · {ingestSummary.sourceLabel}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-3 text-xs text-slate-300">
                    <span>
                      <strong className="text-emerald-300">{ingestSummary.matchedCount}</strong>{' '}
                      matched to master catalog
                      {ingestSummary.newlyAddedCount > 0
                        ? ` (+${ingestSummary.newlyAddedCount} new)`
                        : ''}
                    </span>
                    {ingestSummary.unmatchedCount > 0 && (
                      <span>
                        <strong className="text-slate-200">{ingestSummary.unmatchedCount}</strong>{' '}
                        outside org catalog
                      </span>
                    )}
                  </div>
                </div>
              )}

              {reconciledEntries.length > 0 && (
                <div className="mt-2.5 border-t border-slate-800 pt-2">
                  <div className="text-[11px] font-medium text-emerald-300">
                    Reconciled against Master Blueprint List ({reconciledEntries.length}):
                  </div>
                  <div className="mt-1 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                    {reconciledEntries.map((entry) => (
                      <span
                        key={`${entry.blueprintId}-${entry.rawName}`}
                        className="rounded border border-emerald-500/30 bg-emerald-950/30 px-2 py-0.5 text-[11px] text-emerald-200"
                      >
                        {entry.rawName} → <strong>{entry.blueprintName}</strong>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {unmatchedBlueprints.length > 0 && (
                <div className="mt-2.5 border-t border-slate-800 pt-2">
                  <div className="text-[11px] text-slate-400">
                    Other blueprints found in logs (not in catalog):
                  </div>
                  <div className="mt-1 flex max-h-24 flex-wrap gap-1 overflow-y-auto">
                    {unmatchedBlueprints.map((bp) => (
                      <span
                        key={bp}
                        className="rounded border border-slate-800 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300"
                      >
                        {bp}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Blueprint Checkboxes (searchable & scrollable for large catalogs) */}
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-300">
                  Unlocked Blueprints ({selectedBlueprintIds.length} selected)
                </span>
                <div className="relative w-48">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={bpSearch}
                    onChange={(e) => setBpSearch(e.target.value)}
                    placeholder="Filter blueprints..."
                    className="w-full rounded-md border border-slate-800 bg-slate-950 py-1 pr-2 pl-7 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid max-h-80 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                {filteredBlueprints.map((item) => {
                  const checked = selectedBlueprintIds.includes(item.id);
                  const detected = detectedTerms[item.id];
                  return (
                    <label
                      key={item.id}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 transition ${
                        checked
                          ? 'border-sky-500/50 bg-sky-500/10'
                          : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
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
                          <span className="text-sm font-medium text-slate-100">
                            {item.name}
                          </span>
                          {detected && (
                            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                              Detected
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400">
                          {formatBlueprintMeta(item)}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {error && <p className="text-xs text-rose-300">{error}</p>}
            {saveSuccess && (
              <p className="flex items-center gap-1.5 text-xs text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{saveSuccess}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={saving || isScanning}
              className="w-full rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save & Update Master Blueprints'}
            </button>
          </form>
        </div>
      </section>

      {/* Right: Master Blueprint Coverage & Crafter Roster */}
      <aside className="space-y-5 xl:col-span-5">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                Master Blueprint Coverage
              </h3>
              <p className="text-[11px] text-slate-400">
                Click <span className="text-slate-200">×</span> next to your own name to remove a
                blueprint added by mistake.
              </p>
            </div>
            <span className="font-mono-tech shrink-0 text-xs text-slate-400">
              {coveredCount}/{catalog.length}
            </span>
          </div>

          <div className="relative mb-2.5">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={coverageSearch}
              onChange={(e) => setCoverageSearch(e.target.value)}
              placeholder="Search coverage..."
              className="w-full rounded-md border border-slate-800 bg-slate-950 py-1.5 pr-2 pl-7 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div className="max-h-[420px] divide-y divide-slate-800 overflow-y-auto pr-1">
            {filteredCoverage.map((item) => {
              const holders = holdersByBlueprint.get(item.id) ?? [];
              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-medium text-slate-100">{item.name}</span>
                    <span className="ml-2 text-slate-500">{item.category}</span>
                  </div>
                  {holders.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1">
                      {holders.map((holder) => {
                        const isCurrentUser =
                          Boolean(currentUsername) &&
                          holder.name.trim().toLowerCase() ===
                            currentUsername.trim().toLowerCase();
                        return (
                          <span
                            key={holder.id}
                            className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300"
                          >
                            <span>{holder.name}</span>
                            {isCurrentUser && (
                              <button
                                type="button"
                                onClick={() => {
                                  void onRemoveMinerBlueprint(holder.id, item.id);
                                  setSelectedBlueprintIds((prev) =>
                                    prev.filter((id) => id !== item.id),
                                  );
                                }}
                                title={`Remove ${item.name} from ${holder.name}`}
                                aria-label={`Remove ${item.name} from ${holder.name}`}
                                className="rounded p-0.5 text-emerald-200/80 hover:bg-rose-500/20 hover:text-rose-200"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  ) : (
                    <span className="text-amber-300">Unclaimed</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <h3 className="mb-3 text-base font-semibold text-slate-100">
            Registered Crafters ({miners.length})
          </h3>
          {miners.length === 0 ? (
            <p className="text-xs text-slate-400">No crafters registered yet.</p>
          ) : (
            <div className="space-y-2">
              {miners.map((miner) => (
                <div
                  key={miner.id}
                  className="rounded-lg border border-slate-800 bg-slate-950/70 p-3"
                >
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-100">{miner.name}</span>
                    <span className="text-xs text-slate-400">
                      {miner.blueprintIds.length} BPs
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}

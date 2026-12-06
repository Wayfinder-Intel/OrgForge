import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  CheckCircle2,
  Download,
  Globe,
  Plus,
  RefreshCw,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import type { BlueprintItem, CatalogSyncResult } from '../types/ops';
import {
  SCUNPACKED_BLUEPRINTS_URL,
  parseCatalogImportText,
  parseCatalogImportWithStats,
} from '../utils/catalogSync';

interface AdminTabProps {
  catalog: BlueprintItem[];
  onSyncCatalog: (incoming: BlueprintItem[]) => Promise<CatalogSyncResult>;
}

export function AdminTab({ catalog, onSyncCatalog }: AdminTabProps) {
  const [stagedItems, setStagedItems] = useState<BlueprintItem[]>([]);
  const [stageLabel, setStageLabel] = useState<string | null>(null);
  const [remoteUrl, setRemoteUrl] = useState(SCUNPACKED_BLUEPRINTS_URL);
  const [onlyObtainable, setOnlyObtainable] = useState(true);
  const [fetchingUrl, setFetchingUrl] = useState(false);
  const [fetchStatus, setFetchStatus] = useState<string | null>(null);
  const [committing, setCommitting] = useState(false);
  const [syncResult, setSyncResult] = useState<CatalogSyncResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Manual quick-add blueprint state
  const [bpName, setBpName] = useState('');
  const [bpCategory, setBpCategory] = useState('Shield Generator');
  const [bpSize, setBpSize] = useState('Size 1');
  const [bpGrade, setBpGrade] = useState('Mil A');
  const [bpDesc, setBpDesc] = useState('');
  const [bpRecommended, setBpRecommended] = useState('');
  const [bpSource, setBpSource] = useState('');

  const diffPreview = useMemo(() => {
    let added = 0;
    let updated = 0;
    for (const item of stagedItems) {
      const exists = catalog.some(
        (c) => c.id === item.id || c.name.trim().toLowerCase() === item.name.trim().toLowerCase(),
      );
      if (exists) updated += 1;
      else added += 1;
    }
    return { added, updated };
  }, [stagedItems, catalog]);

  function handleFileImport(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSyncResult(null);

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = typeof reader.result === 'string' ? reader.result : '';
        const parsed = parseCatalogImportText(text, file.name);
        if (parsed.length === 0) {
          setError(`No valid blueprint entries found in ${file.name}.`);
          return;
        }
        setStagedItems(parsed);
        setStageLabel(file.name);
      } catch (err) {
        setError(err instanceof Error ? err.message : `Failed to parse ${file.name}.`);
      }
    };
    reader.onerror = () => {
      setError('Could not read the selected file locally.');
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  async function handleFetchRemoteUrl(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSyncResult(null);
    setFetchStatus(null);
    const url = remoteUrl.trim();
    if (!url) {
      setError('Enter a raw JSON URL to fetch (or click the scunpacked-data preset).');
      return;
    }

    setFetchingUrl(true);
    setFetchStatus(`Fetching ${url}...`);
    try {
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} fetching ${url}`);
      }
      const text = await res.text();
      const summary = parseCatalogImportWithStats(text, url, { onlyObtainable });
      if (summary.items.length === 0) {
        throw new Error('Remote feed returned 0 valid blueprint entries.');
      }
      setStagedItems(summary.items);
      setStageLabel(url);
      setFetchStatus(
        summary.skippedUnobtainable > 0
          ? `Fetched ${summary.totalInFeed} entries → ${summary.items.length} obtainable in-game (${summary.skippedUnobtainable} unobtainable skipped). Review and click Commit below.`
          : `Fetched ${summary.items.length} blueprint(s) — review and click Commit below.`,
      );
    } catch (err) {
      setFetchStatus(null);
      setError(
        err instanceof Error
          ? `${err.message} (If blocked by CORS or unavailable, download the JSON and upload it via "Upload JSON / CSV".)`
          : 'Failed to fetch remote catalog JSON.',
      );
    } finally {
      setFetchingUrl(false);
    }
  }

  async function handleCommitSync() {
    if (stagedItems.length === 0) return;
    setError(null);
    setCommitting(true);
    try {
      const result = await onSyncCatalog(stagedItems);
      setSyncResult(result);
      setStagedItems([]);
      setStageLabel(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to commit catalog sync.');
    } finally {
      setCommitting(false);
    }
  }

  async function handleManualAdd(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSyncResult(null);

    const cleanName = bpName.trim();
    if (!cleanName) {
      setError('Blueprint name is required.');
      return;
    }

    const parsed = parseCatalogImportText(
      JSON.stringify([
        {
          name: cleanName,
          category: bpCategory.trim() || 'Component',
          size: bpSize.trim() || 'Standard',
          grade: bpGrade.trim() || 'Standard',
          description: bpDesc.trim(),
          recommendedFor: bpRecommended,
          sourceHint: bpSource.trim() || undefined,
        },
      ]),
      'manual.json',
    );

    setCommitting(true);
    try {
      const result = await onSyncCatalog(parsed);
      setSyncResult(result);
      setBpName('');
      setBpDesc('');
      setBpRecommended('');
      setBpSource('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add blueprint.');
    } finally {
      setCommitting(false);
    }
  }

  function handleExportCatalog() {
    const blob = new Blob([JSON.stringify(catalog, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'orgforge-blueprints-catalog.json';
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      {/* Header & Security Notice */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-slate-100">
              Admin — Patch-Day Blueprint Sync
            </h2>
            <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
              <ShieldAlert className="h-3 w-3" />
              Owner-only · Locked via Discord Admin ID
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Sync new Star Citizen patch blueprints into the master catalog ({catalog.length} active
            blueprints). All blueprints in the master catalog appear on Orders, Wishlist, and log
            reconciliation.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCatalog}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Export Master JSON</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Patch-Day Import (JSON / CSV / Remote URL / Sample Pack) */}
        <section className="space-y-4 xl:col-span-7">
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
            <h3 className="text-sm font-semibold text-slate-100">
              1. Ingest Patch Catalog (scunpacked-data / SCMDB JSON or CSV)
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Upload a JSON or CSV blueprint dump or fetch a remote raw JSON URL. Existing org notes
              (&ldquo;Recommended for&rdquo; and drop hints) are preserved during updates.
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-sky-500/20 px-3 py-2 text-xs font-medium text-sky-200 ring-1 ring-sky-500/40 hover:bg-sky-500/30">
                <Upload className="h-3.5 w-3.5" />
                <span>Upload JSON / CSV</span>
                <input
                  type="file"
                  accept=".json,.csv,application/json,text/csv"
                  onChange={handleFileImport}
                  className="sr-only"
                />
              </label>
            </div>

            <form onSubmit={(e) => void handleFetchRemoteUrl(e)} className="mt-3 flex gap-2">
              <div className="relative flex-1">
                <Globe className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="url"
                  value={remoteUrl}
                  onChange={(e) => setRemoteUrl(e.target.value)}
                  placeholder="https://raw.githubusercontent.com/StarCitizenWiki/scunpacked-data/master/blueprints.json"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pr-3 pl-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={fetchingUrl}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500/20 px-3 py-2 text-xs font-semibold text-sky-200 ring-1 ring-sky-500/40 hover:bg-sky-500/30 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${fetchingUrl ? 'animate-spin' : ''}`} />
                <span>{fetchingUrl ? 'Fetching...' : 'Fetch JSON'}</span>
              </button>
            </form>

            <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={onlyObtainable}
                onChange={(e) => setOnlyObtainable(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950 text-sky-500"
              />
              <span>
                Only import in-game obtainable blueprints (filters out ~872 datamined blueprints
                with no RewardPool)
              </span>
            </label>

            {fetchStatus && (
              <p className="mt-2 text-xs text-sky-300">{fetchStatus}</p>
            )}

            {error && (
              <p className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {error}
              </p>
            )}

            {syncResult && (
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  Synced master catalog: +{syncResult.addedCount} added, {syncResult.updatedCount}{' '}
                  updated ({syncResult.totalCatalog} total craftable blueprints).
                </span>
              </div>
            )}

            {stagedItems.length > 0 && (
              <div className="mt-4 rounded-lg border border-sky-500/30 bg-slate-950 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-100">
                      Staged from {stageLabel}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      +{diffPreview.added} new blueprint(s) · {diffPreview.updated} existing to
                      update
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setStagedItems([]);
                        setStageLabel(null);
                      }}
                      className="rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-400 hover:text-slate-200"
                    >
                      Discard
                    </button>
                    <button
                      type="button"
                      disabled={committing}
                      onClick={() => void handleCommitSync()}
                      className="rounded-md bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-60"
                    >
                      {committing ? 'Syncing...' : `Commit ${stagedItems.length} Blueprint(s)`}
                    </button>
                  </div>
                </div>

                <div className="mt-2.5 flex max-h-40 flex-wrap gap-1.5 overflow-y-auto border-t border-slate-800 pt-2.5">
                  {stagedItems.map((item) => (
                    <span
                      key={item.id}
                      className="rounded border border-slate-800 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-200"
                    >
                      {item.name} <span className="text-slate-500">({item.category})</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right: Manual Add / Edit Single Blueprint */}
        <aside className="xl:col-span-5">
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
            <h3 className="text-sm font-semibold text-slate-100">
              2. Add / Update Single Blueprint
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Add a newly discovered blueprint or update notes for an existing one by name.
            </p>

            <form onSubmit={(e) => void handleManualAdd(e)} className="mt-3 space-y-3">
              <div>
                <label
                  htmlFor="admin-bp-name"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Blueprint Name
                </label>
                <input
                  id="admin-bp-name"
                  type="text"
                  required
                  value={bpName}
                  onChange={(e) => setBpName(e.target.value)}
                  placeholder="e.g. TS-2 or Rampart"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label
                    htmlFor="admin-bp-cat"
                    className="mb-1 block text-xs font-medium text-slate-300"
                  >
                    Category
                  </label>
                  <input
                    id="admin-bp-cat"
                    type="text"
                    value={bpCategory}
                    onChange={(e) => setBpCategory(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="admin-bp-size"
                    className="mb-1 block text-xs font-medium text-slate-300"
                  >
                    Size
                  </label>
                  <input
                    id="admin-bp-size"
                    type="text"
                    value={bpSize}
                    onChange={(e) => setBpSize(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="admin-bp-grade"
                    className="mb-1 block text-xs font-medium text-slate-300"
                  >
                    Grade
                  </label>
                  <input
                    id="admin-bp-grade"
                    type="text"
                    value={bpGrade}
                    onChange={(e) => setBpGrade(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="admin-bp-desc"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Short Description
                </label>
                <input
                  id="admin-bp-desc"
                  type="text"
                  value={bpDesc}
                  onChange={(e) => setBpDesc(e.target.value)}
                  placeholder="Brief summary of component role"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-bp-rec"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Recommended for (comma-separated)
                </label>
                <input
                  id="admin-bp-rec"
                  type="text"
                  value={bpRecommended}
                  onChange={(e) => setBpRecommended(e.target.value)}
                  placeholder="e.g. Gladius, Arrow, PvP"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-bp-source"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Acquire via (Contract / Faction)
                </label>
                <input
                  id="admin-bp-source"
                  type="text"
                  value={bpSource}
                  onChange={(e) => setBpSource(e.target.value)}
                  placeholder="e.g. Foxwell security contracts"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={committing}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-60"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add / Update Blueprint</span>
              </button>
            </form>
          </div>
        </aside>
      </div>
    </div>
  );
}

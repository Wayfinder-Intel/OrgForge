import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Activity,
  Ban,
  Bookmark,
  Building2,
  CheckCircle2,
  Database,
  Download,
  Globe,
  Hammer,
  KeyRound,
  Loader2,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  adminAddUserToOrg,
  adminBanUsers,
  adminDeleteOrg,
  adminDeleteUsers,
  adminRemoveUserFromOrg,
  adminRenameOrg,
  adminResetOrgPassword,
  adminUpdateBlueprintRecipe,
  getAdminOverview,
} from '../data/wixStore';
import type {
  AdminEventKind,
  AdminOverviewData,
  BlueprintItem,
  CatalogSyncResult,
  RecipeSlot,
} from '../types/ops';
import { formatBlueprintMeta } from '../utils/blueprintCopy';
import {
  SCUNPACKED_BLUEPRINTS_URL,
  parseCatalogImportText,
  parseCatalogImportWithStats,
} from '../utils/catalogSync';

interface AdminTabProps {
  catalog: BlueprintItem[];
  onSyncCatalog: (incoming: BlueprintItem[]) => Promise<CatalogSyncResult>;
  onBlueprintUpdated?: (updated: BlueprintItem) => void;
  onOrgsOrUsersChanged?: () => void;
}

type AdminSection = 'events' | 'users' | 'orgs' | 'recipes' | 'catalog';
type UserFilter = 'all' | 'active' | 'banned' | 'legacy';
type EventFilter = 'all' | 'accounts' | 'orders' | 'fulfillment' | 'wishlist' | 'sync';

function formatRelativeTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(ms).toLocaleDateString();
}

const EVENT_META: Record<
  AdminEventKind,
  { label: string; badgeClass: string; icon: typeof Activity }
> = {
  user_signup: {
    label: 'SIGN-UP',
    badgeClass: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
    icon: UserPlus,
  },
  org_created: {
    label: 'NEW ORG',
    badgeClass: 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300',
    icon: Building2,
  },
  order_created: {
    label: 'ORDER',
    badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    icon: ShoppingBag,
  },
  order_claimed: {
    label: 'CLAIMED',
    badgeClass: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
    icon: UserCheck,
  },
  order_crafted: {
    label: 'CRAFTED',
    badgeClass: 'border-lime-500/40 bg-lime-500/15 text-lime-300',
    icon: Hammer,
  },
  order_delivered: {
    label: 'DELIVERED',
    badgeClass: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    icon: Package,
  },
  wishlist_added: {
    label: 'WISHLIST',
    badgeClass: 'border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-300',
    icon: Bookmark,
  },
  blueprints_synced: {
    label: 'BP SYNC',
    badgeClass: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300',
    icon: Upload,
  },
};

export function AdminTab({
  catalog,
  onSyncCatalog,
  onBlueprintUpdated,
  onOrgsOrUsersChanged,
}: AdminTabProps) {
  const [section, setSection] = useState<AdminSection>('events');
  const [eventFilter, setEventFilter] = useState<EventFilter>('all');
  const [eventSearch, setEventSearch] = useState('');

  // Recipe editor state
  const [recipeSearch, setRecipeSearch] = useState('');
  const [editingBpId, setEditingBpId] = useState<string>('');
  const [editingSlots, setEditingSlots] = useState<RecipeSlot[]>([]);
  const [savingRecipe, setSavingRecipe] = useState(false);

  // Admin moderation & org overview state
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [adminMessage, setAdminMessage] = useState<string | null>(null);
  const [adminBusy, setAdminBusy] = useState(false);

  // User moderation controls
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<UserFilter>('all');
  const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(new Set());
  const [banReason, setBanReason] = useState('');

  // Org management controls
  const [orgSearch, setOrgSearch] = useState('');
  const [confirmDeleteOrgId, setConfirmDeleteOrgId] = useState<string | null>(null);
  const [resetPwOrgId, setResetPwOrgId] = useState<string | null>(null);
  const [resetPwValue, setResetPwValue] = useState('');
  const [renameOrgId, setRenameOrgId] = useState<string | null>(null);
  const [renameOrgValue, setRenameOrgValue] = useState('');

  const [stagedItems, setStagedItems] = useState<BlueprintItem[]>([]);
  const [stageLabel, setStageLabel] = useState<string | null>(null);
  const [remoteUrl, setRemoteUrl] = useState(SCUNPACKED_BLUEPRINTS_URL);
  const [onlyObtainable, setOnlyObtainable] = useState(true);
  const [fetchingUrl, setFetchingUrl] = useState(false);
  const [fetchStatus, setFetchStatus] = useState<string | null>(null);
  const [committing, setCommitting] = useState(false);
  const [syncResult, setSyncResult] = useState<CatalogSyncResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    setAdminError(null);
    try {
      const data = await getAdminOverview();
      setOverview(data);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Failed to load admin overview.');
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const orgNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const o of overview?.orgs ?? []) {
      map.set(o.id, o.name);
    }
    return map;
  }, [overview]);

  const filteredEvents = useMemo(() => {
    const list = overview?.events ?? [];
    const q = eventSearch.trim().toLowerCase();
    return list.filter((ev) => {
      if (
        eventFilter === 'accounts' &&
        ev.kind !== 'user_signup' &&
        ev.kind !== 'org_created'
      ) {
        return false;
      }
      if (
        eventFilter === 'orders' &&
        ev.kind !== 'order_created' &&
        ev.kind !== 'order_claimed'
      ) {
        return false;
      }
      if (
        eventFilter === 'fulfillment' &&
        ev.kind !== 'order_crafted' &&
        ev.kind !== 'order_delivered'
      ) {
        return false;
      }
      if (eventFilter === 'wishlist' && ev.kind !== 'wishlist_added') {
        return false;
      }
      if (eventFilter === 'sync' && ev.kind !== 'blueprints_synced') {
        return false;
      }
      if (!q) return true;
      return (
        ev.summary.toLowerCase().includes(q) ||
        ev.actor.toLowerCase().includes(q) ||
        (ev.orgName ?? '').toLowerCase().includes(q) ||
        (ev.detail ?? '').toLowerCase().includes(q)
      );
    });
  }, [overview, eventFilter, eventSearch]);

  const filteredUsers = useMemo(() => {
    const list = overview?.users ?? [];
    const q = userSearch.trim().toLowerCase();
    return list.filter((u) => {
      if (userFilter === 'active' && (u.banned || u.isLegacy)) return false;
      if (userFilter === 'banned' && !u.banned) return false;
      if (userFilter === 'legacy' && !u.isLegacy) return false;
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        u.discordId.toLowerCase().includes(q) ||
        u.orgIds.some((id) => (orgNameById.get(id) ?? '').toLowerCase().includes(q))
      );
    });
  }, [overview, userSearch, userFilter, orgNameById]);

  const selectableVisibleUsers = useMemo(
    () => filteredUsers.filter((u) => !u.isAdmin),
    [filteredUsers],
  );

  const allVisibleSelected =
    selectableVisibleUsers.length > 0 &&
    selectableVisibleUsers.every((u) => selectedUserIds.has(u.id));

  const filteredOrgs = useMemo(() => {
    const list = overview?.orgs ?? [];
    const q = orgSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        (o.ownerName ?? '').toLowerCase().includes(q) ||
        o.members.some((m) => m.username.toLowerCase().includes(q)),
    );
  }, [overview, orgSearch]);

  const filteredRecipeCatalog = useMemo(() => {
    const q = recipeSearch.trim().toLowerCase();
    const list = q
      ? catalog.filter((c) => `${c.name} ${formatBlueprintMeta(c)}`.toLowerCase().includes(q))
      : catalog;
    return list.slice(0, 80);
  }, [catalog, recipeSearch]);

  const editingBlueprint = useMemo(
    () => catalog.find((c) => c.id === editingBpId) ?? null,
    [catalog, editingBpId],
  );

  function selectBlueprintForRecipeEdit(bp: BlueprintItem) {
    setEditingBpId(bp.id);
    setEditingSlots(bp.recipe.map((s) => ({ ...s })));
    setAdminError(null);
    setAdminMessage(null);
  }

  async function handleSaveRecipe() {
    if (!editingBlueprint) return;
    setSavingRecipe(true);
    setAdminError(null);
    setAdminMessage(null);
    try {
      const updated = await adminUpdateBlueprintRecipe(editingBlueprint.id, editingSlots);
      onBlueprintUpdated?.(updated);
      setEditingSlots(updated.recipe.map((s) => ({ ...s })));
      setAdminMessage(
        updated.recipe.length > 0
          ? `Saved ${updated.recipe.length} recipe slot(s) for ${updated.name}.`
          : `Cleared recipe for ${updated.name} (now marked Unknown).`,
      );
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Failed to save recipe.');
    } finally {
      setSavingRecipe(false);
    }
  }

  function toggleSelectUser(userId: string) {
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  }

  function toggleSelectAllVisible() {
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const u of selectableVisibleUsers) next.delete(u.id);
      } else {
        for (const u of selectableVisibleUsers) next.add(u.id);
      }
      return next;
    });
  }

  async function runAdminAction(fn: () => Promise<AdminOverviewData>, successText: string) {
    setAdminBusy(true);
    setAdminError(null);
    setAdminMessage(null);
    try {
      const next = await fn();
      setOverview(next);
      setAdminMessage(successText);
      onOrgsOrUsersChanged?.();
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Admin action failed.');
    } finally {
      setAdminBusy(false);
    }
  }

  async function handleBulkBan(ban: boolean) {
    const ids = Array.from(selectedUserIds);
    if (ids.length === 0) return;
    await runAdminAction(
      () => adminBanUsers(ids, ban, ban ? banReason : undefined),
      ban
        ? `Banned ${ids.length} selected user(s).`
        : `Unbanned ${ids.length} selected user(s).`,
    );
    setSelectedUserIds(new Set());
    if (ban) setBanReason('');
  }

  async function handleBulkDeleteUsers() {
    const ids = Array.from(selectedUserIds);
    if (ids.length === 0) return;
    await runAdminAction(
      () => adminDeleteUsers(ids),
      `Deleted ${ids.length} user record(s).`,
    );
    setSelectedUserIds(new Set());
  }

  async function handleDeleteOrg(orgId: string, orgName: string) {
    await runAdminAction(
      () => adminDeleteOrg(orgId),
      `Deleted org "${orgName}" and cleaned up its memberships and orders.`,
    );
    setConfirmDeleteOrgId(null);
  }

  async function handleResetOrgPassword(e: FormEvent, orgId: string, orgName: string) {
    e.preventDefault();
    if (resetPwValue.trim().length < 4) {
      setAdminError('New org password must be at least 4 characters.');
      return;
    }
    await runAdminAction(
      () => adminResetOrgPassword(orgId, resetPwValue),
      `Updated join password for "${orgName}".`,
    );
    setResetPwOrgId(null);
    setResetPwValue('');
  }

  async function handleRenameOrg(e: FormEvent, orgId: string) {
    e.preventDefault();
    if (renameOrgValue.trim().length < 2) {
      setAdminError('Org name must be at least 2 characters.');
      return;
    }
    const clean = renameOrgValue.trim();
    await runAdminAction(() => adminRenameOrg(orgId, clean), `Renamed org to "${clean}".`);
    setRenameOrgId(null);
    setRenameOrgValue('');
  }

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
            <h2 className="text-base font-semibold text-slate-100">Admin Control Panel</h2>
            <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
              <ShieldAlert className="h-3 w-3" />
              Owner-only · Locked via Discord Admin ID
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Manage users, enforce bans, moderate orgs &amp; passwords, and sync the master
            Star Citizen blueprint catalog.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loadingOverview}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingOverview ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleExportCatalog}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Master JSON</span>
          </button>
        </div>
      </div>

      {/* Live Stats Strip */}
      {overview && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            { label: 'Discord Users', value: overview.stats.discordUsers, accent: 'text-sky-300' },
            {
              label: 'Banned Users',
              value: overview.stats.bannedUsers,
              accent: overview.stats.bannedUsers > 0 ? 'text-rose-300' : 'text-slate-300',
            },
            { label: 'Active Orgs', value: overview.stats.totalOrgs, accent: 'text-emerald-300' },
            { label: 'Active Orders', value: overview.stats.activeOrders, accent: 'text-amber-300' },
            { label: 'Catalog BPs', value: catalog.length, accent: 'text-slate-200' },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-slate-800 bg-slate-900/90 px-3.5 py-2.5"
            >
              <div className="text-[11px] font-medium text-slate-400">{stat.label}</div>
              <div className={`font-mono-tech mt-0.5 text-lg font-bold ${stat.accent}`}>
                {stat.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-800 bg-slate-900 p-1">
        {(
          [
            {
              id: 'events',
              label: 'Activity Log',
              count: overview?.events?.length,
              icon: Activity,
            },
            {
              id: 'users',
              label: 'Users & Bans',
              count: overview?.stats.totalUsers,
              icon: Users,
            },
            {
              id: 'orgs',
              label: 'Orgs & Passwords',
              count: overview?.stats.totalOrgs,
              icon: Building2,
            },
            {
              id: 'recipes',
              label: 'Recipe Editor',
              count: catalog.filter((c) => c.recipe.length === 0).length,
              icon: Pencil,
            },
            {
              id: 'catalog',
              label: 'Catalog Sync',
              count: catalog.length,
              icon: Database,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium transition sm:text-sm ${
                active ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? 'text-sky-400' : ''}`} />
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span className="font-mono-tech rounded bg-slate-950 px-1.5 py-0.5 text-[11px] text-slate-400">
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {adminError && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          {adminError}
        </div>
      )}
      {adminMessage && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
          {adminMessage}
        </div>
      )}

      {/* SECTION 0: SYSTEM ACTIVITY LOG */}
      {section === 'events' && (
        <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={eventSearch}
                onChange={(e) => setEventSearch(e.target.value)}
                placeholder="Search user, org, item, or note..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pr-3 pl-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1 rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-xs">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'accounts', label: 'Sign-Ups & Orgs' },
                  { id: 'orders', label: 'Orders' },
                  { id: 'fulfillment', label: 'Crafted & Delivered' },
                  { id: 'wishlist', label: 'Wishlist' },
                  { id: 'sync', label: 'BP Syncs' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setEventFilter(f.id)}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    eventFilter === f.id
                      ? 'bg-slate-800 text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {loadingOverview && !overview ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading system activity log...</span>
            </div>
          ) : filteredEvents.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-800 py-10 text-center text-xs text-slate-500">
              No matching events yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80 overflow-hidden rounded-lg border border-slate-800 bg-slate-950/60">
              {filteredEvents.map((ev) => {
                const meta = EVENT_META[ev.kind];
                const Icon = meta.icon;
                const exactTime = Number.isFinite(Date.parse(ev.timestamp))
                  ? new Date(ev.timestamp).toLocaleString()
                  : ev.timestamp;
                return (
                  <div
                    key={ev.id}
                    className="flex flex-wrap items-start justify-between gap-2.5 px-3.5 py-2.5 text-xs transition hover:bg-slate-900/70"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <span
                        className={`font-mono-tech mt-0.5 inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold tracking-wider uppercase ${meta.badgeClass}`}
                      >
                        <Icon className="h-3 w-3" />
                        <span>{meta.label}</span>
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-slate-100">{ev.summary}</span>
                          {ev.orgName && (
                            <span className="font-mono-tech rounded border border-slate-700/80 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300">
                              {ev.orgName}
                            </span>
                          )}
                        </div>
                        {ev.detail && (
                          <p className="mt-0.5 text-[11px] text-slate-400">{ev.detail}</p>
                        )}
                      </div>
                    </div>
                    <span
                      title={exactTime}
                      className="font-mono-tech shrink-0 text-[11px] text-slate-500"
                    >
                      {formatRelativeTime(ev.timestamp)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION 1: USERS & BANS */}
      {section === 'users' && (
        <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search username, Discord ID, or org..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pr-3 pl-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1 rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-xs">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'active', label: 'Active' },
                  { id: 'banned', label: 'Banned' },
                  { id: 'legacy', label: 'Legacy' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setUserFilter(f.id)}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    userFilter === f.id
                      ? 'bg-slate-800 text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Bulk Action Bar */}
          {selectedUserIds.size > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-amber-100">
                <span className="font-semibold">{selectedUserIds.size} user(s) selected</span>
                <input
                  type="text"
                  value={banReason}
                  onChange={(e) => setBanReason(e.target.value)}
                  placeholder="Optional ban reason..."
                  className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={adminBusy}
                  onClick={() => void handleBulkBan(true)}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-rose-400 disabled:opacity-50"
                >
                  <Ban className="h-3.5 w-3.5" />
                  <span>Ban Selected</span>
                </button>
                <button
                  type="button"
                  disabled={adminBusy}
                  onClick={() => void handleBulkBan(false)}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>Unban Selected</span>
                </button>
                <button
                  type="button"
                  disabled={adminBusy}
                  onClick={() => void handleBulkDeleteUsers()}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-slate-950 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/15 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete Records</span>
                </button>
              </div>
            </div>
          )}

          {loadingOverview && !overview ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
              <span>Loading users...</span>
            </div>
          ) : filteredUsers.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              No users match the current filter.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-950/70 text-[11px] uppercase tracking-wide text-slate-400">
                  <tr>
                    <th className="w-9 px-3 py-2.5">
                      <input
                        type="checkbox"
                        aria-label="Select all visible users"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        className="rounded border-slate-700 bg-slate-950 text-sky-500"
                      />
                    </th>
                    <th className="px-3 py-2.5">User</th>
                    <th className="px-3 py-2.5">Orgs</th>
                    <th className="px-3 py-2.5">BPs</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredUsers.map((u) => {
                    const checked = selectedUserIds.has(u.id);
                    return (
                      <tr
                        key={u.id}
                        className={u.banned ? 'bg-rose-950/20' : 'hover:bg-slate-950/40'}
                      >
                        <td className="px-3 py-2.5">
                          <input
                            type="checkbox"
                            aria-label={`Select ${u.username}`}
                            disabled={u.isAdmin}
                            checked={checked}
                            onChange={() => toggleSelectUser(u.id)}
                            className="rounded border-slate-700 bg-slate-950 text-sky-500 disabled:opacity-30"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            {u.avatarUrl ? (
                              <img
                                src={u.avatarUrl}
                                alt={u.username}
                                className="h-6 w-6 rounded-full"
                              />
                            ) : (
                              <div className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-800 text-[10px] font-bold text-slate-300">
                                {u.username.slice(0, 1).toUpperCase()}
                              </div>
                            )}
                            <div>
                              <div className="flex items-center gap-1.5 font-semibold text-slate-100">
                                <span>{u.username}</span>
                                {u.isAdmin && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                                    <ShieldCheck className="h-2.5 w-2.5" />
                                    Admin
                                  </span>
                                )}
                                {u.isLegacy && (
                                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                                    Legacy
                                  </span>
                                )}
                              </div>
                              <div className="font-mono-tech text-[10px] text-slate-500">
                                {u.discordId || 'No Discord ID (pre-OAuth)'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-wrap items-center gap-1">
                            {u.orgIds.map((oid) => (
                              <span
                                key={oid}
                                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[11px] text-slate-300"
                              >
                                <span>{orgNameById.get(oid) ?? oid.slice(0, 8)}</span>
                                <button
                                  type="button"
                                  disabled={adminBusy}
                                  title={`Remove ${u.username} from ${orgNameById.get(oid) ?? 'org'}`}
                                  onClick={() =>
                                    void runAdminAction(
                                      () => adminRemoveUserFromOrg(u.id, oid),
                                      `Removed ${u.username} from ${orgNameById.get(oid) ?? 'org'}.`,
                                    )
                                  }
                                  className="text-slate-500 hover:text-rose-300"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </span>
                            ))}
                            {!u.isLegacy &&
                              (overview?.orgs ?? []).some((o) => !u.orgIds.includes(o.id)) && (
                                <select
                                  aria-label={`Add ${u.username} to an org`}
                                  disabled={adminBusy}
                                  value=""
                                  onChange={(e) => {
                                    const targetOrgId = e.target.value;
                                    if (!targetOrgId) return;
                                    const orgName = orgNameById.get(targetOrgId) ?? 'org';
                                    void runAdminAction(
                                      () => adminAddUserToOrg(u.id, targetOrgId),
                                      `Added ${u.username} to ${orgName}.`,
                                    );
                                  }}
                                  className="rounded border border-dashed border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[11px] text-sky-300 hover:border-sky-500/50 focus:border-sky-500 focus:outline-none disabled:opacity-50"
                                >
                                  <option value="">+ Add org</option>
                                  {(overview?.orgs ?? [])
                                    .filter((o) => !u.orgIds.includes(o.id))
                                    .map((o) => (
                                      <option
                                        key={o.id}
                                        value={o.id}
                                        className="bg-slate-950 text-slate-100"
                                      >
                                        {o.name}
                                      </option>
                                    ))}
                                </select>
                              )}
                            {u.orgIds.length === 0 && u.isLegacy && (
                              <span className="text-slate-500">No org</span>
                            )}
                          </div>
                        </td>
                        <td className="font-mono-tech px-3 py-2.5 text-slate-300">
                          {u.blueprintCount}
                        </td>
                        <td className="px-3 py-2.5">
                          {u.banned ? (
                            <div>
                              <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-2 py-0.5 text-[11px] font-medium text-rose-300">
                                <Ban className="h-3 w-3" />
                                Banned
                              </span>
                              {u.bannedReason && (
                                <div className="mt-0.5 text-[10px] text-rose-300/80">
                                  {u.bannedReason}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="rounded bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-300">
                              Active
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {!u.isAdmin && (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={adminBusy}
                                onClick={() =>
                                  void runAdminAction(
                                    () => adminBanUsers([u.id], !u.banned),
                                    u.banned
                                      ? `Unbanned ${u.username}.`
                                      : `Banned ${u.username}.`,
                                  )
                                }
                                className={`rounded-md px-2 py-1 text-[11px] font-medium ${
                                  u.banned
                                    ? 'bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                                    : 'bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                                }`}
                              >
                                {u.banned ? 'Unban' : 'Ban'}
                              </button>
                              {u.isLegacy && (
                                <button
                                  type="button"
                                  disabled={adminBusy}
                                  title="Delete legacy user row"
                                  onClick={() =>
                                    void runAdminAction(
                                      () => adminDeleteUsers([u.id]),
                                      `Deleted legacy record "${u.username}".`,
                                    )
                                  }
                                  className="rounded-md border border-slate-700 bg-slate-950 p-1 text-slate-400 hover:border-rose-500/50 hover:text-rose-300"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SECTION 2: ORGS & PASSWORDS */}
      {section === 'orgs' && (
        <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={orgSearch}
              onChange={(e) => setOrgSearch(e.target.value)}
              placeholder="Search orgs, owners, or members..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pr-3 pl-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          {loadingOverview && !overview ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
              <span>Loading orgs...</span>
            </div>
          ) : filteredOrgs.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">No orgs found.</p>
          ) : (
            <div className="space-y-3">
              {filteredOrgs.map((org) => (
                <div
                  key={org.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Building2 className="h-4 w-4 text-sky-400" />
                        <h3 className="text-sm font-semibold text-slate-100">{org.name}</h3>
                        <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                          {org.memberCount} member{org.memberCount === 1 ? '' : 's'}
                        </span>
                        <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                          {org.activeOrderCount} active / {org.orderCount} orders
                        </span>
                        <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                          {org.wishlistCount} wishlist
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Created by {org.ownerName ?? org.ownerDiscordId ?? 'Unknown'} ·{' '}
                        {new Date(org.createdAt).toLocaleDateString()}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setResetPwOrgId(resetPwOrgId === org.id ? null : org.id);
                          setResetPwValue('');
                          setRenameOrgId(null);
                          setConfirmDeleteOrgId(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500/50"
                      >
                        <KeyRound className="h-3.5 w-3.5 text-sky-400" />
                        <span>Reset Password</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRenameOrgId(renameOrgId === org.id ? null : org.id);
                          setRenameOrgValue(org.name);
                          setResetPwOrgId(null);
                          setConfirmDeleteOrgId(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Rename</span>
                      </button>

                      {confirmDeleteOrgId === org.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={adminBusy}
                            onClick={() => void handleDeleteOrg(org.id, org.name)}
                            className="rounded-lg bg-rose-500 px-2.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-rose-400 disabled:opacity-50"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteOrgId(null)}
                            className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-300"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteOrgId(org.id);
                            setResetPwOrgId(null);
                            setRenameOrgId(null);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete Org</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Inline Reset Password form */}
                  {resetPwOrgId === org.id && (
                    <form
                      onSubmit={(e) => void handleResetOrgPassword(e, org.id, org.name)}
                      className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-sky-500/30 bg-sky-500/5 p-3"
                    >
                      <input
                        type="text"
                        required
                        minLength={4}
                        value={resetPwValue}
                        onChange={(e) => setResetPwValue(e.target.value)}
                        placeholder="Enter new join password (min 4 chars)"
                        className="min-w-[220px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={adminBusy}
                        className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                      >
                        Save New Password
                      </button>
                      <button
                        type="button"
                        onClick={() => setResetPwOrgId(null)}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300"
                      >
                        Cancel
                      </button>
                    </form>
                  )}

                  {/* Inline Rename form */}
                  {renameOrgId === org.id && (
                    <form
                      onSubmit={(e) => void handleRenameOrg(e, org.id)}
                      className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/80 p-3"
                    >
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={renameOrgValue}
                        onChange={(e) => setRenameOrgValue(e.target.value)}
                        placeholder="New org name"
                        className="min-w-[220px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={adminBusy}
                        className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                      >
                        Save Name
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenameOrgId(null)}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300"
                      >
                        Cancel
                      </button>
                    </form>
                  )}

                  {/* Member chips */}
                  {org.members.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-2.5">
                      <span className="text-[11px] text-slate-500">Members:</span>
                      {org.members.map((m) => (
                        <span
                          key={m.id}
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] ${
                            m.banned
                              ? 'bg-rose-500/15 text-rose-300 line-through'
                              : 'bg-slate-900 text-slate-300'
                          }`}
                        >
                          <span>{m.username}</span>
                          <button
                            type="button"
                            disabled={adminBusy}
                            title={`Remove ${m.username} from ${org.name}`}
                            onClick={() =>
                              void runAdminAction(
                                () => adminRemoveUserFromOrg(m.id, org.id),
                                `Removed ${m.username} from ${org.name}.`,
                              )
                            }
                            className="text-slate-500 hover:text-rose-300"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SECTION 3: INLINE RECIPE EDITOR */}
      {section === 'recipes' && (
        <div className="grid grid-cols-1 gap-5 rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={recipeSearch}
                onChange={(e) => setRecipeSearch(e.target.value)}
                placeholder="Search any blueprint (e.g. FS-9, FR-66)..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pr-3 pl-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
            <div className="max-h-[460px] space-y-1.5 overflow-y-auto pr-1">
              {filteredRecipeCatalog.map((bp) => {
                const selected = bp.id === editingBpId;
                return (
                  <button
                    key={bp.id}
                    type="button"
                    onClick={() => selectBlueprintForRecipeEdit(bp)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${
                      selected
                        ? 'border-sky-500 bg-sky-500/15 text-slate-100'
                        : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{bp.name}</div>
                      <div className="truncate text-[11px] text-slate-500">
                        {formatBlueprintMeta(bp)}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        bp.recipe.length === 0
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {bp.recipe.length === 0 ? 'Unknown' : `${bp.recipe.length} slots`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-7">
            {!editingBlueprint ? (
              <div className="flex h-full min-h-[260px] items-center justify-center rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
                Select a blueprint on the left to inspect or fix its recipe slots.
              </div>
            ) : (
              <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">
                      {editingBlueprint.name}
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      {formatBlueprintMeta(editingBlueprint)} · Enter SCU (e.g. 0.06 = 6 cSCU) or Gem
                      units
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingSlots((prev) => [
                        ...prev,
                        {
                          slotName: 'Frame',
                          qualityBucket: 'low',
                          material: '',
                          materialType: 'ore',
                          amount: 0.05,
                          unit: 'SCU',
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/25"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Slot</span>
                  </button>
                </div>

                {editingSlots.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-800 p-5 text-center text-xs text-slate-400">
                    No recipe slots — saving will mark this blueprint&rsquo;s recipe as{' '}
                    <strong>Unknown</strong>.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {editingSlots.map((slot, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-12 items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 p-2 text-xs"
                      >
                        <input
                          type="text"
                          value={slot.slotName}
                          onChange={(e) =>
                            setEditingSlots((prev) =>
                              prev.map((s, i) =>
                                i === idx ? { ...s, slotName: e.target.value } : s,
                              ),
                            )
                          }
                          placeholder="Slot (Frame)"
                          className="col-span-3 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                        />
                        <input
                          type="text"
                          value={slot.material}
                          onChange={(e) =>
                            setEditingSlots((prev) =>
                              prev.map((s, i) =>
                                i === idx ? { ...s, material: e.target.value } : s,
                              ),
                            )
                          }
                          placeholder="Material (Lindinium)"
                          className="col-span-3 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                        />
                        <input
                          type="number"
                          step="0.001"
                          min="0"
                          value={slot.amount}
                          onChange={(e) =>
                            setEditingSlots((prev) =>
                              prev.map((s, i) =>
                                i === idx ? { ...s, amount: Number(e.target.value) || 0 } : s,
                              ),
                            )
                          }
                          className="font-mono-tech col-span-2 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                        />
                        <select
                          value={slot.unit}
                          onChange={(e) => {
                            const unit = e.target.value === 'units' ? 'units' : 'SCU';
                            setEditingSlots((prev) =>
                              prev.map((s, i) =>
                                i === idx
                                  ? { ...s, unit, materialType: unit === 'units' ? 'gem' : 'ore' }
                                  : s,
                              ),
                            );
                          }}
                          className="col-span-2 rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-xs text-slate-100"
                        >
                          <option value="SCU">SCU</option>
                          <option value="units">units</option>
                        </select>
                        <select
                          value={slot.qualityBucket}
                          onChange={(e) =>
                            setEditingSlots((prev) =>
                              prev.map((s, i) =>
                                i === idx
                                  ? {
                                      ...s,
                                      qualityBucket: e.target.value === 'low' ? 'low' : 'high',
                                    }
                                  : s,
                              ),
                            )
                          }
                          className="col-span-1 rounded border border-slate-700 bg-slate-950 px-1 py-1 text-[11px] text-slate-100"
                        >
                          <option value="low">Low</option>
                          <option value="high">High</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingSlots((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label="Remove slot"
                          className="col-span-1 flex justify-center text-slate-500 hover:text-rose-300"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
                  <button
                    type="button"
                    onClick={() => setEditingSlots([])}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:text-white"
                  >
                    Mark Unknown (Clear)
                  </button>
                  <button
                    type="button"
                    disabled={savingRecipe}
                    onClick={() => void handleSaveRecipe()}
                    className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {savingRecipe ? 'Saving...' : 'Save Recipe'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 4: PATCH-DAY BLUEPRINT SYNC */}
      {section === 'catalog' && (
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
      )}
    </div>
  );
}

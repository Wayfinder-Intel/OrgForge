import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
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
  SCUNPACKED_STARMAP_POSITIONS_URL,
  syncCargoStarmapFromScunpacked,
} from '../cargo/utils/starmapSync';
import {
  SCUNPACKED_BLUEPRINTS_URL,
  parseCatalogImportText,
  parseCatalogImportWithStats,
} from '../utils/catalogSync';
import { formatRelativeTime } from '../utils/timeFormat';

interface AdminTabProps {
  catalog: BlueprintItem[];
  onSyncCatalog: (incoming: BlueprintItem[]) => Promise<CatalogSyncResult>;
  onBlueprintUpdated?: (updated: BlueprintItem) => void;
  onOrgsOrUsersChanged?: () => void;
}

type AdminSection = 'events' | 'users' | 'orgs' | 'recipes' | 'catalog';
type UserFilter = 'all' | 'active' | 'banned' | 'legacy';
type EventFilter = 'all' | 'accounts' | 'orders' | 'fulfillment' | 'wishlist' | 'sync';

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

  const overviewReqIdRef = useRef(0);
  const overviewAbortRef = useRef<AbortController | null>(null);

  const loadOverview = useCallback(async () => {
    overviewAbortRef.current?.abort();
    const controller = new AbortController();
    overviewAbortRef.current = controller;
    const reqId = ++overviewReqIdRef.current;

    setLoadingOverview(true);
    setAdminError(null);
    try {
      const data = await getAdminOverview({ signal: controller.signal });
      if (controller.signal.aborted || reqId !== overviewReqIdRef.current) return;
      setOverview(data);
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === 'AbortError')
      ) {
        return;
      }
      if (reqId === overviewReqIdRef.current) {
        setAdminError(err instanceof Error ? err.message : 'Failed to load admin overview.');
      }
    } finally {
      if (reqId === overviewReqIdRef.current) {
        setLoadingOverview(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadOverview();
    return () => {
      overviewAbortRef.current?.abort();
    };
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
    setFetchStatus(`Fetching blueprints & starmap locations from scunpacked-data...`);
    try {
      const [res, starmapRes] = await Promise.all([
        fetch(url),
        syncCargoStarmapFromScunpacked(SCUNPACKED_STARMAP_POSITIONS_URL).catch(() => null),
      ]);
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
      const starmapNote = starmapRes
        ? ` · Starmap refreshed (${starmapRes.locationCount} locations, ${starmapRes.jumpPointCount} jump points).`
        : '';
      setFetchStatus(
        summary.skippedUnobtainable > 0
          ? `Fetched ${summary.totalInFeed} entries → ${summary.items.length} obtainable in-game (${summary.skippedUnobtainable} unobtainable skipped).${starmapNote} Review and click Commit below.`
          : `Fetched ${summary.items.length} blueprint(s).${starmapNote} Review and click Commit below.`,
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
    <div className="space-y-4">
      {/* Header & Security Notice */}
      <div className="ref-panel overflow-hidden rounded-[2px]">
        <div className="ref-strip flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-sm font-bold tracking-[0.14em] text-[#E6E8EC] uppercase">
              // SYSTEM ADMIN CONTROL CONSOLE
            </h2>
            <span className="font-mono-tech inline-flex items-center gap-1 rounded-[2px] border border-[#9DA938]/50 bg-[#9DA938]/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-[#C8D45A] uppercase">
              <ShieldAlert className="h-3 w-3" />
              OWNER-ONLY · DISCORD ADMIN ID
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadOverview()}
              disabled={loadingOverview}
              className="ref-btn-steel inline-flex items-center gap-1.5 rounded-[2px] px-3 py-1 text-[11px] font-bold tracking-wider uppercase disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingOverview ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleExportCatalog}
              className="ref-btn-steel inline-flex items-center gap-1.5 rounded-[2px] px-3 py-1 text-[11px] font-bold tracking-wider uppercase"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Master JSON</span>
            </button>
          </div>
        </div>
        <div className="px-4 py-2.5 text-xs text-[#8B929E]">
          Manage users, enforce bans, moderate orgs &amp; passwords, edit blueprint recipes, and
          sync the master Star Citizen blueprint catalog.
        </div>
      </div>

      {/* Live Stats Strip */}
      {overview && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            { label: 'Discord Users', value: overview.stats.discordUsers, accent: 'text-[#67D5FF]' },
            {
              label: 'Banned Users',
              value: overview.stats.bannedUsers,
              accent: overview.stats.bannedUsers > 0 ? 'text-[#F2B8B5]' : 'text-[#8B929E]',
            },
            { label: 'Active Orgs', value: overview.stats.totalOrgs, accent: 'text-[#C8D45A]' },
            { label: 'Active Orders', value: overview.stats.activeOrders, accent: 'text-[#F09A64]' },
            { label: 'Catalog BPs', value: catalog.length, accent: 'text-[#E6E8EC]' },
          ].map((stat) => (
            <div
              key={stat.label}
              className="ref-panel rounded-[2px] px-3.5 py-2.5"
            >
              <div className="font-mono-tech text-[10px] font-bold tracking-wider text-[#8B929E] uppercase">
                {stat.label}
              </div>
              <div className={`font-mono-tech mt-0.5 text-lg font-bold ${stat.accent}`}>
                {stat.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1 rounded-[2px] border border-[#2A2F3A] bg-[#121316] p-1">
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
              className={`font-display inline-flex flex-1 items-center justify-center gap-1.5 rounded-[2px] px-3 py-2 text-xs font-bold tracking-[0.08em] uppercase transition ${
                active
                  ? 'bg-[#9DA938] text-[#11130C]'
                  : 'text-[#8B929E] hover:bg-[#1D2027] hover:text-[#E6E8EC]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span
                  className={`font-mono-tech rounded-[2px] px-1.5 py-0.5 text-[10px] ${
                    active
                      ? 'bg-[#11130C]/20 text-[#11130C]'
                      : 'border border-[#2A2F3A] bg-[#17191E] text-[#8B929E]'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {adminError && (
        <div className="rounded-[2px] border border-[#963830] bg-[#963830]/15 px-4 py-2.5 text-xs text-[#F2B8B5]">
          {adminError}
        </div>
      )}
      {adminMessage && (
        <div className="rounded-[2px] border border-[#9DA938]/50 bg-[#9DA938]/12 px-4 py-2.5 text-xs text-[#D6E07B]">
          {adminMessage}
        </div>
      )}

      {/* SECTION 0: SYSTEM ACTIVITY LOG */}
      {section === 'events' && (
        <div className="ref-panel space-y-4 rounded-[2px] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#8B929E]" />
              <input
                type="text"
                value={eventSearch}
                onChange={(e) => setEventSearch(e.target.value)}
                placeholder="Search user, org, item, or note..."
                className="ref-input w-full rounded-[2px] py-1.5 pr-3 pl-8 text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-1 rounded-[2px] border border-[#2A2F3A] bg-[#121316] p-0.5 text-xs">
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
                  className={`font-mono-tech rounded-[2px] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider transition ${
                    eventFilter === f.id
                      ? 'bg-[#2B323E] text-[#E6E8EC]'
                      : 'text-[#8B929E] hover:text-[#E6E8EC]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {loadingOverview && !overview ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-[#8B929E]">
              <Loader2 className="h-4 w-4 animate-spin text-[#9DA938]" />
              <span className="font-mono-tech uppercase tracking-wider">Loading system activity log...</span>
            </div>
          ) : filteredEvents.length === 0 ? (
            <div className="rounded-[2px] border border-dashed border-[#2A2F3A] py-10 text-center text-xs text-[#8B929E]">
              No matching events yet.
            </div>
          ) : (
            <div className="divide-y divide-[#232731] overflow-hidden rounded-[2px] border border-[#2A2F3A] bg-[#121316]">
              {filteredEvents.map((ev) => {
                const meta = EVENT_META[ev.kind];
                const Icon = meta.icon;
                const exactTime = Number.isFinite(Date.parse(ev.timestamp))
                  ? new Date(ev.timestamp).toLocaleString()
                  : ev.timestamp;
                return (
                  <div
                    key={ev.id}
                    className="flex flex-wrap items-start justify-between gap-2.5 px-3.5 py-2.5 text-xs transition hover:bg-[#17191E]"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <span
                        className={`font-mono-tech mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-[2px] border px-1.5 py-0.5 text-[10px] font-bold tracking-wider uppercase ${meta.badgeClass}`}
                      >
                        <Icon className="h-3 w-3" />
                        <span>{meta.label}</span>
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-[#E6E8EC]">{ev.summary}</span>
                          {ev.orgName && (
                            <span className="font-mono-tech rounded-[2px] border border-[#2A2F3A] bg-[#17191E] px-1.5 py-0.5 text-[10px] text-[#B6BCC8]">
                              {ev.orgName}
                            </span>
                          )}
                        </div>
                        {ev.detail && (
                          <p className="mt-0.5 text-[11px] text-[#8B929E]">{ev.detail}</p>
                        )}
                      </div>
                    </div>
                    <span
                      title={exactTime}
                      className="font-mono-tech shrink-0 text-[11px] text-[#8B929E]"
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
        <div className="ref-panel space-y-4 rounded-[2px] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#8B929E]" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search username, Discord ID, or org..."
                className="ref-input w-full rounded-[2px] py-1.5 pr-3 pl-8 text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-1 rounded-[2px] border border-[#2A2F3A] bg-[#121316] p-0.5 text-xs">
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
                  className={`font-mono-tech rounded-[2px] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider ${
                    userFilter === f.id
                      ? 'bg-[#2B323E] text-[#E6E8EC]'
                      : 'text-[#8B929E] hover:text-[#E6E8EC]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Bulk Action Bar */}
          {selectedUserIds.size > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-[#C86428]/50 bg-[#C86428]/12 p-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#F09A64]">
                <span className="font-mono-tech font-bold uppercase tracking-wider">
                  {selectedUserIds.size} user(s) selected
                </span>
                <input
                  type="text"
                  value={banReason}
                  onChange={(e) => setBanReason(e.target.value)}
                  placeholder="Optional ban reason..."
                  className="ref-input rounded-[2px] px-2.5 py-1 text-xs"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={adminBusy}
                  onClick={() => void handleBulkBan(true)}
                  className="ref-btn-crimson inline-flex items-center gap-1 rounded-[2px] px-3 py-1.5 text-xs font-bold uppercase tracking-wider disabled:opacity-50"
                >
                  <Ban className="h-3.5 w-3.5" />
                  <span>Ban Selected</span>
                </button>
                <button
                  type="button"
                  disabled={adminBusy}
                  onClick={() => void handleBulkBan(false)}
                  className="ref-btn-olive inline-flex items-center gap-1 rounded-[2px] px-3 py-1.5 text-xs font-bold uppercase tracking-wider disabled:opacity-50"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>Unban Selected</span>
                </button>
                <button
                  type="button"
                  disabled={adminBusy}
                  onClick={() => void handleBulkDeleteUsers()}
                  className="inline-flex items-center gap-1 rounded-[2px] border border-[#963830] bg-[#121316] px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-[#F2B8B5] hover:bg-[#963830]/20 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete Records</span>
                </button>
              </div>
            </div>
          )}

          {loadingOverview && !overview ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#8B929E]">
              <Loader2 className="h-4 w-4 animate-spin text-[#9DA938]" />
              <span className="font-mono-tech uppercase tracking-wider">Loading users...</span>
            </div>
          ) : filteredUsers.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#8B929E]">
              No users match the current filter.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-[2px] border border-[#2A2F3A] bg-[#121316]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#2A2F3A] bg-[#1D2027] font-mono-tech text-[10px] uppercase tracking-[0.12em] text-[#B6BCC8]">
                  <tr>
                    <th className="w-9 px-3 py-2.5">
                      <input
                        type="checkbox"
                        aria-label="Select all visible users"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        className="rounded-[2px] border-[#3B4352] bg-[#121316] accent-[#9DA938]"
                      />
                    </th>
                    <th className="px-3 py-2.5">User</th>
                    <th className="px-3 py-2.5">Orgs</th>
                    <th className="px-3 py-2.5">BPs</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#232731]">
                  {filteredUsers.map((u) => {
                    const checked = selectedUserIds.has(u.id);
                    return (
                      <tr
                        key={u.id}
                        className={u.banned ? 'bg-[#963830]/12' : 'hover:bg-[#17191E]'}
                      >
                        <td className="px-3 py-2.5">
                          <input
                            type="checkbox"
                            aria-label={`Select ${u.username}`}
                            disabled={u.isAdmin}
                            checked={checked}
                            onChange={() => toggleSelectUser(u.id)}
                            className="rounded-[2px] border-[#3B4352] bg-[#121316] accent-[#9DA938] disabled:opacity-30"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            {u.avatarUrl ? (
                              <img
                                src={u.avatarUrl}
                                alt={u.username}
                                className="h-6 w-6 rounded-[2px] border border-[#2A2F3A] object-cover"
                              />
                            ) : (
                              <div className="flex h-6 w-6 items-center justify-center rounded-[2px] border border-[#2A2F3A] bg-[#1D2027] font-mono-tech text-[10px] font-bold text-[#B6BCC8]">
                                {u.username.slice(0, 1).toUpperCase()}
                              </div>
                            )}
                            <div>
                              <div className="flex items-center gap-1.5 font-semibold text-[#E6E8EC]">
                                <span>{u.username}</span>
                                {u.isAdmin && (
                                  <span className="font-mono-tech inline-flex items-center gap-0.5 rounded-[2px] border border-[#9DA938]/50 bg-[#9DA938]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#C8D45A] uppercase">
                                    <ShieldCheck className="h-2.5 w-2.5" />
                                    Admin
                                  </span>
                                )}
                                {u.isLegacy && (
                                  <span className="font-mono-tech rounded-[2px] border border-[#2A2F3A] bg-[#1D2027] px-1.5 py-0.5 text-[10px] text-[#8B929E] uppercase">
                                    Legacy
                                  </span>
                                )}
                              </div>
                              <div className="font-mono-tech text-[10px] text-[#8B929E]">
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
                                className="inline-flex items-center gap-1 rounded-[2px] border border-[#2A2F3A] bg-[#17191E] px-1.5 py-0.5 text-[11px] text-[#E6E8EC]"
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
                                  className="text-[#8B929E] hover:text-[#F2B8B5]"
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
                                  className="rounded-[2px] border border-dashed border-[#3B4352] bg-[#17191E] px-1.5 py-0.5 text-[11px] text-[#C8D45A] hover:border-[#9DA938] focus:border-[#9DA938] focus:outline-none disabled:opacity-50"
                                >
                                  <option value="">+ Add org</option>
                                  {(overview?.orgs ?? [])
                                    .filter((o) => !u.orgIds.includes(o.id))
                                    .map((o) => (
                                      <option
                                        key={o.id}
                                        value={o.id}
                                        className="bg-[#121316] text-[#E6E8EC]"
                                      >
                                        {o.name}
                                      </option>
                                    ))}
                                </select>
                              )}
                            {u.orgIds.length === 0 && u.isLegacy && (
                              <span className="text-[#8B929E]">No org</span>
                            )}
                          </div>
                        </td>
                        <td className="font-mono-tech px-3 py-2.5 text-[#E6E8EC]">
                          {u.blueprintCount}
                        </td>
                        <td className="px-3 py-2.5">
                          {u.banned ? (
                            <div>
                              <span className="font-mono-tech inline-flex items-center gap-1 rounded-[2px] border border-[#963830] bg-[#963830]/20 px-2 py-0.5 text-[10px] font-bold text-[#F2B8B5] uppercase">
                                <Ban className="h-3 w-3" />
                                Banned
                              </span>
                              {u.bannedReason && (
                                <div className="mt-0.5 text-[10px] text-[#F2B8B5]/80">
                                  {u.bannedReason}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="font-mono-tech rounded-[2px] border border-[#9DA938]/40 bg-[#9DA938]/12 px-2 py-0.5 text-[10px] font-bold text-[#C8D45A] uppercase">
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
                                className={`rounded-[2px] border px-2 py-1 text-[11px] font-bold uppercase tracking-wider ${
                                  u.banned
                                    ? 'border-[#9DA938]/50 bg-[#9DA938]/15 text-[#C8D45A] hover:bg-[#9DA938]/25'
                                    : 'border-[#963830] bg-[#963830]/20 text-[#F2B8B5] hover:bg-[#963830]/35'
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
                                  className="rounded-[2px] border border-[#2A2F3A] bg-[#17191E] p-1 text-[#8B929E] hover:border-[#963830] hover:text-[#F2B8B5]"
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
        <div className="ref-panel space-y-4 rounded-[2px] p-4 sm:p-5">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#8B929E]" />
            <input
              type="text"
              value={orgSearch}
              onChange={(e) => setOrgSearch(e.target.value)}
              placeholder="Search orgs, owners, or members..."
              className="ref-input w-full rounded-[2px] py-1.5 pr-3 pl-8 text-xs"
            />
          </div>

          {loadingOverview && !overview ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-[#8B929E]">
              <Loader2 className="h-4 w-4 animate-spin text-[#9DA938]" />
              <span className="font-mono-tech uppercase tracking-wider">Loading orgs...</span>
            </div>
          ) : filteredOrgs.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#8B929E]">No orgs found.</p>
          ) : (
            <div className="space-y-3">
              {filteredOrgs.map((org) => (
                <div
                  key={org.id}
                  className="rounded-[2px] border border-[#2A2F3A] bg-[#121316] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Building2 className="h-4 w-4 text-[#9DA938]" />
                        <h3 className="font-display text-sm font-bold tracking-wider text-[#E6E8EC] uppercase">
                          {org.name}
                        </h3>
                        <span className="font-mono-tech rounded-[2px] border border-[#2A2F3A] bg-[#17191E] px-2 py-0.5 text-[10px] text-[#B6BCC8]">
                          {org.memberCount} member{org.memberCount === 1 ? '' : 's'}
                        </span>
                        <span className="font-mono-tech rounded-[2px] border border-[#2A2F3A] bg-[#17191E] px-2 py-0.5 text-[10px] text-[#B6BCC8]">
                          {org.activeOrderCount} active / {org.orderCount} orders
                        </span>
                        <span className="font-mono-tech rounded-[2px] border border-[#2A2F3A] bg-[#17191E] px-2 py-0.5 text-[10px] text-[#B6BCC8]">
                          {org.wishlistCount} wishlist
                        </span>
                      </div>
                      <p className="font-mono-tech mt-1 text-[10px] text-[#8B929E]">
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
                        className="ref-btn-steel inline-flex items-center gap-1 rounded-[2px] px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider"
                      >
                        <KeyRound className="h-3.5 w-3.5 text-[#C8D45A]" />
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
                        className="ref-btn-steel inline-flex items-center gap-1 rounded-[2px] px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider"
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
                            className="ref-btn-crimson rounded-[2px] px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider disabled:opacity-50"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteOrgId(null)}
                            className="ref-btn-steel rounded-[2px] px-2.5 py-1.5 text-[11px]"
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
                          className="inline-flex items-center gap-1 rounded-[2px] border border-[#963830]/60 bg-[#963830]/15 px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-[#F2B8B5] hover:bg-[#963830]/30"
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
                      className="mt-3 flex flex-wrap items-center gap-2 rounded-[2px] border border-[#C86428]/40 bg-[#17191E] p-3"
                    >
                      <input
                        type="text"
                        required
                        minLength={4}
                        value={resetPwValue}
                        onChange={(e) => setResetPwValue(e.target.value)}
                        placeholder="Enter new join password (min 4 chars)"
                        className="ref-input min-w-[220px] flex-1 rounded-[2px] px-3 py-1.5 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={adminBusy}
                        className="ref-btn-orange rounded-[2px] px-3 py-1.5 text-xs font-bold uppercase tracking-wider disabled:opacity-50"
                      >
                        Save New Password
                      </button>
                      <button
                        type="button"
                        onClick={() => setResetPwOrgId(null)}
                        className="ref-btn-steel rounded-[2px] px-2.5 py-1.5 text-xs"
                      >
                        Cancel
                      </button>
                    </form>
                  )}

                  {/* Inline Rename form */}
                  {renameOrgId === org.id && (
                    <form
                      onSubmit={(e) => void handleRenameOrg(e, org.id)}
                      className="mt-3 flex flex-wrap items-center gap-2 rounded-[2px] border border-[#9DA938]/40 bg-[#17191E] p-3"
                    >
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={renameOrgValue}
                        onChange={(e) => setRenameOrgValue(e.target.value)}
                        placeholder="New org name"
                        className="ref-input min-w-[220px] flex-1 rounded-[2px] px-3 py-1.5 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={adminBusy}
                        className="ref-btn-olive rounded-[2px] px-3 py-1.5 text-xs font-bold uppercase tracking-wider disabled:opacity-50"
                      >
                        Save Name
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenameOrgId(null)}
                        className="ref-btn-steel rounded-[2px] px-2.5 py-1.5 text-xs"
                      >
                        Cancel
                      </button>
                    </form>
                  )}

                  {/* Member chips */}
                  {org.members.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#232731] pt-2.5">
                      <span className="font-mono-tech text-[10px] tracking-wider text-[#8B929E] uppercase">
                        Members:
                      </span>
                      {org.members.map((m) => (
                        <span
                          key={m.id}
                          className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[11px] ${
                            m.banned
                              ? 'border-[#963830]/50 bg-[#963830]/15 text-[#F2B8B5] line-through'
                              : 'border-[#2A2F3A] bg-[#17191E] text-[#E6E8EC]'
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
                            className="text-[#8B929E] hover:text-[#F2B8B5]"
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
        <div className="ref-panel grid grid-cols-1 gap-5 rounded-[2px] p-4 sm:p-5 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#8B929E]" />
              <input
                type="text"
                value={recipeSearch}
                onChange={(e) => setRecipeSearch(e.target.value)}
                placeholder="Search any blueprint (e.g. FS-9, FR-66)..."
                className="ref-input w-full rounded-[2px] py-2 pr-3 pl-8 text-xs"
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
                    className={`flex w-full items-center justify-between gap-2 rounded-[2px] border px-3 py-2 text-left text-xs transition ${
                      selected
                        ? 'border-[#9DA938] bg-[#9DA938]/12 text-[#E6E8EC]'
                        : 'border-[#2A2F3A] bg-[#121316] text-[#B6BCC8] hover:border-[#3B4352] hover:text-[#E6E8EC]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{bp.name}</div>
                      <div className="font-mono-tech truncate text-[10px] text-[#8B929E]">
                        {formatBlueprintMeta(bp)}
                      </div>
                    </div>
                    <span
                      className={`font-mono-tech shrink-0 rounded-[2px] border px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                        bp.recipe.length === 0
                          ? 'border-[#C86428]/50 bg-[#C86428]/15 text-[#F09A64]'
                          : 'border-[#2A2F3A] bg-[#17191E] text-[#8B929E]'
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
              <div className="flex h-full min-h-[260px] items-center justify-center rounded-[2px] border border-dashed border-[#2A2F3A] bg-[#121316] p-6 text-center text-xs text-[#8B929E]">
                Select a blueprint on the left to inspect or fix its recipe slots.
              </div>
            ) : (
              <div className="space-y-4 rounded-[2px] border border-[#2A2F3A] bg-[#121316] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#232731] pb-3">
                  <div>
                    <h3 className="font-display text-sm font-bold tracking-wider text-[#E6E8EC] uppercase">
                      {editingBlueprint.name}
                    </h3>
                    <p className="font-mono-tech text-[10px] text-[#8B929E]">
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
                    className="ref-btn-steel inline-flex items-center gap-1 rounded-[2px] px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider"
                  >
                    <Plus className="h-3.5 w-3.5 text-[#9DA938]" />
                    <span>Add Slot</span>
                  </button>
                </div>

                {editingSlots.length === 0 ? (
                  <p className="rounded-[2px] border border-dashed border-[#2A2F3A] p-5 text-center text-xs text-[#8B929E]">
                    No recipe slots — saving will mark this blueprint&rsquo;s recipe as{' '}
                    <strong className="text-[#E6E8EC]">Unknown</strong>.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {editingSlots.map((slot, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-12 items-center gap-1.5 rounded-[2px] border border-[#2A2F3A] bg-[#17191E] p-2 text-xs"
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
                          className="ref-input col-span-3 rounded-[2px] px-2 py-1 text-xs"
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
                          className="ref-input col-span-3 rounded-[2px] px-2 py-1 text-xs"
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
                          className="ref-input font-mono-tech col-span-2 rounded-[2px] px-2 py-1 text-xs"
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
                          className="ref-input col-span-2 rounded-[2px] px-1.5 py-1 text-xs"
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
                          className="ref-input col-span-1 rounded-[2px] px-1 py-1 text-[11px]"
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
                          className="col-span-1 flex justify-center text-[#8B929E] hover:text-[#F2B8B5]"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#232731] pt-3">
                  <button
                    type="button"
                    onClick={() => setEditingSlots([])}
                    className="ref-btn-steel rounded-[2px] px-3 py-1.5 text-xs font-semibold uppercase tracking-wider"
                  >
                    Mark Unknown (Clear)
                  </button>
                  <button
                    type="button"
                    disabled={savingRecipe}
                    onClick={() => void handleSaveRecipe()}
                    className="ref-btn-olive rounded-[2px] px-4 py-1.5 text-xs font-bold uppercase tracking-wider disabled:opacity-50"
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
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Left: Patch-Day Import (JSON / CSV / Remote URL) */}
          <section className="space-y-4 xl:col-span-7">
            <div className="ref-panel overflow-hidden rounded-[2px]">
              <div className="ref-strip-dark px-4 py-2 font-mono-tech text-[11px] font-bold tracking-[0.12em] text-[#E6E8EC] uppercase">
                // 1. INGEST PATCH CATALOG (SCUNPACKED / SCMDB JSON OR CSV)
              </div>
              <div className="p-4 sm:p-5">
                <p className="text-xs text-[#8B929E]">
                  Upload a JSON or CSV blueprint dump or fetch a remote raw JSON URL. Existing org
                  notes (&ldquo;Recommended for&rdquo; and drop hints) are preserved during updates.
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <label className="ref-btn-olive inline-flex cursor-pointer items-center gap-1.5 rounded-[2px] px-3.5 py-2 text-xs font-bold uppercase tracking-wider">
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
                    <Globe className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#8B929E]" />
                    <input
                      type="url"
                      value={remoteUrl}
                      onChange={(e) => setRemoteUrl(e.target.value)}
                      placeholder="https://raw.githubusercontent.com/StarCitizenWiki/scunpacked-data/master/blueprints.json"
                      className="ref-input font-mono-tech w-full rounded-[2px] py-2 pr-3 pl-8 text-xs"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={fetchingUrl}
                    className="ref-btn-steel inline-flex items-center gap-1.5 rounded-[2px] px-3 py-2 text-xs font-bold uppercase tracking-wider disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${fetchingUrl ? 'animate-spin' : ''}`} />
                    <span>{fetchingUrl ? 'Fetching...' : 'Fetch JSON'}</span>
                  </button>
                </form>

                <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-xs text-[#B6BCC8]">
                  <input
                    type="checkbox"
                    checked={onlyObtainable}
                    onChange={(e) => setOnlyObtainable(e.target.checked)}
                    className="rounded-[2px] border-[#3B4352] bg-[#121316] accent-[#9DA938]"
                  />
                  <span>
                    Only import in-game obtainable blueprints (filters out ~872 datamined blueprints
                    with no RewardPool)
                  </span>
                </label>

                {fetchStatus && (
                  <p className="font-mono-tech mt-2 text-xs text-[#C8D45A]">{fetchStatus}</p>
                )}

                {error && (
                  <p className="mt-3 rounded-[2px] border border-[#963830] bg-[#963830]/15 px-3 py-2 text-xs text-[#F2B8B5]">
                    {error}
                  </p>
                )}

                {syncResult && (
                  <div className="mt-3 flex items-center gap-2 rounded-[2px] border border-[#9DA938]/50 bg-[#9DA938]/12 px-3 py-2 text-xs text-[#D6E07B]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      Synced master catalog: +{syncResult.addedCount} added,{' '}
                      {syncResult.updatedCount} updated ({syncResult.totalCatalog} total craftable
                      blueprints).
                    </span>
                  </div>
                )}

                {stagedItems.length > 0 && (
                  <div className="mt-4 rounded-[2px] border border-[#9DA938]/40 bg-[#121316] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-[#E6E8EC]">
                          Staged from {stageLabel}
                        </div>
                        <div className="font-mono-tech text-[11px] text-[#8B929E]">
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
                          className="ref-btn-steel rounded-[2px] px-2.5 py-1 text-xs"
                        >
                          Discard
                        </button>
                        <button
                          type="button"
                          disabled={committing}
                          onClick={() => void handleCommitSync()}
                          className="ref-btn-olive rounded-[2px] px-3 py-1.5 text-xs font-bold uppercase tracking-wider disabled:opacity-60"
                        >
                          {committing ? 'Syncing...' : `Commit ${stagedItems.length} Blueprint(s)`}
                        </button>
                      </div>
                    </div>

                    <div className="mt-2.5 flex max-h-40 flex-wrap gap-1.5 overflow-y-auto border-t border-[#232731] pt-2.5">
                      {stagedItems.map((item) => (
                        <span
                          key={item.id}
                          className="rounded-[2px] border border-[#2A2F3A] bg-[#17191E] px-2 py-0.5 text-[11px] text-[#E6E8EC]"
                        >
                          {item.name}{' '}
                          <span className="font-mono-tech text-[#8B929E]">({item.category})</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Right: Manual Add / Edit Single Blueprint */}
          <aside className="xl:col-span-5">
            <div className="ref-panel overflow-hidden rounded-[2px]">
              <div className="ref-strip-dark px-4 py-2 font-mono-tech text-[11px] font-bold tracking-[0.12em] text-[#E6E8EC] uppercase">
                // 2. ADD / UPDATE SINGLE BLUEPRINT
              </div>
              <div className="p-4 sm:p-5">
                <p className="text-xs text-[#8B929E]">
                  Add a newly discovered blueprint or update notes for an existing one by name.
                </p>

                <form onSubmit={(e) => void handleManualAdd(e)} className="mt-3 space-y-3">
                  <div>
                    <label
                      htmlFor="admin-bp-name"
                      className="font-mono-tech mb-1 block text-[11px] font-bold tracking-wider text-[#B6BCC8] uppercase"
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
                      className="ref-input w-full rounded-[2px] px-3 py-2 text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label
                        htmlFor="admin-bp-cat"
                        className="font-mono-tech mb-1 block text-[11px] font-bold tracking-wider text-[#B6BCC8] uppercase"
                      >
                        Category
                      </label>
                      <input
                        id="admin-bp-cat"
                        type="text"
                        value={bpCategory}
                        onChange={(e) => setBpCategory(e.target.value)}
                        className="ref-input w-full rounded-[2px] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="admin-bp-size"
                        className="font-mono-tech mb-1 block text-[11px] font-bold tracking-wider text-[#B6BCC8] uppercase"
                      >
                        Size
                      </label>
                      <input
                        id="admin-bp-size"
                        type="text"
                        value={bpSize}
                        onChange={(e) => setBpSize(e.target.value)}
                        className="ref-input w-full rounded-[2px] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="admin-bp-grade"
                        className="font-mono-tech mb-1 block text-[11px] font-bold tracking-wider text-[#B6BCC8] uppercase"
                      >
                        Grade
                      </label>
                      <input
                        id="admin-bp-grade"
                        type="text"
                        value={bpGrade}
                        onChange={(e) => setBpGrade(e.target.value)}
                        className="ref-input w-full rounded-[2px] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="admin-bp-desc"
                      className="font-mono-tech mb-1 block text-[11px] font-bold tracking-wider text-[#B6BCC8] uppercase"
                    >
                      Short Description
                    </label>
                    <input
                      id="admin-bp-desc"
                      type="text"
                      value={bpDesc}
                      onChange={(e) => setBpDesc(e.target.value)}
                      placeholder="Brief summary of component role"
                      className="ref-input w-full rounded-[2px] px-3 py-1.5 text-xs"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="admin-bp-rec"
                      className="font-mono-tech mb-1 block text-[11px] font-bold tracking-wider text-[#B6BCC8] uppercase"
                    >
                      Recommended for (comma-separated)
                    </label>
                    <input
                      id="admin-bp-rec"
                      type="text"
                      value={bpRecommended}
                      onChange={(e) => setBpRecommended(e.target.value)}
                      placeholder="e.g. Gladius, Arrow, PvP"
                      className="ref-input w-full rounded-[2px] px-3 py-1.5 text-xs"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="admin-bp-source"
                      className="font-mono-tech mb-1 block text-[11px] font-bold tracking-wider text-[#B6BCC8] uppercase"
                    >
                      Acquire via (Contract / Faction)
                    </label>
                    <input
                      id="admin-bp-source"
                      type="text"
                      value={bpSource}
                      onChange={(e) => setBpSource(e.target.value)}
                      placeholder="e.g. Foxwell security contracts"
                      className="ref-input w-full rounded-[2px] px-3 py-1.5 text-xs"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={committing}
                    className="ref-btn-olive inline-flex w-full items-center justify-center gap-1.5 rounded-[2px] px-4 py-2 text-xs font-bold uppercase tracking-wider disabled:opacity-60"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add / Update Blueprint</span>
                  </button>
                </form>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

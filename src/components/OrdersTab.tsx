import { useMemo, useState, type FormEvent } from 'react';
import {
  Bookmark,
  Building2,
  Check,
  ExternalLink,
  LayoutGrid,
  List,
  Search,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import type {
  BlueprintCategoryGroup,
  BlueprintItem,
  CraftingOrder,
  CreateOrderInput,
  CreateWishlistInput,
  MinerProfile,
  OrderQualityPreference,
  WishlistEntry,
} from '../types/ops';
import { CrafterRankBadge } from './CrafterRankBadge';
import { StatusBadge } from './StatusPipeline';
import { formatBlueprintMeta } from '../utils/blueprintCopy';

interface OrdersTabProps {
  catalog: BlueprintItem[];
  miners: MinerProfile[];
  orders: CraftingOrder[];
  wishlist: WishlistEntry[];
  currentUsername: string;
  crafterScores?: Record<string, number>;
  hasActiveOrg?: boolean;
  onOpenOrgModal?: () => void;
  onRegisterUsername: (username: string) => Promise<void>;
  onCreateOrder: (input: CreateOrderInput) => Promise<void>;
  onDeleteOrder: (orderId: string) => Promise<void>;
  onConfirmDelivery?: (orderId: string, thumbsUp: boolean) => Promise<void>;
  onAddWishlist: (input: CreateWishlistInput) => Promise<void>;
  onGoToWishlistTab: () => void;
}

type BrowseLayout = 'tile' | 'list';
type OrderScope = 'mine' | 'all';
type AvailabilityFilter = 'all' | 'craftable' | 'unowned';

const CATEGORY_GROUPS: BlueprintCategoryGroup[] = [
  'All',
  'Components',
  'Mining',
  'Weapons',
  'FPS / Gear',
];

export function getBlueprintCategoryGroup(
  category: string,
): Exclude<BlueprintCategoryGroup, 'All'> {
  const lower = category.toLowerCase();
  if (
    lower.includes('fps') ||
    lower.includes('armor') ||
    lower.includes('gear') ||
    lower.includes('personal') ||
    lower.includes('primary weapon') ||
    lower.includes('sidearm') ||
    lower.includes('backpack') ||
    lower.includes('magazine')
  ) {
    return 'FPS / Gear';
  }
  if (
    lower.includes('weapon') ||
    lower.includes('cannon') ||
    lower.includes('gun') ||
    lower.includes('repeater') ||
    lower.includes('gatling')
  ) {
    return 'Weapons';
  }
  if (lower.includes('mining')) {
    return 'Mining';
  }
  return 'Components';
}

export function OrdersTab({
  catalog,
  miners,
  orders,
  wishlist,
  currentUsername,
  crafterScores = {},
  hasActiveOrg = true,
  onOpenOrgModal,
  onCreateOrder,
  onDeleteOrder,
  onConfirmDelivery,
  onAddWishlist,
  onGoToWishlistTab,
}: OrdersTabProps) {
  const isGuestBrowse = !currentUsername || !hasActiveOrg;
  const [categoryGroup, setCategoryGroup] = useState<BlueprintCategoryGroup>('All');
  const [subCategory, setSubCategory] = useState<string>('All');
  const [availabilityFilter, setAvailabilityFilter] = useState<AvailabilityFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [layout, setLayout] = useState<BrowseLayout>('tile');
  const [orderScope, setOrderScope] = useState<OrderScope>('mine');

  // Highlighted blueprint (starts empty so nothing is pre-selected)
  const [selectedBlueprintId, setSelectedBlueprintId] = useState<string>('');
  const [quantity, setQuantity] = useState<number>(1);
  const [qualityPreference, setQualityPreference] = useState<OrderQualityPreference>('Standard');
  const [reason, setReason] = useState('');
  const [confirmingOrderId, setConfirmingOrderId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Wishlist box state (when an unowned blueprint is highlighted)
  const [wishlistNote, setWishlistNote] = useState('');
  const [submittingWishlist, setSubmittingWishlist] = useState(false);
  const [wishlistMessage, setWishlistMessage] = useState<string | null>(null);
  const [wishlistError, setWishlistError] = useState<string | null>(null);

  // Removing own order
  const [deletingOrderId, setDeletingOrderId] = useState<string | null>(null);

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

  const craftableCatalog = useMemo(
    () => catalog.filter((item) => (holdersByBlueprint.get(item.id)?.length ?? 0) > 0),
    [catalog, holdersByBlueprint],
  );

  const availableSubCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of catalog) {
      if (
        categoryGroup !== 'All' &&
        getBlueprintCategoryGroup(item.category) !== categoryGroup
      ) {
        continue;
      }
      counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [catalog, categoryGroup]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog
      .filter((item) => {
        if (
          categoryGroup !== 'All' &&
          getBlueprintCategoryGroup(item.category) !== categoryGroup
        ) {
          return false;
        }
        if (subCategory !== 'All' && item.category !== subCategory) {
          return false;
        }
        if (!isGuestBrowse) {
          const hasHolders = (holdersByBlueprint.get(item.id)?.length ?? 0) > 0;
          if (availabilityFilter === 'craftable' && !hasHolders) return false;
          if (availabilityFilter === 'unowned' && hasHolders) return false;
        }
        if (!q) return true;
        const searchable = [
          item.name,
          item.category,
          item.size,
          item.grade,
          item.description,
          ...item.recommendedFor,
          ...item.aliases,
        ]
          .join(' ')
          .toLowerCase();
        return searchable.includes(q);
      })
      .sort((a, b) => {
        const aHasHolder = (holdersByBlueprint.get(a.id)?.length ?? 0) > 0 ? 0 : 1;
        const bHasHolder = (holdersByBlueprint.get(b.id)?.length ?? 0) > 0 ? 0 : 1;
        if (aHasHolder !== bHasHolder) return aHasHolder - bHasHolder;
        return a.name.localeCompare(b.name);
      });
  }, [catalog, categoryGroup, subCategory, availabilityFilter, isGuestBrowse, searchQuery, holdersByBlueprint]);

  const userWishlistedIds = useMemo(() => {
    if (!currentUsername) return new Set<string>();
    const lower = currentUsername.trim().toLowerCase();
    return new Set(
      wishlist
        .filter((w) => w.requesterName.trim().toLowerCase() === lower)
        .map((w) => w.blueprintId),
    );
  }, [wishlist, currentUsername]);

  const wishlistCountsByBp = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of wishlist) {
      map.set(entry.blueprintId, (map.get(entry.blueprintId) ?? 0) + 1);
    }
    return map;
  }, [wishlist]);

  const selectedBlueprint = catalog.find((item) => item.id === selectedBlueprintId) ?? null;
  const selectedHolders = selectedBlueprint
    ? holdersByBlueprint.get(selectedBlueprint.id) ?? []
    : [];
  const isWishlistMode = Boolean(selectedBlueprint && selectedHolders.length === 0);

  const myOrders = useMemo(() => {
    if (!currentUsername) return [];
    const target = currentUsername.trim().toLowerCase();
    return orders
      .filter((o) => o.requesterName.trim().toLowerCase() === target)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [orders, currentUsername]);

  const allOrdersSorted = useMemo(
    () =>
      [...orders].sort((a, b) => {
        if (a.status === 'Delivered' && b.status !== 'Delivered') return 1;
        if (a.status !== 'Delivered' && b.status === 'Delivered') return -1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }),
    [orders],
  );

  const displayedOrders = orderScope === 'mine' && currentUsername ? myOrders : allOrdersSorted;

  function handleHighlightBlueprint(item: BlueprintItem) {
    setSelectedBlueprintId(item.id);
    setSubmitError(null);
    setSubmitMessage(null);
    setWishlistError(null);
    setWishlistMessage(null);
  }

  async function handleOrderSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    setSubmitMessage(null);

    if (!currentUsername) {
      setSubmitError('Register your username first.');
      return;
    }
    if (!selectedBlueprint || selectedHolders.length === 0) {
      setSubmitError('Select an available item to order.');
      return;
    }
    if (!reason.trim()) {
      setSubmitError('Please briefly explain what this order is for.');
      return;
    }

    setSubmitting(true);
    try {
      await onCreateOrder({
        blueprintId: selectedBlueprint.id,
        quantity: Math.max(1, quantity || 1),
        requesterName: currentUsername,
        note: reason.trim(),
        qualityPreference,
      });
      setSubmitMessage(
        `Submitted ${Math.max(1, quantity || 1)}× ${selectedBlueprint.name}.`,
      );
      setOrderScope('mine');
      setSelectedBlueprintId('');
      setQuantity(1);
      setQualityPreference('Standard');
      setReason('');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to submit order.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleWishlistSubmit(e: FormEvent) {
    e.preventDefault();
    setWishlistError(null);
    setWishlistMessage(null);

    if (!currentUsername) {
      setWishlistError('Register your username first.');
      return;
    }
    if (!selectedBlueprint) {
      setWishlistError('Select a blueprint to wishlist.');
      return;
    }

    setSubmittingWishlist(true);
    try {
      await onAddWishlist({
        blueprintId: selectedBlueprint.id,
        requesterName: currentUsername,
        note: wishlistNote.trim(),
      });
      setWishlistMessage(`Added ${selectedBlueprint.name} to the org Wishlist.`);
      setWishlistNote('');
    } catch (err) {
      setWishlistError(err instanceof Error ? err.message : 'Could not add to wishlist.');
    } finally {
      setSubmittingWishlist(false);
    }
  }

  async function handleDeleteOrder(orderId: string) {
    setDeletingOrderId(orderId);
    try {
      await onDeleteOrder(orderId);
    } finally {
      setDeletingOrderId(null);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Craftable Master Blueprint Catalog Browser */}
      <section className="space-y-4 lg:col-span-7">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Craftable Blueprints ({filteredCatalog.length} of {catalog.length})
              </h2>
              <p className="text-xs text-slate-400">
                Click an available item to order, or highlight a greyed-out blueprint to wishlist
                it on the right.
              </p>
            </div>

            <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5">
              <button
                type="button"
                onClick={() => setLayout('tile')}
                aria-label="Tile view"
                title="Tile view"
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                  layout === 'tile'
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Tiles</span>
              </button>
              <button
                type="button"
                onClick={() => setLayout('list')}
                aria-label="List view"
                title="List view"
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                  layout === 'list'
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                <span>List</span>
              </button>
            </div>
          </div>

          {/* Search + Category Pills */}
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by item, category, or ship (e.g. Gladius, Stealth, Prospector)..."
                className="w-full rounded-lg border border-slate-800 bg-slate-950 py-2 pr-3 pl-9 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {CATEGORY_GROUPS.map((group) => (
                <button
                  key={group}
                  type="button"
                  onClick={() => {
                    setCategoryGroup(group);
                    setSubCategory('All');
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    categoryGroup === group
                      ? 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-500/40'
                      : 'bg-slate-950 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {group}
                </button>
              ))}
            </div>
          </div>

          {/* Availability ("Who Can Craft This?") Filter when signed into an org */}
          {!isGuestBrowse && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-2.5">
              <span className="text-[11px] font-medium text-slate-500">Availability:</span>
              {(
                [
                  { id: 'all', label: `All (${catalog.length})` },
                  { id: 'craftable', label: `Craftable in Org (${craftableCatalog.length})` },
                  {
                    id: 'unowned',
                    label: `Unowned / Wishlist (${Math.max(0, catalog.length - craftableCatalog.length)})`,
                  },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setAvailabilityFilter(f.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                    availabilityFilter === f.id
                      ? f.id === 'craftable'
                        ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/40'
                        : f.id === 'unowned'
                          ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-500/40'
                          : 'bg-slate-800 text-slate-100'
                      : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}

          {/* Sub-category Pills */}
          {availableSubCategories.length > 1 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-2.5">
              <span className="text-[11px] font-medium text-slate-500">Sub-category:</span>
              <button
                type="button"
                onClick={() => setSubCategory('All')}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  subCategory === 'All'
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                All
              </button>
              {availableSubCategories.map(([sub, count]) => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => setSubCategory(sub)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                    subCategory === sub
                      ? 'bg-slate-800 text-sky-200 ring-1 ring-sky-500/40'
                      : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                  }`}
                >
                  {sub} <span className="text-slate-500">({count})</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Blueprint Results */}
        {filteredCatalog.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
            No craftable blueprints match your search.
          </div>
        ) : layout === 'tile' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {filteredCatalog.map((item) => {
              const holders = holdersByBlueprint.get(item.id) ?? [];
              const hasHolders = holders.length > 0;
              const isSelected = item.id === selectedBlueprintId;
              const alreadyWishlisted = userWishlistedIds.has(item.id);
              const wishCount = wishlistCountsByBp.get(item.id) ?? 0;

              return (
                <article
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleHighlightBlueprint(item)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleHighlightBlueprint(item);
                    }
                  }}
                  className={`flex cursor-pointer flex-col justify-between rounded-xl border p-4 text-left transition ${
                    isGuestBrowse
                      ? isSelected
                        ? 'border-sky-500 bg-slate-900 ring-1 ring-sky-500/30'
                        : 'border-slate-800 bg-slate-900/85 hover:border-slate-600'
                      : !hasHolders
                        ? isSelected
                          ? 'border-amber-500/70 bg-slate-900/80 opacity-95 ring-1 ring-amber-500/30'
                          : 'border-slate-800/70 bg-slate-900/40 opacity-65 hover:opacity-85'
                        : isSelected
                          ? 'border-sky-500 bg-slate-900 ring-1 ring-sky-500/30'
                          : 'border-slate-800 bg-slate-900/85 hover:border-slate-600'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-semibold text-slate-100">{item.name}</h3>
                        <p className="text-xs text-slate-400">{formatBlueprintMeta(item)}</p>
                      </div>
                      {!isGuestBrowse && (
                        <span
                          className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-medium ${
                            hasHolders
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {hasHolders ? holders.map((h) => h.name).join(', ') : 'No builder yet'}
                        </span>
                      )}
                    </div>

                    <p className="mt-2 text-xs text-slate-300">{item.description}</p>

                    {item.recommendedFor.length > 0 && (
                      <p className="mt-2 text-[11px] text-slate-400">
                        <span className="font-medium text-slate-300">Recommended for:</span>{' '}
                        {item.recommendedFor.join(', ')}
                      </p>
                    )}
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-3">
                    <div className="flex items-center gap-2 text-[11px] text-slate-500">
                      {!hasHolders && (
                        <>
                          <span>{wishCount > 0 ? `${wishCount} on wishlist` : 'Unowned BP'}</span>
                          <a
                            href="https://scmdb.net/"
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-0.5 text-slate-400 hover:text-sky-300"
                          >
                            <span>SCMDB</span>
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        </>
                      )}
                    </div>

                    {hasHolders ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleHighlightBlueprint(item);
                        }}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                          isSelected
                            ? 'bg-sky-500 text-slate-950'
                            : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                        }`}
                      >
                        {isSelected ? 'Selected' : 'Order'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleHighlightBlueprint(item);
                        }}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                          isSelected
                            ? 'bg-amber-500 text-slate-950'
                            : alreadyWishlisted
                              ? 'bg-amber-500/20 text-amber-200'
                              : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                        }`}
                      >
                        {alreadyWishlisted ? (
                          <>
                            <Check className="h-3 w-3" />
                            <span>Wishlisted</span>
                          </>
                        ) : (
                          <>
                            <Bookmark className="h-3 w-3" />
                            <span>{isSelected ? 'Selected' : 'Wishlist'}</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
            <div className="divide-y divide-slate-800">
              {filteredCatalog.map((item) => {
                const holders = holdersByBlueprint.get(item.id) ?? [];
                const hasHolders = holders.length > 0;
                const isSelected = item.id === selectedBlueprintId;
                const alreadyWishlisted = userWishlistedIds.has(item.id);

                return (
                  <div
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleHighlightBlueprint(item)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleHighlightBlueprint(item);
                      }
                    }}
                    className={`flex cursor-pointer flex-wrap items-center justify-between gap-3 px-4 py-3 transition ${
                      !hasHolders
                        ? isSelected
                          ? 'bg-amber-500/10 opacity-95'
                          : 'bg-slate-950/40 opacity-65 hover:opacity-85'
                        : isSelected
                          ? 'bg-slate-800/70'
                          : 'hover:bg-slate-800/35'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-slate-100">{item.name}</span>
                        <span className="text-xs text-slate-400">
                          {formatBlueprintMeta(item)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {item.description}
                        {item.recommendedFor.length > 0 && (
                          <span className="text-slate-500">
                            {' '}
                            — Recommended for: {item.recommendedFor.join(', ')}
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                          hasHolders
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {hasHolders ? holders.map((h) => h.name).join(', ') : 'No builder'}
                      </span>

                      {hasHolders ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleHighlightBlueprint(item);
                          }}
                          className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                            isSelected
                              ? 'bg-sky-500 text-slate-950'
                              : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                          }`}
                        >
                          {isSelected ? 'Selected' : 'Order'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleHighlightBlueprint(item);
                          }}
                          className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                            isSelected
                              ? 'bg-amber-500 text-slate-950'
                              : alreadyWishlisted
                                ? 'bg-amber-500/20 text-amber-200'
                                : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                          }`}
                        >
                          {alreadyWishlisted ? 'Wishlisted' : isSelected ? 'Selected' : 'Wishlist'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Right: Guest Blueprint Inspector OR Place Order / Wishlist Box + Your Orders */}
      <aside className="space-y-5 lg:col-span-5">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          {isGuestBrowse ? (
            <div className="space-y-4">
              {selectedBlueprint ? (
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-slate-100">
                        {selectedBlueprint.name}
                      </div>
                      <div className="mt-0.5 text-slate-400">
                        {formatBlueprintMeta(selectedBlueprint)}
                      </div>
                    </div>
                    <a
                      href="https://scmdb.net/"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 text-slate-400 hover:text-sky-300"
                    >
                      <span>SCMDB</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <p className="mt-2 text-slate-300">{selectedBlueprint.description}</p>
                  <div className="mt-3 border-t border-slate-800 pt-2.5">
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Crafting Materials
                    </div>
                    {selectedBlueprint.recipe.length > 0 ? (
                      <ul className="space-y-1">
                        {selectedBlueprint.recipe.map((slot, idx) => (
                          <li
                            key={`${slot.slotName}-${idx}`}
                            className="flex items-center justify-between text-slate-300"
                          >
                            <span>
                              {slot.material}{' '}
                              <span className="text-slate-500">({slot.slotName})</span>
                            </span>
                            <span className="font-mono-tech text-slate-200">
                              {slot.amount} {slot.unit}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-slate-500">Unknown</p>
                    )}
                  </div>
                </div>
              ) : (
                <div>
                  <h2 className="text-base font-semibold text-slate-100">
                    Place Crafting Orders with Your Org
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    Click any blueprint on the left to inspect its details and materials. Sign in
                    with Discord and join your org to see which crafters own each blueprint, submit
                    orders, and track mining bills.
                  </p>
                </div>
              )}

              {!currentUsername ? (
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2.5 text-center text-xs text-slate-400">
                  Use <span className="font-medium text-indigo-300">Sign in with Discord</span> in
                  the top-right corner to join your org and place orders.
                </div>
              ) : (
                <div className="space-y-2 border-t border-slate-800 pt-3">
                  <button
                    type="button"
                    onClick={onOpenOrgModal}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-500 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-400"
                  >
                    <Building2 className="h-4 w-4" />
                    <span>Join or Create an Org to Order</span>
                  </button>
                </div>
              )}
            </div>
          ) : isWishlistMode && selectedBlueprint ? (
            <div>
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Bookmark className="h-4 w-4 text-amber-400" />
                  <h2 className="text-base font-semibold text-slate-100">Wishlist Blueprint</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedBlueprintId('')}
                  className="text-xs text-slate-400 hover:text-slate-200"
                >
                  Back to Place Order
                </button>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs">
                <div className="font-semibold text-slate-100">{selectedBlueprint.name}</div>
                <div className="mt-0.5 text-slate-400">
                  {formatBlueprintMeta(selectedBlueprint)} — No builder owns this BP yet
                </div>
                {selectedBlueprint.sourceHint && (
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-sky-300">
                    <span>Acquire via: {selectedBlueprint.sourceHint}</span>
                    <a
                      href="https://scmdb.net/"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 text-slate-400 hover:text-sky-300"
                    >
                      <span>SCMDB</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                )}
              </div>

              {userWishlistedIds.has(selectedBlueprint.id) ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  <span>You have already wishlisted {selectedBlueprint.name}.</span>
                  <button
                    type="button"
                    onClick={onGoToWishlistTab}
                    className="font-semibold underline hover:text-white"
                  >
                    View Wishlist →
                  </button>
                </div>
              ) : (
                <form onSubmit={(e) => void handleWishlistSubmit(e)} className="mt-3 space-y-3">
                  <div>
                    <label
                      htmlFor="wishlist-note"
                      className="mb-1 block text-xs font-medium text-slate-300"
                    >
                      Why do you want this blueprint? <span className="text-slate-500">(optional)</span>
                    </label>
                    <textarea
                      id="wishlist-note"
                      rows={2}
                      value={wishlistNote}
                      onChange={(e) => setWishlistNote(e.target.value)}
                      placeholder="e.g. Stealth Sabre refit or Aaron Halo mining"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                    />
                  </div>

                  {wishlistError && <p className="text-xs text-rose-300">{wishlistError}</p>}
                  {wishlistMessage && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-300">
                      <span>{wishlistMessage}</span>
                      <button
                        type="button"
                        onClick={onGoToWishlistTab}
                        className="font-semibold underline hover:text-white"
                      >
                        View Wishlist →
                      </button>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submittingWishlist}
                    className="w-full rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
                  >
                    {submittingWishlist ? 'Adding...' : 'Add to Wishlist'}
                  </button>
                </form>
              )}
            </div>
          ) : (
            <div>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-100">Place Order</h2>
                <span className="text-xs text-slate-400">
                  Ordering as <strong className="text-slate-200">{currentUsername}</strong>
                </span>
              </div>

              <form onSubmit={(e) => void handleOrderSubmit(e)} className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <div className="sm:col-span-3">
                    <label
                      htmlFor="order-item-select"
                      className="mb-1 block text-xs font-medium text-slate-300"
                    >
                      Blueprint
                    </label>
                    <select
                      id="order-item-select"
                      value={selectedBlueprint && selectedHolders.length > 0 ? selectedBlueprint.id : ''}
                      onChange={(e) => setSelectedBlueprintId(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
                    >
                      <option value="">— Select item —</option>
                      {craftableCatalog.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} ({item.category})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-1">
                    <label
                      htmlFor="order-qty"
                      className="mb-1 block text-xs font-medium text-slate-300"
                    >
                      Qty
                    </label>
                    <input
                      id="order-qty"
                      type="number"
                      min={1}
                      max={50}
                      value={quantity}
                      onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                      className="font-mono-tech w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                </div>

                {selectedBlueprint && selectedHolders.length > 0 && (
                  <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs text-slate-400">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>Builders:</span>
                      {selectedHolders.map((h) => (
                        <span key={h.id} className="inline-flex items-center gap-1 text-slate-200">
                          <span>{h.name}</span>
                          <CrafterRankBadge
                            score={crafterScores[h.name.trim().toLowerCase()]}
                          />
                        </span>
                      ))}
                    </div>
                    <div className="font-mono-tech mt-0.5 text-[11px] text-slate-400">
                      {selectedBlueprint.recipe.length > 0
                        ? selectedBlueprint.recipe
                            .map((s) => `${s.amount} ${s.unit} ${s.material}`)
                            .join(' · ')
                        : 'Recipe: Unknown'}
                    </div>
                  </div>
                )}

                <div>
                  <span className="mb-1 block text-xs font-medium text-slate-300">
                    Quality Target
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['Standard', 'High-Q (800+q)'] as const).map((qOpt) => (
                      <button
                        key={qOpt}
                        type="button"
                        onClick={() => setQualityPreference(qOpt)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                          qualityPreference === qOpt
                            ? qOpt === 'High-Q (800+q)'
                              ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                              : 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                            : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {qOpt}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="order-justification"
                    className="mb-1 block text-xs font-medium text-slate-300"
                  >
                    What is this order for? <span className="text-slate-500">(required)</span>
                  </label>
                  <textarea
                    id="order-justification"
                    rows={2}
                    required
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Briefly explain what you need this item for (e.g. Hornet shield refit for Friday op)"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                {submitError && <p className="text-xs text-rose-300">{submitError}</p>}
                {submitMessage && <p className="text-xs text-emerald-300">{submitMessage}</p>}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-60"
                >
                  {submitting ? 'Submitting...' : 'Submit Order'}
                </button>
              </form>
            </div>
          )}
        </div>

        {/* Orders List (with Remove button on user's own orders) */}
        {!isGuestBrowse && (
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-100">
              {orderScope === 'mine' && currentUsername
                ? `${currentUsername}'s Orders`
                : 'Org Order Queue'}
            </h2>

            {currentUsername && (
              <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setOrderScope('mine')}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    orderScope === 'mine'
                      ? 'bg-slate-800 text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  My Orders ({myOrders.length})
                </button>
                <button
                  type="button"
                  onClick={() => setOrderScope('all')}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    orderScope === 'all'
                      ? 'bg-slate-800 text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  All ({orders.length})
                </button>
              </div>
            )}
          </div>

          {displayedOrders.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-800 p-5 text-center text-xs text-slate-400">
              {orderScope === 'mine' && currentUsername
                ? `No orders placed by ${currentUsername} yet.`
                : 'No orders in the queue.'}
            </p>
          ) : (
            <div className="space-y-2.5">
              {displayedOrders.map((order) => {
                const isOwnOrder =
                  Boolean(currentUsername) &&
                  order.requesterName.trim().toLowerCase() ===
                    currentUsername.trim().toLowerCase();

                return (
                  <div
                    key={order.id}
                    className={`rounded-lg border border-slate-800 bg-slate-950/70 p-3 ${
                      order.status === 'Delivered' ? 'opacity-70' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-tech text-xs font-semibold text-sky-300">
                            {order.quantity}×
                          </span>
                          <span className="text-sm font-semibold text-slate-100">
                            {order.itemName}
                          </span>
                          {order.qualityPreference === 'High-Q (800+q)' && (
                            <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                              High-Q
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                          <span>{order.requesterName}</span>
                          {order.assignedCrafter ? (
                            <span className="inline-flex items-center gap-1">
                              <span>· Crafter: {order.assignedCrafter}</span>
                              <CrafterRankBadge
                                score={crafterScores[order.assignedCrafter.trim().toLowerCase()]}
                              />
                            </span>
                          ) : (
                            <span>· Queued</span>
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <StatusBadge status={order.status} showIcon={false} />
                        {isOwnOrder && (
                          <button
                            type="button"
                            disabled={deletingOrderId === order.id}
                            onClick={() => void handleDeleteOrder(order.id)}
                            title="Remove this order"
                            aria-label={`Remove ${order.itemName} order`}
                            className="rounded p-1 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-300 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    {order.note && <p className="mt-2 text-xs text-slate-300">“{order.note}”</p>}
                    {(order.pickupLocation || order.crafterNote) && (
                      <p className="mt-1.5 text-xs text-amber-200/90">
                        {order.pickupLocation ? `Pickup: ${order.pickupLocation}` : ''}
                        {order.pickupLocation && order.crafterNote ? ' · ' : ''}
                        {order.crafterNote ? `Crafter note: “${order.crafterNote}”` : ''}
                      </p>
                    )}
                    {isOwnOrder &&
                      order.status === 'Delivered' &&
                      !order.deliveryConfirmed &&
                      onConfirmDelivery && (
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs">
                          <span className="text-emerald-200">Did you receive this item?</span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={confirmingOrderId === order.id}
                              onClick={async () => {
                                setConfirmingOrderId(order.id);
                                try {
                                  await onConfirmDelivery(order.id, true);
                                } finally {
                                  setConfirmingOrderId(null);
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                            >
                              <ThumbsUp className="h-3 w-3" />
                              <span>
                                Confirm &amp; Thank {order.assignedCrafter || 'Crafter'}
                              </span>
                            </button>
                            <button
                              type="button"
                              disabled={confirmingOrderId === order.id}
                              onClick={async () => {
                                setConfirmingOrderId(order.id);
                                try {
                                  await onConfirmDelivery(order.id, false);
                                } finally {
                                  setConfirmingOrderId(null);
                                }
                              }}
                              className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:text-white disabled:opacity-50"
                            >
                              Confirm Only
                            </button>
                          </div>
                        </div>
                      )}
                    {order.deliveryConfirmed && (
                      <div className="mt-1.5 text-[11px] text-emerald-400">
                        ✓ Receipt confirmed{order.thumbsUpGiven ? ' · 👍 Crafter thanked' : ''}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        )}
      </aside>
    </div>
  );
}

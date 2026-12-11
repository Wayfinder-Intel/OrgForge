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
        <div className="exp-glass overflow-hidden">
          <div className="exp-bar">
            <span className="flex items-center gap-2">
              <span className="optical-dot bg-sky-300 text-sky-300" />
              SCHEMATICS INDEX
            </span>
            <div className="flex items-center gap-3">
              <span className="text-sky-200/80">
                {filteredCatalog.length} / {catalog.length}
              </span>
              <div className="inline-flex rounded-full border border-sky-200/15 bg-sky-950/35 p-0.5">
                <button
                  type="button"
                  onClick={() => setLayout('tile')}
                  aria-label="Tile view"
                  title="Tile view"
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] tracking-[0.14em] uppercase transition ${
                    layout === 'tile'
                      ? 'bg-sky-300/20 text-sky-100'
                      : 'text-sky-200/50 hover:text-sky-100'
                  }`}
                >
                  <LayoutGrid className="h-3 w-3" />
                  <span>GRID</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLayout('list')}
                  aria-label="List view"
                  title="List view"
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] tracking-[0.14em] uppercase transition ${
                    layout === 'list'
                      ? 'bg-sky-300/20 text-sky-100'
                      : 'text-sky-200/50 hover:text-sky-100'
                  }`}
                >
                  <List className="h-3 w-3" />
                  <span>LIST</span>
                </button>
              </div>
            </div>
          </div>

          <div className="p-4">
            {/* Search + Category Strip */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-sky-200/40" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search schematics, class, or hull..."
                  className="exp-input w-full py-2 pr-3 pl-9 text-xs placeholder:text-sky-200/35"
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
                    className={`font-mono-tech rounded-full border px-2.5 py-1 text-[10px] tracking-[0.14em] uppercase transition ${
                      categoryGroup === group
                        ? 'border-sky-300/50 bg-sky-300/15 text-sky-100'
                        : 'border-transparent text-sky-200/55 hover:border-sky-200/15 hover:text-sky-100'
                    }`}
                  >
                    {group}
                  </button>
                ))}
              </div>
            </div>

            {/* Availability + Sub-category Row */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-sky-200/10 pt-3">
              {!isGuestBrowse ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: `All (${catalog.length})` },
                      { id: 'craftable', label: `Craftable (${craftableCatalog.length})` },
                      {
                        id: 'unowned',
                        label: `Unowned (${Math.max(0, catalog.length - craftableCatalog.length)})`,
                      },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setAvailabilityFilter(f.id)}
                      className={`font-mono-tech rounded-full border px-2.5 py-0.5 text-[10px] tracking-[0.12em] uppercase transition ${
                        availabilityFilter === f.id
                          ? f.id === 'craftable'
                            ? 'border-sky-300/55 bg-sky-300/15 text-sky-100'
                            : f.id === 'unowned'
                              ? 'border-[#FF8A3D]/55 bg-[#FF8A3D]/15 text-[#FFC196]'
                              : 'border-sky-200/35 bg-sky-200/10 text-[#F0F9FF]'
                          : 'border-transparent text-sky-200/50 hover:text-sky-100'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              ) : (
                <span className="font-mono-tech text-[10px] tracking-[0.14em] text-sky-200/45 uppercase">
                  Select a schematic to inspect recipe slots
                </span>
              )}

              {availableSubCategories.length > 1 && (
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="sub-category-select"
                    className="font-mono-tech text-[10px] tracking-[0.14em] text-sky-200/45 uppercase"
                  >
                    Class
                  </label>
                  <select
                    id="sub-category-select"
                    value={subCategory}
                    onChange={(e) => setSubCategory(e.target.value)}
                    className="exp-input font-mono-tech px-2.5 py-1 text-[10px] tracking-[0.12em] text-[#E4F2FC] uppercase"
                  >
                    <option value="All" className="bg-[#040911]">
                      All Classes
                    </option>
                    {availableSubCategories.map(([sub, count]) => (
                      <option key={sub} value={sub} className="bg-[#040911]">
                        {sub} ({count})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Blueprint Results */}
        {filteredCatalog.length === 0 ? (
          <div className="exp-glass p-10 text-center font-mono-tech text-xs tracking-[0.16em] text-sky-200/45 uppercase">
            No schematics match query.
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
                  className={`exp-pane flex cursor-pointer flex-col justify-between p-4 text-left transition duration-150 ${
                    isGuestBrowse
                      ? isSelected
                        ? 'exp-selected-cyan'
                        : 'hover:border-sky-300/30 hover:bg-sky-950/35'
                      : !hasHolders
                        ? isSelected
                          ? 'exp-selected-amber'
                          : 'opacity-75 hover:border-[#FF8A3D]/35 hover:opacity-100'
                        : isSelected
                          ? 'exp-selected-cyan'
                          : 'hover:border-sky-300/35 hover:bg-sky-950/35'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tech truncate text-[10px] tracking-[0.14em] text-sky-200/55 uppercase">
                        {formatBlueprintMeta(item)}
                      </span>
                      {!isGuestBrowse && (
                        <span
                          className={`font-mono-tech inline-flex shrink-0 items-center gap-1.5 text-[10px] tracking-[0.12em] uppercase ${
                            hasHolders ? 'text-sky-300' : 'text-[#FF8A3D]/85'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              hasHolders
                                ? 'bg-sky-300 shadow-[0_0_6px_#7dd3fc]'
                                : 'bg-[#FF8A3D]/80'
                            }`}
                          />
                          {hasHolders ? `${holders.length} org` : 'unowned'}
                        </span>
                      )}
                    </div>

                    <h3 className="font-display mt-2 text-lg font-medium tracking-[0.08em] text-[#F0F9FF] uppercase">
                      {item.name}
                    </h3>

                    <p className="mt-1 text-xs leading-relaxed text-sky-100/60">
                      {item.description}
                    </p>

                    {!isGuestBrowse && hasHolders && (
                      <p className="font-mono-tech mt-2 truncate text-[10px] text-sky-200/45">
                        Crafters:{' '}
                        <span className="text-sky-100/85">
                          {holders.map((h) => h.name).join(', ')}
                        </span>
                      </p>
                    )}

                    {item.recommendedFor.length > 0 && (
                      <p className="mt-1.5 text-[11px] text-sky-200/45">
                        <span className="font-mono-tech text-[9px] tracking-[0.14em] uppercase">
                          Fit
                        </span>{' '}
                        <span className="text-sky-100/70">{item.recommendedFor.join(', ')}</span>
                      </p>
                    )}
                  </div>

                  <div className="mt-3.5 flex items-center justify-between border-t border-sky-200/10 pt-2.5">
                    <div className="font-mono-tech flex items-center gap-2 text-[10px] tracking-[0.12em] text-sky-200/40 uppercase">
                      {!hasHolders ? (
                        <>
                          <span>{wishCount > 0 ? `${wishCount} wanted` : 'Unowned'}</span>
                          <a
                            href="https://scmdb.net/"
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-0.5 text-sky-200/60 hover:text-sky-200"
                          >
                            <span>SCMDB</span>
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        </>
                      ) : (
                        <span>
                          {item.recipe.length > 0
                            ? `${item.recipe.length} material${item.recipe.length === 1 ? '' : 's'}`
                            : 'Recipe TBD'}
                        </span>
                      )}
                    </div>

                    {hasHolders ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleHighlightBlueprint(item);
                        }}
                        className={`font-mono-tech px-2.5 py-0.5 text-[10px] tracking-[0.14em] uppercase transition ${
                          isSelected ? 'exp-btn-cyan' : 'exp-btn-ghost'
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
                        className={`font-mono-tech inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] tracking-[0.14em] uppercase transition ${
                          isSelected || alreadyWishlisted ? 'exp-btn-amber' : 'exp-btn-ghost'
                        }`}
                      >
                        {alreadyWishlisted ? (
                          <>
                            <Check className="h-2.5 w-2.5" />
                            <span>Tracked</span>
                          </>
                        ) : (
                          <>
                            <Bookmark className="h-2.5 w-2.5" />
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
          <div className="exp-glass overflow-hidden">
            <div className="divide-y divide-sky-200/10">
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
                          ? 'bg-[#FF8A3D]/12'
                          : 'opacity-70 hover:bg-sky-300/[0.04] hover:opacity-100'
                        : isSelected
                          ? 'bg-sky-300/12'
                          : 'hover:bg-sky-300/[0.05]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-display text-base font-medium tracking-[0.08em] text-[#F0F9FF] uppercase">
                          {item.name}
                        </span>
                        <span className="font-mono-tech text-[10px] tracking-[0.14em] text-sky-200/50 uppercase">
                          {formatBlueprintMeta(item)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-sky-100/55">
                        {item.description}
                        {item.recommendedFor.length > 0 && (
                          <span className="text-sky-200/40">
                            {' '}
                            · {item.recommendedFor.join(', ')}
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <span
                        className={`font-mono-tech text-[10px] tracking-[0.12em] uppercase ${
                          hasHolders ? 'text-sky-300' : 'text-[#FF8A3D]/80'
                        }`}
                      >
                        {hasHolders ? holders.map((h) => h.name).join(', ') : 'unowned'}
                      </span>

                      {hasHolders ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleHighlightBlueprint(item);
                          }}
                          className={`font-mono-tech px-2.5 py-0.5 text-[10px] tracking-[0.14em] uppercase ${
                            isSelected ? 'exp-btn-cyan' : 'exp-btn-ghost'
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
                          className={`font-mono-tech px-2.5 py-0.5 text-[10px] tracking-[0.14em] uppercase ${
                            isSelected || alreadyWishlisted ? 'exp-btn-amber' : 'exp-btn-ghost'
                          }`}
                        >
                          {alreadyWishlisted ? 'Tracked' : isSelected ? 'Selected' : 'Wishlist'}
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

      {/* Right: Floating Optical Inspector / Order Terminal + Queue */}
      <aside className="space-y-4 lg:col-span-5">
        <div className="exp-glass overflow-hidden">
          <div className="exp-bar">
            <span>
              {isGuestBrowse
                ? 'SCHEMATIC INSPECTOR'
                : isWishlistMode && selectedBlueprint
                  ? 'WISHLIST REQUEST'
                  : 'ORDER DISPATCH'}
            </span>
            {!isGuestBrowse && !isWishlistMode && (
              <span className="text-sky-300/90">{currentUsername}</span>
            )}
          </div>

          <div className="p-4 sm:p-5">
            {isGuestBrowse ? (
              <div className="space-y-4">
                {selectedBlueprint ? (
                  <div className="exp-pane p-4 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-display text-lg font-medium tracking-[0.08em] text-[#F0F9FF] uppercase">
                          {selectedBlueprint.name}
                        </div>
                        <div className="font-mono-tech mt-0.5 text-[10px] tracking-[0.14em] text-sky-300/80 uppercase">
                          {formatBlueprintMeta(selectedBlueprint)}
                        </div>
                      </div>
                      <a
                        href="https://scmdb.net/"
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono-tech inline-flex items-center gap-0.5 text-[10px] text-sky-200/55 hover:text-sky-200"
                      >
                        <span>SCMDB</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    <p className="mt-2.5 leading-relaxed text-sky-100/70">
                      {selectedBlueprint.description}
                    </p>
                    <div className="mt-3.5 border-t border-sky-200/10 pt-3">
                      <div className="font-mono-tech mb-2 text-[10px] tracking-[0.16em] text-sky-200/50 uppercase">
                        Material Slots
                      </div>
                      {selectedBlueprint.recipe.length > 0 ? (
                        <ul className="divide-y divide-sky-200/10">
                          {selectedBlueprint.recipe.map((slot, idx) => (
                            <li
                              key={`${slot.slotName}-${idx}`}
                              className="flex items-center justify-between py-1.5 text-[#E4F2FC]"
                            >
                              <span>
                                {slot.material}{' '}
                                <span className="font-mono-tech text-[10px] text-sky-200/45">
                                  ({slot.slotName})
                                </span>
                              </span>
                              <span className="font-mono-tech text-sky-300">
                                {slot.amount} {slot.unit}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="font-mono-tech text-[11px] text-sky-200/40">Unknown</p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div>
                    <h2 className="font-display text-lg font-light tracking-[0.1em] text-[#F0F9FF] uppercase">
                      Place Crafting Orders with Your Org
                    </h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-sky-100/60">
                      Select any schematic on the left to inspect its material slots. Connect
                      Discord and link your org channel to see crafter coverage, place orders, and
                      generate mining manifests.
                    </p>
                  </div>
                )}

                {!currentUsername ? (
                  <div className="exp-pane px-3.5 py-2.5 text-center font-mono-tech text-[10px] tracking-[0.12em] text-sky-200/65 uppercase">
                    Tap <span className="text-sky-300">Connect Discord</span> above to link your org
                  </div>
                ) : (
                  <div className="border-t border-sky-200/10 pt-3">
                    <button
                      type="button"
                      onClick={onOpenOrgModal}
                      className="exp-btn-cyan font-mono-tech flex w-full items-center justify-center gap-2 px-4 py-2.5 text-[11px] font-medium tracking-[0.14em] uppercase"
                    >
                      <Building2 className="h-4 w-4" />
                      <span>Join or Create Org</span>
                    </button>
                  </div>
                )}
              </div>
            ) : isWishlistMode && selectedBlueprint ? (
              <div>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Bookmark className="h-4 w-4 text-[#FF8A3D]" />
                    <h2 className="font-display text-base font-medium tracking-[0.12em] text-[#F0F9FF] uppercase">
                      Wishlist Schematic
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedBlueprintId('')}
                    className="font-mono-tech text-[10px] tracking-[0.14em] text-sky-200/55 uppercase hover:text-sky-100"
                  >
                    ← Back
                  </button>
                </div>

                <div className="exp-pane border-[#FF8A3D]/25 p-3.5 text-xs">
                  <div className="font-display text-base font-medium tracking-[0.08em] text-[#F0F9FF] uppercase">
                    {selectedBlueprint.name}
                  </div>
                  <div className="font-mono-tech mt-0.5 text-[10px] tracking-[0.14em] text-[#FFB07C]/80 uppercase">
                    {formatBlueprintMeta(selectedBlueprint)} · Unowned
                  </div>
                  {selectedBlueprint.sourceHint && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-sky-200/10 pt-2 text-sky-300">
                      <span>Acquire via: {selectedBlueprint.sourceHint}</span>
                      <a
                        href="https://scmdb.net/"
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono-tech inline-flex items-center gap-0.5 text-[10px] text-sky-200/55 hover:text-sky-200"
                      >
                        <span>SCMDB</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  )}
                </div>

                {userWishlistedIds.has(selectedBlueprint.id) ? (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded border border-[#FF8A3D]/35 bg-[#FF8A3D]/10 px-3 py-2 text-xs text-[#FFD3B5]">
                    <span>Already tracking {selectedBlueprint.name}.</span>
                    <button
                      type="button"
                      onClick={onGoToWishlistTab}
                      className="font-mono-tech text-[10px] tracking-[0.14em] uppercase underline hover:text-white"
                    >
                      Wishlist →
                    </button>
                  </div>
                ) : (
                  <form onSubmit={(e) => void handleWishlistSubmit(e)} className="mt-3 space-y-3">
                    <div>
                      <label
                        htmlFor="wishlist-note"
                        className="font-mono-tech mb-1.5 block text-[10px] tracking-[0.14em] text-sky-200/55 uppercase"
                      >
                        Note <span className="text-sky-200/30">(Optional)</span>
                      </label>
                      <textarea
                        id="wishlist-note"
                        rows={2}
                        value={wishlistNote}
                        onChange={(e) => setWishlistNote(e.target.value)}
                        placeholder="e.g. Stealth Sabre refit or Aaron Halo mining"
                        className="exp-input w-full px-3 py-2 text-xs placeholder:text-sky-200/30"
                      />
                    </div>

                    {wishlistError && <p className="text-xs text-rose-300">{wishlistError}</p>}
                    {wishlistMessage && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-teal-300">
                        <span>{wishlistMessage}</span>
                        <button
                          type="button"
                          onClick={onGoToWishlistTab}
                          className="font-mono-tech text-[10px] uppercase underline hover:text-white"
                        >
                          Wishlist →
                        </button>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submittingWishlist}
                      className="exp-btn-amber font-mono-tech w-full px-4 py-2.5 text-[11px] font-medium tracking-[0.18em] uppercase disabled:opacity-60"
                    >
                      {submittingWishlist ? 'Logging...' : 'Add to Wishlist'}
                    </button>
                  </form>
                )}
              </div>
            ) : (
              <div>
                <form onSubmit={(e) => void handleOrderSubmit(e)} className="space-y-3.5">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                    <div className="sm:col-span-3">
                      <label
                        htmlFor="order-item-select"
                        className="font-mono-tech mb-1.5 block text-[10px] tracking-[0.14em] text-sky-200/55 uppercase"
                      >
                        Schematic
                      </label>
                      <select
                        id="order-item-select"
                        value={
                          selectedBlueprint && selectedHolders.length > 0
                            ? selectedBlueprint.id
                            : ''
                        }
                        onChange={(e) => setSelectedBlueprintId(e.target.value)}
                        className="exp-input w-full px-3 py-2 text-xs"
                      >
                        <option value="" className="bg-[#040911]">
                          — Select craftable schematic —
                        </option>
                        {craftableCatalog.map((item) => (
                          <option key={item.id} value={item.id} className="bg-[#040911]">
                            {item.name} ({item.category})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-1">
                      <label
                        htmlFor="order-qty"
                        className="font-mono-tech mb-1.5 block text-[10px] tracking-[0.14em] text-sky-200/55 uppercase"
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
                        className="exp-input font-mono-tech w-full px-3 py-2 text-xs"
                      />
                    </div>
                  </div>

                  {selectedBlueprint && selectedHolders.length > 0 && (
                    <div className="exp-pane px-3.5 py-2.5 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5 text-sky-200/60">
                        <span className="font-mono-tech text-[10px] tracking-[0.14em] uppercase">
                          Crafters
                        </span>
                        {selectedHolders.map((h) => (
                          <span
                            key={h.id}
                            className="inline-flex items-center gap-1 text-[#F0F9FF]"
                          >
                            <span>{h.name}</span>
                            <CrafterRankBadge
                              score={crafterScores[h.name.trim().toLowerCase()]}
                            />
                          </span>
                        ))}
                      </div>
                      <div className="font-mono-tech mt-1.5 border-t border-sky-200/10 pt-1.5 text-[10px] text-sky-300/85">
                        {selectedBlueprint.recipe.length > 0
                          ? selectedBlueprint.recipe
                              .map((s) => `${s.amount} ${s.unit} ${s.material}`)
                              .join(' · ')
                          : 'Recipe: Unknown'}
                      </div>
                    </div>
                  )}

                  <div>
                    <span className="font-mono-tech mb-1.5 block text-[10px] tracking-[0.14em] text-sky-200/55 uppercase">
                      Quality Spec
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {(['Standard', 'High-Q (800+q)'] as const).map((qOpt) => (
                        <button
                          key={qOpt}
                          type="button"
                          onClick={() => setQualityPreference(qOpt)}
                          className={`font-mono-tech px-3 py-2 text-[10px] tracking-[0.14em] uppercase transition ${
                            qualityPreference === qOpt
                              ? qOpt === 'High-Q (800+q)'
                                ? 'exp-btn-amber'
                                : 'exp-btn-cyan'
                              : 'exp-btn-ghost'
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
                      className="font-mono-tech mb-1.5 block text-[10px] tracking-[0.14em] text-sky-200/55 uppercase"
                    >
                      Mission Note <span className="text-sky-200/30">(Required)</span>
                    </label>
                    <textarea
                      id="order-justification"
                      rows={2}
                      required
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="e.g. Hornet shield refit for Friday op"
                      className="exp-input w-full px-3 py-2 text-xs placeholder:text-sky-200/30"
                    />
                  </div>

                  {submitError && <p className="text-xs text-rose-300">{submitError}</p>}
                  {submitMessage && <p className="text-xs text-teal-300">{submitMessage}</p>}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="exp-btn-cyan font-mono-tech w-full px-4 py-2.5 text-[11px] font-medium tracking-[0.18em] uppercase disabled:opacity-60"
                  >
                    {submitting ? 'Transmitting...' : 'Transmit Order'}
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>

        {/* Active Orders Queue */}
        {!isGuestBrowse && (
          <div className="exp-glass overflow-hidden">
            <div className="exp-bar">
              <span>
                {orderScope === 'mine' && currentUsername
                  ? `${currentUsername} · ORDERS`
                  : 'ORG ORDER QUEUE'}
              </span>

              {currentUsername && (
                <div className="inline-flex rounded-full border border-sky-200/15 bg-sky-950/35 p-0.5">
                  <button
                    type="button"
                    onClick={() => setOrderScope('mine')}
                    className={`rounded-full px-2 py-0.5 text-[9px] tracking-[0.12em] uppercase ${
                      orderScope === 'mine'
                        ? 'bg-sky-300/20 text-sky-100'
                        : 'text-sky-200/50 hover:text-sky-100'
                    }`}
                  >
                    Mine ({myOrders.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderScope('all')}
                    className={`rounded-full px-2 py-0.5 text-[9px] tracking-[0.12em] uppercase ${
                      orderScope === 'all'
                        ? 'bg-sky-300/20 text-sky-100'
                        : 'text-sky-200/50 hover:text-sky-100'
                    }`}
                  >
                    All ({orders.length})
                  </button>
                </div>
              )}
            </div>

            <div className="p-4">
              {displayedOrders.length === 0 ? (
                <p className="py-6 text-center font-mono-tech text-[11px] tracking-[0.14em] text-sky-200/40 uppercase">
                  {orderScope === 'mine' && currentUsername
                    ? `No orders for ${currentUsername}.`
                    : 'Queue empty.'}
                </p>
              ) : (
                <div className="divide-y divide-sky-200/10">
                  {displayedOrders.map((order) => {
                    const isOwnOrder =
                      Boolean(currentUsername) &&
                      order.requesterName.trim().toLowerCase() ===
                        currentUsername.trim().toLowerCase();

                    return (
                      <div
                        key={order.id}
                        className={`py-3 first:pt-0 last:pb-0 ${
                          order.status === 'Delivered' ? 'opacity-65' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono-tech text-xs text-sky-300">
                                {order.quantity}×
                              </span>
                              <span className="font-display text-base font-medium tracking-[0.06em] text-[#F0F9FF] uppercase">
                                {order.itemName}
                              </span>
                              {order.qualityPreference === 'High-Q (800+q)' && (
                                <span className="font-mono-tech rounded-full border border-[#FF8A3D]/40 bg-[#FF8A3D]/12 px-2 py-0.5 text-[9px] tracking-[0.12em] text-[#FFB07C] uppercase">
                                  800+Q
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-sky-100/55">
                              <span>{order.requesterName}</span>
                              {order.assignedCrafter ? (
                                <span className="inline-flex items-center gap-1">
                                  <span>· {order.assignedCrafter}</span>
                                  <CrafterRankBadge
                                    score={
                                      crafterScores[order.assignedCrafter.trim().toLowerCase()]
                                    }
                                  />
                                </span>
                              ) : (
                                <span className="font-mono-tech text-[10px] text-sky-200/35 uppercase">
                                  · awaiting claim
                                </span>
                              )}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <StatusBadge status={order.status} showIcon={false} />
                            {isOwnOrder && (
                              <button
                                type="button"
                                disabled={deletingOrderId === order.id}
                                onClick={() => void handleDeleteOrder(order.id)}
                                title="Remove this order"
                                aria-label={`Remove ${order.itemName} order`}
                                className="rounded-full p-1 text-sky-200/35 transition hover:bg-rose-500/15 hover:text-rose-300 disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        {order.note && (
                          <p className="mt-1.5 text-xs text-sky-100/70">“{order.note}”</p>
                        )}
                        {(order.pickupLocation || order.crafterNote) && (
                          <p className="font-mono-tech mt-1.5 text-[11px] text-[#FFB07C]">
                            {order.pickupLocation ? `Pickup · ${order.pickupLocation}` : ''}
                            {order.pickupLocation && order.crafterNote ? ' · ' : ''}
                            {order.crafterNote ? `“${order.crafterNote}”` : ''}
                          </p>
                        )}
                        {isOwnOrder &&
                          order.status === 'Delivered' &&
                          !order.deliveryConfirmed &&
                          onConfirmDelivery && (
                            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded border border-teal-300/30 bg-teal-400/10 px-3 py-2 text-xs">
                              <span className="text-teal-200">Confirm receipt?</span>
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
                                  className="exp-btn-teal font-mono-tech inline-flex items-center gap-1 px-2.5 py-1 text-[10px] tracking-[0.12em] uppercase disabled:opacity-50"
                                >
                                  <ThumbsUp className="h-3 w-3" />
                                  <span>
                                    Confirm + Thank {order.assignedCrafter || 'Crafter'}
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
                                  className="exp-btn-ghost font-mono-tech px-2 py-1 text-[10px] tracking-[0.12em] uppercase disabled:opacity-50"
                                >
                                  Confirm Only
                                </button>
                              </div>
                            </div>
                          )}
                        {order.deliveryConfirmed && (
                          <div className="font-mono-tech mt-1.5 text-[10px] tracking-[0.14em] text-teal-300 uppercase">
                            ✓ Confirmed{order.thumbsUpGiven ? ' · Crafter thanked' : ''}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}

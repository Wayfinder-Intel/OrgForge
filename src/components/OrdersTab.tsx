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
        <div className="belt-panel overflow-hidden">
          <div className="belt-bar">
            <span className="flex items-center gap-2 text-[#EFE9DD]">
              <span className="belt-led bg-[#EA580C]" />
              SCHEMATICS MANIFEST
            </span>
            <div className="flex items-center gap-3">
              <span className="text-[#EAB308]">
                {filteredCatalog.length} / {catalog.length}
              </span>
              <div className="inline-flex border border-[#D6BD9E]/20 bg-[#0B0907]">
                <button
                  type="button"
                  onClick={() => setLayout('tile')}
                  aria-label="Tile view"
                  title="Tile view"
                  className={`inline-flex items-center gap-1 px-2 py-0.5 text-[9px] font-bold tracking-wider uppercase transition ${
                    layout === 'tile'
                      ? 'bg-[#EA580C] text-[#0B0907]'
                      : 'text-[#9B8F80] hover:text-[#EFE9DD]'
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
                  className={`inline-flex items-center gap-1 border-l border-[#D6BD9E]/20 px-2 py-0.5 text-[9px] font-bold tracking-wider uppercase transition ${
                    layout === 'list'
                      ? 'bg-[#EA580C] text-[#0B0907]'
                      : 'text-[#9B8F80] hover:text-[#EFE9DD]'
                  }`}
                >
                  <List className="h-3 w-3" />
                  <span>LIST</span>
                </button>
              </div>
            </div>
          </div>

          <div className="p-3.5">
            {/* Search + Category Strip */}
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#786D60]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search schematics, class, or hull..."
                  className="belt-input w-full py-1.5 pr-3 pl-8 text-xs placeholder:text-[#574E44]"
                />
              </div>

              <div className="flex flex-wrap border border-[#D6BD9E]/18 bg-[#0C0A08]">
                {CATEGORY_GROUPS.map((group, idx) => (
                  <button
                    key={group}
                    type="button"
                    onClick={() => {
                      setCategoryGroup(group);
                      setSubCategory('All');
                    }}
                    className={`font-mono-tech px-2.5 py-1.5 text-[10px] font-bold tracking-wider uppercase transition ${
                      idx > 0 ? 'border-l border-[#D6BD9E]/15' : ''
                    } ${
                      categoryGroup === group
                        ? 'bg-[#EA580C] text-[#0B0907]'
                        : 'text-[#9B8F80] hover:bg-[#1C1713] hover:text-[#EFE9DD]'
                    }`}
                  >
                    {group}
                  </button>
                ))}
              </div>
            </div>

            {/* Availability + Sub-category Row */}
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#D6BD9E]/12 pt-2.5">
              {!isGuestBrowse ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: `ALL [${catalog.length}]` },
                      { id: 'craftable', label: `OWNED [${craftableCatalog.length}]` },
                      {
                        id: 'unowned',
                        label: `UNOWNED [${Math.max(0, catalog.length - craftableCatalog.length)}]`,
                      },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setAvailabilityFilter(f.id)}
                      className={`font-mono-tech rounded-[2px] border px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase transition ${
                        availabilityFilter === f.id
                          ? f.id === 'craftable'
                            ? 'border-[#A3E635] bg-[#84CC16]/20 text-[#D9F99D]'
                            : f.id === 'unowned'
                              ? 'border-[#EAB308] bg-[#EAB308]/15 text-[#FEF08A]'
                              : 'border-[#EA580C] bg-[#EA580C]/20 text-[#FED7AA]'
                          : 'border-[#D6BD9E]/15 bg-[#0C0A08] text-[#9B8F80] hover:text-[#EFE9DD]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              ) : (
                <span className="font-mono-tech text-[10px] tracking-wider text-[#786D60] uppercase">
                  SELECT ANY SCHEMATIC TO INSPECT MATERIALS
                </span>
              )}

              {availableSubCategories.length > 1 && (
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="sub-category-select"
                    className="font-mono-tech text-[10px] font-semibold tracking-wider text-[#786D60] uppercase"
                  >
                    CLASS:
                  </label>
                  <select
                    id="sub-category-select"
                    value={subCategory}
                    onChange={(e) => setSubCategory(e.target.value)}
                    className="belt-input font-mono-tech px-2 py-1 text-[10px] tracking-wider text-[#EFE9DD] uppercase"
                  >
                    <option value="All" className="bg-[#0B0907]">
                      ALL CLASSES
                    </option>
                    {availableSubCategories.map(([sub, count]) => (
                      <option key={sub} value={sub} className="bg-[#0B0907]">
                        {sub} ({count})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Blueprint Results — HIGH CONTRAST Owned vs Unowned */}
        {filteredCatalog.length === 0 ? (
          <div className="belt-panel border-dashed p-8 text-center font-mono-tech text-xs tracking-wider text-[#786D60] uppercase">
            NO SCHEMATICS MATCH QUERY.
          </div>
        ) : layout === 'tile' ? (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {filteredCatalog.map((item) => {
              const holders = holdersByBlueprint.get(item.id) ?? [];
              const hasHolders = holders.length > 0;
              const isSelected = item.id === selectedBlueprintId;
              const alreadyWishlisted = userWishlistedIds.has(item.id);
              const wishCount = wishlistCountsByBp.get(item.id) ?? 0;

              const cardClass = isGuestBrowse
                ? isSelected
                  ? 'belt-bp-owned-selected'
                  : 'belt-panel border-l-[3px] border-l-[#EA580C]/70 hover:border-[#EA580C]/60'
                : hasHolders
                  ? isSelected
                    ? 'belt-bp-owned-selected'
                    : 'belt-bp-owned'
                  : isSelected
                    ? 'belt-bp-unowned-selected'
                    : 'belt-bp-unowned';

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
                  className={`flex cursor-pointer flex-col justify-between p-3.5 text-left transition duration-150 ${cardClass}`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 border-b border-[#D6BD9E]/12 pb-2">
                      <span
                        className={`font-mono-tech truncate text-[10px] tracking-wider uppercase ${
                          hasHolders || isGuestBrowse ? 'text-[#C8BBA8]' : 'text-[#574E44]'
                        }`}
                      >
                        {formatBlueprintMeta(item)}
                      </span>
                      {!isGuestBrowse &&
                        (hasHolders ? (
                          <span className="font-mono-tech inline-flex shrink-0 items-center gap-1 rounded-[2px] bg-[#84CC16] px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-[#0B0907] uppercase">
                            OWNED · {holders.length}
                          </span>
                        ) : (
                          <span className="font-mono-tech inline-flex shrink-0 items-center rounded-[2px] border border-[#574E44]/50 px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-[#6E6357] uppercase">
                            UNOWNED
                          </span>
                        ))}
                    </div>

                    <h3
                      className={`font-display mt-2 text-lg font-bold tracking-[0.06em] uppercase ${
                        hasHolders || isGuestBrowse ? 'text-[#F5EFE6]' : 'text-[#8C8073]'
                      }`}
                    >
                      {item.name}
                    </h3>

                    <p
                      className={`mt-1 text-xs leading-relaxed ${
                        hasHolders || isGuestBrowse ? 'text-[#B4A796]' : 'text-[#665C51]'
                      }`}
                    >
                      {item.description}
                    </p>

                    {!isGuestBrowse && hasHolders && (
                      <p className="font-mono-tech mt-2 truncate text-[10px] text-[#A3E635]/90">
                        CREW: <span className="text-[#EFE9DD]">{holders.map((h) => h.name).join(', ')}</span>
                      </p>
                    )}

                    {item.recommendedFor.length > 0 && (
                      <p
                        className={`mt-1.5 text-[11px] ${
                          hasHolders || isGuestBrowse ? 'text-[#8C8073]' : 'text-[#574E44]'
                        }`}
                      >
                        <span className="font-mono-tech text-[9px] font-bold tracking-wider uppercase">
                          FIT //
                        </span>{' '}
                        {item.recommendedFor.join(', ')}
                      </p>
                    )}
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-[#D6BD9E]/12 pt-2.5">
                    <div className="font-mono-tech flex items-center gap-2 text-[10px] tracking-wider text-[#6E6357] uppercase">
                      {!hasHolders ? (
                        <>
                          <span>{wishCount > 0 ? `${wishCount} WANTED` : 'NO HOLDER'}</span>
                          <a
                            href="https://scmdb.net/"
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-0.5 text-[#9B8F80] hover:text-[#F97316]"
                          >
                            <span>SCMDB</span>
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        </>
                      ) : (
                        <span className="text-[#9B8F80]">
                          {item.recipe.length > 0
                            ? `${item.recipe.length} MAT ${item.recipe.length === 1 ? 'SLOT' : 'SLOTS'}`
                            : 'RECIPE TBD'}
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
                        className={`font-mono-tech px-2.5 py-0.5 text-[10px] font-bold tracking-wider uppercase transition ${
                          isSelected ? 'belt-btn-lime' : 'belt-btn-rust'
                        }`}
                      >
                        {isSelected ? 'SELECTED' : 'ORDER'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleHighlightBlueprint(item);
                        }}
                        className={`font-mono-tech inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-bold tracking-wider uppercase transition ${
                          isSelected || alreadyWishlisted ? 'belt-btn-ochre' : 'belt-btn-ghost'
                        }`}
                      >
                        {alreadyWishlisted ? (
                          <>
                            <Check className="h-2.5 w-2.5" />
                            <span>TRACKED</span>
                          </>
                        ) : (
                          <>
                            <Bookmark className="h-2.5 w-2.5" />
                            <span>{isSelected ? 'SELECTED' : 'WISHLIST'}</span>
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
          <div className="belt-panel overflow-hidden">
            <div className="divide-y divide-[#D6BD9E]/12">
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
                    className={`flex cursor-pointer flex-wrap items-center justify-between gap-3 border-l-[3px] px-3.5 py-2.5 transition ${
                      hasHolders
                        ? isSelected
                          ? 'border-l-[#A3E635] bg-[#84CC16]/12'
                          : 'border-l-[#A3E635] bg-[#181410] hover:bg-[#201A14]'
                        : isSelected
                          ? 'border-l-[#EAB308] bg-[#EAB308]/10'
                          : 'border-l-[#3E372F] bg-[#0D0B09] opacity-70 hover:opacity-100'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`font-display text-base font-bold tracking-[0.06em] uppercase ${
                            hasHolders ? 'text-[#F5EFE6]' : 'text-[#8C8073]'
                          }`}
                        >
                          {item.name}
                        </span>
                        <span className="font-mono-tech text-[10px] tracking-wider text-[#786D60] uppercase">
                          {formatBlueprintMeta(item)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#9B8F80]">
                        {item.description}
                        {item.recommendedFor.length > 0 && (
                          <span className="text-[#574E44]">
                            {' '}
                            // {item.recommendedFor.join(', ')}
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      {hasHolders ? (
                        <span className="font-mono-tech rounded-[2px] bg-[#84CC16]/15 px-2 py-0.5 text-[10px] font-bold text-[#BEF264] uppercase">
                          {holders.map((h) => h.name).join(', ')}
                        </span>
                      ) : (
                        <span className="font-mono-tech text-[10px] text-[#574E44] uppercase">
                          UNOWNED
                        </span>
                      )}

                      {hasHolders ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleHighlightBlueprint(item);
                          }}
                          className={`font-mono-tech px-2.5 py-0.5 text-[10px] font-bold tracking-wider uppercase ${
                            isSelected ? 'belt-btn-lime' : 'belt-btn-rust'
                          }`}
                        >
                          {isSelected ? 'SELECTED' : 'ORDER'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleHighlightBlueprint(item);
                          }}
                          className={`font-mono-tech px-2.5 py-0.5 text-[10px] font-bold tracking-wider uppercase ${
                            isSelected || alreadyWishlisted ? 'belt-btn-ochre' : 'belt-btn-ghost'
                          }`}
                        >
                          {alreadyWishlisted ? 'TRACKED' : isSelected ? 'SELECTED' : 'WISHLIST'}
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

      {/* Right: Fabrication Dispatch Terminal + Queue */}
      <aside className="space-y-4 lg:col-span-5">
        <div className="belt-panel overflow-hidden">
          <div className="belt-hazard-stripe w-full" />
          <div className="belt-bar">
            <span className="text-[#EFE9DD]">
              {isGuestBrowse
                ? 'SCHEMATIC INSPECTOR'
                : isWishlistMode && selectedBlueprint
                  ? 'WISHLIST REQUEST'
                  : 'FABRICATION DISPATCH'}
            </span>
            {!isGuestBrowse && !isWishlistMode && (
              <span className="text-[#F97316]">OPR // {currentUsername}</span>
            )}
          </div>

          <div className="p-4">
            {isGuestBrowse ? (
              <div className="space-y-4">
                {selectedBlueprint ? (
                  <div className="rounded-[2px] border border-[#D6BD9E]/18 bg-[#0E0C0A] p-3.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-display text-lg font-bold tracking-[0.06em] text-[#EFE9DD] uppercase">
                          {selectedBlueprint.name}
                        </div>
                        <div className="font-mono-tech mt-0.5 text-[10px] tracking-wider text-[#F97316] uppercase">
                          {formatBlueprintMeta(selectedBlueprint)}
                        </div>
                      </div>
                      <a
                        href="https://scmdb.net/"
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono-tech inline-flex items-center gap-0.5 text-[10px] text-[#9B8F80] hover:text-[#F97316]"
                      >
                        <span>SCMDB</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    <p className="mt-2 leading-relaxed text-[#B4A796]">
                      {selectedBlueprint.description}
                    </p>
                    <div className="mt-3 border-t border-[#D6BD9E]/12 pt-2.5">
                      <div className="font-mono-tech mb-1.5 text-[10px] font-bold tracking-widest text-[#9B8F80] uppercase">
                        MATERIAL SLOTS
                      </div>
                      {selectedBlueprint.recipe.length > 0 ? (
                        <ul className="divide-y divide-[#D6BD9E]/10">
                          {selectedBlueprint.recipe.map((slot, idx) => (
                            <li
                              key={`${slot.slotName}-${idx}`}
                              className="flex items-center justify-between py-1 text-[#EFE9DD]"
                            >
                              <span>
                                {slot.material}{' '}
                                <span className="font-mono-tech text-[10px] text-[#786D60]">
                                  [{slot.slotName}]
                                </span>
                              </span>
                              <span className="font-mono-tech font-bold text-[#EAB308]">
                                {slot.amount} {slot.unit}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="font-mono-tech text-[11px] text-[#574E44]">UNKNOWN</p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div>
                    <h2 className="font-display text-lg font-bold tracking-[0.08em] text-[#EFE9DD] uppercase">
                      Place Crafting Orders with Your Crew
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#9B8F80]">
                      Select any schematic on the left to inspect its material slots. Link Discord
                      and join your crew to see owned blueprints, submit orders, and pull mining
                      manifests.
                    </p>
                  </div>
                )}

                {!currentUsername ? (
                  <div className="rounded-[2px] border border-[#D6BD9E]/15 bg-[#0E0C0A] px-3 py-2.5 text-center font-mono-tech text-[10px] tracking-wider text-[#9B8F80] uppercase">
                    USE <span className="font-bold text-[#F97316]">LINK DISCORD</span> ABOVE TO
                    CONNECT YOUR CREW
                  </div>
                ) : (
                  <div className="border-t border-[#D6BD9E]/12 pt-3">
                    <button
                      type="button"
                      onClick={onOpenOrgModal}
                      className="belt-btn-rust font-mono-tech flex w-full items-center justify-center gap-2 px-4 py-2 text-xs tracking-wider uppercase"
                    >
                      <Building2 className="h-4 w-4" />
                      <span>Join or Create Crew</span>
                    </button>
                  </div>
                )}
              </div>
            ) : isWishlistMode && selectedBlueprint ? (
              <div>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Bookmark className="h-4 w-4 text-[#EAB308]" />
                    <h2 className="font-display text-base font-bold tracking-[0.08em] text-[#EFE9DD] uppercase">
                      Wishlist Schematic
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedBlueprintId('')}
                    className="font-mono-tech text-[10px] font-semibold tracking-wider text-[#9B8F80] uppercase hover:text-[#EFE9DD]"
                  >
                    ← Back
                  </button>
                </div>

                <div className="rounded-[2px] border border-[#EAB308]/35 bg-[#0E0C0A] p-3 text-xs">
                  <div className="font-display text-base font-bold tracking-[0.06em] text-[#EFE9DD] uppercase">
                    {selectedBlueprint.name}
                  </div>
                  <div className="font-mono-tech mt-0.5 text-[10px] tracking-wider text-[#EAB308] uppercase">
                    {formatBlueprintMeta(selectedBlueprint)} · UNOWNED
                  </div>
                  {selectedBlueprint.sourceHint && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#D6BD9E]/12 pt-2 text-[#FDBA74]">
                      <span>Acquire via: {selectedBlueprint.sourceHint}</span>
                      <a
                        href="https://scmdb.net/"
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono-tech inline-flex items-center gap-0.5 text-[10px] text-[#9B8F80] hover:text-[#F97316]"
                      >
                        <span>SCMDB</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  )}
                </div>

                {userWishlistedIds.has(selectedBlueprint.id) ? (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#EAB308]/40 bg-[#EAB308]/12 px-3 py-2 text-xs text-[#FEF08A]">
                    <span>Already tracking {selectedBlueprint.name}.</span>
                    <button
                      type="button"
                      onClick={onGoToWishlistTab}
                      className="font-mono-tech text-[10px] font-bold tracking-wider uppercase underline hover:text-white"
                    >
                      WISHLIST →
                    </button>
                  </div>
                ) : (
                  <form onSubmit={(e) => void handleWishlistSubmit(e)} className="mt-3 space-y-3">
                    <div>
                      <label
                        htmlFor="wishlist-note"
                        className="font-mono-tech mb-1 block text-[10px] font-semibold tracking-wider text-[#9B8F80] uppercase"
                      >
                        Note <span className="text-[#574E44]">(Optional)</span>
                      </label>
                      <textarea
                        id="wishlist-note"
                        rows={2}
                        value={wishlistNote}
                        onChange={(e) => setWishlistNote(e.target.value)}
                        placeholder="e.g. Stealth Sabre refit or Aaron Halo mining"
                        className="belt-input w-full px-3 py-2 text-xs placeholder:text-[#574E44]"
                      />
                    </div>

                    {wishlistError && <p className="text-xs text-rose-300">{wishlistError}</p>}
                    {wishlistMessage && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#BEF264]">
                        <span>{wishlistMessage}</span>
                        <button
                          type="button"
                          onClick={onGoToWishlistTab}
                          className="font-mono-tech text-[10px] font-bold uppercase underline hover:text-white"
                        >
                          WISHLIST →
                        </button>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submittingWishlist}
                      className="belt-btn-ochre font-mono-tech w-full px-4 py-2 text-xs tracking-widest uppercase disabled:opacity-60"
                    >
                      {submittingWishlist ? 'LOGGING...' : 'ADD TO WISHLIST'}
                    </button>
                  </form>
                )}
              </div>
            ) : (
              <div>
                <form onSubmit={(e) => void handleOrderSubmit(e)} className="space-y-3">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                    <div className="sm:col-span-3">
                      <label
                        htmlFor="order-item-select"
                        className="font-mono-tech mb-1 block text-[10px] font-semibold tracking-wider text-[#9B8F80] uppercase"
                      >
                        Owned Schematic
                      </label>
                      <select
                        id="order-item-select"
                        value={
                          selectedBlueprint && selectedHolders.length > 0
                            ? selectedBlueprint.id
                            : ''
                        }
                        onChange={(e) => setSelectedBlueprintId(e.target.value)}
                        className="belt-input w-full px-2.5 py-2 text-xs"
                      >
                        <option value="" className="bg-[#0B0907]">
                          — Select owned schematic —
                        </option>
                        {craftableCatalog.map((item) => (
                          <option key={item.id} value={item.id} className="bg-[#0B0907]">
                            {item.name} ({item.category})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-1">
                      <label
                        htmlFor="order-qty"
                        className="font-mono-tech mb-1 block text-[10px] font-semibold tracking-wider text-[#9B8F80] uppercase"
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
                        className="belt-input font-mono-tech w-full px-2.5 py-2 text-xs"
                      />
                    </div>
                  </div>

                  {selectedBlueprint && selectedHolders.length > 0 && (
                    <div className="rounded-[2px] border border-[#84CC16]/35 bg-[#0E0C0A] px-3 py-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5 text-[#9B8F80]">
                        <span className="font-mono-tech text-[10px] font-bold tracking-wider text-[#A3E635] uppercase">
                          BUILDERS:
                        </span>
                        {selectedHolders.map((h) => (
                          <span
                            key={h.id}
                            className="inline-flex items-center gap-1 text-[#EFE9DD]"
                          >
                            <span>{h.name}</span>
                            <CrafterRankBadge
                              score={crafterScores[h.name.trim().toLowerCase()]}
                            />
                          </span>
                        ))}
                      </div>
                      <div className="font-mono-tech mt-1 border-t border-[#D6BD9E]/12 pt-1 text-[10px] text-[#FDE047]">
                        {selectedBlueprint.recipe.length > 0
                          ? selectedBlueprint.recipe
                              .map((s) => `${s.amount} ${s.unit} ${s.material}`)
                              .join(' · ')
                          : 'RECIPE: UNKNOWN'}
                      </div>
                    </div>
                  )}

                  <div>
                    <span className="font-mono-tech mb-1 block text-[10px] font-semibold tracking-wider text-[#9B8F80] uppercase">
                      Quality Grade
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['Standard', 'High-Q (800+q)'] as const).map((qOpt) => (
                        <button
                          key={qOpt}
                          type="button"
                          onClick={() => setQualityPreference(qOpt)}
                          className={`font-mono-tech px-3 py-1.5 text-[10px] font-bold tracking-wider uppercase transition ${
                            qualityPreference === qOpt
                              ? qOpt === 'High-Q (800+q)'
                                ? 'belt-btn-ochre'
                                : 'belt-btn-rust'
                              : 'belt-btn-ghost'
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
                      className="font-mono-tech mb-1 block text-[10px] font-semibold tracking-wider text-[#9B8F80] uppercase"
                    >
                      Job Note <span className="text-[#574E44]">(Required)</span>
                    </label>
                    <textarea
                      id="order-justification"
                      rows={2}
                      required
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="e.g. Hornet shield refit for Friday op"
                      className="belt-input w-full px-3 py-2 text-xs placeholder:text-[#574E44]"
                    />
                  </div>

                  {submitError && <p className="text-xs text-rose-300">{submitError}</p>}
                  {submitMessage && <p className="text-xs text-[#BEF264]">{submitMessage}</p>}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="belt-btn-rust font-mono-tech w-full px-4 py-2.5 text-xs tracking-widest uppercase disabled:opacity-60"
                  >
                    {submitting ? 'TRANSMITTING...' : 'TRANSMIT ORDER'}
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>

        {/* Active Orders Queue */}
        {!isGuestBrowse && (
          <div className="belt-panel overflow-hidden">
            <div className="belt-bar">
              <span className="text-[#EFE9DD]">
                {orderScope === 'mine' && currentUsername
                  ? `${currentUsername} // ORDERS`
                  : 'CREW ORDER QUEUE'}
              </span>

              {currentUsername && (
                <div className="inline-flex border border-[#D6BD9E]/20 bg-[#0B0907]">
                  <button
                    type="button"
                    onClick={() => setOrderScope('mine')}
                    className={`px-2 py-0.5 text-[9px] font-bold tracking-wider uppercase ${
                      orderScope === 'mine'
                        ? 'bg-[#EA580C] text-[#0B0907]'
                        : 'text-[#9B8F80] hover:text-[#EFE9DD]'
                    }`}
                  >
                    MINE [{myOrders.length}]
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderScope('all')}
                    className={`border-l border-[#D6BD9E]/20 px-2 py-0.5 text-[9px] font-bold tracking-wider uppercase ${
                      orderScope === 'all'
                        ? 'bg-[#EA580C] text-[#0B0907]'
                        : 'text-[#9B8F80] hover:text-[#EFE9DD]'
                    }`}
                  >
                    ALL [{orders.length}]
                  </button>
                </div>
              )}
            </div>

            <div className="p-3.5">
              {displayedOrders.length === 0 ? (
                <p className="border border-dashed border-[#D6BD9E]/15 p-5 text-center font-mono-tech text-[11px] tracking-wider text-[#574E44] uppercase">
                  {orderScope === 'mine' && currentUsername
                    ? `NO ACTIVE ORDERS FOR ${currentUsername}.`
                    : 'ORDER QUEUE EMPTY.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {displayedOrders.map((order) => {
                    const isOwnOrder =
                      Boolean(currentUsername) &&
                      order.requesterName.trim().toLowerCase() ===
                        currentUsername.trim().toLowerCase();

                    return (
                      <div
                        key={order.id}
                        className={`rounded-[2px] border border-[#D6BD9E]/15 border-l-[3px] bg-[#0E0C0A] p-3 ${
                          order.status === 'Delivered'
                            ? 'border-l-[#84CC16] opacity-70'
                            : order.status === 'Crafted'
                              ? 'border-l-[#EAB308]'
                              : order.status === 'Claimed'
                                ? 'border-l-[#EA580C]'
                                : 'border-l-[#574E44]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono-tech text-xs font-bold text-[#F97316]">
                                {order.quantity}×
                              </span>
                              <span className="font-display text-base font-bold tracking-[0.06em] text-[#EFE9DD] uppercase">
                                {order.itemName}
                              </span>
                              {order.qualityPreference === 'High-Q (800+q)' && (
                                <span className="font-mono-tech rounded-[2px] border border-[#EAB308]/50 bg-[#EAB308]/15 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-[#FDE047] uppercase">
                                  800+Q
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#9B8F80]">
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
                                <span className="font-mono-tech text-[10px] text-[#574E44] uppercase">
                                  · QUEUED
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
                                className="rounded-[2px] p-1 text-[#574E44] transition hover:bg-rose-500/15 hover:text-rose-300 disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        {order.note && (
                          <p className="mt-1.5 text-xs text-[#B4A796]">“{order.note}”</p>
                        )}
                        {(order.pickupLocation || order.crafterNote) && (
                          <p className="font-mono-tech mt-1.5 text-[11px] text-[#FDE047]">
                            {order.pickupLocation ? `PICKUP // ${order.pickupLocation}` : ''}
                            {order.pickupLocation && order.crafterNote ? ' · ' : ''}
                            {order.crafterNote ? `“${order.crafterNote}”` : ''}
                          </p>
                        )}
                        {isOwnOrder &&
                          order.status === 'Delivered' &&
                          !order.deliveryConfirmed &&
                          onConfirmDelivery && (
                            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#84CC16]/40 bg-[#84CC16]/10 px-3 py-2 text-xs">
                              <span className="text-[#D9F99D]">Confirm receipt?</span>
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
                                  className="belt-btn-lime font-mono-tech inline-flex items-center gap-1 px-2.5 py-1 text-[10px] tracking-wider uppercase disabled:opacity-50"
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
                                  className="belt-btn-ghost font-mono-tech px-2 py-1 text-[10px] tracking-wider uppercase disabled:opacity-50"
                                >
                                  Confirm Only
                                </button>
                              </div>
                            </div>
                          )}
                        {order.deliveryConfirmed && (
                          <div className="font-mono-tech mt-1.5 text-[10px] font-bold tracking-wider text-[#A3E635] uppercase">
                            ✓ CONFIRMED{order.thumbsUpGiven ? ' · CRAFTER THANKED' : ''}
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

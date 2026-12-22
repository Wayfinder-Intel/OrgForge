import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Bookmark,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  LayoutGrid,
  List,
  Search,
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
import { ComponentWireframe } from './ComponentWireframe';
import { CrafterRankBadge } from './CrafterRankBadge';
import { formatBlueprintMeta } from '../utils/blueprintCopy';

interface OrdersTabProps {
  catalog: BlueprintItem[];
  miners: MinerProfile[];
  orders: CraftingOrder[];
  wishlist: WishlistEntry[];
  currentUsername: string;
  currentUserDiscordId?: string;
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
  wishlist,
  currentUsername,
  crafterScores = {},
  hasActiveOrg = true,
  onOpenOrgModal,
  onCreateOrder,
  onAddWishlist,
  onGoToWishlistTab,
}: OrdersTabProps) {
  const isGuestBrowse = !currentUsername || !hasActiveOrg;
  const [categoryGroup, setCategoryGroup] = useState<BlueprintCategoryGroup>('All');
  const [subCategory, setSubCategory] = useState<string>('All');
  const [availabilityFilter, setAvailabilityFilter] = useState<AvailabilityFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [layout, setLayout] = useState<BrowseLayout>('tile');

  // Highlighted blueprint (starts empty so nothing is pre-selected)
  const [selectedBlueprintId, setSelectedBlueprintId] = useState<string>('');
  const [quantity, setQuantity] = useState<number>(1);
  const [qualityPreference, setQualityPreference] = useState<OrderQualityPreference>('High-Q (800+q)');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Wishlist box state (when an unowned blueprint is highlighted)
  const [wishlistNote, setWishlistNote] = useState('');
  const [submittingWishlist, setSubmittingWishlist] = useState(false);
  const [wishlistMessage, setWishlistMessage] = useState<string | null>(null);
  const [wishlistError, setWishlistError] = useState<string | null>(null);

  // Latest added org blueprints hero carousel
  const [heroIndex, setHeroIndex] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);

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

  const recentOrgBlueprints = useMemo(() => {
    const catalogById = new Map(catalog.map((item) => [item.id, item]));
    // Compute each blueprint's FIRST unlock across the whole org (earliest holder updatedAt)
    // so a second orgmate syncing an already-owned blueprint does not mark it as NEW.
    const firstUnlockByBp = new Map<
      string,
      {
        blueprint: BlueprintItem;
        loggedBy: string;
        firstUnlockedAtMs: number;
        updatedAt: string;
        orderInList: number;
        holderCount: number;
      }
    >();

    for (const miner of miners) {
      const minerMs = Date.parse(miner.updatedAt) || 0;
      for (let i = 0; i < miner.blueprintIds.length; i += 1) {
        const bpId = miner.blueprintIds[i];
        const bp = catalogById.get(bpId);
        if (!bp) continue;

        const existing = firstUnlockByBp.get(bpId);
        if (!existing || minerMs < existing.firstUnlockedAtMs) {
          firstUnlockByBp.set(bpId, {
            blueprint: bp,
            loggedBy: miner.name,
            firstUnlockedAtMs: minerMs,
            updatedAt: miner.updatedAt,
            orderInList: i,
            holderCount: holdersByBlueprint.get(bpId)?.length ?? 1,
          });
        }
      }
    }

    // Sort by newest org-wide first unlock (with later-appended BPs in the same sync first)
    return Array.from(firstUnlockByBp.values())
      .sort(
        (a, b) =>
          b.firstUnlockedAtMs - a.firstUnlockedAtMs ||
          b.orderInList - a.orderInList ||
          a.blueprint.name.localeCompare(b.blueprint.name),
      )
      .slice(0, 6);
  }, [catalog, miners, holdersByBlueprint]);

  useEffect(() => {
    if (heroIndex >= recentOrgBlueprints.length && recentOrgBlueprints.length > 0) {
      setHeroIndex(0);
    }
  }, [heroIndex, recentOrgBlueprints.length]);

  useEffect(() => {
    if (heroPaused || recentOrgBlueprints.length <= 1) return;
    const timer = window.setInterval(() => {
      setHeroIndex((prev) => (prev + 1) % recentOrgBlueprints.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [heroPaused, recentOrgBlueprints.length]);

  const activeHeroEntry =
    recentOrgBlueprints.length > 0
      ? recentOrgBlueprints[heroIndex % recentOrgBlueprints.length]
      : null;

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
          formatBlueprintMeta(item),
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
        `Submitted ${Math.max(1, quantity || 1)}× ${selectedBlueprint.name} to Order Book.`,
      );
      setSelectedBlueprintId('');
      setQuantity(1);
      setQualityPreference('High-Q (800+q)');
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

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left: Craftable Master Blueprint Catalog Browser */}
      <section className="space-y-4 lg:col-span-8">
        <div className="relative border border-[#525D70]/70 bg-[#17191E]">

          {/* Unified Top Header matching SETUP & NEW */}
          <div className="px-4 pt-3.5 pb-2">
            <div className="flex items-center gap-3.5">
              <div className="ref-hatch-steel h-3.5 flex-1" />
              <span className="font-display shrink-0 text-xl font-medium tracking-[0.14em] text-[#F0F2F5] uppercase">
                SCHEMATIC CATALOG
              </span>
            </div>
          </div>

          <div className="ref-strip min-h-[42px] flex-wrap gap-2 py-1.5">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <div className="relative min-w-[190px] flex-1 max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3 w-3 -translate-y-1/2 text-[#8B929E]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search schematics, class, or hull..."
                  className="w-full rounded-[2px] border border-[#525D70] bg-[#121316] py-1 pr-2.5 pl-7 font-mono-tech text-[11px] text-[#E6E8EC] placeholder:text-[#6E7685] focus:border-[#9DA938] focus:outline-none"
                />
              </div>

              <div className="inline-flex flex-wrap border border-[#525D70] bg-[#121316]">
                {CATEGORY_GROUPS.map((group, idx) => (
                  <button
                    key={group}
                    type="button"
                    onClick={() => {
                      setCategoryGroup(group);
                      setSubCategory('All');
                    }}
                    className={`font-mono-tech px-2 py-1 text-[9px] font-bold tracking-wider uppercase transition ${
                      idx > 0 ? 'border-l border-[#525D70]' : ''
                    } ${
                      categoryGroup === group
                        ? 'bg-[#525D70] text-white'
                        : 'text-[#8B929E] hover:bg-[#1E222B] hover:text-[#E6E8EC]'
                    }`}
                  >
                    {group}
                  </button>
                ))}
              </div>

              {!isGuestBrowse && (
                <div className="inline-flex border border-[#525D70] bg-[#121316]">
                  {(
                    [
                      { id: 'all', label: `ALL [${catalog.length}]` },
                      { id: 'craftable', label: `OWNED [${craftableCatalog.length}]` },
                      {
                        id: 'unowned',
                        label: `UNOWNED [${Math.max(0, catalog.length - craftableCatalog.length)}]`,
                      },
                    ] as const
                  ).map((f, idx) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setAvailabilityFilter(f.id)}
                      className={`font-mono-tech px-2 py-1 text-[9px] font-bold tracking-wider uppercase transition ${
                        idx > 0 ? 'border-l border-[#525D70]' : ''
                      } ${
                        availabilityFilter === f.id
                          ? f.id === 'craftable'
                            ? 'bg-[#9DA938] text-[#121316]'
                            : f.id === 'unowned'
                              ? 'bg-[#C86428] text-[#121316]'
                              : 'bg-[#525D70] text-white'
                          : 'text-[#8B929E] hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}

              {availableSubCategories.length > 1 && (
                <select
                  id="sub-category-select"
                  aria-label="Filter by component class"
                  value={subCategory}
                  onChange={(e) => setSubCategory(e.target.value)}
                  className="rounded-[2px] border border-[#525D70] bg-[#121316] px-2 py-1 font-mono-tech text-[9px] font-bold tracking-wider text-[#E6E8EC] uppercase focus:border-[#9DA938] focus:outline-none"
                >
                  <option value="All" className="bg-[#121316]">
                    ALL CLASSES
                  </option>
                  {availableSubCategories.map(([sub, count]) => (
                    <option key={sub} value={sub} className="bg-[#121316]">
                      {sub} ({count})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <div className="inline-flex border border-[#525D70] bg-[#121316]">
                <button
                  type="button"
                  onClick={() => setLayout('tile')}
                  aria-label="Tile view"
                  title="Tile view"
                  className={`inline-flex items-center gap-1 px-2 py-1 text-[9px] font-bold tracking-wider uppercase transition ${
                    layout === 'tile'
                      ? 'bg-[#9DA938] text-[#121316]'
                      : 'text-[#8B929E] hover:text-white'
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
                  className={`inline-flex items-center gap-1 border-l border-[#525D70] px-2 py-1 text-[9px] font-bold tracking-wider uppercase transition ${
                    layout === 'list'
                      ? 'bg-[#9DA938] text-[#121316]'
                      : 'text-[#8B929E] hover:text-white'
                  }`}
                >
                  <List className="h-3 w-3" />
                  <span>LIST</span>
                </button>
              </div>
              <span className="text-[#B8C0CC]">01</span>
            </div>
          </div>

          {/* Blueprint Results - Seamless inside SCHEMATIC CATALOG frame */}
          <div className="p-3.5">
          {filteredCatalog.length === 0 ? (
            <div className="p-8 text-center font-mono-tech text-xs tracking-wider text-[#6E7685] uppercase">
              NO SCHEMATICS MATCH QUERY.
            </div>
          ) : layout === 'tile' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
            {filteredCatalog.map((item) => {
              const holders = holdersByBlueprint.get(item.id) ?? [];
              const hasHolders = holders.length > 0;
              const isSelected = item.id === selectedBlueprintId;
              const alreadyWishlisted = userWishlistedIds.has(item.id);
              const wishCount = wishlistCountsByBp.get(item.id) ?? 0;

              const cardClass = isGuestBrowse
                ? isSelected
                  ? 'ref-bp-owned-selected'
                  : 'ref-panel border-l-[3px] border-l-[#C86428]/70 hover:border-[#C86428]'
                : hasHolders
                  ? isSelected
                    ? 'ref-bp-owned-selected'
                    : 'ref-bp-owned'
                  : isSelected
                    ? 'ref-bp-unowned-selected'
                    : 'ref-bp-unowned';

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
                    <div className="flex items-center justify-between gap-2 border-b border-[#2B323E] pb-2">
                      <span
                        className={`font-mono-tech truncate text-[10px] tracking-wider uppercase ${
                          hasHolders || isGuestBrowse ? 'text-[#B8C0CC]' : 'text-[#5F6673]'
                        }`}
                      >
                        {formatBlueprintMeta(item)}
                      </span>
                      {!isGuestBrowse &&
                        (hasHolders ? (
                          <span className="font-mono-tech inline-flex shrink-0 items-center gap-1 rounded-[2px] bg-[#9DA938] px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-[#121316] uppercase">
                            OWNED · {holders.length}
                          </span>
                        ) : (
                          <span className="font-mono-tech inline-flex shrink-0 items-center rounded-[2px] border border-[#353B47] px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-[#6E7685] uppercase">
                            UNOWNED
                          </span>
                        ))}
                    </div>

                    <div className="mt-2.5 flex items-start gap-3">
                      <ComponentWireframe item={item} size="list" />
                      <div className="min-w-0 flex-1">
                        <h3
                          className={`font-display text-base font-semibold tracking-[0.08em] uppercase ${
                            hasHolders || isGuestBrowse ? 'text-[#F0F2F5]' : 'text-[#7C828D]'
                          }`}
                        >
                          {item.name}
                        </h3>

                        <p
                          className={`mt-1 line-clamp-2 text-xs leading-relaxed ${
                            hasHolders || isGuestBrowse ? 'text-[#A0A7B4]' : 'text-[#5F6673]'
                          }`}
                        >
                          {item.description}
                        </p>
                      </div>
                    </div>

                    {!isGuestBrowse && hasHolders && (
                      <p className="font-mono-tech mt-2 truncate text-[10px] text-[#9DA938]">
                        HOLDERS:{' '}
                        <span className="text-[#E6E8EC]">
                          {holders.map((h) => h.name).join(', ')}
                        </span>
                      </p>
                    )}

                    {item.recommendedFor.length > 0 && (
                      <p
                        className={`mt-1.5 text-[11px] ${
                          hasHolders || isGuestBrowse ? 'text-[#7C8594]' : 'text-[#545B66]'
                        }`}
                      >
                        <span className="font-mono-tech text-[9px] font-semibold tracking-wider uppercase">
                          // FIT
                        </span>{' '}
                        {item.recommendedFor.join(', ')}
                      </p>
                    )}
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-[#2B323E] pt-2.5">
                    <div className="font-mono-tech flex items-center gap-2 text-[10px] tracking-wider text-[#6E7685] uppercase">
                      {!hasHolders ? (
                        <>
                          <span>{wishCount > 0 ? `${wishCount} WANTED` : 'NO HOLDER'}</span>
                          <a
                            href="https://scmdb.net/"
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-0.5 text-[#8B929E] hover:text-[#C86428]"
                          >
                            <span>SCMDB</span>
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        </>
                      ) : (
                        <span className="text-[#8B929E]">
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
                        className={`font-mono-tech px-2.5 py-0.5 text-[10px] tracking-wider uppercase transition ${
                          isSelected ? 'ref-btn-olive' : 'ref-btn-steel'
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
                        className={`font-mono-tech inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] tracking-wider uppercase transition ${
                          isSelected || alreadyWishlisted ? 'ref-btn-orange' : 'ref-btn-steel'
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
          <div className="ref-panel overflow-hidden">
            <div className="divide-y divide-[#2B323E]">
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
                          ? 'border-l-[#B5C244] bg-[#9DA938]/14'
                          : 'border-l-[#9DA938] bg-[#1B1E24] hover:bg-[#22262E]'
                        : isSelected
                          ? 'border-l-[#C86428] bg-[#C86428]/12'
                          : 'border-l-[#353B47] bg-[#131519] opacity-75 hover:opacity-100'
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <ComponentWireframe item={item} size="list" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`font-display text-sm font-semibold tracking-[0.06em] uppercase ${
                              hasHolders ? 'text-[#F0F2F5]' : 'text-[#7C828D]'
                            }`}
                          >
                            {item.name}
                          </span>
                          <span className="font-mono-tech text-[10px] tracking-wider text-[#6E7685] uppercase">
                            {formatBlueprintMeta(item)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[#8B929E]">
                          {item.description}
                          {item.recommendedFor.length > 0 && (
                            <span className="text-[#5F6673]">
                              {' '}
                              // {item.recommendedFor.join(', ')}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      {hasHolders ? (
                        <span className="font-mono-tech rounded-[2px] bg-[#9DA938]/20 px-2 py-0.5 text-[10px] font-bold text-[#DCE67A] uppercase">
                          {holders.map((h) => h.name).join(', ')}
                        </span>
                      ) : (
                        <span className="font-mono-tech text-[10px] text-[#5F6673] uppercase">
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
                          className={`font-mono-tech px-2.5 py-0.5 text-[10px] tracking-wider uppercase ${
                            isSelected ? 'ref-btn-olive' : 'ref-btn-steel'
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
                          className={`font-mono-tech px-2.5 py-0.5 text-[10px] tracking-wider uppercase ${
                            isSelected || alreadyWishlisted ? 'ref-btn-orange' : 'ref-btn-steel'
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
          </div>
        </div>
      </section>

      {/* Right: Cohesive SC Production Work-Order Setup Console (modeled on ARC-L2 SETUP) */}
      <aside className="space-y-4 lg:col-span-4">
        <div className="relative border border-[#9AA2AF]/75 bg-[#15171C] shadow-[0_0_0_1px_rgba(230,232,236,0.08),0_12px_28px_rgba(0,0,0,0.45)]">

          {/* Unified Top Header */}
          <div className="px-4 pt-3.5 pb-2">
            <div className="flex items-center gap-3.5">
              <div
                className={`h-3.5 flex-1 ${
                  isWishlistMode && selectedBlueprint ? 'ref-hatch-crimson' : 'ref-hatch-orange'
                }`}
              />
              <span className="font-display shrink-0 text-xl font-medium tracking-[0.14em] text-[#F0F2F5] uppercase">
                {isGuestBrowse
                  ? 'INSPECT'
                  : isWishlistMode && selectedBlueprint
                    ? 'WISHLIST'
                    : 'SETUP'}
              </span>
            </div>
          </div>

          {isGuestBrowse ? (
            <div>
              <div className="ref-strip">
                <span>// SCHEMATIC DETAILS</span>
                <span>01</span>
              </div>
              <div className="space-y-4 p-4">
                {selectedBlueprint ? (
                  <div className="space-y-3 text-xs">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-display text-base font-semibold tracking-[0.08em] text-[#E6E8EC] uppercase">
                          {selectedBlueprint.name}
                        </div>
                        <div className="font-mono-tech mt-0.5 text-[10px] tracking-wider text-[#C86428] uppercase">
                          {formatBlueprintMeta(selectedBlueprint)}
                        </div>
                        <p className="mt-2 leading-relaxed text-[#A0A7B4]">
                          {selectedBlueprint.description}
                        </p>
                      </div>
                      <ComponentWireframe item={selectedBlueprint} />
                    </div>
                    <div className="border-t border-[#2B323E] pt-2.5">
                      <div className="font-mono-tech mb-1.5 flex justify-between text-[10px] text-[#8B929E] uppercase">
                        <span>MATERIAL</span>
                        <span>REQUIRED</span>
                      </div>
                      {selectedBlueprint.recipe.length > 0 ? (
                        <ul className="divide-y divide-[#252A34]">
                          {selectedBlueprint.recipe.map((slot, idx) => (
                            <li
                              key={`${slot.slotName}-${idx}`}
                              className="flex items-center justify-between py-1.5 text-[#E6E8EC]"
                            >
                              <span className="font-mono-tech text-[11px] uppercase">
                                {slot.material}{' '}
                                <span className="text-[10px] text-[#6E7685]">
                                  ({slot.slotName})
                                </span>
                              </span>
                              <span className="font-mono-tech text-[11px] font-semibold text-[#DCE67A]">
                                {slot.amount} {slot.unit}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="font-mono-tech text-[11px] text-[#5F6673]">UNKNOWN</p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div>
                    <h2 className="font-display text-base font-semibold tracking-[0.1em] text-[#E6E8EC] uppercase">
                      Place Crafting Orders with Your Org
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#8B929E]">
                      Select any schematic on the left to inspect required materials. Sign in with
                      Discord and link your org to view owned blueprints and setup work orders.
                    </p>
                  </div>
                )}

                {!currentUsername ? (
                  <div className="border border-[#2B323E] bg-[#111317] px-3 py-2.5 text-center font-mono-tech text-[10px] tracking-wider text-[#8B929E] uppercase">
                    SELECT <span className="font-bold text-[#9DA938]">SIGN IN</span> ABOVE TO LINK
                    YOUR ORG
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenOrgModal}
                    className="ref-btn-olive font-mono-tech flex w-full items-center justify-center gap-2 px-4 py-2.5 text-xs tracking-wider uppercase"
                  >
                    <Building2 className="h-4 w-4" />
                    <span>Join or Create Org</span>
                  </button>
                )}
              </div>
            </div>
          ) : isWishlistMode && selectedBlueprint ? (
            <div>
              <div className="ref-strip">
                <span>// WISHLIST TARGET</span>
                <button
                  type="button"
                  onClick={() => setSelectedBlueprintId('')}
                  className="text-[#E6E8EC] underline-offset-2 hover:text-[#DCE67A] hover:underline"
                >
                  ← BACK TO SETUP
                </button>
              </div>
              <div className="p-4">
                <div className="flex items-start justify-between gap-3 border-b border-[#2B323E] pb-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-display text-base font-semibold tracking-[0.06em] text-[#E6E8EC] uppercase">
                      {selectedBlueprint.name}
                    </div>
                    <div className="font-mono-tech mt-0.5 text-[10px] tracking-wider text-[#F2A679] uppercase">
                      {formatBlueprintMeta(selectedBlueprint)} · UNOWNED
                    </div>
                    {selectedBlueprint.sourceHint && (
                      <div className="mt-2 text-[#B8C0CC]">
                        Acquire via: <span className="text-[#DCE67A]">{selectedBlueprint.sourceHint}</span>
                      </div>
                    )}
                  </div>
                  <ComponentWireframe item={selectedBlueprint} />
                </div>

                {userWishlistedIds.has(selectedBlueprint.id) ? (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border border-[#C86428] bg-[#C86428]/15 px-3 py-2 text-xs text-[#FFD7BE]">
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
                        className="font-mono-tech mb-1 block text-[10px] font-semibold tracking-wider text-[#8B929E] uppercase"
                      >
                        Note <span className="text-[#5F6673]">(Optional)</span>
                      </label>
                      <textarea
                        id="wishlist-note"
                        rows={2}
                        value={wishlistNote}
                        onChange={(e) => setWishlistNote(e.target.value)}
                        placeholder="e.g. Stealth Sabre refit or Aaron Halo mining"
                        className="ref-input w-full px-3 py-2 text-xs placeholder:text-[#5F6673]"
                      />
                    </div>

                    {wishlistError && <p className="text-xs text-rose-300">{wishlistError}</p>}
                    {wishlistMessage && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#DCE67A]">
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
                      className="ref-btn-orange font-mono-tech w-full px-4 py-2.5 text-xs tracking-widest uppercase disabled:opacity-60"
                    >
                      {submittingWishlist ? 'LOGGING...' : 'ADD TO WISHLIST'}
                    </button>
                  </form>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleOrderSubmit(e)}>
              <div className="ref-strip">
                <span>// WORK ORDER SETUP</span>
                <span>01</span>
              </div>

              <div className="space-y-3 p-4">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                  <div className="sm:col-span-3">
                    <label
                      htmlFor="order-item-select"
                      className="font-mono-tech mb-1 block text-[10px] tracking-wider text-[#8B929E] uppercase"
                    >
                      Blueprint
                    </label>
                    <select
                      id="order-item-select"
                      value={
                        selectedBlueprint && selectedHolders.length > 0
                          ? selectedBlueprint.id
                          : ''
                      }
                      onChange={(e) => setSelectedBlueprintId(e.target.value)}
                      className="ref-selector w-full px-2.5 py-2 text-xs"
                    >
                      <option value="" className="bg-[#121316]">
                        — Select owned schematic —
                      </option>
                      {craftableCatalog.map((item) => (
                        <option key={item.id} value={item.id} className="bg-[#121316]">
                          {item.name} ({item.category})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-1">
                    <label
                      htmlFor="order-qty"
                      className="font-mono-tech mb-1 block text-[10px] tracking-wider text-[#8B929E] uppercase"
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
                      className="ref-input font-mono-tech w-full px-2.5 py-2 text-xs"
                    />
                  </div>
                </div>

                {selectedBlueprint && selectedHolders.length > 0 && (
                  <div className="border-t border-[#2B323E] pt-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-[#8B929E]">
                      <span className="font-mono-tech text-[10px] tracking-wider uppercase">
                        BUILDERS
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {selectedHolders.map((h) => (
                          <span
                            key={h.id}
                            className="inline-flex items-center gap-1 text-[#E6E8EC]"
                          >
                            <span>{h.name}</span>
                            <CrafterRankBadge
                              score={crafterScores[h.name.trim().toLowerCase()]}
                            />
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="font-mono-tech mt-1 text-[10px] text-[#9AA2AF]">
                      {selectedBlueprint.recipe.length > 0
                        ? selectedBlueprint.recipe
                            .map((s) => `${s.amount} ${s.unit} ${s.material}`)
                            .join(' · ')
                        : 'RECIPE: UNKNOWN'}
                    </div>
                  </div>
                )}

                {/* Hardware toggle row matching the ARC-L2 REFINE toggle */}
                <div className="flex items-center justify-between gap-3 border-y border-[#252A34] py-2.5">
                  <div>
                    <div className="font-mono-tech text-[10px] font-semibold tracking-wider text-[#E6E8EC] uppercase">
                      HIGH-Q TARGET (800+Q)
                    </div>
                    <div className="text-[11px] text-[#6E7685]">
                      {qualityPreference === 'High-Q (800+q)'
                        ? 'Requesting 800+q materials where applicable'
                        : 'Standard quality build (any grade materials)'}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={qualityPreference === 'High-Q (800+q)'}
                    onClick={() =>
                      setQualityPreference((prev) =>
                        prev === 'High-Q (800+q)' ? 'Standard' : 'High-Q (800+q)',
                      )
                    }
                    className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-full border transition ${
                      qualityPreference === 'High-Q (800+q)'
                        ? 'border-[#C86428] bg-[#C86428]/25'
                        : 'border-[#525D70] bg-[#111317]'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
                        qualityPreference === 'High-Q (800+q)'
                          ? 'translate-x-5 bg-[#E07839]'
                          : 'translate-x-0.5 bg-[#6E7685]'
                      }`}
                    />
                  </button>
                </div>

                <div>
                  <label
                    htmlFor="order-justification"
                    className="font-mono-tech mb-1 block text-[10px] tracking-wider text-[#8B929E] uppercase"
                  >
                    Order Note <span className="text-[#5F6673]">(Required)</span>
                  </label>
                  <textarea
                    id="order-justification"
                    rows={2}
                    required
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="e.g. Hornet shield refit for Friday op"
                    className="ref-input w-full px-3 py-2 text-xs placeholder:text-[#5F6673]"
                  />
                </div>

                {submitError && <p className="text-xs text-rose-300">{submitError}</p>}
                {submitMessage && <p className="text-xs text-[#DCE67A]">{submitMessage}</p>}

                {/* Single primary solid olive CTA at the bottom of the unified module */}
                <button
                  type="submit"
                  disabled={submitting}
                  className="ref-btn-olive font-mono-tech w-full px-4 py-2.5 text-xs tracking-[0.16em] uppercase disabled:opacity-60"
                >
                  {submitting ? 'PROCESSING...' : 'CONFIRM WORK ORDER'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Latest Added Org Blueprints Hero Carousel (Balanced Emphasis + Component Wireframe) */}
        {!isGuestBrowse && activeHeroEntry && (
          <section
            onMouseEnter={() => setHeroPaused(true)}
            onMouseLeave={() => setHeroPaused(false)}
            className="relative border border-[#9DA938]/55 bg-[#17191E] shadow-[0_0_16px_rgba(157,169,56,0.08)]"
          >

            {/* Unified Top Header matching SETUP panel */}
            <div className="px-4 pt-3.5 pb-2">
              <div className="flex items-center gap-3.5">
                <div className="ref-hatch-olive h-3.5 flex-1" />
                <span className="font-display shrink-0 text-xl font-medium tracking-[0.14em] text-[#DCE67A] uppercase">
                  NEW
                </span>
              </div>
            </div>

            <div className="ref-strip">
              <span>// FRESH ORG SCHEMATICS</span>
              <div className="flex items-center gap-1.5">
                {recentOrgBlueprints.length > 1 && (
                  <>
                    <button
                      type="button"
                      aria-label="Previous new blueprint"
                      onClick={() =>
                        setHeroIndex(
                          (prev) =>
                            (prev - 1 + recentOrgBlueprints.length) % recentOrgBlueprints.length,
                        )
                      }
                      className="rounded-[2px] border border-[#525D70] bg-[#121316] p-0.5 text-[#E6E8EC] transition hover:border-[#9DA938] hover:text-[#DCE67A]"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <span className="font-mono-tech min-w-[34px] text-center text-[10px] text-[#E6E8EC]">
                      {String((heroIndex % recentOrgBlueprints.length) + 1).padStart(2, '0')}/
                      {String(recentOrgBlueprints.length).padStart(2, '0')}
                    </span>
                    <button
                      type="button"
                      aria-label="Next new blueprint"
                      onClick={() =>
                        setHeroIndex((prev) => (prev + 1) % recentOrgBlueprints.length)
                      }
                      className="rounded-[2px] border border-[#525D70] bg-[#121316] p-0.5 text-[#E6E8EC] transition hover:border-[#9DA938] hover:text-[#DCE67A]"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="space-y-4 p-4">
              {/* Featured Large Wireframe Showcase Banner */}
              <div
                className="relative flex h-40 items-center justify-center overflow-hidden rounded-[2px] border border-[#2B323E] bg-[#101216] px-6"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(157,169,56,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(157,169,56,0.06) 1px, transparent 1px)',
                  backgroundSize: '18px 18px',
                }}
              >
                <ComponentWireframe item={activeHeroEntry.blueprint} size="hero" />
                <div className="pointer-events-none absolute top-2.5 left-3 font-mono-tech text-[9px] tracking-[0.14em] text-[#9DA938] uppercase">
                  NEWLY SYNCED
                </div>
                <div className="pointer-events-none absolute right-3 bottom-2 font-mono-tech text-[9px] tracking-[0.1em] text-[#8B929E] uppercase">
                  UNLOCKED BY <strong className="text-[#DCE67A]">{activeHeroEntry.loggedBy}</strong>
                  {activeHeroEntry.holderCount > 1 ? ` +${activeHeroEntry.holderCount - 1}` : ''}
                </div>
              </div>

              {/* Expanded Schematic Details */}
              <div className="space-y-2.5">
                <div>
                  <div className="font-mono-tech text-[10px] font-semibold tracking-wider text-[#C86428] uppercase">
                    {formatBlueprintMeta(activeHeroEntry.blueprint)}
                  </div>
                  <h3 className="font-display mt-0.5 text-xl font-semibold tracking-[0.07em] text-[#F0F2F5] uppercase">
                    {activeHeroEntry.blueprint.name}
                  </h3>
                </div>

                <p className="text-xs leading-relaxed text-[#B4BCC9]">
                  {activeHeroEntry.blueprint.description}
                </p>

                {activeHeroEntry.blueprint.recommendedFor.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="font-mono-tech text-[9px] tracking-wider text-[#6E7685] uppercase">
                      BEST FOR:
                    </span>
                    {activeHeroEntry.blueprint.recommendedFor.slice(0, 4).map((tag) => (
                      <span
                        key={tag}
                        className="font-mono-tech rounded-[2px] border border-[#2E3542] bg-[#121419] px-1.5 py-0.5 text-[9px] text-[#B8C0CC]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                {activeHeroEntry.blueprint.recipe.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-[#252B36] pt-2.5">
                    <span className="font-mono-tech text-[9px] tracking-wider text-[#6E7685] uppercase">
                      MATS:
                    </span>
                    {activeHeroEntry.blueprint.recipe.slice(0, 5).map((slot, idx) => (
                      <span
                        key={`${slot.material}-${idx}`}
                        className={`font-mono-tech rounded-[2px] border px-1.5 py-0.5 text-[9px] ${
                          slot.qualityBucket === 'high'
                            ? 'border-[#C86428]/50 bg-[#C86428]/12 text-[#F2A679]'
                            : 'border-[#333B49] bg-[#121419] text-[#B8C0CC]'
                        }`}
                      >
                        {slot.material} · {slot.amount} {slot.unit}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleHighlightBlueprint(activeHeroEntry.blueprint)}
                    className={`font-mono-tech px-3.5 py-1.5 text-[10px] tracking-wider uppercase ${
                      selectedBlueprintId === activeHeroEntry.blueprint.id
                        ? 'ref-btn-olive'
                        : 'ref-btn-steel'
                    }`}
                  >
                    {selectedBlueprintId === activeHeroEntry.blueprint.id
                      ? 'LOADED IN SETUP'
                      : 'LOAD IN SETUP →'}
                  </button>
                  <span className="font-mono-tech text-[10px] text-[#6E7685] uppercase">
                    {activeHeroEntry.holderCount}{' '}
                    {activeHeroEntry.holderCount === 1 ? 'CRAFTER' : 'CRAFTERS'} READY
                  </span>
                </div>
              </div>

              {recentOrgBlueprints.length > 1 && (
                <div className="flex items-center gap-1.5 pt-1">
                  {recentOrgBlueprints.map((entry, idx) => {
                    const isCurrent = idx === heroIndex % recentOrgBlueprints.length;
                    return (
                      <button
                        key={entry.blueprint.id}
                        type="button"
                        aria-label={`Show ${entry.blueprint.name}`}
                        onClick={() => setHeroIndex(idx)}
                        className={`h-1 flex-1 rounded-[1px] transition ${
                          isCurrent
                            ? 'bg-[#9DA938]'
                            : 'bg-[#2B323E] hover:bg-[#525D70]'
                        }`}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}
      </aside>
    </div>
  );
}

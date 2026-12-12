import { useMemo, useState } from 'react';
import { Bookmark, CheckCircle2, Compass, ExternalLink, Map as MapIcon, Trash2 } from 'lucide-react';
import type { BlueprintItem, MinerProfile, WishlistEntry } from '../types/ops';
import { formatBlueprintMeta } from '../utils/blueprintCopy';
import { ComponentWireframe } from './ComponentWireframe';

type WishlistView = 'by-blueprint' | 'mission-guide';

interface WishlistTabProps {
  catalog: BlueprintItem[];
  miners: MinerProfile[];
  wishlist: WishlistEntry[];
  currentUsername: string;
  onRemoveWishlistEntry: (entryId: string) => Promise<void>;
  onGoToOrdersTab: () => void;
}

export function WishlistTab({
  catalog,
  miners,
  wishlist,
  currentUsername,
  onRemoveWishlistEntry,
  onGoToOrdersTab,
}: WishlistTabProps) {
  const [viewMode, setViewMode] = useState<WishlistView>('by-blueprint');

  const holdersByBlueprint = useMemo(() => {
    const map = new Map<string, MinerProfile[]>();
    for (const miner of miners) {
      for (const bpId of miner.blueprintIds) {
        const list = map.get(bpId) ?? [];
        list.push(miner);
        map.set(bpId, list);
      }
    }
    return map;
  }, [miners]);

  const groupedWishlist = useMemo(() => {
    const groups = new Map<
      string,
      {
        blueprintId: string;
        itemName: string;
        blueprint?: BlueprintItem;
        entries: WishlistEntry[];
        holders: MinerProfile[];
      }
    >();

    for (const entry of wishlist) {
      const existing = groups.get(entry.blueprintId);
      if (existing) {
        existing.entries.push(entry);
      } else {
        groups.set(entry.blueprintId, {
          blueprintId: entry.blueprintId,
          itemName: entry.itemName,
          blueprint: catalog.find((c) => c.id === entry.blueprintId),
          entries: [entry],
          holders: holdersByBlueprint.get(entry.blueprintId) ?? [],
        });
      }
    }

    return Array.from(groups.values()).sort((a, b) => {
      // Unowned blueprints needing hunters first, then sorted by demand
      const aUnlocked = a.holders.length > 0 ? 1 : 0;
      const bUnlocked = b.holders.length > 0 ? 1 : 0;
      if (aUnlocked !== bUnlocked) return aUnlocked - bUnlocked;
      return b.entries.length - a.entries.length;
    });
  }, [wishlist, catalog, holdersByBlueprint]);

  // Mission Guide: group unowned wishlisted blueprints by drop source / mission pool
  const missionHuntGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        source: string;
        totalRequests: number;
        items: typeof groupedWishlist;
      }
    >();

    for (const g of groupedWishlist) {
      if (g.holders.length > 0) continue;
      const source = g.blueprint?.sourceHint?.trim() || 'General Loot / Check SCMDB';
      const existing = map.get(source);
      if (existing) {
        existing.totalRequests += g.entries.length;
        existing.items.push(g);
      } else {
        map.set(source, {
          source,
          totalRequests: g.entries.length,
          items: [g],
        });
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => b.items.length - a.items.length || b.totalRequests - a.totalRequests,
    );
  }, [groupedWishlist]);

  return (
    <div className="space-y-4">
      <div className="relative border border-[#525D70]/70 bg-[#17191E]">
        {/* Subtle steel corner anchors matching SCHEMATIC CATALOG & LOGBOOK */}
        <span className="pointer-events-none absolute -top-px -left-px h-2.5 w-2.5 border-t-2 border-l-2 border-[#B8C0CC]/80" />
        <span className="pointer-events-none absolute -top-px -right-px h-2.5 w-2.5 border-t-2 border-r-2 border-[#B8C0CC]/80" />
        <span className="pointer-events-none absolute -bottom-px -left-px h-2.5 w-2.5 border-b-2 border-l-2 border-[#B8C0CC]/80" />
        <span className="pointer-events-none absolute -right-px -bottom-px h-2.5 w-2.5 border-r-2 border-b-2 border-[#B8C0CC]/80" />

        {/* Unified Top Header */}
        <div className="px-4 pt-3.5 pb-2">
          <div className="flex items-center gap-3.5">
            <div className="ref-hatch-steel h-3.5 flex-1" />
            <span className="font-display shrink-0 text-xl font-medium tracking-[0.14em] text-[#F0F2F5] uppercase">
              WISHLIST
            </span>
          </div>
          <div className="font-mono-tech mt-1 flex items-center justify-between text-[10px] tracking-[0.12em] text-[#8B929E] uppercase">
            <span>UNOWNED SCHEMATIC TARGETS</span>
            <span>{groupedWishlist.length} TRACKED</span>
          </div>
        </div>

        <div className="ref-strip">
          <span>// ACQUISITION QUEUE &amp; HUNT GUIDE</span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onGoToOrdersTab}
              className="ref-btn-steel px-2 py-0.5 text-[9px] tracking-wider uppercase"
            >
              CATALOG
            </button>
            <span className="text-[#B8C0CC]">01</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5">
          <p className="text-xs text-[#8B929E]">
            Schematics requested by orgmates that no crafter holds yet. Auto-converts to Logbook
            work orders when unlocked.
          </p>

          <div className="inline-flex border border-[#3B4352] bg-[#121316]">
            <button
              type="button"
              onClick={() => setViewMode('by-blueprint')}
              className={`font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-bold tracking-wider uppercase ${
                viewMode === 'by-blueprint'
                  ? 'bg-[#9DA938] text-[#121316]'
                  : 'text-[#8B929E] hover:text-white'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" />
              <span>BY SCHEMATIC</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('mission-guide')}
              className={`font-mono-tech inline-flex items-center gap-1.5 border-l border-[#3B4352] px-3 py-1.5 text-[10px] font-bold tracking-wider uppercase ${
                viewMode === 'mission-guide'
                  ? 'bg-[#C86428] text-[#121316]'
                  : 'text-[#8B929E] hover:text-white'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              <span>HUNT GUIDE</span>
            </button>
          </div>
        </div>
      </div>

      {groupedWishlist.length === 0 ? (
        <div className="ref-panel p-8 text-center font-mono-tech text-xs tracking-wider text-[#6E7685] uppercase">
          NO SCHEMATICS ON WISHLIST.
        </div>
      ) : viewMode === 'mission-guide' ? (
        missionHuntGroups.length === 0 ? (
          <div className="ref-panel p-8 text-center font-mono-tech text-xs tracking-wider text-[#9DA938] uppercase">
            ALL WISHLISTED SCHEMATICS ARE OWNED BY YOUR ORG.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {missionHuntGroups.map((hunt) => (
              <section key={hunt.source} className="ref-panel overflow-hidden">
                <div className="flex items-center justify-between gap-3 px-3.5 pt-3 pb-2">
                  <div className="ref-hatch-orange h-3 flex-1" />
                  <span className="font-display text-sm font-semibold tracking-[0.1em] text-[#E6E8EC] uppercase">
                    HUNT TARGETS
                  </span>
                </div>
                <div className="ref-strip">
                  <span className="inline-flex items-center gap-1.5">
                    <Compass className="h-3.5 w-3.5 shrink-0 text-[#F2A679]" />
                    <span>// {hunt.source}</span>
                  </span>
                  <a
                    href="https://scmdb.net/"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#DCE67A] hover:text-white"
                  >
                    <span>SCMDB</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>

                <div className="p-3.5">
                  <p className="font-mono-tech text-[10px] tracking-wider text-[#6E7685] uppercase">
                    {hunt.items.length} TARGET{hunt.items.length === 1 ? '' : 'S'} ·{' '}
                    {hunt.totalRequests} ORG REQUEST{hunt.totalRequests === 1 ? '' : 'S'}
                  </p>

                  <div className="mt-2.5 space-y-2">
                    {hunt.items.map((g) => (
                      <div
                        key={g.blueprintId}
                        className="flex flex-wrap items-center justify-between gap-2.5 rounded-[2px] border border-[#2B323E] border-l-[3px] border-l-[#C86428] bg-[#131519] px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <ComponentWireframe
                            item={g.blueprint ?? { name: g.itemName, category: '' }}
                            size="list"
                          />
                          <div className="min-w-0">
                            <div className="font-display text-sm font-semibold tracking-[0.06em] text-[#E6E8EC] uppercase">
                              {g.itemName}
                            </div>
                            {g.blueprint && (
                              <div className="font-mono-tech text-[10px] text-[#6E7685] uppercase">
                                {formatBlueprintMeta(g.blueprint)}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="font-mono-tech rounded-[2px] bg-[#C86428] px-1.5 py-0.5 text-[10px] font-bold text-[#121316] uppercase">
                            {g.entries.length} WANTED
                          </span>
                          <div className="font-mono-tech mt-0.5 text-[10px] text-[#6E7685]">
                            {g.entries.map((e) => e.requesterName).join(', ')}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            ))}
          </div>
        )
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {groupedWishlist.map((group) => {
            const isNowCraftable = group.holders.length > 0;
            return (
              <section key={group.blueprintId} className="ref-panel overflow-hidden">
                <div className="flex items-center justify-between gap-3 px-3.5 pt-3 pb-2">
                  <div
                    className={`h-3 flex-1 ${
                      isNowCraftable ? 'ref-hatch-olive' : 'ref-hatch-orange'
                    }`}
                  />
                  <span className="font-display text-sm font-semibold tracking-[0.1em] text-[#E6E8EC] uppercase">
                    {isNowCraftable ? 'COMPLETED' : 'TRACKING'}
                  </span>
                </div>
                <div className="ref-strip">
                  <span>
                    // {group.blueprint ? formatBlueprintMeta(group.blueprint) : 'SCHEMATIC'}
                  </span>
                  {isNowCraftable ? (
                    <span className="inline-flex items-center gap-1 text-[#DCE67A]">
                      <CheckCircle2 className="h-3 w-3" />
                      OWNED ({group.holders.map((h) => h.name).join(', ')})
                    </span>
                  ) : (
                    <span className="text-[#F2A679]">{group.entries.length} WANTED</span>
                  )}
                </div>

                <div className="p-3.5">
                  <div className="flex items-start justify-between gap-3.5">
                    <div className="min-w-0 flex-1">
                      <h3 className="font-display text-base font-semibold tracking-[0.06em] text-[#E6E8EC] uppercase">
                        {group.itemName}
                      </h3>

                      {group.blueprint && (
                        <div className="mt-2 space-y-1.5 text-xs">
                          <p className="text-[#A0A7B4]">{group.blueprint.description}</p>
                          {group.blueprint.recommendedFor.length > 0 && (
                            <p className="text-[#6E7685]">
                              <span className="font-mono-tech text-[10px] font-semibold uppercase">
                                // FIT
                              </span>{' '}
                              {group.blueprint.recommendedFor.join(', ')}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                            {group.blueprint.sourceHint ? (
                              <p className="font-mono-tech inline-flex items-center gap-1.5 text-[11px] text-[#DCE67A]">
                                <Compass className="h-3.5 w-3.5 shrink-0" />
                                <span>{group.blueprint.sourceHint}</span>
                              </p>
                            ) : (
                              <span />
                            )}
                            <a
                              href="https://scmdb.net/"
                              target="_blank"
                              rel="noreferrer"
                              className="font-mono-tech inline-flex items-center gap-1 text-[10px] text-[#8B929E] hover:text-[#9DA938]"
                            >
                              <span>SCMDB</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        </div>
                      )}
                    </div>

                    <ComponentWireframe
                      item={group.blueprint ?? { name: group.itemName, category: '' }}
                      size="card"
                    />
                  </div>

                  <div className="mt-3 space-y-1.5 border-t border-[#2B323E] pt-2.5">
                    {group.entries.map((entry) => {
                      const isMine =
                        currentUsername &&
                        entry.requesterName.trim().toLowerCase() ===
                          currentUsername.trim().toLowerCase();
                      return (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between gap-2 rounded-[2px] border border-[#2B323E] bg-[#131519] px-2.5 py-1.5 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-[#E6E8EC]">
                              {entry.requesterName}
                            </span>
                            {entry.note && (
                              <span className="ml-1.5 text-[#8B929E]">— “{entry.note}”</span>
                            )}
                          </div>
                          {isMine && (
                            <button
                              type="button"
                              onClick={() => void onRemoveWishlistEntry(entry.id)}
                              title="Remove your wishlist request"
                              className="shrink-0 text-[#6E7685] hover:text-[#DF857D]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

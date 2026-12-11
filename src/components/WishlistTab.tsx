import { useMemo, useState } from 'react';
import { Bookmark, CheckCircle2, Compass, ExternalLink, Map as MapIcon, Trash2 } from 'lucide-react';
import type { BlueprintItem, MinerProfile, WishlistEntry } from '../types/ops';
import { formatBlueprintMeta } from '../utils/blueprintCopy';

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
      <div className="belt-panel overflow-hidden">
        <div className="belt-bar">
          <span className="flex items-center gap-2 text-[#EFE9DD]">
            <span className="belt-led bg-[#EAB308]" />
            WISHLIST // SALVAGE TARGETS
          </span>
          <button
            type="button"
            onClick={onGoToOrdersTab}
            className="belt-btn-ghost px-2 py-0.5 text-[9px] font-bold tracking-wider uppercase"
          >
            OPEN CATALOG
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5">
          <p className="text-xs text-[#9B8F80]">
            Schematics requested by crewmates that nobody holds yet. Auto-converts to Logbook jobs
            the moment a member unlocks them.
          </p>

          <div className="inline-flex border border-[#D6BD9E]/20 bg-[#0B0907]">
            <button
              type="button"
              onClick={() => setViewMode('by-blueprint')}
              className={`font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-bold tracking-wider uppercase ${
                viewMode === 'by-blueprint'
                  ? 'bg-[#EA580C] text-[#0B0907]'
                  : 'text-[#9B8F80] hover:text-[#EFE9DD]'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" />
              <span>BY SCHEMATIC</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('mission-guide')}
              className={`font-mono-tech inline-flex items-center gap-1.5 border-l border-[#D6BD9E]/20 px-3 py-1.5 text-[10px] font-bold tracking-wider uppercase ${
                viewMode === 'mission-guide'
                  ? 'bg-[#EAB308] text-[#0B0907]'
                  : 'text-[#9B8F80] hover:text-[#EFE9DD]'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              <span>HUNT GUIDE</span>
            </button>
          </div>
        </div>
      </div>

      {groupedWishlist.length === 0 ? (
        <div className="belt-panel border-dashed p-8 text-center font-mono-tech text-xs tracking-wider text-[#574E44] uppercase">
          NO SCHEMATICS ON WISHLIST.
        </div>
      ) : viewMode === 'mission-guide' ? (
        missionHuntGroups.length === 0 ? (
          <div className="belt-panel border-dashed p-8 text-center font-mono-tech text-xs tracking-wider text-[#A3E635] uppercase">
            ALL WISHLISTED SCHEMATICS ARE OWNED BY YOUR CREW.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {missionHuntGroups.map((hunt) => (
              <section key={hunt.source} className="belt-panel overflow-hidden">
                <div className="belt-hazard-ochre w-full" />
                <div className="belt-bar">
                  <span className="inline-flex items-center gap-1.5 text-[#FDE047]">
                    <Compass className="h-3.5 w-3.5 shrink-0" />
                    <span>{hunt.source}</span>
                  </span>
                  <a
                    href="https://scmdb.net/"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#9B8F80] hover:text-[#F97316]"
                  >
                    <span>SCMDB</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>

                <div className="p-3.5">
                  <p className="font-mono-tech text-[10px] tracking-wider text-[#786D60] uppercase">
                    {hunt.items.length} TARGET{hunt.items.length === 1 ? '' : 'S'} ·{' '}
                    {hunt.totalRequests} CREW REQUEST{hunt.totalRequests === 1 ? '' : 'S'}
                  </p>

                  <div className="mt-2.5 space-y-2">
                    {hunt.items.map((g) => (
                      <div
                        key={g.blueprintId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#D6BD9E]/15 border-l-[3px] border-l-[#EAB308] bg-[#0E0C0A] px-3 py-2 text-xs"
                      >
                        <div>
                          <div className="font-display text-base font-bold tracking-[0.06em] text-[#EFE9DD] uppercase">
                            {g.itemName}
                          </div>
                          {g.blueprint && (
                            <div className="font-mono-tech text-[10px] text-[#786D60] uppercase">
                              {formatBlueprintMeta(g.blueprint)}
                            </div>
                          )}
                        </div>
                        <div className="text-right">
                          <span className="font-mono-tech rounded-[2px] bg-[#EAB308] px-1.5 py-0.5 text-[10px] font-bold text-[#0B0907] uppercase">
                            {g.entries.length} WANTED
                          </span>
                          <div className="font-mono-tech mt-0.5 text-[10px] text-[#786D60]">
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
              <section
                key={group.blueprintId}
                className={`belt-panel overflow-hidden border-l-[3px] ${
                  isNowCraftable ? 'border-l-[#A3E635]' : 'border-l-[#EAB308]'
                }`}
              >
                <div className="belt-bar">
                  <span className="text-[#C8BBA8]">
                    {group.blueprint ? formatBlueprintMeta(group.blueprint) : 'SCHEMATIC'}
                  </span>
                  {isNowCraftable ? (
                    <span className="inline-flex items-center gap-1 text-[#A3E635]">
                      <CheckCircle2 className="h-3 w-3" />
                      OWNED ({group.holders.map((h) => h.name).join(', ')})
                    </span>
                  ) : (
                    <span className="text-[#FDE047]">● SALVAGE TARGET</span>
                  )}
                </div>

                <div className="p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-lg font-bold tracking-[0.06em] text-[#EFE9DD] uppercase">
                      {group.itemName}
                    </h3>
                    <span className="font-mono-tech inline-flex items-center gap-1 rounded-[2px] border border-[#EAB308]/45 bg-[#EAB308]/12 px-2 py-0.5 text-[10px] font-bold text-[#FDE047] uppercase">
                      <Bookmark className="h-2.5 w-2.5" />
                      {group.entries.length} {group.entries.length === 1 ? 'REQ' : 'REQS'}
                    </span>
                  </div>

                  {group.blueprint && (
                    <div className="mt-2 space-y-1.5 text-xs">
                      <p className="text-[#B4A796]">{group.blueprint.description}</p>
                      {group.blueprint.recommendedFor.length > 0 && (
                        <p className="text-[#786D60]">
                          <span className="font-mono-tech text-[10px] font-bold uppercase">
                            FIT //
                          </span>{' '}
                          {group.blueprint.recommendedFor.join(', ')}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        {group.blueprint.sourceHint ? (
                          <p className="font-mono-tech inline-flex items-center gap-1.5 text-[11px] text-[#FDBA74]">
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
                          className="font-mono-tech inline-flex items-center gap-1 text-[10px] text-[#9B8F80] hover:text-[#F97316]"
                        >
                          <span>SCMDB</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  )}

                  <div className="mt-3 space-y-1.5 border-t border-[#D6BD9E]/12 pt-2.5">
                    {group.entries.map((entry) => {
                      const isMine =
                        currentUsername &&
                        entry.requesterName.trim().toLowerCase() ===
                          currentUsername.trim().toLowerCase();
                      return (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between gap-2 rounded-[2px] border border-[#D6BD9E]/12 bg-[#0E0C0A] px-2.5 py-1.5 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-[#EFE9DD]">
                              {entry.requesterName}
                            </span>
                            {entry.note && (
                              <span className="ml-1.5 text-[#9B8F80]">— “{entry.note}”</span>
                            )}
                          </div>
                          {isMine && (
                            <button
                              type="button"
                              onClick={() => void onRemoveWishlistEntry(entry.id)}
                              title="Remove your wishlist request"
                              className="shrink-0 text-[#574E44] hover:text-rose-300"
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

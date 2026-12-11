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
      <div className="exp-glass overflow-hidden">
        <div className="exp-bar">
          <span className="flex items-center gap-2">
            <span className="optical-dot bg-[#FF8A3D] text-[#FF8A3D]" />
            WISHLIST · UNOWNED SCHEMATICS
          </span>
          <button
            type="button"
            onClick={onGoToOrdersTab}
            className="exp-btn-ghost px-2.5 py-0.5 text-[9px] tracking-[0.14em] uppercase"
          >
            Catalog
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-xs text-sky-100/60">
            Schematics requested by orgmates that no crafter holds yet. Auto-converts to Logbook
            orders the moment a member unlocks them.
          </p>

          <div className="inline-flex rounded-full border border-sky-200/15 bg-sky-950/35 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('by-blueprint')}
              className={`font-mono-tech inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] tracking-[0.12em] uppercase ${
                viewMode === 'by-blueprint'
                  ? 'bg-sky-300/20 text-sky-100'
                  : 'text-sky-200/50 hover:text-sky-100'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" />
              <span>By Schematic</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('mission-guide')}
              className={`font-mono-tech inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] tracking-[0.12em] uppercase ${
                viewMode === 'mission-guide'
                  ? 'bg-[#FF8A3D]/20 text-[#FFC196]'
                  : 'text-sky-200/50 hover:text-sky-100'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              <span>Hunt Guide</span>
            </button>
          </div>
        </div>
      </div>

      {groupedWishlist.length === 0 ? (
        <div className="exp-glass p-10 text-center font-mono-tech text-xs tracking-[0.14em] text-sky-200/40 uppercase">
          No schematics on wishlist yet.
        </div>
      ) : viewMode === 'mission-guide' ? (
        missionHuntGroups.length === 0 ? (
          <div className="exp-glass p-10 text-center font-mono-tech text-xs tracking-[0.14em] text-teal-300 uppercase">
            All wishlisted schematics are unlocked.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {missionHuntGroups.map((hunt) => (
              <section key={hunt.source} className="exp-glass overflow-hidden">
                <div className="exp-bar">
                  <span className="inline-flex items-center gap-1.5 text-[#FFB07C]">
                    <Compass className="h-3.5 w-3.5 shrink-0" />
                    <span>{hunt.source}</span>
                  </span>
                  <a
                    href="https://scmdb.net/"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-sky-200/55 hover:text-sky-200"
                  >
                    <span>SCMDB</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>

                <div className="p-4">
                  <p className="font-mono-tech text-[10px] tracking-[0.12em] text-sky-200/45 uppercase">
                    {hunt.items.length} target{hunt.items.length === 1 ? '' : 's'} ·{' '}
                    {hunt.totalRequests} org request{hunt.totalRequests === 1 ? '' : 's'}
                  </p>

                  <div className="mt-3 divide-y divide-sky-200/10">
                    {hunt.items.map((g) => (
                      <div
                        key={g.blueprintId}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                      >
                        <div>
                          <div className="font-display text-base font-medium tracking-[0.06em] text-[#F0F9FF] uppercase">
                            {g.itemName}
                          </div>
                          {g.blueprint && (
                            <div className="font-mono-tech text-[10px] text-sky-200/45 uppercase">
                              {formatBlueprintMeta(g.blueprint)}
                            </div>
                          )}
                        </div>
                        <div className="text-right">
                          <span className="font-mono-tech rounded-full border border-[#FF8A3D]/40 bg-[#FF8A3D]/12 px-2 py-0.5 text-[10px] text-[#FFB07C] uppercase">
                            {g.entries.length} wanted
                          </span>
                          <div className="font-mono-tech mt-0.5 text-[10px] text-sky-200/40">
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
              <section key={group.blueprintId} className="exp-glass overflow-hidden">
                <div className="exp-bar">
                  <span className="text-sky-200/70">
                    {group.blueprint ? formatBlueprintMeta(group.blueprint) : 'SCHEMATIC'}
                  </span>
                  {isNowCraftable ? (
                    <span className="inline-flex items-center gap-1 text-teal-300">
                      <CheckCircle2 className="h-3 w-3" />
                      Unlocked ({group.holders.map((h) => h.name).join(', ')})
                    </span>
                  ) : (
                    <span className="text-[#FFB07C]">Needs BP Hunter</span>
                  )}
                </div>

                <div className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-lg font-medium tracking-[0.08em] text-[#F0F9FF] uppercase">
                      {group.itemName}
                    </h3>
                    <span className="font-mono-tech inline-flex items-center gap-1 rounded-full border border-[#FF8A3D]/35 bg-[#FF8A3D]/10 px-2 py-0.5 text-[10px] text-[#FFB07C] uppercase">
                      <Bookmark className="h-2.5 w-2.5" />
                      {group.entries.length} {group.entries.length === 1 ? 'req' : 'reqs'}
                    </span>
                  </div>

                  {group.blueprint && (
                    <div className="mt-2.5 space-y-1.5 text-xs">
                      <p className="text-sky-100/65">{group.blueprint.description}</p>
                      {group.blueprint.recommendedFor.length > 0 && (
                        <p className="text-sky-200/50">
                          <span className="font-mono-tech text-[10px] uppercase">Fit</span>{' '}
                          {group.blueprint.recommendedFor.join(', ')}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        {group.blueprint.sourceHint ? (
                          <p className="font-mono-tech inline-flex items-center gap-1.5 text-[11px] text-sky-300">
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
                          className="font-mono-tech inline-flex items-center gap-1 text-[10px] text-sky-200/55 hover:text-sky-200"
                        >
                          <span>SCMDB</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  )}

                  <div className="mt-3 divide-y divide-sky-200/10 border-t border-sky-200/10 pt-2.5">
                    {group.entries.map((entry) => {
                      const isMine =
                        currentUsername &&
                        entry.requesterName.trim().toLowerCase() ===
                          currentUsername.trim().toLowerCase();
                      return (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between gap-2 py-1.5 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-medium text-[#F0F9FF]">
                              {entry.requesterName}
                            </span>
                            {entry.note && (
                              <span className="ml-1.5 text-sky-100/55">— “{entry.note}”</span>
                            )}
                          </div>
                          {isMine && (
                            <button
                              type="button"
                              onClick={() => void onRemoveWishlistEntry(entry.id)}
                              title="Remove your wishlist request"
                              className="shrink-0 text-sky-200/35 hover:text-rose-300"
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

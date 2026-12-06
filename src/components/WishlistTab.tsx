import { useMemo } from 'react';
import { Bookmark, CheckCircle2, Compass, ExternalLink, Trash2 } from 'lucide-react';
import type { BlueprintItem, MinerProfile, WishlistEntry } from '../types/ops';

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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4">
        <div>
          <h2 className="text-base font-semibold text-slate-100">Blueprint Wishlist</h2>
          <p className="text-xs text-slate-400">
            Craftable blueprints requested by org mates that no builder holds yet — ranked by demand
            so crafters know which contracts to farm.
          </p>
        </div>

        <button
          type="button"
          onClick={onGoToOrdersTab}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600"
        >
          Browse Catalog
        </button>
      </div>

      {groupedWishlist.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center text-sm text-slate-400">
          No blueprints on the wishlist yet. Greyed-out items in the Orders tab can be wishlisted.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {groupedWishlist.map((group) => {
            const isNowCraftable = group.holders.length > 0;
            return (
              <section
                key={group.blueprintId}
                className={`rounded-xl border p-4 ${
                  isNowCraftable
                    ? 'border-emerald-500/40 bg-slate-900'
                    : 'border-slate-800 bg-slate-900'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800 pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-slate-100">{group.itemName}</h3>
                      <span className="font-mono-tech inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 text-xs text-amber-300">
                        <Bookmark className="h-3 w-3" />
                        {group.entries.length} {group.entries.length === 1 ? 'request' : 'requests'}
                      </span>
                    </div>
                    {group.blueprint && (
                      <p className="mt-0.5 text-xs text-slate-400">
                        {group.blueprint.category} · {group.blueprint.size} ·{' '}
                        {group.blueprint.grade}
                      </p>
                    )}
                  </div>

                  {isNowCraftable ? (
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Now Craftable ({group.holders.map((h) => h.name).join(', ')})
                    </span>
                  ) : (
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
                      Needs BP Hunter
                    </span>
                  )}
                </div>

                {group.blueprint && (
                  <div className="mt-3 space-y-1.5 text-xs">
                    <p className="text-slate-300">{group.blueprint.description}</p>
                    {group.blueprint.recommendedFor.length > 0 && (
                      <p className="text-slate-400">
                        <span className="font-medium text-slate-300">Recommended for:</span>{' '}
                        {group.blueprint.recommendedFor.join(', ')}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      {group.blueprint.sourceHint ? (
                        <p className="inline-flex items-center gap-1.5 text-sky-300">
                          <Compass className="h-3.5 w-3.5 shrink-0" />
                          <span>Acquire via: {group.blueprint.sourceHint}</span>
                        </p>
                      ) : (
                        <span />
                      )}
                      <a
                        href="https://scmdb.net/"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-slate-400 hover:text-sky-300"
                      >
                        <span>Check drops on SCMDB</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                )}

                <div className="mt-3 space-y-1.5 border-t border-slate-800 pt-3">
                  <div className="text-[11px] font-medium text-slate-400">Requested by:</div>
                  {group.entries.map((entry) => {
                    const isMine =
                      currentUsername &&
                      entry.requesterName.trim().toLowerCase() ===
                        currentUsername.trim().toLowerCase();
                    return (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-slate-950/70 px-2.5 py-1.5 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-slate-200">{entry.requesterName}</span>
                          {entry.note && (
                            <span className="ml-1.5 text-slate-400">— “{entry.note}”</span>
                          )}
                        </div>
                        {isMine && (
                          <button
                            type="button"
                            onClick={() => void onRemoveWishlistEntry(entry.id)}
                            title="Remove your wishlist request"
                            className="shrink-0 text-slate-500 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

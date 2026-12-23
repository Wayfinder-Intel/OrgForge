import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CircleDollarSign,
  Copy,
  ExternalLink,
  ImageDown,
  LayoutGrid,
  Plus,
  Search,
  Shield,
  Sparkles,
  User,
  Users,
  X,
} from 'lucide-react';
import type { ShipTemplate } from '../../planner/types/planner';
import { aggregateOrgFleetByHull, computeOrgFleetStats } from '../data/hangarStore';
import type { HangarOwnership, PilotHangar } from '../types/hangar';
import {
  buildFleetDiscordText,
  copyOrDownloadFleetCard,
  copyOrDownloadFleetMassPng,
} from '../utils/fleetCard';
import { FleetMassView, type FleetMassShipItem } from './FleetMassView';

interface OrgFleetTabProps {
  orgName: string;
  orgHangars: PilotHangar[];
  shipTemplates: ShipTemplate[];
  onSwitchToMyHangar: () => void;
  tourFocusStep?: number | null;
}

export function OrgFleetTab({
  orgName,
  orgHangars,
  shipTemplates,
  onSwitchToMyHangar,
  tourFocusStep = null,
}: OrgFleetTabProps) {
  const [viewMode, setViewMode] = useState<'by-hull' | 'by-pilot' | 'fleet-view'>('by-hull');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [ownershipFilter, setOwnershipFilter] = useState<'all' | HangarOwnership>('all');
  const [selectedHullId, setSelectedHullId] = useState<string | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [renderingCard, setRenderingCard] = useState(false);

  useEffect(() => {
    if (tourFocusStep === 5) {
      setViewMode('by-hull');
    }
  }, [tourFocusStep]);

  const tplById = useMemo(
    () => new Map(shipTemplates.map((t) => [t.id, t])),
    [shipTemplates],
  );

  const stats = useMemo(
    () => computeOrgFleetStats(orgHangars, shipTemplates),
    [orgHangars, shipTemplates],
  );

  const availableRoles = useMemo(() => {
    const set = new Set<string>();
    for (const pilot of orgHangars) {
      for (const entry of pilot.ships) {
        const tpl = tplById.get(entry.shipTemplateId);
        if (!tpl) continue;
        for (const r of tpl.roleTags) set.add(r);
      }
    }
    return ['ALL', ...Array.from(set).sort()];
  }, [orgHangars, tplById]);

  const aggregatedHulls = useMemo(
    () =>
      aggregateOrgFleetByHull(orgHangars, shipTemplates, {
        search,
        role: roleFilter,
        ownership: ownershipFilter,
      }),
    [orgHangars, shipTemplates, search, roleFilter, ownershipFilter],
  );

  const selectedHull = useMemo(
    () =>
      selectedHullId
        ? aggregatedHulls.find((h) => h.template.id === selectedHullId) ?? null
        : null,
    [selectedHullId, aggregatedHulls],
  );

  const filteredPilots = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orgHangars
      .map((pilot) => {
        const matchingShips = pilot.ships.filter((entry) => {
          const tpl = tplById.get(entry.shipTemplateId);
          if (!tpl) return false;
          if (ownershipFilter !== 'all' && entry.ownership !== ownershipFilter) return false;
          if (
            roleFilter !== 'ALL' &&
            !tpl.roleTags.includes(roleFilter as ShipTemplate['roleTags'][number])
          ) {
            return false;
          }
          if (q) {
            const haystack = [
              pilot.username,
              tpl.name,
              tpl.manufacturer,
              ...tpl.roleTags,
              entry.notes || '',
              entry.callsign || '',
            ]
              .join(' ')
              .toLowerCase();
            if (!haystack.includes(q)) return false;
          }
          return true;
        });
        return { pilot, ships: matchingShips };
      })
      .filter((row) => row.ships.length > 0)
      .sort(
        (a, b) =>
          b.ships.length - a.ships.length || a.pilot.username.localeCompare(b.pilot.username),
      );
  }, [orgHangars, tplById, search, roleFilter, ownershipFilter]);

  const orgMassItems = useMemo<FleetMassShipItem[]>(() => {
    const out: FleetMassShipItem[] = [];
    for (const { pilot, ships } of filteredPilots) {
      for (const entry of ships) {
        const tpl = tplById.get(entry.shipTemplateId);
        if (!tpl) continue;
        out.push({
          id: `${pilot.discordId}-${entry.id}`,
          template: tpl,
          ownership: entry.ownership,
          notes: entry.notes,
          callsign: entry.callsign,
          erkulUrl: entry.erkulUrl,
          ownerUsername: pilot.username,
        });
      }
    }
    return out;
  }, [filteredPilots, tplById]);

  const showToast = (msg: string) => {
    setCopyFeedback(msg);
    window.setTimeout(() => setCopyFeedback((cur) => (cur === msg ? null : cur)), 2800);
  };

  const handleCopyPng = async () => {
    if (aggregatedHulls.length === 0 || renderingCard) return;
    setRenderingCard(true);
    try {
      const outcome =
        viewMode === 'fleet-view'
          ? await copyOrDownloadFleetMassPng(
              `${orgName} // Org Fleet Armada`,
              `${orgMassItems.length} HULLS · ${stats.uniqueModels} MODELS · ${stats.capitalCount} CAPITALS · ${stats.pilotCount} PILOTS`,
              orgMassItems,
              orgName,
              '#89A7C7',
            )
          : await copyOrDownloadFleetCard(orgName, aggregatedHulls, stats);
      if (outcome === 'copied') {
        showToast(
          viewMode === 'fleet-view'
            ? 'Fleet View PNG copied to clipboard'
            : 'Fleet Cards PNG copied to clipboard',
        );
      } else if (outcome === 'downloaded') {
        showToast('Fleet PNG downloaded');
      } else {
        showToast('Could not generate Fleet PNG');
      }
    } finally {
      setRenderingCard(false);
    }
  };

  const handleCopyDiscord = async () => {
    if (aggregatedHulls.length === 0) return;
    const text = buildFleetDiscordText(orgName, aggregatedHulls, stats);
    try {
      await navigator.clipboard.writeText(text);
      showToast('Discord Fleet Brief copied');
    } catch {
      showToast('Clipboard blocked by browser');
    }
  };

  return (
    <div className="flex flex-1 flex-col space-y-4">
      {/* Top Telemetry & Export Banner */}
      <section className="relative flex flex-1 flex-col border border-[#525D70]/70 bg-[#17191E]">
        <div className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-2">
          <div className="ref-hatch-steel h-3.5 flex-1" />
          <span className="font-display shrink-0 text-lg font-medium tracking-[0.14em] text-[#E6E8EC] uppercase">
            ORG FLEET
          </span>
        </div>
        <div className="ref-strip min-h-[42px] flex-wrap gap-2 py-1.5">
          <div
            data-tour="hangar-org-filters"
            className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5"
          >
            <span className="shrink-0">// {orgName.toUpperCase()}</span>
            <div className="relative min-w-[200px] flex-1 max-w-sm">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3 w-3 -translate-y-1/2 text-[#8B929E]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ship, pilot, notes, callsign..."
                className="w-full rounded-[2px] border border-[#525D70] bg-[#121316] py-1 pr-2.5 pl-7 font-mono-tech text-[11px] text-[#E6E8EC] placeholder:text-[#6E7685] focus:border-[#89A7C7] focus:outline-none"
              />
            </div>

            {/* Ownership Toggle */}
            <div className="inline-flex border border-[#525D70] bg-[#121316]">
              {(['all', 'pledge', 'auec'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setOwnershipFilter(opt)}
                  className={`font-mono-tech inline-flex items-center gap-1 px-2 py-1 text-[9px] font-bold uppercase transition ${
                    opt !== 'all' ? 'border-l border-[#525D70]' : ''
                  } ${
                    ownershipFilter === opt
                      ? opt === 'pledge'
                        ? 'bg-[#89A7C7] text-[#121316]'
                        : 'bg-[#525D70] text-white'
                      : 'text-[#8B929E] hover:text-[#E6E8EC]'
                  }`}
                >
                  {opt === 'pledge' && <CircleDollarSign className="h-2.5 w-2.5" />}
                  {opt === 'all' ? 'All' : opt === 'pledge' ? 'Pledge' : 'In-Game'}
                </button>
              ))}
            </div>

            {/* View Mode Toggle: By Hull | By Pilot | Fleet View */}
            <div className="inline-flex border border-[#525D70] bg-[#121316]">
              <button
                type="button"
                onClick={() => setViewMode('by-hull')}
                className={`font-mono-tech inline-flex items-center gap-1 px-2 py-1 text-[9px] font-bold uppercase transition ${
                  viewMode === 'by-hull'
                    ? 'bg-[#89A7C7] text-[#121316]'
                    : 'text-[#8B929E] hover:text-[#E6E8EC]'
                }`}
              >
                <LayoutGrid className="h-3 w-3" />
                By Hull
              </button>
              <button
                type="button"
                onClick={() => setViewMode('by-pilot')}
                className={`font-mono-tech inline-flex items-center gap-1 border-l border-[#525D70] px-2 py-1 text-[9px] font-bold uppercase transition ${
                  viewMode === 'by-pilot'
                    ? 'bg-[#89A7C7] text-[#121316]'
                    : 'text-[#8B929E] hover:text-[#E6E8EC]'
                }`}
              >
                <Users className="h-3 w-3" />
                By Pilot
              </button>
              <button
                type="button"
                onClick={() => setViewMode('fleet-view')}
                className={`font-mono-tech inline-flex items-center gap-1 border-l border-[#525D70] px-2 py-1 text-[9px] font-bold uppercase transition ${
                  viewMode === 'fleet-view'
                    ? 'bg-[#89A7C7] text-[#121316]'
                    : 'text-[#8B929E] hover:text-[#E6E8EC]'
                }`}
              >
                <Sparkles className="h-3 w-3" />
                Fleet View
              </button>
            </div>
          </div>

          <div data-tour="hangar-org-export" className="flex items-center gap-2">
            {copyFeedback && (
              <span className="font-mono-tech inline-flex items-center gap-1 rounded-[2px] border border-[#9DA938]/50 bg-[#9DA938]/15 px-2 py-0.5 text-[10px] text-[#DCE67A]">
                <Check className="h-3 w-3" />
                {copyFeedback}
              </span>
            )}
            <button
              type="button"
              onClick={handleCopyDiscord}
              disabled={aggregatedHulls.length === 0}
              className="ref-btn-steel font-mono-tech inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] uppercase disabled:opacity-40"
            >
              <Copy className="h-3 w-3" />
              Discord Text
            </button>
            <button
              type="button"
              onClick={handleCopyPng}
              disabled={aggregatedHulls.length === 0 || renderingCard}
              className="ref-btn-olive font-mono-tech inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] uppercase disabled:opacity-40"
            >
              <ImageDown className="h-3 w-3" />
              {renderingCard
                ? 'Rendering...'
                : viewMode === 'fleet-view'
                  ? 'Copy Fleet View (PNG)'
                  : 'Copy Fleet Cards (PNG)'}
            </button>
          </div>
        </div>

        <div
          data-tour="hangar-org-telemetry"
          className="grid grid-cols-2 divide-x divide-y divide-[#262C36] bg-[#14161B] sm:grid-cols-5 sm:divide-y-0"
        >
          <div className="px-4 py-3">
            <div className="font-mono-tech text-[9px] tracking-[0.12em] text-[#8B929E] uppercase">
              Total Org Hulls
            </div>
            <div className="font-display mt-0.5 text-2xl font-bold text-[#DCE67A]">
              {stats.totalHulls}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="font-mono-tech text-[9px] tracking-[0.12em] text-[#8B929E] uppercase">
              Unique Models
            </div>
            <div className="font-display mt-0.5 text-2xl font-bold text-[#89A7C7]">
              {stats.uniqueModels}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="font-mono-tech text-[9px] tracking-[0.12em] text-[#8B929E] uppercase">
              Capital Ships
            </div>
            <div className="font-display mt-0.5 text-2xl font-bold text-[#F2A679]">
              {stats.capitalCount}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="font-mono-tech text-[9px] tracking-[0.12em] text-[#8B929E] uppercase">
              Registered Pilots
            </div>
            <div className="font-display mt-0.5 text-2xl font-bold text-[#ECEEF2]">
              {stats.pilotCount}
            </div>
          </div>
          <div className="col-span-2 px-4 py-3 sm:col-span-1">
            <div className="font-mono-tech text-[9px] tracking-[0.12em] text-[#8B929E] uppercase">
              Pledge / In-Game
            </div>
            <div className="font-mono-tech mt-1 flex items-center gap-2 text-sm font-semibold">
              <span className="inline-flex items-center gap-1 text-[#89A7C7]">
                <CircleDollarSign className="h-3.5 w-3.5" />
                {stats.pledgeCount}
              </span>
              <span className="text-[#525D70]">·</span>
              <span className="text-[#B8C0CC]">{stats.auecCount} aUEC</span>
            </div>
          </div>
        </div>
        {/* Role Filter Pills + Unified Fleet Content */}
        {availableRoles.length > 1 && (
          <div
            data-tour="hangar-org-roles"
            className="flex flex-wrap items-center gap-1.5 border-t border-[#242934] px-4 pt-3 pb-1"
          >
            <span className="font-mono-tech mr-1 text-[9px] tracking-[0.12em] text-[#6E7685] uppercase">
              ROLE:
            </span>
            {availableRoles.map((role) => {
              const active = roleFilter === role;
              return (
                <button
                  key={role}
                  type="button"
                  onClick={() => setRoleFilter(role)}
                  className={`font-mono-tech rounded-[2px] border px-2 py-0.5 text-[10px] uppercase transition ${
                    active
                      ? 'border-[#89A7C7] bg-[#89A7C7]/20 text-[#DCE8F5]'
                      : 'border-[#2C3340] bg-[#14161B] text-[#8B929E] hover:border-[#4A5568] hover:text-[#E6E8EC]'
                  }`}
                >
                  {role}
                </button>
              );
            })}
          </div>
        )}

        <div className={viewMode === 'fleet-view' ? 'flex flex-1 flex-col p-3' : 'p-4'}>
      {/* Empty State */}
      {stats.totalHulls === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
          <Sparkles className="mb-3 h-8 w-8 text-[#89A7C7]" />
          <h2 className="font-display text-lg font-semibold tracking-wider text-[#ECEEF2] uppercase">
            No Ships Registered in {orgName} Yet
          </h2>
          <p className="mt-1 max-w-md text-xs text-[#8B929E]">
            Add your own ships in My Hangar to kick off the org fleet registry and unlock one-click
            ship deployment inside Ops Planner.
          </p>
          <button
            type="button"
            onClick={onSwitchToMyHangar}
            className="ref-btn-olive font-mono-tech mt-5 inline-flex items-center gap-1.5 px-4 py-2 text-xs uppercase"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Ships to My Hangar
          </button>
        </div>
      ) : viewMode === 'fleet-view' ? (
        <FleetMassView
          title={`${orgName} · Org Fleet Armada`}
          items={orgMassItems}
          emptyMessage="No hulls match the current filters."
        />
      ) : viewMode === 'by-hull' ? (
        aggregatedHulls.length === 0 ? (
          <div className="ref-panel font-mono-tech py-12 text-center text-xs text-[#8B929E]">
            No hulls match the current filters.
          </div>
        ) : (
          <div
            data-tour="hangar-org-grid"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
          >
            {aggregatedHulls.map((hull) => {
              const uniqueOwners = Array.from(new Set(hull.owners.map((o) => o.username)));
              return (
                <button
                  key={hull.template.id}
                  type="button"
                  onClick={() => setSelectedHullId(hull.template.id)}
                  className="ref-panel group flex flex-col overflow-hidden text-left transition hover:border-[#89A7C7]/70 hover:bg-[#1A1D24]"
                >
                  {/* Wireframe Stage */}
                  <div
                    className="relative flex h-44 items-center justify-center overflow-hidden border-b border-[#242934] bg-[#101216] px-2"
                    style={{
                      backgroundImage:
                        'linear-gradient(to right, rgba(139,146,158,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(139,146,158,0.06) 1px, transparent 1px)',
                      backgroundSize: '16px 16px',
                    }}
                  >
                    <img
                      src={hull.template.wireframeUrl}
                      alt={hull.template.name}
                      loading="lazy"
                      decoding="async"
                      className="max-h-40 w-auto max-w-[94%] object-contain opacity-90 transition duration-200 group-hover:scale-[1.04] group-hover:opacity-100"
                    />

                    {/* Count Badge */}
                    <span className="font-mono-tech absolute top-2 right-2 rounded-[2px] bg-[#89A7C7] px-2 py-0.5 text-xs font-bold text-[#121316]">
                      ×{hull.totalCount}
                    </span>
                  </div>

                  {/* Card Body */}
                  <div className="flex flex-1 flex-col justify-between p-3">
                    <div>
                      <div className="font-mono-tech text-[9px] tracking-[0.12em] text-[#8B929E] uppercase">
                        {hull.template.manufacturer}
                      </div>
                      <h3 className="font-display text-base font-bold tracking-wider text-[#ECEEF2] uppercase">
                        {hull.template.name}
                      </h3>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {hull.template.roleTags.map((tag) => (
                          <span
                            key={tag}
                            className="font-mono-tech rounded-[2px] border border-[#2C3340] bg-[#121316] px-1.5 py-px text-[9px] text-[#9BA3B0] uppercase"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#242934] pt-2">
                      <div className="font-mono-tech truncate text-[10px] text-[#9DA938]">
                        {uniqueOwners.slice(0, 3).join(', ')}
                        {uniqueOwners.length > 3 ? ` +${uniqueOwners.length - 3}` : ''}
                      </div>
                      {hull.pledgeCount > 0 && (
                        <span
                          title={`${hull.pledgeCount} Pledge`}
                          className="font-mono-tech inline-flex shrink-0 items-center gap-0.5 rounded-[2px] bg-[#89A7C7]/15 px-1.5 py-px text-[9px] text-[#89A7C7]"
                        >
                          <CircleDollarSign className="h-2.5 w-2.5" />
                          {hull.pledgeCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )
      ) : filteredPilots.length === 0 ? (
        <div className="ref-panel font-mono-tech py-12 text-center text-xs text-[#8B929E]">
          No pilots match the current filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {filteredPilots.map(({ pilot, ships }) => (
            <div key={pilot.discordId} className="ref-panel overflow-hidden">
              <div className="ref-strip-dark">
                <span className="flex items-center gap-2 text-[#ECEEF2]">
                  {pilot.avatarUrl ? (
                    <img
                      src={pilot.avatarUrl}
                      alt={pilot.username}
                      className="h-5 w-5 rounded-[2px] object-cover"
                    />
                  ) : (
                    <User className="h-3.5 w-3.5 text-[#89A7C7]" />
                  )}
                  <span className="font-display text-xs font-bold tracking-wider uppercase">
                    {pilot.username}
                  </span>
                </span>
                <span className="rounded-[2px] bg-[#262C36] px-1.5 py-0.5 text-[10px] text-[#DCE67A]">
                  {ships.length} hull{ships.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="divide-y divide-[#222731] bg-[#14161B]">
                {ships.map((entry) => {
                  const tpl = tplById.get(entry.shipTemplateId);
                  if (!tpl) return null;
                  return (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <img
                          src={tpl.wireframeUrl}
                          alt={tpl.name}
                          loading="lazy"
                          decoding="async"
                          className="h-8 w-12 shrink-0 object-contain opacity-90"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-display text-xs font-semibold tracking-wider text-[#ECEEF2] uppercase">
                              {tpl.manufacturer} {tpl.name}
                            </span>
                            {entry.callsign && (
                              <span className="font-mono-tech text-[10px] text-[#DCE67A]">
                                &ldquo;{entry.callsign}&rdquo;
                              </span>
                            )}
                          </div>
                          <div className="font-mono-tech text-[9px] text-[#6E7685]">
                            {tpl.roleTags.join(', ')}
                          </div>
                          {entry.notes && (
                            <div className="font-mono-tech mt-0.5 text-[10px] text-[#B8C0CC]">
                              {entry.notes}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {entry.erkulUrl && (
                          <a
                            href={entry.erkulUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="font-mono-tech inline-flex items-center gap-1 rounded-[2px] bg-[#89A7C7]/15 px-1.5 py-0.5 text-[9px] font-semibold text-[#9EC2E6] transition hover:bg-[#89A7C7]/30 hover:text-white"
                          >
                            Erkul
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        )}
                        {entry.ownership === 'pledge' && (
                          <span
                            title="Pledge ship"
                            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#89A7C7]/15 px-1.5 py-0.5 font-mono-tech text-[9px] font-semibold text-[#89A7C7]"
                          >
                            <CircleDollarSign className="h-3 w-3" />
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
        </div>
      </section>

      {/* Hull Detail / Owner Lookup Modal */}
      {selectedHull && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedHullId(null)}
        >
          <div
            className="ref-panel max-h-[88vh] w-full max-w-lg overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ref-strip">
              <span>
                // HULL ROSTER · {selectedHull.template.manufacturer.toUpperCase()}{' '}
                {selectedHull.template.name.toUpperCase()}
              </span>
              <button
                type="button"
                onClick={() => setSelectedHullId(null)}
                className="text-[#B8C0CC] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div
              className="flex h-40 items-center justify-center border-b border-[#262C36] bg-[#101216] px-6"
              style={{
                backgroundImage:
                  'linear-gradient(to right, rgba(139,146,158,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(139,146,158,0.06) 1px, transparent 1px)',
                backgroundSize: '18px 18px',
              }}
            >
              <img
                src={selectedHull.template.wireframeUrl}
                alt={selectedHull.template.name}
                loading="lazy"
                decoding="async"
                className="max-h-32 w-auto max-w-[85%] object-contain"
              />
            </div>

            <div className="max-h-[45vh] overflow-y-auto p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {selectedHull.template.roleTags.map((tag) => (
                    <span
                      key={tag}
                      className="font-mono-tech rounded-[2px] border border-[#3B4352] bg-[#1D2027] px-2 py-0.5 text-[10px] text-[#D3D8E0] uppercase"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
                <span className="font-mono-tech text-xs font-bold text-[#DCE67A]">
                  {selectedHull.totalCount} IN ORG ({selectedHull.pledgeCount} Pledge)
                </span>
              </div>

              <div className="space-y-1.5">
                {selectedHull.owners.map((owner) => (
                  <div
                    key={owner.entryId}
                    className="flex items-center justify-between gap-3 rounded-[2px] border border-[#262C36] bg-[#14161B] px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {owner.avatarUrl ? (
                        <img
                          src={owner.avatarUrl}
                          alt={owner.username}
                          className="h-6 w-6 rounded-[2px] object-cover"
                        />
                      ) : (
                        <Shield className="h-4 w-4 text-[#89A7C7]" />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-[#ECEEF2]">
                            {owner.username}
                          </span>
                          {owner.callsign && (
                            <span className="font-mono-tech text-[10px] text-[#DCE67A]">
                              &ldquo;{owner.callsign}&rdquo;
                            </span>
                          )}
                        </div>
                        {owner.notes && (
                          <div className="font-mono-tech mt-0.5 text-[10px] text-[#B8C0CC]">
                            {owner.notes}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {owner.erkulUrl && (
                        <a
                          href={owner.erkulUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono-tech inline-flex items-center gap-1 rounded-[2px] bg-[#89A7C7]/15 px-2 py-0.5 text-[9px] font-semibold text-[#9EC2E6] transition hover:bg-[#89A7C7]/30 hover:text-white"
                        >
                          Erkul
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      )}
                      {owner.ownership === 'pledge' && (
                        <span
                          title="Pledge ship"
                          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#89A7C7]/15 px-2 py-0.5 font-mono-tech text-[9px] font-semibold text-[#89A7C7]"
                        >
                          <CircleDollarSign className="h-3 w-3" />
                          PLEDGE
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

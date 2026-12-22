import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CircleDollarSign,
  ExternalLink,
  FileText,
  ImageDown,
  LayoutGrid,
  Link2,
  Loader2,
  Pencil,
  Plus,
  Rocket,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ALL_SHIP_ROLE_TAGS, type ShipTemplate } from '../../planner/types/planner';
import { normalizeErkulUrl, sanitizeHangarEntry } from '../data/hangarStore';
import { getShipClassRank, type HangarShipEntry } from '../types/hangar';
import { copyOrDownloadFleetMassPng, copyOrDownloadPersonalCards } from '../utils/fleetCard';
import { FleetMassView, type FleetMassShipItem } from './FleetMassView';

interface MyHangarTabProps {
  pilotName: string;
  shipTemplates: ShipTemplate[];
  ships: HangarShipEntry[];
  saving: boolean;
  saveStatus: string | null;
  onSave: (nextShips: HangarShipEntry[]) => Promise<void>;
}

export function MyHangarTab({
  pilotName,
  shipTemplates,
  ships,
  saving,
  saveStatus,
  onSave,
}: MyHangarTabProps) {
  const [viewMode, setViewMode] = useState<'cards' | 'fleet-view'>('cards');
  const [renderingPng, setRenderingPng] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [quickQuery, setQuickQuery] = useState('');
  const [quickOpen, setQuickOpen] = useState(false);
  const [browseOpen, setBrowseOpen] = useState(false);
  const [browseSearch, setBrowseSearch] = useState('');
  const [browseRole, setBrowseRole] = useState<string>('ALL');
  const [confirmWipeOpen, setConfirmWipeOpen] = useState(false);
  const [editingField, setEditingField] = useState<{
    entryId: string;
    field: 'notes' | 'callsign' | 'erkulUrl';
  } | null>(null);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const quickRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!quickOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (quickRef.current && !quickRef.current.contains(e.target as Node)) {
        setQuickOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [quickOpen]);

  const tplById = useMemo(
    () => new Map(shipTemplates.map((t) => [t.id, t])),
    [shipTemplates],
  );

  const ownedCountByTemplateId = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of ships) {
      counts[s.shipTemplateId] = (counts[s.shipTemplateId] || 0) + 1;
    }
    return counts;
  }, [ships]);

  const pledgeCount = ships.filter((s) => s.ownership === 'pledge').length;
  const auecCount = ships.filter((s) => s.ownership === 'auec').length;

  // Quick-add search matches across the full catalog
  const quickMatches = useMemo(() => {
    const q = quickQuery.trim().toLowerCase();
    const list = shipTemplates.filter((tpl) => {
      if (!q) return true;
      return (
        `${tpl.manufacturer} ${tpl.name}`.toLowerCase().includes(q) ||
        tpl.roleTags.some((r) => r.toLowerCase().includes(q))
      );
    });
    return list
      .sort((a, b) => {
        const rankDiff = getShipClassRank(a.roleTags) - getShipClassRank(b.roleTags);
        if (rankDiff !== 0) return rankDiff;
        return a.name.localeCompare(b.name);
      })
      .slice(0, 12);
  }, [shipTemplates, quickQuery]);

  // Full visual browser catalog inside the Add Ships modal
  const browseCatalog = useMemo(() => {
    const q = browseSearch.trim().toLowerCase();
    return shipTemplates
      .filter((tpl) => {
        if (
          browseRole !== 'ALL' &&
          !tpl.roleTags.includes(browseRole as ShipTemplate['roleTags'][number])
        ) {
          return false;
        }
        if (!q) return true;
        return (
          `${tpl.manufacturer} ${tpl.name}`.toLowerCase().includes(q) ||
          tpl.roleTags.some((r) => r.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        const rankDiff = getShipClassRank(a.roleTags) - getShipClassRank(b.roleTags);
        if (rankDiff !== 0) return rankDiff;
        return a.name.localeCompare(b.name);
      });
  }, [shipTemplates, browseSearch, browseRole]);

  // Ships currently in the user's hangar, sorted Capital -> Smallest
  const myOwnedShips = useMemo(() => {
    return ships
      .map((entry) => ({ entry, template: tplById.get(entry.shipTemplateId) }))
      .filter((row): row is { entry: HangarShipEntry; template: ShipTemplate } =>
        Boolean(row.template),
      )
      .sort((a, b) => {
        const rankDiff =
          getShipClassRank(a.template.roleTags) - getShipClassRank(b.template.roleTags);
        if (rankDiff !== 0) return rankDiff;
        return a.template.name.localeCompare(b.template.name);
      });
  }, [ships, tplById]);

  const myMassItems = useMemo<FleetMassShipItem[]>(
    () =>
      myOwnedShips.map(({ entry, template }) => ({
        id: entry.id,
        template,
        ownership: entry.ownership,
        notes: entry.notes,
        callsign: entry.callsign,
        erkulUrl: entry.erkulUrl,
      })),
    [myOwnedShips],
  );

  const handleAddShip = (templateId: string) => {
    const nextEntry = sanitizeHangarEntry(templateId, 'auec');
    void onSave([nextEntry, ...ships]);
    setJustAddedId(templateId);
    window.setTimeout(() => setJustAddedId((cur) => (cur === templateId ? null : cur)), 1100);
  };

  const handleRemoveShip = (entryId: string) => {
    if (editingField?.entryId === entryId) setEditingField(null);
    const next = ships.filter((s) => s.id !== entryId);
    void onSave(next);
  };

  const handleUpdateShip = (entryId: string, patch: Partial<HangarShipEntry>) => {
    const next = ships.map((s) => (s.id === entryId ? { ...s, ...patch } : s));
    void onSave(next);
  };

  const handleClearAuec = () => {
    const next = ships.filter((s) => s.ownership === 'pledge');
    setConfirmWipeOpen(false);
    setEditingField(null);
    void onSave(next);
  };

  const handleCopyPng = async () => {
    if (myMassItems.length === 0 || renderingPng) return;
    setRenderingPng(true);
    try {
      const outcome =
        viewMode === 'fleet-view'
          ? await copyOrDownloadFleetMassPng(
              `${pilotName} // Personal Fleet Armada`,
              `${myMassItems.length} HULLS · ${pledgeCount} PLEDGE · ${auecCount} IN-GAME`,
              myMassItems,
              pilotName,
              '#9DA938',
            )
          : await copyOrDownloadPersonalCards(pilotName, myMassItems);
      const msg =
        outcome === 'copied'
          ? viewMode === 'fleet-view'
            ? 'Fleet View PNG copied'
            : 'Hangar Cards PNG copied'
          : outcome === 'downloaded'
            ? 'PNG downloaded'
            : 'Could not generate PNG';
      setCopyFeedback(msg);
      window.setTimeout(() => setCopyFeedback((cur) => (cur === msg ? null : cur)), 2800);
    } finally {
      setRenderingPng(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col space-y-4">
      {/* Top Bar: Add Ships Search + Browse Catalog + View Switcher */}
      <section className="ref-panel">
        <div className="ref-strip">
          <span>// MY HANGAR · PERSONAL FLEET</span>
          <div className="flex items-center gap-2">
            {saving && (
              <span className="font-mono-tech inline-flex items-center gap-1 text-[10px] text-[#DCE67A]">
                <Loader2 className="h-3 w-3 animate-spin" />
                SAVING...
              </span>
            )}
            {!saving && saveStatus && (
              <span className="font-mono-tech inline-flex items-center gap-1 text-[10px] text-[#DCE67A]">
                <Check className="h-3 w-3" />
                {saveStatus}
              </span>
            )}
            {copyFeedback && (
              <span className="font-mono-tech inline-flex items-center gap-1 rounded-[2px] border border-[#9DA938]/50 bg-[#9DA938]/15 px-2 py-0.5 text-[10px] text-[#DCE67A]">
                <Check className="h-3 w-3" />
                {copyFeedback}
              </span>
            )}
            <button
              type="button"
              onClick={handleCopyPng}
              disabled={myMassItems.length === 0 || renderingPng}
              className="ref-btn-olive font-mono-tech inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[10px] uppercase disabled:opacity-40"
            >
              <ImageDown className="h-3 w-3" />
              {renderingPng
                ? 'Rendering...'
                : viewMode === 'fleet-view'
                  ? 'Copy Fleet View (PNG)'
                  : 'Copy Hangar Cards (PNG)'}
            </button>
          </div>
        </div>
        <div className="ref-hatch-olive h-1 w-full opacity-85" />

        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#14161B] px-4 py-3">
          {/* Quick Search & Add Ship */}
          <div data-tour="hangar-add-bar" className="flex min-w-[260px] flex-1 flex-wrap items-center gap-2">
            <div className="relative min-w-[230px] flex-1 max-w-md" ref={quickRef}>
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#9DA938]" />
              <input
                type="text"
                value={quickQuery}
                onFocus={() => setQuickOpen(true)}
                onChange={(e) => {
                  setQuickQuery(e.target.value);
                  setQuickOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setQuickOpen(false);
                  if (e.key === 'Enter' && quickMatches.length > 0 && quickQuery.trim()) {
                    e.preventDefault();
                    handleAddShip(quickMatches[0].id);
                    setQuickQuery('');
                    setQuickOpen(false);
                  }
                }}
                placeholder="Search any ship to add (e.g. polaris, gladius, miner)..."
                className="ref-input w-full py-1.5 pr-8 pl-8 text-xs"
              />
              {quickQuery && (
                <button
                  type="button"
                  onClick={() => setQuickQuery('')}
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-[#6E7685] hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}

              {/* Instant Search Results Dropdown */}
              {quickOpen && (
                <div className="ref-panel absolute top-full left-0 z-50 mt-1.5 w-full overflow-hidden shadow-2xl">
                  <div className="ref-strip-dark">
                    <span>
                      {quickQuery.trim()
                        ? `MATCHING SHIPS (${quickMatches.length})`
                        : 'QUICK ADD FROM CATALOG'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setQuickOpen(false);
                        setBrowseOpen(true);
                      }}
                      className="text-[9px] text-[#DCE67A] hover:underline"
                    >
                      BROWSE ALL ({shipTemplates.length}) →
                    </button>
                  </div>
                  <div className="max-h-72 divide-y divide-[#222731] overflow-y-auto bg-[#14161B]">
                    {quickMatches.length === 0 ? (
                      <div className="font-mono-tech p-4 text-center text-[11px] text-[#6E7685]">
                        No ships match &ldquo;{quickQuery}&rdquo;.
                      </div>
                    ) : (
                      quickMatches.map((tpl) => {
                        const owned = ownedCountByTemplateId[tpl.id] || 0;
                        const addedNow = justAddedId === tpl.id;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => handleAddShip(tpl.id)}
                            className="flex w-full items-center justify-between gap-2.5 px-3 py-2 text-left transition hover:bg-[#1D2027]"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <img
                                src={tpl.wireframeUrl}
                                alt=""
                                className="h-7 w-10 shrink-0 object-contain opacity-90"
                              />
                              <div className="min-w-0">
                                <div className="truncate text-xs font-semibold text-[#ECEEF2]">
                                  {tpl.manufacturer} {tpl.name}
                                </div>
                                <div className="font-mono-tech truncate text-[9px] text-[#6E7685]">
                                  {tpl.roleTags.join(', ')}
                                </div>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {owned > 0 && (
                                <span className="font-mono-tech rounded-[2px] bg-[#9DA938]/20 px-1.5 py-px text-[9px] font-bold text-[#DCE67A]">
                                  IN HANGAR ×{owned}
                                </span>
                              )}
                              <span
                                className={`font-mono-tech inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                  addedNow
                                    ? 'border-[#9DA938] bg-[#9DA938] text-[#121316]'
                                    : 'border-[#3B4352] bg-[#1E222B] text-[#E6E8EC]'
                                }`}
                              >
                                {addedNow ? (
                                  <>
                                    <Check className="h-3 w-3" />
                                    Added
                                  </>
                                ) : (
                                  <>
                                    <Plus className="h-3 w-3" />
                                    Add
                                  </>
                                )}
                              </span>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setBrowseOpen(true)}
              className="ref-btn-olive font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] uppercase"
            >
              <Plus className="h-3.5 w-3.5" />
              Browse All Ships ({shipTemplates.length})
            </button>
          </div>

          {/* Right: Counts + Wipe-Day Clear + Cards/Fleet View Toggle */}
          <div data-tour="hangar-view-export" className="flex flex-wrap items-center gap-2.5">
            <div className="font-mono-tech flex items-center gap-2 rounded-[2px] border border-[#262C36] bg-[#111317] px-2.5 py-1.5 text-[11px]">
              <span className="font-bold text-[#ECEEF2]">
                {ships.length} Hull{ships.length === 1 ? '' : 's'}
              </span>
              <span className="text-[#525D70]">·</span>
              <span
                title="Pledge ships"
                className="inline-flex items-center gap-1 text-[#89A7C7]"
              >
                <CircleDollarSign className="h-3.5 w-3.5" />
                {pledgeCount}
              </span>
            </div>

            {auecCount > 0 && !confirmWipeOpen && (
              <button
                type="button"
                onClick={() => setConfirmWipeOpen(true)}
                title="Remove all non-pledge ships after a Star Citizen wipe"
                className="font-mono-tech inline-flex items-center gap-1 rounded-[2px] border border-[#963830]/60 bg-[#963830]/15 px-2.5 py-1.5 text-[10px] font-semibold text-[#F09A93] uppercase transition hover:border-[#963830] hover:bg-[#963830]/30"
              >
                <Trash2 className="h-3 w-3" />
                Clear Non-Pledge ({auecCount})
              </button>
            )}

            <div className="flex items-center rounded-[2px] border border-[#2C3340] bg-[#111317] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`font-mono-tech inline-flex items-center gap-1.5 rounded-[2px] px-2.5 py-1 text-[10px] font-semibold uppercase transition ${
                  viewMode === 'cards'
                    ? 'bg-[#9DA938] text-[#121316]'
                    : 'text-[#8B929E] hover:text-[#E6E8EC]'
                }`}
              >
                <LayoutGrid className="h-3 w-3" />
                Cards
              </button>
              <button
                type="button"
                onClick={() => setViewMode('fleet-view')}
                className={`font-mono-tech inline-flex items-center gap-1.5 rounded-[2px] px-2.5 py-1 text-[10px] font-semibold uppercase transition ${
                  viewMode === 'fleet-view'
                    ? 'bg-[#9DA938] text-[#121316]'
                    : 'text-[#8B929E] hover:text-[#E6E8EC]'
                }`}
              >
                <Sparkles className="h-3 w-3" />
                Fleet View
              </button>
            </div>
          </div>
        </div>

        {confirmWipeOpen && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#3B2528] bg-[#1A1113] px-4 py-2.5">
            <div className="flex items-center gap-2 text-xs text-[#FFD5D1]">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#F09A93]" />
              <span>
                Remove all <strong>{auecCount}</strong> non-pledge ship
                {auecCount === 1 ? '' : 's'} (keeps your {pledgeCount} Pledge ship
                {pledgeCount === 1 ? '' : 's'})?
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmWipeOpen(false)}
                className="ref-btn-steel font-mono-tech px-2.5 py-1 text-[10px] uppercase"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearAuec}
                className="ref-btn-crimson font-mono-tech px-3 py-1 text-[10px] uppercase"
              >
                Confirm Wipe Clear
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Main Content: ONLY the user's own hangar ships */}
      {myOwnedShips.length === 0 ? (
        <div className="ref-panel flex flex-col items-center justify-center px-6 py-16 text-center">
          <Rocket className="mb-3 h-9 w-9 text-[#9DA938]" />
          <h2 className="font-display text-lg font-semibold tracking-wider text-[#ECEEF2] uppercase">
            Your Hangar Is Empty
          </h2>
          <p className="mt-1 max-w-md text-xs text-[#8B929E]">
            Use the search bar above or browse the ship catalog to add the ships and vehicles you
            own. They&apos;ll automatically appear in your Org Fleet and Ops Planner.
          </p>
          <button
            type="button"
            onClick={() => setBrowseOpen(true)}
            className="ref-btn-olive font-mono-tech mt-5 inline-flex items-center gap-1.5 px-4 py-2 text-xs uppercase"
          >
            <Plus className="h-3.5 w-3.5" />
            Browse &amp; Add Ships
          </button>
        </div>
      ) : viewMode === 'fleet-view' ? (
        <FleetMassView
          title="My Hangar · Armada View"
          items={myMassItems}
          emptyMessage="Your hangar is empty."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {myOwnedShips.map(({ entry, template }) => {
            const isPledge = entry.ownership === 'pledge';
            const isEditingNotes =
              editingField?.entryId === entry.id && editingField.field === 'notes';
            const isEditingCallsign =
              editingField?.entryId === entry.id && editingField.field === 'callsign';
            const isEditingErkul =
              editingField?.entryId === entry.id && editingField.field === 'erkulUrl';

            return (
              <div
                key={entry.id}
                className="ref-panel flex flex-col overflow-hidden border-[#3B4352]/80 transition hover:border-[#89A7C7]/60"
              >
                {/* Wireframe Stage with compact $ Pledge toggle + Remove X */}
                <div
                  className="relative flex h-36 items-center justify-center border-b border-[#222731] bg-[#101216] px-2"
                  style={{
                    backgroundImage:
                      'linear-gradient(to right, rgba(139,146,158,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(139,146,158,0.06) 1px, transparent 1px)',
                    backgroundSize: '16px 16px',
                  }}
                >
                  <img
                    src={template.wireframeUrl}
                    alt={template.name}
                    className="max-h-32 w-auto max-w-[94%] object-contain opacity-90"
                  />

                  {/* Top-left: Compact Pledge ($) toggle */}
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateShip(entry.id, {
                        ownership: isPledge ? 'auec' : 'pledge',
                      })
                    }
                    title={
                      isPledge
                        ? 'Pledge ship (wipe-safe) — click to unmark'
                        : 'Click to mark as Pledge ship'
                    }
                    aria-pressed={isPledge}
                    className={`absolute top-2 left-2 rounded-full p-1 transition ${
                      isPledge
                        ? 'bg-[#89A7C7]/25 text-[#9EC2E6] ring-1 ring-[#89A7C7]/70'
                        : 'bg-[#17191E]/80 text-[#5A6577] hover:text-[#B8C0CC]'
                    }`}
                  >
                    <CircleDollarSign className="h-4 w-4" />
                  </button>

                  {/* Top-right: Remove from hangar */}
                  <button
                    type="button"
                    onClick={() => handleRemoveShip(entry.id)}
                    title="Remove ship from My Hangar"
                    className="absolute top-2 right-2 rounded-[2px] bg-[#17191E]/80 p-1 text-[#6E7685] transition hover:bg-[#963830]/30 hover:text-[#F09A93]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Card Details */}
                <div className="flex flex-1 flex-col justify-between p-3">
                  <div>
                    <div className="font-mono-tech truncate text-[9px] text-[#8B929E] uppercase">
                      {template.manufacturer}
                    </div>
                    <div className="font-display truncate text-sm font-bold tracking-wider text-[#ECEEF2] uppercase">
                      {template.name}
                    </div>
                    <div className="font-mono-tech mt-0.5 truncate text-[9px] text-[#6E7685]">
                      {template.roleTags.join(', ')}
                    </div>
                  </div>

                  {/* Optional Build Notes (above Callsign) + Callsign */}
                  <div className="mt-2.5 space-y-1.5 border-t border-[#242934] pt-2">
                    {isEditingNotes ? (
                      <input
                        type="text"
                        autoFocus
                        maxLength={140}
                        defaultValue={entry.notes ?? ''}
                        placeholder="Notes (e.g. Full Mil-A, Helix II)..."
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            (e.target as HTMLInputElement).blur();
                            setEditingField(null);
                          } else if (e.key === 'Escape') {
                            setEditingField(null);
                          }
                        }}
                        onBlur={(e) => {
                          const val = e.target.value.trim();
                          if (val !== (entry.notes ?? '')) {
                            handleUpdateShip(entry.id, { notes: val || undefined });
                          }
                          setEditingField(null);
                        }}
                        className="ref-input w-full px-2 py-1 text-[11px]"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEditingField({ entryId: entry.id, field: 'notes' })}
                        className="group flex w-full items-start justify-between gap-1.5 text-left"
                      >
                        <span
                          className={`font-mono-tech line-clamp-2 text-[10px] leading-snug ${
                            entry.notes
                              ? 'text-[#D3D8E0]'
                              : 'text-[#5A6577] group-hover:text-[#9BA3B0]'
                          }`}
                        >
                          {entry.notes || 'Add build notes...'}
                        </span>
                        <FileText className="mt-0.5 h-3 w-3 shrink-0 text-[#5A6577] transition group-hover:text-[#E6E8EC]" />
                      </button>
                    )}

                    {isEditingCallsign ? (
                      <input
                        type="text"
                        autoFocus
                        maxLength={48}
                        defaultValue={entry.callsign ?? ''}
                        placeholder="Ship callsign..."
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            (e.target as HTMLInputElement).blur();
                            setEditingField(null);
                          } else if (e.key === 'Escape') {
                            setEditingField(null);
                          }
                        }}
                        onBlur={(e) => {
                          const val = e.target.value.trim();
                          if (val !== (entry.callsign ?? '')) {
                            handleUpdateShip(entry.id, { callsign: val || undefined });
                          }
                          setEditingField(null);
                        }}
                        className="ref-input w-full px-2 py-1 text-[11px]"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEditingField({ entryId: entry.id, field: 'callsign' })}
                        className="group flex w-full items-center justify-between gap-1.5 text-left"
                      >
                        <span
                          className={`font-mono-tech truncate text-[10px] ${
                            entry.callsign
                              ? 'text-[#DCE67A]'
                              : 'text-[#5A6577] group-hover:text-[#9BA3B0]'
                          }`}
                        >
                          {entry.callsign ? `"${entry.callsign}"` : 'Add callsign...'}
                        </span>
                        <Pencil className="h-3 w-3 shrink-0 text-[#5A6577] transition group-hover:text-[#E6E8EC]" />
                      </button>
                    )}

                    {isEditingErkul ? (
                      <input
                        type="url"
                        autoFocus
                        maxLength={300}
                        defaultValue={entry.erkulUrl ?? ''}
                        placeholder="https://www.erkul.games/loadout/..."
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            (e.target as HTMLInputElement).blur();
                            setEditingField(null);
                          } else if (e.key === 'Escape') {
                            setEditingField(null);
                          }
                        }}
                        onBlur={(e) => {
                          const normalized = normalizeErkulUrl(e.target.value);
                          if (normalized !== entry.erkulUrl) {
                            handleUpdateShip(entry.id, { erkulUrl: normalized });
                          }
                          setEditingField(null);
                        }}
                        className="ref-input w-full px-2 py-1 text-[11px]"
                      />
                    ) : entry.erkulUrl ? (
                      <div className="flex items-center justify-between gap-1.5">
                        <a
                          href={entry.erkulUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono-tech inline-flex items-center gap-1 text-[10px] font-semibold text-[#89A7C7] transition hover:text-[#CFE2F7] hover:underline"
                        >
                          <Link2 className="h-3 w-3 shrink-0" />
                          <span>Erkul</span>
                          <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                        </a>
                        <button
                          type="button"
                          onClick={() => setEditingField({ entryId: entry.id, field: 'erkulUrl' })}
                          title="Edit Erkul URL"
                          className="text-[#5A6577] transition hover:text-[#E6E8EC]"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEditingField({ entryId: entry.id, field: 'erkulUrl' })}
                        className="group flex w-full items-center justify-between gap-1.5 text-left"
                      >
                        <span className="font-mono-tech truncate text-[10px] text-[#5A6577] group-hover:text-[#9BA3B0]">
                          Add Erkul link...
                        </span>
                        <Link2 className="h-3 w-3 shrink-0 text-[#5A6577] transition group-hover:text-[#E6E8EC]" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Visual Browse & Add Ships Modal */}
      {browseOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setBrowseOpen(false)}
        >
          <div
            className="ref-panel flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ref-strip shrink-0">
              <span>// ADD SHIPS TO MY HANGAR ({shipTemplates.length} HULLS)</span>
              <button
                type="button"
                onClick={() => setBrowseOpen(false)}
                className="text-[#B8C0CC] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="shrink-0 space-y-2.5 border-b border-[#262C36] bg-[#14161B] p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[220px] flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6E7685]" />
                  <input
                    type="text"
                    autoFocus
                    value={browseSearch}
                    onChange={(e) => setBrowseSearch(e.target.value)}
                    placeholder="Search hull name, manufacturer, or role..."
                    className="ref-input w-full py-1.5 pr-3 pl-8 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setBrowseOpen(false)}
                  className="ref-btn-olive font-mono-tech px-4 py-1.5 text-[11px] uppercase"
                >
                  Done ({ships.length} in Hangar)
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(['ALL', ...ALL_SHIP_ROLE_TAGS] as const).map((role) => {
                  const active = browseRole === role;
                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() => setBrowseRole(role)}
                      className={`font-mono-tech rounded-[2px] border px-2 py-0.5 text-[10px] uppercase transition ${
                        active
                          ? 'border-[#9DA938] bg-[#9DA938]/20 text-[#DCE67A]'
                          : 'border-[#2C3340] bg-[#111317] text-[#8B929E] hover:border-[#4A5568] hover:text-[#E6E8EC]'
                      }`}
                    >
                      {role}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5">
              {browseCatalog.length === 0 ? (
                <div className="font-mono-tech py-12 text-center text-xs text-[#8B929E]">
                  No ships match &ldquo;{browseSearch}&rdquo;.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                  {browseCatalog.map((tpl) => {
                    const owned = ownedCountByTemplateId[tpl.id] || 0;
                    const addedNow = justAddedId === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleAddShip(tpl.id)}
                        className={`group flex flex-col overflow-hidden rounded-[2px] border text-left transition ${
                          owned > 0
                            ? 'border-[#9DA938]/70 bg-[#181D1B] hover:border-[#9DA938]'
                            : 'border-[#262C36] bg-[#14161B] hover:border-[#89A7C7]/70 hover:bg-[#1A1D24]'
                        }`}
                      >
                        <div
                          className="relative flex h-28 items-center justify-center border-b border-[#222731] bg-[#101216] px-2"
                          style={{
                            backgroundImage:
                              'linear-gradient(to right, rgba(139,146,158,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(139,146,158,0.05) 1px, transparent 1px)',
                            backgroundSize: '14px 14px',
                          }}
                        >
                          <img
                            src={tpl.wireframeUrl}
                            alt={tpl.name}
                            className="max-h-24 w-auto max-w-[94%] object-contain opacity-90 transition group-hover:scale-105 group-hover:opacity-100"
                          />
                          {owned > 0 && (
                            <span className="font-mono-tech absolute top-1.5 right-1.5 rounded-[2px] bg-[#9DA938] px-1.5 py-px text-[9px] font-bold text-[#121316]">
                              ×{owned}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-1 flex-col justify-between p-2">
                          <div>
                            <div className="font-mono-tech truncate text-[9px] text-[#8B929E] uppercase">
                              {tpl.manufacturer}
                            </div>
                            <div className="font-display truncate text-xs font-bold tracking-wider text-[#ECEEF2] uppercase">
                              {tpl.name}
                            </div>
                          </div>
                          <div
                            className={`font-mono-tech mt-2 flex items-center justify-center gap-1 rounded-[2px] py-0.5 text-[9px] font-semibold uppercase ${
                              addedNow
                                ? 'bg-[#9DA938] text-[#121316]'
                                : 'bg-[#222731] text-[#B8C0CC] group-hover:bg-[#9DA938] group-hover:text-[#121316]'
                            }`}
                          >
                            {addedNow ? (
                              <>
                                <Check className="h-3 w-3" />
                                Added
                              </>
                            ) : (
                              <>
                                <Plus className="h-3 w-3" />
                                {owned > 0 ? 'Add Another' : 'Add'}
                              </>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

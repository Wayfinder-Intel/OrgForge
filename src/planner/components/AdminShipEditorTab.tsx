import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Crosshair,
  Download,
  Eye,
  Plus,
  Search,
  Shield,
  Star,
  Trash2,
  Upload,
  UserMinus,
  UserPlus,
  Wrench,
  X,
} from 'lucide-react';
import {
  ALL_SHIP_ROLE_TAGS,
  type PlannerUser,
  type ShipPin,
  type ShipRoleTag,
  type ShipTemplate,
} from '../types/planner';
import { uid } from '../data/plannerStore';
import { ShipBlueprintCard } from './ShipBlueprintCard';

interface AdminShipEditorTabProps {
  shipTemplates: ShipTemplate[];
  currentUser: PlannerUser;
  allUsers: PlannerUser[];
  architectUserIds: string[];
  onGrantArchitect: (user: PlannerUser) => void;
  onRevokeArchitect: (user: PlannerUser) => void;
  onSaveShip: (template: ShipTemplate) => void;
  onDeleteShip: (templateId: string) => void;
  onImportShips: (templates: ShipTemplate[]) => void;
}

export function AdminShipEditorTab({
  shipTemplates,
  currentUser,
  allUsers,
  architectUserIds,
  onGrantArchitect,
  onRevokeArchitect,
  onSaveShip,
  onDeleteShip,
  onImportShips,
}: AdminShipEditorTabProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'verified'>('all');
  const [architectModalOpen, setArchitectModalOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string>(shipTemplates[0]?.id ?? '');
  const [draft, setDraft] = useState<ShipTemplate | null>(shipTemplates[0] ?? null);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(
    shipTemplates[0]?.pins[0]?.id ?? null,
  );
  const [viewMode, setViewMode] = useState<'edit' | 'preview'>('edit');
  const [draggingPinId, setDraggingPinId] = useState<string | null>(null);
  const [saveToast, setSaveToast] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showSaveToast = useCallback((msg: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setSaveToast(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setSaveToast(null);
      toastTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (draft === null && shipTemplates.length > 0) {
      const first = shipTemplates[0];
      setSelectedId(first.id);
      setDraft(structuredClone(first));
      setSelectedPinId(first.pins[0]?.id ?? null);
    }
  }, [draft, shipTemplates]);

  const pendingShips = shipTemplates.filter((s) => !s.verified);
  const pendingCount = pendingShips.length;
  const verifiedCount = shipTemplates.length - pendingCount;

  const formatCatalogLabel = (s: ShipTemplate) => {
    const mfr = s.manufacturer?.trim();
    if (!mfr || mfr.toLowerCase() === 'unknown') return s.name;
    if (s.name.toLowerCase().startsWith(mfr.toLowerCase())) return s.name;
    return `${mfr} ${s.name}`;
  };

  const filteredShips = shipTemplates
    .filter((s) => {
      if (statusFilter === 'pending' && s.verified) return false;
      if (statusFilter === 'verified' && !s.verified) return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        formatCatalogLabel(s).toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.manufacturer.toLowerCase().includes(q) ||
        s.roleTags.some((t) => t.toLowerCase().includes(q))
      );
    })
    .sort((a, b) =>
      formatCatalogLabel(a).localeCompare(formatCatalogLabel(b), undefined, {
        sensitivity: 'base',
      }),
    );

  const selectShip = (ship: ShipTemplate) => {
    setSelectedId(ship.id);
    setDraft(structuredClone(ship));
    setSelectedPinId(ship.pins[0]?.id ?? null);
    setViewMode('edit');
  };

  const handleAddPositionButton = () => {
    if (!draft) return;
    const count = draft.pins.length;
    const offsetY = Math.min(84, 24 + ((count * 9) % 58));
    const offsetX = count % 2 === 0 ? 44 : 56;
    const newPin: ShipPin = {
      id: uid('pin'),
      label: `Station ${count + 1}`,
      x: offsetX,
      y: offsetY,
      isPilot: count === 0,
    };
    setDraft({ ...draft, pins: [...draft.pins, newPin] });
    setSelectedPinId(newPin.id);
    setViewMode('edit');
  };

  const getNormalizedCoords = (clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    const x = Math.max(4, Math.min(96, ((clientX - rect.left) / rect.width) * 100));
    const y = Math.max(4, Math.min(96, ((clientY - rect.top) / rect.height) * 100));
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draft || !draggingPinId) return;
    const coords = getNormalizedCoords(e.clientX, e.clientY);
    if (!coords) return;

    setDraft({
      ...draft,
      pins: draft.pins.map((p) =>
        p.id === draggingPinId ? { ...p, x: coords.x, y: coords.y } : p,
      ),
    });
  };

  const updatePin = (pinId: string, patch: Partial<ShipPin>) => {
    if (!draft) return;
    setDraft({
      ...draft,
      pins: draft.pins.map((p) => (p.id === pinId ? { ...p, ...patch } : p)),
    });
  };

  const setPilotPin = (pinId: string) => {
    if (!draft) return;
    setDraft({
      ...draft,
      pins: draft.pins.map((p) => ({ ...p, isPilot: p.id === pinId })),
    });
  };

  const removePin = (pinId: string) => {
    if (!draft || draft.pins.length <= 1) return;
    const remaining = draft.pins.filter((p) => p.id !== pinId);
    if (!remaining.some((p) => p.isPilot) && remaining[0]) {
      remaining[0] = { ...remaining[0], isPilot: true };
    }
    setDraft({ ...draft, pins: remaining });
    if (selectedPinId === pinId) {
      setSelectedPinId(remaining[0]?.id ?? null);
    }
  };

  const toggleRoleTag = (tag: ShipRoleTag) => {
    if (!draft) return;
    const has = draft.roleTags.includes(tag);
    const next = has ? draft.roleTags.filter((t) => t !== tag) : [...draft.roleTags, tag];
    if (next.length === 0) return;
    setDraft({ ...draft, roleTags: next });
  };

  const handleSave = (overrideVerified?: boolean, advanceToNextPending = false) => {
    if (!draft || !draft.name.trim()) return;
    const pins = draft.pins.length > 0 ? [...draft.pins] : [];
    if (!pins.some((p) => p.isPilot) && pins[0]) {
      pins[0] = { ...pins[0], isPilot: true };
    }
    const nextVerified = overrideVerified ?? draft.verified;
    const saved: ShipTemplate = {
      ...draft,
      name: draft.name.trim(),
      pins,
      verified: nextVerified,
    };
    onSaveShip(saved);

    if (advanceToNextPending) {
      const nextPending = shipTemplates.find((s) => !s.verified && s.id !== saved.id);
      if (nextPending) {
        selectShip(nextPending);
        showSaveToast(`Published "${saved.name}" → Loaded next pending`);
        return;
      }
    }

    setDraft(saved);
    showSaveToast(
      overrideVerified === true
        ? `Verified & Published "${saved.name}"`
        : overrideVerified === false
          ? `Moved "${saved.name}" back to Pending`
          : `Saved "${saved.name}" (${pins.length} pins)`,
    );
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(shipTemplates, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'orgforge-ship-catalog.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const isValidImportedTemplate = (item: unknown): item is ShipTemplate => {
    if (!item || typeof item !== 'object') return false;
    const t = item as Record<string, unknown>;
    if (typeof t.id !== 'string' || !t.id.trim()) return false;
    if (typeof t.name !== 'string' || !t.name.trim()) return false;
    if (!Array.isArray(t.pins)) return false;
    return t.pins.every((pin) => {
      if (!pin || typeof pin !== 'object') return false;
      const p = pin as Record<string, unknown>;
      return (
        typeof p.id === 'string' &&
        typeof p.label === 'string' &&
        typeof p.x === 'number' &&
        Number.isFinite(p.x) &&
        typeof p.y === 'number' &&
        Number.isFinite(p.y)
      );
    });
  };

  const handleImportJson = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed: unknown = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed) || parsed.length === 0) {
          showSaveToast('Invalid JSON catalog file (expected non-empty array)');
          return;
        }
        const validTemplates = parsed.filter(isValidImportedTemplate);
        if (validTemplates.length === 0) {
          showSaveToast('No valid ship templates found in JSON file');
          return;
        }
        onImportShips(validTemplates);
        const skipped = parsed.length - validTemplates.length;
        showSaveToast(
          skipped > 0
            ? `Imported ${validTemplates.length} templates (${skipped} invalid skipped)`
            : `Imported ${validTemplates.length} ship templates`,
        );
      } catch {
        showSaveToast('Invalid JSON catalog file');
      }
    };
    reader.readAsText(file);
  };

  const hasMorePending = draft ? pendingShips.some((s) => s.id !== draft.id) : false;

  return (
    <div className="grid h-[calc(100vh-66px)] w-full grid-cols-1 gap-3 px-4 py-3 lg:grid-cols-[300px_1fr]">
      {/* LEFT RAIL: Curated Ship Catalog */}
      <aside className="ref-panel flex min-h-0 flex-col overflow-hidden">
        <div className="ref-strip">
          <span>// CURATED SHIP CATALOG</span>
          <span>{shipTemplates.length} HULLS</span>
        </div>

        <div className="border-b border-[#262C36] p-3">
          <div className="mb-2 flex items-center gap-1.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6E7685]" />
              <input
                type="text"
                placeholder="Filter ships or roles..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="ref-input w-full py-1.5 pr-2 pl-8 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={handleExportJson}
              title="Export verified pin catalog JSON"
              className="ref-btn-steel px-2 py-1.5"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              title="Import pin catalog JSON"
              className="ref-btn-steel px-2 py-1.5"
            >
              <Upload className="h-3.5 w-3.5" />
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImportJson(f);
                e.target.value = '';
              }}
            />
          </div>

          {/* Verification Queue Filter Pills */}
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { id: 'all', label: `All (${shipTemplates.length})` },
                { id: 'pending', label: `Pending (${pendingCount})` },
                { id: 'verified', label: `Live (${verifiedCount})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`font-mono-tech rounded-[2px] border py-1 text-[9px] font-semibold uppercase transition ${
                  statusFilter === f.id
                    ? f.id === 'pending'
                      ? 'border-[#C86428] bg-[#C86428]/25 text-[#FFD4B8]'
                      : 'border-[#9DA938] bg-[#9DA938]/20 text-[#DCE67A]'
                    : 'border-[#262C36] bg-[#131519] text-[#8B929E] hover:text-[#E6E8EC]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2.5">
          {filteredShips.length === 0 ? (
            <div className="font-mono-tech p-4 text-center text-[10px] text-[#6E7685]">
              No ships match this filter.
            </div>
          ) : (
            filteredShips.map((ship) => {
              const active = ship.id === selectedId;
              return (
                <button
                  key={ship.id}
                  type="button"
                  onClick={() => selectShip(ship)}
                  className={`flex w-full items-center gap-2.5 rounded-[2px] border p-2 text-left transition ${
                    active
                      ? 'border-[#9DA938] bg-[#21252D]'
                      : 'border-[#262C36] bg-[#131519] hover:border-[#C86428]/60'
                  }`}
                >
                  <div className="blueprint-grid flex h-11 w-11 shrink-0 items-center justify-center rounded-[2px] border border-[#3B4352]/70 p-1">
                    <img
                      src={ship.wireframeUrl}
                      alt={ship.name}
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-xs font-semibold text-[#E6E8EC]">
                        {formatCatalogLabel(ship)}
                      </span>
                      <span
                        className={`font-mono-tech shrink-0 rounded-[2px] px-1 py-0.5 text-[8px] font-bold uppercase ${
                          ship.verified
                            ? 'bg-[#22C55E]/20 text-[#4ADE80]'
                            : 'bg-[#C86428]/25 text-[#F2A679]'
                        }`}
                      >
                        {ship.verified ? 'LIVE' : 'PENDING'}
                      </span>
                    </div>
                    <div className="font-mono-tech mt-0.5 flex items-center gap-1.5 text-[9px] text-[#6E7685]">
                      <span>
                        {ship.pins.length} pin{ship.pins.length === 1 ? '' : 's'}
                      </span>
                      <span>·</span>
                      <span className="truncate">{ship.roleTags.join(', ')}</span>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* RIGHT WORKSPACE: Full-Height Pin Editor + Large Preview */}
      {draft ? (
        <section className="ref-panel flex min-h-0 flex-col overflow-hidden">
          <div className="ref-strip shrink-0">
            <div className="flex items-center gap-2">
              <Wrench className="h-3.5 w-3.5 text-[#9DA938]" />
              <span>// ADMIN SHIP &amp; PIN CURATION</span>
              {draft.sourceFile && (
                <span className="hidden rounded-[2px] bg-[#1D2027] px-1.5 py-0.5 text-[9px] text-[#8B929E] sm:inline">
                  ASSET: {draft.sourceFile}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {saveToast && (
                <span className="rounded-[2px] bg-[#9DA938] px-2 py-0.5 text-[9px] font-bold text-[#121316]">
                  {saveToast}
                </span>
              )}
              {currentUser.isAdmin && (
                <button
                  type="button"
                  onClick={() => setArchitectModalOpen(true)}
                  title="Promote or remove Fleet Architects who can edit & verify ship blueprints"
                  className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#9DA938]/55 bg-[#1D2027] px-2.5 py-0.5 text-[10px] font-semibold text-[#DCE67A] uppercase transition hover:border-[#9DA938] hover:bg-[#9DA938]/20"
                >
                  <Shield className="h-3 w-3" />
                  <span>Architects ({architectUserIds.length})</span>
                </button>
              )}
              <div className="flex overflow-hidden rounded-[2px] border border-[#525D70]">
                <button
                  type="button"
                  onClick={() => setViewMode('edit')}
                  className={`flex items-center gap-1 px-2.5 py-0.5 text-[10px] transition ${
                    viewMode === 'edit'
                      ? 'bg-[#C86428] font-bold text-[#121316]'
                      : 'bg-[#1D2027] text-[#B8C0CC] hover:text-white'
                  }`}
                >
                  <Crosshair className="h-3 w-3" />
                  EDIT PINS
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('preview')}
                  className={`flex items-center gap-1 px-2.5 py-0.5 text-[10px] transition ${
                    viewMode === 'preview'
                      ? 'bg-[#9DA938] font-bold text-[#121316]'
                      : 'bg-[#1D2027] text-[#B8C0CC] hover:text-white'
                  }`}
                >
                  <Eye className="h-3 w-3" />
                  PREVIEW CALLOUTS
                </button>
              </div>
            </div>
          </div>

          {/* Ship Metadata Row */}
          <div className="grid shrink-0 grid-cols-1 gap-3 border-b border-[#262C36] bg-[#14161B] px-4 py-3 md:grid-cols-[1fr_170px_auto]">
            <div>
              <label className="font-mono-tech mb-1 block text-[10px] text-[#8B929E] uppercase">
                Ship Name
              </label>
              <input
                type="text"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder="e.g. RSI Polaris"
                className="ref-input w-full px-2.5 py-1.5 text-sm font-medium"
              />
            </div>

            <div>
              <label className="font-mono-tech mb-1 block text-[10px] text-[#8B929E] uppercase">
                Manufacturer
              </label>
              <input
                type="text"
                value={draft.manufacturer}
                onChange={(e) => setDraft({ ...draft, manufacturer: e.target.value })}
                placeholder="RSI, Aegis, Drake..."
                className="ref-input w-full px-2.5 py-1.5 text-sm"
              />
            </div>

            <div className="flex flex-wrap items-end gap-2">
              <button
                type="button"
                onClick={() => handleSave()}
                className="ref-btn-steel font-mono-tech flex items-center gap-1.5 px-3 py-2 text-[10px] uppercase"
              >
                <Check className="h-3.5 w-3.5" />
                Save
              </button>

              {draft.verified ? (
                <button
                  type="button"
                  onClick={() => handleSave(false)}
                  title="Hide from players and move back to Pending Verification"
                  className="ref-btn-steel font-mono-tech flex items-center gap-1.5 border-[#C86428]/50 px-3 py-2 text-[10px] text-[#F2A679] uppercase"
                >
                  <Clock className="h-3.5 w-3.5" />
                  Unpublish
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleSave(true, false)}
                    title="Verify pins and publish this ship for all players"
                    className="ref-btn-olive font-mono-tech flex items-center gap-1.5 px-3.5 py-2 text-[10px] uppercase"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Verify &amp; Publish
                  </button>
                  {hasMorePending && (
                    <button
                      type="button"
                      onClick={() => handleSave(true, true)}
                      title="Verify & Publish, then jump straight to the next pending ship"
                      className="ref-btn-orange font-mono-tech flex items-center gap-1 px-3 py-2 text-[10px] uppercase"
                    >
                      <span>Publish &amp; Next</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </>
              )}

              {shipTemplates.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteShip(draft.id);
                    const next = shipTemplates.find((s) => s.id !== draft.id) ?? null;
                    if (next) selectShip(next);
                  }}
                  title="Remove ship from catalog"
                  className="ref-btn-crimson p-2"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 md:col-span-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono-tech mr-1 text-[10px] text-[#8B929E] uppercase">
                  ROLES:
                </span>
                {ALL_SHIP_ROLE_TAGS.map((tag) => {
                  const active = draft.roleTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleRoleTag(tag)}
                      className={`font-mono-tech rounded-[2px] border px-2 py-0.5 text-[10px] uppercase transition ${
                        active
                          ? 'border-[#9DA938] bg-[#9DA938]/20 font-semibold text-[#DCE67A]'
                          : 'border-[#2C3340] bg-[#131519] text-[#8B929E] hover:border-[#C86428]/60 hover:text-[#E6E8EC]'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>

              {!draft.verified && (
                <span className="font-mono-tech inline-flex items-center gap-1 rounded-[2px] border border-[#C86428]/60 bg-[#C86428]/15 px-2 py-0.5 text-[10px] text-[#FFD4B8] uppercase">
                  <Clock className="h-3 w-3 text-[#F2A679]" />
                  Pending Verification — Hidden from players until published
                </span>
              )}
            </div>
          </div>

          {/* Large Editor Stage OR Full-Size Blueprint Preview */}
          {viewMode === 'preview' ? (
            <div className="tableau-grid flex min-h-0 flex-1 flex-col items-center justify-center overflow-auto p-6">
              <div className="font-mono-tech mb-4 text-[11px] text-[#8B929E]">
                LIVE BLUEPRINT PREVIEW — Labels automatically fan out to avoid the wireframe
              </div>
              <div className="scale-105">
                <ShipBlueprintCard template={draft} mode="detailed" reserveCalloutSpace />
              </div>
            </div>
          ) : (
            <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 p-4 xl:grid-cols-[1fr_420px]">
              {/* Large Wireframe Drag Stage */}
              <div className="flex min-h-0 flex-col items-center justify-center">
                <div className="mb-2 flex w-full items-center justify-between">
                  <span className="font-mono-tech text-[10px] text-[#8B929E]">
                    DRAG NUMBERED PINS ONTO STATIONS · LABELS AUTO-AVOID WIREFRAME
                  </span>
                </div>

                <div
                  ref={stageRef}
                  onPointerMove={handleStagePointerMove}
                  onPointerUp={() => setDraggingPinId(null)}
                  onPointerLeave={() => setDraggingPinId(null)}
                  className="blueprint-grid relative aspect-[4/3] w-full max-w-[640px] overflow-hidden rounded-[2px] border border-[#3B4352] select-none"
                >
                  <span className="pointer-events-none absolute top-2 left-2 h-3 w-3 border-t border-l border-[#9DA938]/75" />
                  <span className="pointer-events-none absolute top-2 right-2 h-3 w-3 border-t border-r border-[#9DA938]/75" />
                  <span className="pointer-events-none absolute bottom-2 left-2 h-3 w-3 border-b border-l border-[#9DA938]/75" />
                  <span className="pointer-events-none absolute right-2 bottom-2 h-3 w-3 border-r border-b border-[#9DA938]/75" />

                  <img
                    src={draft.wireframeUrl}
                    alt={draft.name}
                    draggable={false}
                    className="pointer-events-none h-full w-full object-contain drop-shadow-[0_0_10px_rgba(127,216,232,0.3)]"
                  />

                  {draft.pins.map((pin, idx) => {
                    const isSelected = pin.id === selectedPinId;
                    return (
                      <button
                        key={pin.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedPinId(pin.id);
                        }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setSelectedPinId(pin.id);
                          setDraggingPinId(pin.id);
                        }}
                        style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
                        title={`${pin.label} — drag to move`}
                        className={`font-mono-tech absolute flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 cursor-grab items-center justify-center rounded-full border text-[11px] font-bold transition active:cursor-grabbing ${
                          pin.isPilot
                            ? 'border-[#DCE67A] bg-[#9DA938] text-[#121316]'
                            : isSelected
                              ? 'border-white bg-[#C86428] text-[#121316] ring-2 ring-[#C86428]/55'
                              : 'border-[#F2A679] bg-[#17191E]/95 text-[#F2A679] hover:bg-[#C86428] hover:text-[#121316]'
                        }`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Pin List & Free-Text Label Editor */}
              <div className="flex min-h-0 flex-col">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-mono-tech text-[10px] font-semibold tracking-[0.1em] text-[#8B929E] uppercase">
                    STATION PINS ({draft.pins.length})
                  </span>
                  <span className="font-mono-tech text-[10px] text-[#9DA938]">
                    ★ = PRIMARY PILOT PIN
                  </span>
                </div>

                <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                  {draft.pins.map((pin, idx) => {
                    const isSelected = pin.id === selectedPinId;
                    return (
                      <div
                        key={pin.id}
                        onClick={() => setSelectedPinId(pin.id)}
                        className={`flex items-center gap-2 rounded-[2px] border p-2.5 transition ${
                          isSelected
                            ? 'border-[#C86428] bg-[#1E1D1B]'
                            : 'border-[#2A303B] bg-[#131519] hover:border-[#3B4352]'
                        }`}
                      >
                        <span
                          className={`font-mono-tech flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                            pin.isPilot
                              ? 'bg-[#9DA938] text-[#121316]'
                              : 'bg-[#2B323E] text-[#E6E8EC]'
                          }`}
                        >
                          {idx + 1}
                        </span>

                        <input
                          type="text"
                          value={pin.label}
                          onChange={(e) => updatePin(pin.id, { label: e.target.value })}
                          placeholder="Station label (e.g. Port S4 Turret)"
                          className="ref-input min-w-0 flex-1 px-2 py-1 text-xs font-medium"
                        />

                        <span className="font-mono-tech shrink-0 text-[10px] text-[#6E7685]">
                          {pin.x.toFixed(0)}%, {pin.y.toFixed(0)}%
                        </span>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPilotPin(pin.id);
                          }}
                          title="Set as Primary Pilot pin"
                          className={`rounded-[2px] border px-2 py-1 text-[10px] transition ${
                            pin.isPilot
                              ? 'border-[#9DA938] bg-[#9DA938]/20 text-[#DCE67A]'
                              : 'border-[#2C3340] bg-[#17191E] text-[#6E7685] hover:text-[#E6E8EC]'
                          }`}
                        >
                          <Star className="h-3 w-3" />
                        </button>

                        <button
                          type="button"
                          disabled={draft.pins.length <= 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            removePin(pin.id);
                          }}
                          title={
                            draft.pins.length <= 1
                              ? 'Every ship must have at least 1 pin (Pilot)'
                              : 'Delete pin'
                          }
                          className="rounded-[2px] p-1 text-[#6E7685] transition hover:text-[#DF857D] disabled:opacity-30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    onClick={handleAddPositionButton}
                    className="ref-btn-orange font-mono-tech mt-2 flex w-full items-center justify-center gap-1.5 py-2 text-[11px] uppercase"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Position
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      ) : (
        <div className="ref-panel flex items-center justify-center p-12 text-sm text-[#8B929E]">
          Select a ship from the curated catalog to edit pins and verify.
        </div>
      )}

      {/* Admin-only Architects Access Modal */}
      {architectModalOpen && currentUser.isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="ref-panel w-full max-w-lg overflow-hidden shadow-2xl">
            <div className="ref-strip">
              <span className="inline-flex items-center gap-1.5">
                <Shield className="h-3.5 w-3.5 text-[#9DA938]" />
                // MANAGE ARCHITECTS
              </span>
              <button
                type="button"
                onClick={() => setArchitectModalOpen(false)}
                className="text-[#B8C0CC] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-4">
              <p className="text-xs leading-relaxed text-[#9BA3B0]">
                <strong className="text-[#E6E8EC]">Architects</strong> can edit ship specs, drag
                station pins, and verify/publish pending wireframes. They receive an alert when
                promoted or removed.
              </p>

              <div className="divide-y divide-[#262C36] rounded-[2px] border border-[#2C3340] bg-[#131519]">
                {allUsers
                  .filter((u) => !u.isAdmin)
                  .map((u) => {
                    const isArch = architectUserIds.includes(u.id);
                    return (
                      <div
                        key={u.id}
                        className="flex items-center justify-between gap-3 px-3 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono-tech text-xs font-semibold text-[#E6E8EC]">
                              {u.username}
                            </span>
                            {isArch && (
                              <span className="font-mono-tech rounded-[2px] bg-[#9DA938]/20 px-1.5 py-0.5 text-[9px] font-bold text-[#DCE67A] uppercase">
                                ARCHITECT
                              </span>
                            )}
                          </div>
                          <div className="font-mono-tech text-[10px] text-[#6E7685]">
                            {u.orgName ?? 'Independent'} · Discord {u.discordId.slice(-6)}
                          </div>
                        </div>

                        {isArch ? (
                          <button
                            type="button"
                            onClick={() => onRevokeArchitect(u)}
                            className="ref-btn-crimson font-mono-tech inline-flex items-center gap-1 px-2.5 py-1 text-[10px] uppercase"
                          >
                            <UserMinus className="h-3 w-3" />
                            Remove
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onGrantArchitect(u)}
                            className="ref-btn-olive font-mono-tech inline-flex items-center gap-1 px-2.5 py-1 text-[10px] uppercase"
                          >
                            <UserPlus className="h-3 w-3" />
                            Make Architect
                          </button>
                        )}
                      </div>
                    );
                  })}
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setArchitectModalOpen(false)}
                  className="ref-btn-steel font-mono-tech px-4 py-1.5 text-[10px] uppercase"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

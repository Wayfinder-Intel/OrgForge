import { useState } from 'react';
import { AlertTriangle, Plus, Trash2, X } from 'lucide-react';
import {
  ALL_OP_TYPES,
  ALL_SHIP_ROLE_TAGS,
  type OpType,
  type PlannerEvent,
  type ShipRoleTag,
  type TargetRequirement,
} from '../types/planner';
import { uid, type EventFormInput } from '../data/plannerStore';
import { isOpPastDue } from '../utils/opTiming';

interface EventCreateModalProps {
  /** If provided, modal operates in Edit Event mode */
  initialEvent?: PlannerEvent;
  /** Optional pre-populated draft for creating a new op from another module (e.g. Crafter Ops) */
  prefillDraft?: Partial<EventFormInput>;
  onClose: () => void;
  onSubmit: (input: EventFormInput) => void;
  onDelete?: (notifyAll: boolean) => void;
}

function toLocalDateTimeValue(iso?: string): string {
  const d = iso ? new Date(iso) : new Date(Date.now() + 24 * 60 * 60 * 1000);
  if (Number.isNaN(d.getTime())) return '';
  if (!iso) d.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function EventCreateModal({
  initialEvent,
  prefillDraft,
  onClose,
  onSubmit,
  onDelete,
}: EventCreateModalProps) {
  const isEditing = Boolean(initialEvent);
  const isPastDue = initialEvent ? isOpPastDue(initialEvent) : false;
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteNotifyAll, setDeleteNotifyAll] = useState(!isPastDue);

  const [title, setTitle] = useState(initialEvent?.title ?? prefillDraft?.title ?? '');
  const [opType, setOpType] = useState<OpType>(
    initialEvent?.opType ?? prefillDraft?.opType ?? 'PVP',
  );
  const [location, setLocation] = useState(initialEvent?.location ?? prefillDraft?.location ?? '');
  const [description, setDescription] = useState(
    initialEvent?.description ?? prefillDraft?.description ?? '',
  );
  const [localDateTime, setLocalDateTime] = useState(() =>
    toLocalDateTimeValue(initialEvent?.startTimeUtc),
  );
  const [durationMinutes, setDurationMinutes] = useState(
    initialEvent?.durationMinutes ?? prefillDraft?.durationMinutes ?? 120,
  );
  const [discordNotify, setDiscordNotify] = useState(
    initialEvent?.discordNotify ?? prefillDraft?.discordNotify ?? true,
  );
  const [targets, setTargets] = useState<TargetRequirement[]>(() =>
    initialEvent
      ? structuredClone(initialEvent.targets)
      : prefillDraft?.targets && prefillDraft.targets.length > 0
        ? prefillDraft.targets.map((t) => ({ ...t, id: t.id || uid('tgt') }))
        : [
            { id: uid('tgt'), label: 'Fighters', roleTag: 'Fighter', slotMatch: 'ship_role', min: 2, max: 5 },
            { id: uid('tgt'), label: 'Capital Ships', roleTag: 'Capital', slotMatch: 'ship_role', min: 1, max: 2 },
          ],
  );

  const viewerTz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const addTargetRow = () => {
    setTargets((prev) => [
      ...prev,
      { id: uid('tgt'), label: 'Miners', roleTag: 'Miner', slotMatch: 'ship_role', min: 1, max: null },
    ]);
  };

  const updateTarget = (id: string, patch: Partial<TargetRequirement>) => {
    setTargets((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const removeTarget = (id: string) => {
    setTargets((prev) => prev.filter((t) => t.id !== id));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const parsedDate = new Date(localDateTime);
    const startTimeUtc = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    onSubmit({
      title,
      opType,
      location,
      description,
      startTimeUtc,
      durationMinutes,
      discordNotify,
      targets: targets.filter((t) => t.label.trim().length > 0),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="ref-panel max-h-[90vh] w-full max-w-2xl overflow-y-auto shadow-2xl">
        <div className="ref-strip sticky top-0 z-10">
          <span>{isEditing ? '// EDIT OPERATION' : '// PLAN NEW OPERATION'}</span>
          <button type="button" onClick={onClose} className="text-[#B8C0CC] hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_180px]">
            <div>
              <label className="font-mono-tech mb-1 block text-[10px] text-[#8B929E] uppercase">
                Operation Title *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Pyro Jump Gate Escort"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="ref-input w-full px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="font-mono-tech mb-1 block text-[10px] text-[#8B929E] uppercase">
                Operation Type
              </label>
              <select
                value={opType}
                onChange={(e) => setOpType(e.target.value as OpType)}
                className="ref-input w-full px-2.5 py-2 text-sm"
              >
                {ALL_OP_TYPES.map((t) => (
                  <option key={t} value={t} className="bg-[#121316]">
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="font-mono-tech mb-1 block text-[10px] text-[#8B929E] uppercase">
                Start Date & Time ({viewerTz})
              </label>
              <input
                type="datetime-local"
                required
                value={localDateTime}
                onChange={(e) => setLocalDateTime(e.target.value)}
                className="ref-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="font-mono-tech mb-1 block text-[10px] text-[#8B929E] uppercase">
                Duration (Minutes)
              </label>
              <input
                type="number"
                min={30}
                max={720}
                step={15}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="ref-input w-full px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="font-mono-tech mb-1 block text-[10px] text-[#8B929E] uppercase">
              Staging Location / Sector
            </label>
            <input
              type="text"
              placeholder="e.g. Seraphim Station → Pyro Gateway"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="ref-input w-full px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="font-mono-tech mb-1 block text-[10px] text-[#8B929E] uppercase">
              Briefing & Notes
            </label>
            <textarea
              rows={3}
              placeholder="Mission objectives, comms channel, loadout notes..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="ref-input w-full px-3 py-2 text-sm"
            />
          </div>

          <div className="rounded-[2px] border border-[#2C3340] bg-[#131519] p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-mono-tech text-[10px] font-semibold tracking-[0.1em] text-[#9DA938] uppercase">
                DESIRED FLEET / ROLE COMPOSITION (MIN – MAX OR ANY)
              </span>
              <button
                type="button"
                onClick={addTargetRow}
                className="ref-btn-steel font-mono-tech inline-flex items-center gap-1 px-2 py-1 text-[10px] uppercase"
              >
                <Plus className="h-3 w-3" />
                Add Requirement
              </button>
            </div>

            <div className="space-y-2">
              {targets.map((t) => (
                <div key={t.id} className="grid grid-cols-[1fr_130px_60px_70px_28px] items-center gap-2">
                  <input
                    type="text"
                    value={t.label}
                    onChange={(e) => updateTarget(t.id, { label: e.target.value })}
                    placeholder="e.g. Fighters, Assault Squad"
                    className="ref-input px-2 py-1 text-xs"
                  />
                  <select
                    value={t.roleTag ?? 'CUSTOM'}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === 'CUSTOM') {
                        updateTarget(t.id, { roleTag: undefined, slotMatch: 'custom_team' });
                      } else {
                        updateTarget(t.id, {
                          roleTag: val as ShipRoleTag,
                          slotMatch: 'ship_role',
                        });
                      }
                    }}
                    className="ref-input px-2 py-1 text-xs"
                  >
                    <option value="CUSTOM" className="bg-[#121316]">
                      Assault / Ground Squad
                    </option>
                    {ALL_SHIP_ROLE_TAGS.map((tag) => (
                      <option key={tag} value={tag} className="bg-[#121316]">
                        Ship: {tag}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={t.min}
                    onChange={(e) => updateTarget(t.id, { min: Number(e.target.value) })}
                    title="Minimum"
                    className="ref-input px-2 py-1 text-xs"
                  />
                  <input
                    type="number"
                    min={1}
                    max={99}
                    placeholder="Any"
                    value={t.max ?? ''}
                    onChange={(e) =>
                      updateTarget(t.id, {
                        max: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    title="Maximum (leave blank for Any)"
                    className="ref-input px-2 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => removeTarget(t.id)}
                    className="p-1 text-[#6E7685] hover:text-[#DF857D]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className="font-mono-tech mt-1.5 text-[9px] text-[#6E7685]">
              Leave Max blank for &ldquo;any&rdquo;. Adding an Assault / Ground Squad row
              automatically creates a standalone squad bucket on the field when creating a new op.
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-[2px] border border-[#2C3340] bg-[#131519] px-3.5 py-2.5">
            <div>
              <div className="font-mono-tech text-[11px] font-semibold tracking-wider text-[#E6E8EC] uppercase">
                Discord Ping &amp; Live Embed
              </div>
              <div className="font-mono-tech mt-0.5 text-[10px] text-[#8B929E]">
                Posts &amp; updates this op via your Org&apos;s Discord webhook configured in Org
                Settings.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={discordNotify}
              onClick={() => setDiscordNotify((v) => !v)}
              className={`font-mono-tech shrink-0 rounded-[2px] border px-3 py-1.5 text-[10px] font-bold tracking-wider uppercase transition ${
                discordNotify
                  ? 'border-[#9DA938] bg-[#9DA938] text-[#121316]'
                  : 'border-[#3B4352] bg-[#1D2027] text-[#8B929E] hover:text-white'
              }`}
            >
              {discordNotify ? 'ON' : 'OFF'}
            </button>
          </div>

          {/* Danger Zone: Delete Operation (Edit Mode only) */}
          {isEditing && onDelete && (
            <div className="rounded-[2px] border border-[#963830]/60 bg-[#1B1214] p-3">
              {!confirmDeleteOpen ? (
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-mono-tech text-[10px] font-semibold tracking-wider text-[#F09A93] uppercase">
                      Cancel &amp; Delete Operation
                    </div>
                    <div className="font-mono-tech text-[10px] text-[#8B929E]">
                      Permanently removes this op from the planner.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOpen(true)}
                    className="ref-btn-crimson font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] uppercase"
                  >
                    <Trash2 className="h-3 w-3" />
                    Delete Op
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-start gap-2 text-xs text-[#FFD5D1]">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F09A93]" />
                    <span>
                      Are you sure you want to delete{' '}
                      <strong>{initialEvent?.title}</strong>? This cannot be undone.
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-[2px] border border-[#3B2528] bg-[#140E10] px-3 py-2">
                    <div>
                      <span className="font-mono-tech block text-[10px] text-[#D3D8E0] uppercase">
                        Ping all signed-up users &amp; Discord
                      </span>
                      {isPastDue && (
                        <span className="font-mono-tech block text-[9px] text-[#8B929E]">
                          Defaulted OFF — op is past its scheduled time
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={deleteNotifyAll}
                      onClick={() => setDeleteNotifyAll((v) => !v)}
                      className={`font-mono-tech rounded-[2px] border px-2.5 py-1 text-[10px] font-bold uppercase transition ${
                        deleteNotifyAll
                          ? 'border-[#9DA938] bg-[#9DA938] text-[#121316]'
                          : 'border-[#3B4352] bg-[#1D2027] text-[#8B929E]'
                      }`}
                    >
                      {deleteNotifyAll ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteOpen(false)}
                      className="ref-btn-steel font-mono-tech px-3 py-1.5 text-[10px] uppercase"
                    >
                      Keep Op
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(deleteNotifyAll)}
                      className="ref-btn-crimson font-mono-tech px-3.5 py-1.5 text-[10px] uppercase"
                    >
                      Confirm Delete Op
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-[#262C36] pt-3">
            <button
              type="button"
              onClick={onClose}
              className="ref-btn-steel font-mono-tech px-4 py-2 text-[11px] uppercase"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="ref-btn-olive font-mono-tech px-5 py-2 text-[11px] uppercase"
            >
              {isEditing ? 'Save Changes' : 'Create & Generate Invite Link'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

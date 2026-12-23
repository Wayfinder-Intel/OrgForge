import { useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  Clock,
  Image as ImageIcon,
  Link2,
  MapPin,
  Pencil,
  Plus,
  Rocket,
  Search,
  Send,
  Shield,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  AttendanceStatus,
  DiscordWebhookLog,
  EventShip,
  PlannerEvent,
  PlannerUser,
  ShipTemplate,
  TargetRequirement,
  TeamType,
} from '../types/planner';
import { findPilotedShip, getAssignedUserIds } from '../data/plannerStore';
import { FleetTableau } from './FleetTableau';
import { TeamTypeSelector } from './TeamTypeIcon';
import { OpManifestModal, type OpManifestModalData } from './OpManifestModal';
import { buildOpDiscordText, generateOpManifestPng } from '../utils/opManifestCard';
import type { HangarShipEntry } from '../../hangar/types/hangar';

interface EventsTabProps {
  events: PlannerEvent[];
  selectedEventId: string;
  onSelectEvent: (eventId: string) => void;
  shipTemplates: ShipTemplate[];
  currentUser: PlannerUser;
  webhookLogs: DiscordWebhookLog[];
  myHangarShips?: HangarShipEntry[];
  orgShipCounts?: Record<string, number>;
  disablePersistLayout?: boolean;
  onOpenCreateEvent: () => void;
  onOpenEditEvent: (event: PlannerEvent) => void;
  onSetAttendance: (eventId: string, status: AttendanceStatus) => void;
  onAddShip: (
    eventId: string,
    template: ShipTemplate,
    callsign?: string,
    removeOldPilotedShip?: boolean,
    options?: { carrierCapacity?: number; attachedToShipId?: string },
  ) => void;
  onClaimOrLeaveSlot: (
    eventId: string,
    eventShipId: string,
    slotId: string,
    removeOldPilotedShip?: boolean,
  ) => void;
  onToggleSlotClosed: (eventId: string, eventShipId: string, slotId: string) => void;
  onSetAllSlotsClosed: (eventId: string, eventShipId: string, closeAll: boolean) => void;
  onAddCustomTeam: (
    eventId: string,
    eventShipId: string,
    label: string,
    min: number,
    max: number,
    teamType: TeamType,
    description?: string,
  ) => void;
  onRemoveCustomTeam: (eventId: string, eventShipId: string, slotId: string) => void;
  onRemoveShip: (eventId: string, eventShipId: string) => void;
  onSetCarrierAttachment: (eventId: string, eventShipId: string, carrierShipId?: string) => void;
  onAddSquad: (
    eventId: string,
    name: string,
    min: number,
    max: number | null,
    description?: string,
    teamType?: TeamType,
  ) => void;
  onRemoveSquad: (eventId: string, squadId: string) => void;
  onJoinOrLeaveSquad: (
    eventId: string,
    squadId: string,
    removeOldPilotedShip?: boolean,
  ) => void;
}

type PendingPilotSwitchAction =
  | { kind: 'slot'; eventShipId: string; slotId: string }
  | { kind: 'squad'; squadId: string }
  | {
      kind: 'add_ship';
      template: ShipTemplate;
      callsign?: string;
      carrierCapacity?: number;
      attachedToShipId?: string;
    };

function formatLocalStart(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });
}

function formatDuration(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function computeTargetProgress(
  target: TargetRequirement,
  event: PlannerEvent,
  shipTemplates: ShipTemplate[],
): number {
  if (target.slotMatch === 'custom_team' || !target.roleTag) {
    let count = 0;
    for (const ship of event.ships) {
      for (const slot of ship.slots) {
        if (slot.kind === 'custom_team' && !slot.isClosed) {
          count += slot.assignees.length;
        }
      }
    }
    for (const squad of event.squads) {
      count += squad.assignees.length;
    }
    return count;
  }

  let count = 0;
  for (const ship of event.ships) {
    const tpl = shipTemplates.find((t) => t.id === ship.shipTemplateId);
    if (tpl?.roleTags.includes(target.roleTag)) {
      count += 1;
    }
  }
  return count;
}

function formatManufacturerShipName(tpl: ShipTemplate): string {
  const mfr = tpl.manufacturer?.trim();
  if (!mfr || mfr.toLowerCase() === 'unknown') return tpl.name;
  if (tpl.name.toLowerCase().startsWith(mfr.toLowerCase())) return tpl.name;
  return `${mfr} ${tpl.name}`;
}

function sortShipsByManufacturer(list: ShipTemplate[]): ShipTemplate[] {
  return [...list].sort((a, b) =>
    formatManufacturerShipName(a).localeCompare(formatManufacturerShipName(b), undefined, {
      sensitivity: 'base',
    }),
  );
}

export function EventsTab({
  events,
  selectedEventId,
  onSelectEvent,
  shipTemplates,
  currentUser,
  webhookLogs,
  myHangarShips = [],
  orgShipCounts = {},
  disablePersistLayout = false,
  onOpenCreateEvent,
  onOpenEditEvent,
  onSetAttendance,
  onAddShip,
  onClaimOrLeaveSlot,
  onToggleSlotClosed,
  onSetAllSlotsClosed,
  onAddCustomTeam,
  onRemoveCustomTeam,
  onRemoveShip,
  onSetCarrierAttachment,
  onAddSquad,
  onRemoveSquad,
  onJoinOrLeaveSquad,
}: EventsTabProps) {
  const verifiedShips = sortShipsByManufacturer(shipTemplates.filter((t) => t.verified));
  const pendingShipCount = shipTemplates.length - verifiedShips.length;

  const [addShipOpen, setAddShipOpen] = useState(false);
  const [shipPickerSource, setShipPickerSource] = useState<'hangar' | 'all'>('all');
  const [shipSearch, setShipSearch] = useState('');
  const [pickedTemplateId, setPickedTemplateId] = useState(verifiedShips[0]?.id ?? '');
  const [pickedHangarEntryId, setPickedHangarEntryId] = useState<string | null>(null);
  const [callsign, setCallsign] = useState('');
  const [carrierCapacity, setCarrierCapacity] = useState<number>(
    verifiedShips[0]?.defaultCarrierCapacity ?? 0,
  );
  const [attachToCarrierId, setAttachToCarrierId] = useState<string>('');

  const [addSquadOpen, setAddSquadOpen] = useState(false);
  const [squadName, setSquadName] = useState('');
  const [squadType, setSquadType] = useState<TeamType>('Assault');
  const [squadDesc, setSquadDesc] = useState('');
  const [squadMin, setSquadMin] = useState(2);
  const [squadMax, setSquadMax] = useState<string>('6');

  const [copiedLink, setCopiedLink] = useState(false);
  const [manifestCard, setManifestCard] = useState<OpManifestModalData | null>(null);
  const [generatingCard, setGeneratingCard] = useState(false);

  // Pilot-switch confirmation state
  const [pilotConfirm, setPilotConfirm] = useState<{
    pilotedShip: EventShip;
    action: PendingPilotSwitchAction;
  } | null>(null);

  const activeEvent = events.find((e) => e.id === selectedEventId) ?? events[0] ?? null;

  const handleCopyInvite = () => {
    if (!activeEvent) return;
    const url = `${window.location.origin}${window.location.pathname}?event=${encodeURIComponent(activeEvent.slug)}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2200);
  };

  const handleOpenManifestCard = async () => {
    if (!activeEvent || generatingCard) return;
    setGeneratingCard(true);
    try {
      const shareUrl = `${window.location.origin}${window.location.pathname}?event=${encodeURIComponent(activeEvent.slug)}`;
      const blob = await generateOpManifestPng(activeEvent, shipTemplates, shareUrl);
      const discordText = buildOpDiscordText(activeEvent, shipTemplates, shareUrl);
      setManifestCard({
        title: `OP MANIFEST // ${activeEvent.title.toUpperCase()}`,
        filename: `orgforge-op-${activeEvent.slug}.png`,
        blob,
        discordText,
      });
    } finally {
      setGeneratingCard(false);
    }
  };

  /** Guarded slot claim: prompts if user is currently piloting a different ship */
  const requestClaimOrLeaveSlot = (eventShipId: string, slotId: string) => {
    if (!activeEvent) return;
    const targetShip = activeEvent.ships.find((s) => s.id === eventShipId);
    const targetSlot = targetShip?.slots.find((sl) => sl.id === slotId);
    if (!targetShip || !targetSlot || targetSlot.isClosed) return;

    const alreadyInSlot = targetSlot.assignees.some((a) => a.userId === currentUser.id);
    if (!alreadyInSlot) {
      const piloted = findPilotedShip(activeEvent, currentUser.id);
      if (piloted && piloted.id !== eventShipId) {
        setPilotConfirm({
          pilotedShip: piloted,
          action: { kind: 'slot', eventShipId, slotId },
        });
        return;
      }
    }

    onClaimOrLeaveSlot(activeEvent.id, eventShipId, slotId, false);
  };

  /** Guarded squad join: prompts if user is currently piloting a ship */
  const requestJoinOrLeaveSquad = (squadId: string) => {
    if (!activeEvent) return;
    const targetSquad = activeEvent.squads.find((sq) => sq.id === squadId);
    if (!targetSquad) return;

    const alreadyInSquad = targetSquad.assignees.some((a) => a.userId === currentUser.id);
    if (!alreadyInSquad) {
      const piloted = findPilotedShip(activeEvent, currentUser.id);
      if (piloted) {
        setPilotConfirm({
          pilotedShip: piloted,
          action: { kind: 'squad', squadId },
        });
        return;
      }
    }

    onJoinOrLeaveSquad(activeEvent.id, squadId, false);
  };

  const verifiedHangarEntries = myHangarShips
    .map((entry) => ({
      entry,
      template: verifiedShips.find((v) => v.id === entry.shipTemplateId),
    }))
    .filter((row): row is { entry: HangarShipEntry; template: ShipTemplate } =>
      Boolean(row.template),
    )
    .sort((a, b) =>
      formatManufacturerShipName(a.template).localeCompare(
        formatManufacturerShipName(b.template),
        undefined,
        { sensitivity: 'base' },
      ),
    );

  const filteredHangarEntries = verifiedHangarEntries.filter(({ entry, template }) => {
    const q = shipSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      formatManufacturerShipName(template).toLowerCase().includes(q) ||
      template.name.toLowerCase().includes(q) ||
      template.manufacturer.toLowerCase().includes(q) ||
      (entry.callsign || '').toLowerCase().includes(q) ||
      (entry.notes || '').toLowerCase().includes(q) ||
      template.roleTags.some((r) => r.toLowerCase().includes(q))
    );
  });

  const filteredVerifiedShips = verifiedShips.filter((tpl) => {
    const q = shipSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      formatManufacturerShipName(tpl).toLowerCase().includes(q) ||
      tpl.name.toLowerCase().includes(q) ||
      tpl.manufacturer.toLowerCase().includes(q) ||
      tpl.roleTags.some((r) => r.toLowerCase().includes(q))
    );
  });

  const openAddShipModal = () => {
    setShipSearch('');
    setAttachToCarrierId('');
    if (verifiedHangarEntries.length > 0) {
      const firstHangar = verifiedHangarEntries[0];
      setShipPickerSource('hangar');
      setPickedTemplateId(firstHangar.template.id);
      setPickedHangarEntryId(firstHangar.entry.id);
      setCallsign(firstHangar.entry.callsign ?? '');
      setCarrierCapacity(firstHangar.template.defaultCarrierCapacity ?? 0);
    } else {
      const first = verifiedShips[0];
      setShipPickerSource('all');
      setPickedTemplateId(first?.id ?? '');
      setPickedHangarEntryId(null);
      setCallsign('');
      setCarrierCapacity(first?.defaultCarrierCapacity ?? 0);
    }
    setAddShipOpen(true);
  };

  const handleAddShipSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEvent) return;
    const tpl = verifiedShips.find((t) => t.id === pickedTemplateId) ?? verifiedShips[0];
    if (!tpl) return;

    const piloted = findPilotedShip(activeEvent, currentUser.id);
    const chosenCallsign = callsign;
    const chosenCap = carrierCapacity;
    const chosenCarrierId = attachToCarrierId || undefined;
    setCallsign('');
    setAttachToCarrierId('');
    setAddShipOpen(false);

    if (piloted) {
      setPilotConfirm({
        pilotedShip: piloted,
        action: {
          kind: 'add_ship',
          template: tpl,
          callsign: chosenCallsign,
          carrierCapacity: chosenCap,
          attachedToShipId: chosenCarrierId,
        },
      });
      return;
    }

    onAddShip(activeEvent.id, tpl, chosenCallsign, false, {
      carrierCapacity: chosenCap,
      attachedToShipId: chosenCarrierId,
    });
  };

  const resolvePilotConfirm = (removeOldShip: boolean) => {
    if (!activeEvent || !pilotConfirm) return;
    const { action } = pilotConfirm;
    if (action.kind === 'slot') {
      onClaimOrLeaveSlot(activeEvent.id, action.eventShipId, action.slotId, removeOldShip);
    } else if (action.kind === 'squad') {
      onJoinOrLeaveSquad(activeEvent.id, action.squadId, removeOldShip);
    } else if (action.kind === 'add_ship') {
      onAddShip(activeEvent.id, action.template, action.callsign, removeOldShip, {
        carrierCapacity: action.carrierCapacity,
        attachedToShipId: action.attachedToShipId,
      });
    }
    setPilotConfirm(null);
  };

  const handleAddSquadSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEvent || !squadName.trim()) return;
    const parsedMax = squadMax.trim() === '' ? null : Number(squadMax);
    onAddSquad(
      activeEvent.id,
      squadName.trim(),
      squadMin,
      parsedMax,
      squadDesc.trim(),
      squadType,
    );
    setSquadName('');
    setSquadType('Assault');
    setSquadDesc('');
    setSquadMin(2);
    setSquadMax('6');
    setAddSquadOpen(false);
  };

  if (!activeEvent) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 text-center">
        <div className="ref-panel p-8">
          <div className="font-display text-xl tracking-wider text-[#E6E8EC] uppercase">
            No Operations Scheduled Yet
          </div>
          <p className="mt-2 text-xs text-[#8B929E]">
            Create your first operation to generate a shareable invite link and open the fleet
            field.
          </p>
          <button
            type="button"
            onClick={onOpenCreateEvent}
            className="ref-btn-olive font-mono-tech mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs uppercase"
          >
            <Plus className="h-4 w-4" />
            Plan Operation
          </button>
        </div>
      </div>
    );
  }

  const assignedIds = getAssignedUserIds(activeEvent);
  const tentativeIds = new Set(
    activeEvent.attendees.filter((a) => a.status === 'tentative').map((a) => a.userId),
  );
  const attendingList = activeEvent.attendees.filter(
    (a) => a.status === 'attending' || a.status === 'tentative',
  );
  const unassignedPool = attendingList.filter((a) => !assignedIds.has(a.userId));
  const myAttendance = activeEvent.attendees.find((a) => a.userId === currentUser.id)?.status;
  const isHostOrAdmin = currentUser.isAdmin || activeEvent.hostUserId === currentUser.id;
  const eventWebhookLogs = webhookLogs.filter((l) => l.eventId === activeEvent.id).slice(0, 3);

  const pilotedTemplateName = pilotConfirm
    ? shipTemplates.find((t) => t.id === pilotConfirm.pilotedShip.shipTemplateId)?.name ?? 'Ship'
    : '';

  return (
    <div className="flex h-[calc(100vh-66px)] w-full flex-col gap-2.5 overflow-hidden px-4 py-3">
      {/* Event Switcher & Action Bar */}
      <div
        data-tour="planner-op-bar"
        className="ref-panel flex shrink-0 flex-wrap items-center justify-between gap-2 px-3 py-2"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono-tech text-[10px] font-semibold tracking-[0.12em] text-[#8B929E] uppercase">
            // ACTIVE OP:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {events.map((evt) => {
              const selected = evt.id === activeEvent.id;
              return (
                <button
                  key={evt.id}
                  type="button"
                  onClick={() => onSelectEvent(evt.id)}
                  className={`font-mono-tech rounded-[2px] border px-2.5 py-1 text-[11px] transition ${
                    selected
                      ? 'border-[#C86428] bg-[#C86428]/20 font-semibold text-[#FFD4B8]'
                      : 'border-[#2C3340] bg-[#131519] text-[#B8C0CC] hover:border-[#3B4352] hover:text-white'
                  }`}
                >
                  <span className="mr-1.5 text-[9px] text-[#9DA938] uppercase">[{evt.opType}]</span>
                  {evt.title}
                </button>
              );
            })}
          </div>
        </div>

        <div data-tour="planner-host-actions" className="flex flex-wrap items-center gap-2">
          <div data-tour="planner-share" className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={generatingCard}
              onClick={() => void handleOpenManifestCard()}
              className="ref-btn-steel font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] uppercase disabled:opacity-50"
            >
              <ImageIcon className="h-3.5 w-3.5 text-[#9DA938]" />
              {generatingCard ? 'Rendering...' : 'Op Card'}
            </button>
            <button
              type="button"
              onClick={handleCopyInvite}
              className="ref-btn-steel font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] uppercase"
            >
              {copiedLink ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#9DA938]" />
                  Invite Link Copied
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5 text-[#F2A679]" />
                  Copy Share Link
                </>
              )}
            </button>
          </div>
          <button
            type="button"
            onClick={onOpenCreateEvent}
            className="ref-btn-olive font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] uppercase"
          >
            <Plus className="h-3.5 w-3.5" />
            Plan New Op
          </button>
        </div>
      </div>

      {/* Full-Height Split Workspace: Scrollable Sidebar + Viewport-Locked Fleet Field */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[415px_1fr]">
        {/* SIDEBAR SUMMARY (Independently Scrollable) */}
        <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto pr-1">
          {/* Operation Briefing Card */}
          <div className="relative shrink-0 border border-[#525D70]/70 bg-[#17191E]">
            <div className="flex items-center justify-between gap-3 px-3.5 pt-3 pb-1.5">
              <div className="ref-hatch-orange h-3.5 flex-1" />
              <span className="font-display shrink-0 text-base font-medium tracking-[0.12em] text-[#E6E8EC] uppercase">
                OP BRIEFING
              </span>
            </div>
            <div className="ref-strip">
              <span>// {activeEvent.opType} BRIEFING</span>
              {isHostOrAdmin && (
                <button
                  type="button"
                  onClick={() => onOpenEditEvent(activeEvent)}
                  title="Edit event details"
                  className="inline-flex items-center gap-1 rounded-[2px] border border-[#525D70] bg-[#1D2027] px-1.5 py-0.5 text-[9px] text-[#E6E8EC] hover:border-[#9DA938] hover:text-[#DCE67A]"
                >
                  <Pencil className="h-2.5 w-2.5" />
                  EDIT
                </button>
              )}
            </div>
            <div className="space-y-2.5 p-3.5">
              <h2 className="font-display text-lg font-semibold tracking-wide text-[#ECEEF2] uppercase">
                {activeEvent.title}
              </h2>

              <div className="font-mono-tech space-y-1 text-[11px] text-[#B8C0CC]">
                <div className="flex items-center gap-2">
                  <Shield className="h-3.5 w-3.5 shrink-0 text-[#9DA938]" />
                  <span>
                    Host: <strong className="text-[#ECEEF2]">{activeEvent.hostUsername}</strong>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Calendar className="h-3.5 w-3.5 shrink-0 text-[#9DA938]" />
                  <span>{formatLocalStart(activeEvent.startTimeUtc)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-[#C86428]" />
                  <span>Expected Duration: {formatDuration(activeEvent.durationMinutes)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-[#8B929E]" />
                  <span>{activeEvent.location}</span>
                </div>
              </div>

              {activeEvent.description && (
                <p className="border-t border-[#262C36] pt-2 text-xs leading-relaxed text-[#9BA3B0]">
                  {activeEvent.description}
                </p>
              )}

              {/* Op Roster Summary: Who has signed up for what role */}
              <div data-tour="planner-roster" className="border-t border-[#262C36] pt-2.5">
                <div className="font-mono-tech mb-1.5 flex items-center justify-between text-[9px] font-semibold tracking-[0.1em] text-[#8B929E] uppercase">
                  <span>// OP ROSTER SUMMARY</span>
                  <span className="text-[#9DA938]">{assignedIds.size} ASSIGNED</span>
                </div>
                {activeEvent.ships.length === 0 && activeEvent.squads.length === 0 ? (
                  <div className="font-mono-tech text-[10px] text-[#6E7685]">
                    No roles claimed yet.
                  </div>
                ) : (
                  <div className="space-y-2 text-[11px]">
                    {activeEvent.ships.map((ship) => {
                      const tpl = shipTemplates.find((t) => t.id === ship.shipTemplateId);
                      const filledSlots = ship.slots.filter((s) => s.assignees.length > 0);
                      return (
                        <div
                          key={ship.id}
                          className="rounded-[2px] border border-[#262C36] bg-[#131519] px-2.5 py-1.5"
                        >
                          <div className="font-mono-tech truncate text-[10px] font-semibold text-[#D8DCE4] uppercase">
                            {tpl?.name ?? 'Ship'}
                            {ship.callsign ? (
                              <span className="ml-1 text-[#9DA938]">
                                &ldquo;{ship.callsign}&rdquo;
                              </span>
                            ) : null}
                          </div>
                          {filledSlots.length === 0 ? (
                            <div className="font-mono-tech mt-0.5 text-[10px] text-[#6E7685]">
                              No crew seated
                            </div>
                          ) : (
                            <ul className="mt-1 space-y-0.5">
                              {filledSlots.flatMap((slot) =>
                                slot.assignees.map((a) => {
                                  const isTent = tentativeIds.has(a.userId);
                                  return (
                                    <li
                                      key={`${slot.id}-${a.userId}`}
                                      className="font-mono-tech flex items-center justify-between gap-2 text-[10px]"
                                    >
                                      <span
                                        className={
                                          isTent
                                            ? 'font-semibold text-[#C084FC]'
                                            : a.userId === currentUser.id
                                              ? 'font-bold text-[#DCE67A]'
                                              : 'text-[#E6E8EC]'
                                        }
                                      >
                                        {a.username}
                                        {isTent ? ' (TENT)' : ''}
                                      </span>
                                      <span className="truncate text-[#8B929E]">{slot.label}</span>
                                    </li>
                                  );
                                }),
                              )}
                            </ul>
                          )}
                        </div>
                      );
                    })}

                    {activeEvent.squads.map((sq) => (
                      <div
                        key={sq.id}
                        className="rounded-[2px] border border-dashed border-[#C86428]/40 bg-[#131519] px-2.5 py-1.5"
                      >
                        <div className="font-mono-tech truncate text-[10px] font-semibold text-[#F2A679] uppercase">
                          {sq.name}
                        </div>
                        {sq.assignees.length === 0 ? (
                          <div className="font-mono-tech mt-0.5 text-[10px] text-[#6E7685]">
                            Open squad
                          </div>
                        ) : (
                          <ul className="mt-1 space-y-0.5">
                            {sq.assignees.map((a) => {
                              const isTent = tentativeIds.has(a.userId);
                              return (
                                <li
                                  key={`${sq.id}-${a.userId}`}
                                  className="font-mono-tech flex items-center justify-between gap-2 text-[10px]"
                                >
                                  <span
                                    className={
                                      isTent
                                        ? 'font-semibold text-[#C084FC]'
                                        : a.userId === currentUser.id
                                          ? 'font-bold text-[#DCE67A]'
                                          : 'text-[#E6E8EC]'
                                    }
                                  >
                                    {a.username}
                                    {isTent ? ' (TENT)' : ''}
                                  </span>
                                  <span className="text-[#8B929E]">Squad Member</span>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Attendance Buttons */}
              <div data-tour="planner-rsvp" className="border-t border-[#262C36] pt-2.5">
                <div className="font-mono-tech mb-1.5 text-[9px] text-[#8B929E] uppercase">
                  YOUR RSVP STATUS
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSetAttendance(activeEvent.id, 'attending')}
                    className={`font-mono-tech rounded-[2px] border py-1.5 text-[10px] font-semibold uppercase transition ${
                      myAttendance === 'attending'
                        ? 'border-[#9DA938] bg-[#9DA938] text-[#121316]'
                        : 'border-[#2C3340] bg-[#131519] text-[#B8C0CC] hover:border-[#9DA938]'
                    }`}
                  >
                    Attending
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetAttendance(activeEvent.id, 'tentative')}
                    className={`font-mono-tech rounded-[2px] border py-1.5 text-[10px] font-semibold uppercase transition ${
                      myAttendance === 'tentative'
                        ? 'border-[#C084FC] bg-[#9333EA] text-white'
                        : 'border-[#2C3340] bg-[#131519] text-[#B8C0CC] hover:border-[#A855F7] hover:text-[#D8B4FE]'
                    }`}
                  >
                    Tentative
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetAttendance(activeEvent.id, 'declined')}
                    className={`font-mono-tech rounded-[2px] border py-1.5 text-[10px] font-semibold uppercase transition ${
                      myAttendance === 'declined'
                        ? 'border-[#963830] bg-[#963830] text-white'
                        : 'border-[#2C3340] bg-[#131519] text-[#B8C0CC] hover:border-[#963830]'
                    }`}
                  >
                    Decline
                  </button>
                </div>
              </div>

              {/* Deploy Ship + (Host/Admin only) Add Squad Bucket Actions */}
              <div data-tour="planner-deploy" className={isHostOrAdmin ? 'grid grid-cols-2 gap-1.5' : 'flex'}>
                <button
                  type="button"
                  onClick={openAddShipModal}
                  className="ref-btn-orange font-mono-tech flex w-full items-center justify-center gap-1.5 py-2 text-[10px] uppercase"
                >
                  <Rocket className="h-3.5 w-3.5" />
                  Add Ship
                </button>
                {isHostOrAdmin && (
                  <button
                    type="button"
                    onClick={() => setAddSquadOpen(true)}
                    className="ref-btn-steel font-mono-tech flex items-center justify-center gap-1.5 py-2 text-[10px] uppercase"
                  >
                    <Users className="h-3.5 w-3.5 text-[#F2A679]" />
                    Add Squad
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Host Target Composition */}
          <div className="ref-panel shrink-0 overflow-hidden">
            <div className="ref-strip-dark">
              <span>// FLEET COMPOSITION TARGETS</span>
              <span className="text-[#9DA938]">{activeEvent.ships.length} SHIPS</span>
            </div>
            <div className="space-y-2 p-3">
              {activeEvent.targets.length === 0 ? (
                <div className="text-xs text-[#6E7685]">No specific composition targets set.</div>
              ) : (
                activeEvent.targets.map((target) => {
                  const current = computeTargetProgress(target, activeEvent, shipTemplates);
                  const met = current >= target.min;
                  const maxLabel = target.max === null ? 'any' : String(target.max);
                  const pct =
                    target.max !== null && target.max > 0
                      ? Math.min(100, Math.round((current / target.max) * 100))
                      : target.min > 0
                        ? Math.min(100, Math.round((current / target.min) * 100))
                        : 100;

                  return (
                    <div key={target.id} className="space-y-1">
                      <div className="font-mono-tech flex items-center justify-between text-[11px]">
                        <span className="text-[#D3D8E0]">{target.label}</span>
                        <span className={met ? 'font-bold text-[#9DA938]' : 'text-[#F2A679]'}>
                          {current} / {target.min}–{maxLabel} {met ? '✓' : ''}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-[1px] bg-[#262C36]">
                        <div
                          style={{ width: `${pct}%` }}
                          className={`h-full transition-all ${met ? 'bg-[#9DA938]' : 'bg-[#C86428]'}`}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Attending (Unassigned) Pool */}
          <div data-tour="planner-unassigned" className="ref-panel shrink-0 overflow-hidden">
            <div className="ref-strip-dark">
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-3 w-3 text-[#C86428]" />
                ATTENDING — UNASSIGNED POOL
              </span>
              <span className="text-[#F2A679]">{unassignedPool.length}</span>
            </div>
            <div className="p-3">
              {unassignedPool.length === 0 ? (
                <div className="font-mono-tech text-[10px] text-[#6E7685]">
                  All attending players ({attendingList.length}) are assigned.
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {unassignedPool.map((p) => {
                    const isTent = p.status === 'tentative';
                    return (
                      <span
                        key={p.userId}
                        className={`font-mono-tech inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[10px] ${
                          isTent
                            ? 'border-[#A855F7]/75 bg-[#9333EA]/20 text-[#D8B4FE]'
                            : p.userId === currentUser.id
                              ? 'border-[#C86428] bg-[#C86428]/20 text-[#FFD4B8]'
                              : 'border-[#3B4352] bg-[#131519] text-[#D3D8E0]'
                        }`}
                      >
                        <UserCheck
                          className={`h-2.5 w-2.5 ${isTent ? 'text-[#C084FC]' : 'text-[#9DA938]'}`}
                        />
                        {p.username}
                        {isTent ? ' (TENT)' : ''}
                      </span>
                    );
                  })}
                </div>
              )}
              <div className="font-mono-tech mt-2 border-t border-[#262C36] pt-2 text-[10px] text-[#8B929E]">
                ATTENDING: <strong className="text-[#E6E8EC]">{attendingList.length}</strong> ·
                ASSIGNED: <strong className="text-[#9DA938]">{assignedIds.size}</strong>
              </div>
            </div>
          </div>

          {/* Discord Webhook Live Sync Log */}
          {eventWebhookLogs.length > 0 && (
            <div className="ref-panel shrink-0 overflow-hidden">
              <div className="ref-strip-dark">
                <span className="inline-flex items-center gap-1.5">
                  <Send className="h-3 w-3 text-[#9DA938]" />
                  DISCORD WEBHOOK LOG
                </span>
              </div>
              <div className="divide-y divide-[#262C36] p-2.5 text-[10px]">
                {eventWebhookLogs.map((log) => (
                  <div key={log.id} className="py-1.5 first:pt-0 last:pb-0">
                    <span className="font-mono-tech text-[#9DA938] uppercase">
                      [{log.action}]{' '}
                    </span>
                    <span className="text-[#B8C0CC]">{log.summary}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* VIEWPORT-LOCKED OPEN FLEET FIELD */}
        <div data-tour="planner-field" className="min-h-0 min-w-0 h-full">
        <FleetTableau
          key={activeEvent.id}
          event={activeEvent}
          shipTemplates={shipTemplates}
          currentUserId={currentUser.id}
          isHostOrAdmin={isHostOrAdmin}
          disablePersistLayout={disablePersistLayout}
          onClaimOrLeaveSlot={requestClaimOrLeaveSlot}
          onToggleSlotClosed={(shipId, slotId) =>
            onToggleSlotClosed(activeEvent.id, shipId, slotId)
          }
          onSetAllSlotsClosed={(shipId, closeAll) =>
            onSetAllSlotsClosed(activeEvent.id, shipId, closeAll)
          }
          onAddCustomTeam={(shipId, label, min, max, teamType, description) =>
            onAddCustomTeam(activeEvent.id, shipId, label, min, max, teamType, description)
          }
          onRemoveCustomTeam={(shipId, slotId) =>
            onRemoveCustomTeam(activeEvent.id, shipId, slotId)
          }
          onRemoveShip={(shipId) => onRemoveShip(activeEvent.id, shipId)}
          onSetCarrierAttachment={(shipId, carrierId) =>
            onSetCarrierAttachment(activeEvent.id, shipId, carrierId)
          }
          onJoinOrLeaveSquad={requestJoinOrLeaveSquad}
          onRemoveSquad={(squadId) => onRemoveSquad(activeEvent.id, squadId)}
          onOpenAddShip={openAddShipModal}
          onOpenAddSquad={() => setAddSquadOpen(true)}
        />
        </div>
      </div>

      {/* Add Ship / Vehicle Modal */}
      {addShipOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="ref-panel flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden shadow-2xl">
            <div className="ref-strip shrink-0">
              <span>// DEPLOY SHIP OR VEHICLE TO FIELD</span>
              <button
                type="button"
                onClick={() => setAddShipOpen(false)}
                className="text-[#B8C0CC] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAddShipSubmit} className="space-y-4 overflow-y-auto p-4">
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center rounded-[2px] border border-[#2C3340] bg-[#111317] p-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShipPickerSource('hangar');
                        if (verifiedHangarEntries[0]) {
                          setPickedTemplateId(verifiedHangarEntries[0].template.id);
                          setPickedHangarEntryId(verifiedHangarEntries[0].entry.id);
                          setCallsign(verifiedHangarEntries[0].entry.callsign ?? '');
                          setCarrierCapacity(
                            verifiedHangarEntries[0].template.defaultCarrierCapacity ?? 0,
                          );
                        }
                      }}
                      className={`font-mono-tech rounded-[2px] px-2.5 py-1 text-[10px] font-semibold uppercase transition ${
                        shipPickerSource === 'hangar'
                          ? 'bg-[#89A7C7] text-[#121316]'
                          : 'text-[#8B929E] hover:text-[#E6E8EC]'
                      }`}
                    >
                      My Hangar ({verifiedHangarEntries.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShipPickerSource('all');
                        setPickedHangarEntryId(null);
                      }}
                      className={`font-mono-tech rounded-[2px] px-2.5 py-1 text-[10px] font-semibold uppercase transition ${
                        shipPickerSource === 'all'
                          ? 'bg-[#9DA938] text-[#121316]'
                          : 'text-[#8B929E] hover:text-[#E6E8EC]'
                      }`}
                    >
                      All Verified Hulls ({verifiedShips.length})
                    </button>
                  </div>
                  <span className="font-mono-tech text-[9px] text-[#6E7685] uppercase">
                    SORTED BY MANUFACTURER
                  </span>
                </div>

                {/* Type-to-search filter */}
                <div className="relative mb-2">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6E7685]" />
                  <input
                    type="text"
                    autoFocus
                    placeholder={
                      shipPickerSource === 'hangar'
                        ? 'Search your hangar ships, callsigns, or notes...'
                        : 'Type to search (e.g. drake, polaris, hornet, miner...)'
                    }
                    value={shipSearch}
                    onChange={(e) => {
                      const val = e.target.value;
                      setShipSearch(val);
                      const q = val.trim().toLowerCase();
                      if (shipPickerSource === 'hangar') {
                        const firstMatch = verifiedHangarEntries.find(
                          ({ entry, template }) =>
                            !q ||
                            formatManufacturerShipName(template).toLowerCase().includes(q) ||
                            (entry.callsign || '').toLowerCase().includes(q) ||
                            (entry.notes || '').toLowerCase().includes(q) ||
                            template.roleTags.some((r) => r.toLowerCase().includes(q)),
                        );
                        if (firstMatch) {
                          setPickedTemplateId(firstMatch.template.id);
                          setPickedHangarEntryId(firstMatch.entry.id);
                          setCallsign(firstMatch.entry.callsign ?? '');
                          setCarrierCapacity(firstMatch.template.defaultCarrierCapacity ?? 0);
                        }
                      } else {
                        const firstMatch = verifiedShips.find(
                          (t) =>
                            !q ||
                            formatManufacturerShipName(t).toLowerCase().includes(q) ||
                            t.roleTags.some((r) => r.toLowerCase().includes(q)),
                        );
                        if (firstMatch) {
                          setPickedTemplateId(firstMatch.id);
                          setPickedHangarEntryId(null);
                          setCarrierCapacity(firstMatch.defaultCarrierCapacity ?? 0);
                        }
                      }
                    }}
                    className="ref-input w-full py-1.5 pr-2 pl-8 text-xs"
                  />
                </div>

                {/* Taller scrollable ship list */}
                <div className="max-h-72 space-y-1 overflow-y-auto rounded-[2px] border border-[#2C3340] bg-[#111317] p-1.5 sm:max-h-80">
                  {shipPickerSource === 'hangar' ? (
                    filteredHangarEntries.length === 0 ? (
                      <div className="font-mono-tech space-y-1.5 py-6 text-center text-[10px] text-[#6E7685]">
                        <div>
                          {verifiedHangarEntries.length === 0
                            ? myHangarShips.length > 0
                              ? 'Your Hangar ships are still pending verification in Ops Planner.'
                              : 'No ships in your Hangar yet.'
                            : `No hangar ships match "${shipSearch}".`}
                        </div>
                        <button
                          type="button"
                          onClick={() => setShipPickerSource('all')}
                          className="text-[#DCE67A] underline hover:text-white"
                        >
                          Switch to All Verified Hulls ({verifiedShips.length})
                        </button>
                      </div>
                    ) : (
                      filteredHangarEntries.map(({ entry, template }) => {
                        const active = pickedHangarEntryId
                          ? pickedHangarEntryId === entry.id
                          : pickedTemplateId === template.id;
                        return (
                          <button
                            key={entry.id}
                            type="button"
                            onClick={() => {
                              setPickedTemplateId(template.id);
                              setPickedHangarEntryId(entry.id);
                              setCallsign(entry.callsign ?? '');
                              setCarrierCapacity(template.defaultCarrierCapacity ?? 0);
                            }}
                            className={`flex w-full items-center gap-2.5 rounded-[2px] border px-2.5 py-2 text-left transition ${
                              active
                                ? 'border-[#89A7C7] bg-[#1D242E]'
                                : 'border-transparent bg-transparent hover:border-[#3B4352] hover:bg-[#171A20]'
                            }`}
                          >
                            <img
                              src={template.wireframeUrl}
                              alt=""
                              className="h-8 w-11 shrink-0 object-contain opacity-90"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate text-xs font-semibold text-[#ECEEF2]">
                                  {formatManufacturerShipName(template)}
                                </span>
                                {entry.callsign && (
                                  <span className="font-mono-tech text-[10px] text-[#DCE67A]">
                                    &ldquo;{entry.callsign}&rdquo;
                                  </span>
                                )}
                              </div>
                              <div className="font-mono-tech truncate text-[9px] text-[#6E7685]">
                                {template.pins.length} station
                                {template.pins.length === 1 ? '' : 's'} ·{' '}
                                {template.roleTags.join(', ')}
                                {entry.notes ? ` · ${entry.notes}` : ''}
                              </div>
                            </div>
                            {active && <Check className="h-3.5 w-3.5 shrink-0 text-[#89A7C7]" />}
                          </button>
                        );
                      })
                    )
                  ) : filteredVerifiedShips.length === 0 ? (
                    <div className="font-mono-tech py-6 text-center text-[10px] text-[#6E7685]">
                      No verified ships match &ldquo;{shipSearch}&rdquo;.
                    </div>
                  ) : (
                    filteredVerifiedShips.map((tpl) => {
                      const active = tpl.id === pickedTemplateId;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => {
                            setPickedTemplateId(tpl.id);
                            setPickedHangarEntryId(null);
                            setCarrierCapacity(tpl.defaultCarrierCapacity ?? 0);
                          }}
                          className={`flex w-full items-center gap-2.5 rounded-[2px] border px-2.5 py-1.5 text-left transition ${
                            active
                              ? 'border-[#9DA938] bg-[#21252D]'
                              : 'border-transparent bg-transparent hover:border-[#3B4352] hover:bg-[#171A20]'
                          }`}
                        >
                          <img
                            src={tpl.wireframeUrl}
                            alt=""
                            className="h-7 w-9 shrink-0 object-contain opacity-90"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-semibold text-[#ECEEF2]">
                              {formatManufacturerShipName(tpl)}
                            </div>
                            <div className="font-mono-tech truncate text-[9px] text-[#6E7685]">
                              {tpl.pins.length} station{tpl.pins.length === 1 ? '' : 's'} ·{' '}
                              {tpl.roleTags.join(', ')}
                            </div>
                          </div>
                          {(orgShipCounts[tpl.id] ?? 0) > 0 && (
                            <span className="font-mono-tech shrink-0 rounded-[2px] border border-[#89A7C7]/35 bg-[#89A7C7]/12 px-1.5 py-0.5 text-[9px] text-[#89A7C7]">
                              ORG ×{orgShipCounts[tpl.id]}
                            </span>
                          )}
                          {active && <Check className="h-3.5 w-3.5 shrink-0 text-[#9DA938]" />}
                        </button>
                      );
                    })
                  )}
                </div>

                {currentUser.isAdmin && pendingShipCount > 0 && (
                  <p className="font-mono-tech mt-1.5 text-[10px] text-[#F2A679]">
                    {pendingShipCount} additional ship{pendingShipCount === 1 ? '' : 's'} waiting
                    in Admin Ship &amp; Pin Editor (Pending Verification).
                  </p>
                )}
              </div>

              <div>
                <label className="font-mono-tech mb-1 block text-[10px] text-[#8B929E] uppercase">
                  Ship Callsign / Nickname (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. UEES Vanguard, Viper-2"
                  value={callsign}
                  onChange={(e) => setCallsign(e.target.value)}
                  className="ref-input w-full px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="font-mono-tech mb-1 block text-[10px] text-[#8B929E] uppercase">
                    Ship Carrying Capacity (Hangar)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={12}
                    value={carrierCapacity}
                    onChange={(e) => setCarrierCapacity(Number(e.target.value))}
                    className="ref-input w-full px-3 py-1.5 text-sm"
                  />
                  <span className="font-mono-tech text-[9px] text-[#6E7685]">
                    0 = not a carrier (Polaris: 1, Idris/Liberator: 3)
                  </span>
                </div>

                {activeEvent.ships.some((s) => (s.carrierCapacity ?? 0) > 0) && (
                  <div>
                    <label className="font-mono-tech mb-1 block text-[10px] text-[#8B929E] uppercase">
                      Embark on Carrier (Optional)
                    </label>
                    <select
                      value={attachToCarrierId}
                      onChange={(e) => setAttachToCarrierId(e.target.value)}
                      className="ref-input w-full px-2.5 py-1.5 text-xs"
                    >
                      <option value="" className="bg-[#121316]">
                        Independent (Free Flying)
                      </option>
                      {activeEvent.ships
                        .filter((s) => (s.carrierCapacity ?? 0) > 0)
                        .map((c) => {
                          const cTpl = shipTemplates.find((t) => t.id === c.shipTemplateId);
                          const used = activeEvent.ships.filter(
                            (x) => x.attachedToShipId === c.id,
                          ).length;
                          return (
                            <option key={c.id} value={c.id} className="bg-[#121316]">
                              {c.callsign || cTpl?.name} ({used}/{c.carrierCapacity} docked)
                            </option>
                          );
                        })}
                    </select>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddShipOpen(false)}
                  className="ref-btn-steel font-mono-tech px-3 py-1.5 text-[10px] uppercase"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="ref-btn-olive font-mono-tech px-4 py-1.5 text-[10px] uppercase"
                >
                  Deploy Ship
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Standalone Squad Bucket Modal */}
      {addSquadOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="ref-panel w-full max-w-md overflow-hidden shadow-2xl">
            <div className="ref-strip">
              <span>// ADD STANDALONE SQUAD BUCKET</span>
              <button
                type="button"
                onClick={() => setAddSquadOpen(false)}
                className="text-[#B8C0CC] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAddSquadSubmit} className="space-y-3 p-4">
              <div>
                <label className="font-mono-tech mb-1.5 block text-[10px] text-[#8B929E] uppercase">
                  Squad Type (Sets Corner Emblem)
                </label>
                <TeamTypeSelector value={squadType} onChange={setSquadType} />
              </div>
              <div>
                <label className="font-mono-tech mb-1 block text-[10px] text-[#8B929E] uppercase">
                  Squad / Bucket Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Assault Squad, Ground Recon, Medics"
                  value={squadName}
                  onChange={(e) => setSquadName(e.target.value)}
                  className="ref-input w-full px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="font-mono-tech mb-1 block text-[10px] text-[#8B929E] uppercase">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Meet at Seraphim, transport sorted on the day"
                  value={squadDesc}
                  onChange={(e) => setSquadDesc(e.target.value)}
                  className="ref-input w-full px-3 py-2 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-mono-tech mb-1 block text-[10px] text-[#8B929E] uppercase">
                    Min Players
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={squadMin}
                    onChange={(e) => setSquadMin(Number(e.target.value))}
                    className="ref-input w-full px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="font-mono-tech mb-1 block text-[10px] text-[#8B929E] uppercase">
                    Max (blank = any)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    placeholder="Any"
                    value={squadMax}
                    onChange={(e) => setSquadMax(e.target.value)}
                    className="ref-input w-full px-3 py-1.5 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddSquadOpen(false)}
                  className="ref-btn-steel font-mono-tech px-3 py-1.5 text-[10px] uppercase"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="ref-btn-olive font-mono-tech px-4 py-1.5 text-[10px] uppercase"
                >
                  Create Squad Bucket
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Pilot Role-Switch Confirmation Modal */}
      {pilotConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs">
          <div className="ref-panel w-full max-w-lg overflow-hidden border-[#C86428] shadow-2xl">
            <div className="ref-strip bg-[#4A2D22]">
              <span className="inline-flex items-center gap-1.5 text-[#FFD4B8]">
                <AlertTriangle className="h-3.5 w-3.5 text-[#F2A679]" />
                // CONFIRM ROLE CHANGE — CURRENTLY PILOTING
              </span>
              <button
                type="button"
                onClick={() => setPilotConfirm(null)}
                className="text-[#B8C0CC] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4 p-5">
              <p className="text-sm text-[#E6E8EC]">
                You are currently the <strong className="text-[#9DA938]">Pilot</strong> of{' '}
                <strong className="text-[#F2A679]">
                  {pilotedTemplateName}
                  {pilotConfirm.pilotedShip.callsign
                    ? ` "${pilotConfirm.pilotedShip.callsign}"`
                    : ''}
                </strong>
                . Switching roles will vacate your pilot seat.
              </p>
              <p className="text-xs leading-relaxed text-[#9BA3B0]">
                Do you want to <strong>remove your ship</strong> from the operation (any crew on
                board will be returned to Attending / Unassigned and notified), or{' '}
                <strong>keep the ship in the event</strong> so a mate can claim the Pilot seat and
                fly it?
              </p>

              <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setPilotConfirm(null)}
                  className="ref-btn-steel font-mono-tech px-3 py-2 text-[10px] uppercase"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => resolvePilotConfirm(false)}
                  className="ref-btn-olive font-mono-tech px-3.5 py-2 text-[10px] uppercase"
                >
                  Keep Ship in Event & Switch
                </button>
                <button
                  type="button"
                  onClick={() => resolvePilotConfirm(true)}
                  className="ref-btn-crimson font-mono-tech px-3.5 py-2 text-[10px] uppercase"
                >
                  Remove Ship & Switch
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Op Manifest Card Modal (Copy PNG / Download PNG / Copy Discord Text) */}
      {manifestCard && (
        <OpManifestModal card={manifestCard} onClose={() => setManifestCard(null)} />
      )}
    </div>
  );
}

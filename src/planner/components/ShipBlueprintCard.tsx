import { useState } from 'react';
import {
  Anchor,
  Check,
  Lock,
  Plus,
  Trash2,
  Unlock,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  EventShip,
  EventShipSlot,
  ShipPin,
  ShipRoleTag,
  ShipTemplate,
  TeamType,
} from '../types/planner';
import { TeamTypeCornerEmblem, TeamTypeInlineIcon, TeamTypeSelector } from './TeamTypeIcon';

interface ShipBlueprintCardProps {
  template: ShipTemplate;
  /** If omitted, renders in preview mode (used in Admin Pin Editor) */
  eventShip?: EventShip;
  /** 'compact' = clean fleet overview with green check-ticks; 'detailed' = full exploded callouts */
  mode: 'compact' | 'detailed';
  /** Set true in standalone previews (Admin Editor) so container reserves callout margins */
  reserveCalloutSpace?: boolean;
  currentUserId?: string;
  tentativeUserIds?: Set<string>;
  canManageShip?: boolean;
  isSelected?: boolean;
  isDimmed?: boolean;
  onSelectShip?: () => void;
  onCollapseShip?: () => void;
  onClaimOrLeaveSlot?: (slotId: string) => void;
  onToggleSlotClosed?: (slotId: string) => void;
  onSetAllSlotsClosed?: (closeAll: boolean) => void;
  onAddCustomTeam?: (
    label: string,
    min: number,
    max: number,
    teamType: TeamType,
    description?: string,
  ) => void;
  onRemoveCustomTeam?: (slotId: string) => void;
  onRemoveShip?: () => void;
  /** Carrier info for ships that carry others OR ships embarked on a carrier */
  embarkedShipLabels?: string[];
  parentCarrierLabel?: string;
  availableCarriers?: { id: string; label: string; used: number; capacity: number }[];
  onSetCarrierAttachment?: (carrierShipId?: string) => void;
}

interface PositionedPin {
  pin: ShipPin;
  slot?: EventShipSlot;
  side: 'left' | 'right';
  dotX: number;
  dotY: number;
  lineY: number;
}

/**
 * 6-tier ship & vehicle visual scale hierarchy:
 * Capital > Middle Ship > Fighter > Snub > Ground Vehicle > Hoverbike (smallest)
 * Note: Hoverbike, Vehicle, and Snub are checked BEFORE general role tags (Miner/Medical/Gunship)
 * so ground vehicles (Ursa Medivac, ROC, Nova Tank) always render smaller than ships, and
 * hoverbikes (Pulse, Dragonfly) render smaller again!
 * When embarked/assigned to a carrier hangar, craft step down one tier smaller.
 */
export function getShipVisualScale(roleTags: ShipRoleTag[], isEmbarked = false): number {
  let tier: 'capital' | 'middle' | 'fighter' | 'snub' | 'vehicle' | 'hoverbike' = 'middle';
  if (roleTags.includes('Hoverbike')) {
    tier = 'hoverbike';
  } else if (roleTags.includes('Vehicle')) {
    tier = 'vehicle';
  } else if (roleTags.includes('Snub')) {
    tier = 'snub';
  } else if (roleTags.includes('Capital')) {
    tier = 'capital';
  } else if (
    roleTags.includes('Gunship') ||
    roleTags.includes('Freighter') ||
    roleTags.includes('Dropship') ||
    roleTags.includes('Salvager') ||
    roleTags.includes('Miner') ||
    roleTags.includes('Medical') ||
    roleTags.includes('Support')
  ) {
    tier = 'middle';
  } else if (roleTags.includes('Fighter')) {
    tier = 'fighter';
  }

  if (!isEmbarked) {
    if (tier === 'capital') return 1.45;
    if (tier === 'middle') return 1.0;
    if (tier === 'fighter') return 0.72;
    if (tier === 'snub') return 0.56;
    if (tier === 'vehicle') return 0.48;
    return 0.38; // hoverbike
  }

  // Embarked in a carrier hangar: step smaller again
  if (tier === 'capital') return 1.0;
  if (tier === 'middle') return 0.7;
  if (tier === 'fighter') return 0.52;
  if (tier === 'snub') return 0.42;
  if (tier === 'vehicle') return 0.36;
  return 0.3; // hoverbike
}

export function getShipHullDimensions(
  roleTags: ShipRoleTag[],
  isEmbarked = false,
): { hullW: number; hullH: number } {
  const scale = getShipVisualScale(roleTags, isEmbarked);
  const hullW = Math.round(300 * scale);
  const hullH = Math.round((hullW * 3) / 4); // Exact 4:3 aspect ratio matching Pin Editor
  return { hullW, hullH };
}

const CALLOUT_COL_W = 186;
const CALLOUT_GAP = 22;

function computeTightCalloutLayout(
  pins: ShipPin[],
  slots: EventShipSlot[] | undefined,
  hullW: number,
  hullH: number,
) {
  const sortedByY = [...pins].sort((a, b) => a.y - b.y);
  const leftPins: ShipPin[] = [];
  const rightPins: ShipPin[] = [];

  for (const pin of sortedByY) {
    if (pin.x < 48) {
      leftPins.push(pin);
    } else if (pin.x > 52) {
      rightPins.push(pin);
    } else {
      if (leftPins.length <= rightPins.length) {
        leftPins.push(pin);
      } else {
        rightPins.push(pin);
      }
    }
  }

  const leftPad = leftPins.length > 0 ? CALLOUT_COL_W + CALLOUT_GAP : 0;
  const rightPad = rightPins.length > 0 ? CALLOUT_COL_W + CALLOUT_GAP : 0;
  const stageW = leftPad + hullW + rightPad;
  // Ensure enough vertical room for stacked callout labels even on compact fighters
  const maxSideCount = Math.max(leftPins.length, rightPins.length);
  const minStageH = Math.max(hullH, maxSideCount * 54 + 32);
  const stageH = minStageH;
  const hullOffsetY = Math.round((stageH - hullH) / 2);

  const placeSide = (list: ShipPin[], side: 'left' | 'right'): PositionedPin[] => {
    const count = list.length;
    if (count === 0) return [];
    const padTop = 32;
    const padBottom = 26;
    const usableH = stageH - padTop - padBottom;

    return list.map((pin, idx) => {
      const dotX = leftPad + (pin.x / 100) * hullW;
      const dotY = hullOffsetY + (pin.y / 100) * hullH;
      const lineY =
        count === 1
          ? Math.max(padTop, Math.min(stageH - padBottom, dotY))
          : padTop + (idx / (count - 1)) * usableH;

      const slot = slots?.find((s) => s.kind === 'pin' && s.pinId === pin.id);
      return { pin, slot, side, dotX, dotY, lineY };
    });
  };

  return {
    leftPad,
    rightPad,
    stageW,
    stageH,
    hullOffsetY,
    callouts: [...placeSide(leftPins, 'left'), ...placeSide(rightPins, 'right')],
  };
}

export function ShipBlueprintCard({
  template,
  eventShip,
  mode,
  reserveCalloutSpace = false,
  currentUserId,
  tentativeUserIds,
  canManageShip = false,
  isSelected = false,
  isDimmed = false,
  onSelectShip,
  onCollapseShip,
  onClaimOrLeaveSlot,
  onToggleSlotClosed,
  onSetAllSlotsClosed,
  onAddCustomTeam,
  onRemoveCustomTeam,
  onRemoveShip,
  embarkedShipLabels = [],
  parentCarrierLabel,
  availableCarriers = [],
  onSetCarrierAttachment,
}: ShipBlueprintCardProps) {
  const [addingTeam, setAddingTeam] = useState(false);
  const [teamLabel, setTeamLabel] = useState('');
  const [teamType, setTeamType] = useState<TeamType>('Hangar');
  const [teamDesc, setTeamDesc] = useState('');
  const [teamMin, setTeamMin] = useState(1);
  const [teamMax, setTeamMax] = useState(3);

  const slots = eventShip?.slots;
  const pinSlots = slots?.filter((s) => s.kind === 'pin') ?? [];
  const customTeams = slots?.filter((s) => s.kind === 'custom_team') ?? [];

  const openCapacity = slots
    ? slots.filter((s) => !s.isClosed).reduce((acc, s) => acc + s.max, 0)
    : template.pins.length;
  const filledCount = slots
    ? slots.filter((s) => !s.isClosed).reduce((acc, s) => acc + s.assignees.length, 0)
    : 0;
  const allLocked = Boolean(slots && slots.length > 0 && slots.every((s) => s.isClosed));
  const hasOpenSeats = !allLocked && filledCount < openCapacity;

  const isEmbarked = Boolean(eventShip?.attachedToShipId);
  const { hullW, hullH } = getShipHullDimensions(template.roleTags, isEmbarked);
  const layout = computeTightCalloutLayout(template.pins, slots, hullW, hullH);

  const handleCreateTeam = (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamLabel.trim() || !onAddCustomTeam) return;
    onAddCustomTeam(
      teamLabel.trim(),
      teamMin,
      Math.max(teamMin, teamMax),
      teamType,
      teamDesc.trim() || undefined,
    );
    setTeamLabel('');
    setTeamType('Hangar');
    setTeamDesc('');
    setTeamMin(1);
    setTeamMax(3);
    setAddingTeam(false);
  };

  // Root box ALWAYS matches the exact hull dimensions (unless reserveCalloutSpace=true in Admin preview).
  // That means toggling compact <-> detailed NEVER shifts or jiggles neighboring ships!
  const outerStyle = reserveCalloutSpace
    ? {
        width: layout.stageW,
        height: layout.stageH + 40,
        paddingLeft: layout.leftPad,
        paddingTop: 32 + layout.hullOffsetY,
      }
    : { width: hullW, height: hullH };

  return (
    <div style={outerStyle} className="relative overflow-visible select-none">
      {/* Hull Anchor Box — stays at the EXACT same world pixel in both compact and detailed mode */}
      <div
        style={{ width: hullW, height: hullH }}
        onClick={(e) => {
          e.stopPropagation();
          if (mode === 'compact') onSelectShip?.();
        }}
        role={mode === 'compact' ? 'button' : undefined}
        tabIndex={mode === 'compact' ? 0 : undefined}
        onKeyDown={(e) => {
          if (mode === 'compact' && (e.key === 'Enter' || e.key === ' ')) onSelectShip?.();
        }}
        className={`group relative transition-opacity duration-200 ${
          mode === 'compact' ? 'cursor-pointer' : ''
        } ${isDimmed ? 'opacity-35 hover:opacity-85' : 'opacity-100'}`}
      >
        <img
          src={template.wireframeUrl}
          alt={template.name}
          draggable={false}
          className={`h-full w-full object-contain transition duration-200 ${
            mode === 'detailed' || isSelected
              ? 'drop-shadow-[0_0_16px_rgba(56,189,248,0.42)]'
              : 'drop-shadow-[0_0_11px_rgba(56,189,248,0.26)] group-hover:scale-[1.03] group-hover:drop-shadow-[0_0_18px_rgba(157,169,56,0.48)]'
          }`}
        />

        {/* COMPACT MODE: Green circle check-ticks over filled seats + minimal caption */}
        {mode === 'compact' && (
          <>
            {template.pins.map((pin) => {
              const slot = pinSlots.find((s) => s.pinId === pin.id);
              const isClosed = slot?.isClosed ?? false;
              const assignee = slot?.assignees[0];
              const isFilled = Boolean(assignee);
              const isTentative = Boolean(assignee && tentativeUserIds?.has(assignee.userId));
              if (isClosed) return null;

              return (
                <span
                  key={pin.id}
                  title={
                    isFilled
                      ? `${pin.label}: ${assignee?.username}${isTentative ? ' (Tentative)' : ''}`
                      : `${pin.label}: Open (click ship to inspect)`
                  }
                  style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
                  className={`absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full ${
                    isTentative
                      ? 'font-mono-tech h-4 w-4 border border-[#E9D5FF] bg-[#9333EA]/90 text-[9px] font-bold text-white shadow-[0_0_9px_rgba(168,85,247,0.9)]'
                      : isFilled
                        ? 'h-4 w-4 border border-[#DCE67A] bg-[#22C55E]/90 text-[#09120C] shadow-[0_0_8px_rgba(34,197,94,0.85)]'
                        : 'h-3 w-3 border-[1.5px] border-[#F2A679] bg-[#121419]/80 shadow-[0_0_7px_rgba(200,100,40,0.8)]'
                  }`}
                >
                  {isTentative ? '?' : isFilled ? <Check className="h-2.5 w-2.5 stroke-[3]" /> : null}
                </span>
              );
            })}

            <div className="pointer-events-none absolute top-full left-1/2 mt-1 w-max -translate-x-1/2 text-center">
              <div className="font-display text-xs font-semibold tracking-[0.18em] text-[#D8DCE4] uppercase transition group-hover:text-[#DCE67A]">
                {template.name}
              </div>
              {eventShip?.callsign && (
                <div className="font-mono-tech text-[9px] tracking-[0.12em] text-[#6E7685] uppercase">
                  {eventShip.callsign}
                </div>
              )}
              {parentCarrierLabel && (
                <div className="font-mono-tech mt-0.5 inline-flex items-center gap-1 rounded-[2px] border border-[#38BDF8]/40 bg-[#0D1622]/90 px-1.5 py-px text-[8px] font-semibold tracking-wider text-[#7DD3FC] uppercase">
                  <Anchor className="h-2.5 w-2.5" />
                  Aboard {parentCarrierLabel}
                </div>
              )}
              {eventShip?.carrierCapacity ? (
                <div className="font-mono-tech mt-0.5 text-[8px] tracking-wider text-[#9DA938] uppercase">
                  HANGAR: {embarkedShipLabels.length}/{eventShip.carrierCapacity} EMBARKED
                </div>
              ) : null}
              {allLocked && (
                <div className="font-mono-tech mt-0.5 inline-flex items-center gap-1 rounded-[2px] border border-[#525D70] bg-[#181B22]/90 px-1.5 py-px text-[8px] font-semibold tracking-wider text-[#8B929E] uppercase">
                  <Lock className="h-2 w-2" />
                  SEATS LOCKED
                </div>
              )}
            </div>
          </>
        )}

        {/* DETAILED MODE: Tight, zero-jiggle callout overlay anchored directly to the hull */}
        {mode === 'detailed' && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              left: -layout.leftPad,
              top: -layout.hullOffsetY,
              width: layout.stageW,
              height: layout.stageH,
            }}
            className="pointer-events-none absolute z-20"
          >
            {/* Tight Floating Header directly above the callout span */}
            <div
              style={{ width: layout.stageW }}
              className="pointer-events-auto absolute -top-7 left-0 flex items-center justify-between gap-3 px-1"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="font-display truncate text-xs font-semibold tracking-[0.15em] text-[#ECEEF2] uppercase">
                  {template.name}
                </span>
                {eventShip?.callsign && (
                  <span className="font-mono-tech shrink-0 text-[10px] text-[#9DA938]">
                    &ldquo;{eventShip.callsign}&rdquo;
                  </span>
                )}
              </div>

              {eventShip && (
                <div className="flex shrink-0 items-center gap-1.5">
                  {eventShip.carrierCapacity ? (
                    <span className="font-mono-tech rounded-[2px] border border-[#38BDF8]/40 bg-[#0E1824]/90 px-1.5 py-0.5 text-[9px] text-[#7DD3FC]">
                      HANGAR {embarkedShipLabels.length}/{eventShip.carrierCapacity}
                    </span>
                  ) : null}
                  {canManageShip && onSetCarrierAttachment && availableCarriers.length > 0 && (
                    <select
                      aria-label="Embark on carrier"
                      value={eventShip.attachedToShipId ?? ''}
                      onChange={(e) => onSetCarrierAttachment(e.target.value || undefined)}
                      title="Attach / embark this ship onto a carrier"
                      className="font-mono-tech max-w-[140px] cursor-pointer rounded-[2px] border border-[#38BDF8]/45 bg-[#121720] px-1.5 py-0.5 text-[9px] text-[#BAE6FD] focus:outline-none"
                    >
                      <option value="" className="bg-[#121316]">
                        Free Flying
                      </option>
                      {availableCarriers.map((c) => (
                        <option key={c.id} value={c.id} className="bg-[#121316]">
                          Dock: {c.label} ({c.used}/{c.capacity})
                        </option>
                      ))}
                    </select>
                  )}
                  <span
                    className={`font-mono-tech text-[10px] font-bold ${
                      hasOpenSeats ? 'text-[#F2A679]' : 'text-[#22C55E]'
                    }`}
                  >
                    {filledCount}/{openCapacity}
                  </span>
                  {canManageShip && onSetAllSlotsClosed && (
                    <button
                      type="button"
                      onClick={() => onSetAllSlotsClosed(!allLocked)}
                      title={
                        allLocked
                          ? 'Unlock all seats on this ship'
                          : 'Lock down all seats (including Pilot) so others cannot claim them'
                      }
                      className={`font-mono-tech inline-flex items-center gap-1 rounded-[2px] border px-1.5 py-0.5 text-[9px] uppercase transition ${
                        allLocked
                          ? 'border-[#C86428] bg-[#C86428]/20 text-[#FFD4B8] hover:bg-[#C86428]/35'
                          : 'border-[#3B4352]/80 bg-[#14171D]/90 text-[#B8C0CC] hover:border-[#C86428] hover:text-[#F2A679]'
                      }`}
                    >
                      {allLocked ? (
                        <>
                          <Unlock className="h-2.5 w-2.5" />
                          Unlock All
                        </>
                      ) : (
                        <>
                          <Lock className="h-2.5 w-2.5" />
                          Lock All
                        </>
                      )}
                    </button>
                  )}
                  {canManageShip && !addingTeam && (
                    <button
                      type="button"
                      onClick={() => setAddingTeam(true)}
                      title="Add onboard team slot"
                      className="font-mono-tech inline-flex items-center gap-0.5 rounded-[2px] border border-[#3B4352]/80 bg-[#14171D]/90 px-1.5 py-0.5 text-[9px] text-[#B8C0CC] uppercase hover:border-[#9DA938] hover:text-[#DCE67A]"
                    >
                      <Plus className="h-2.5 w-2.5" />
                      Team
                    </button>
                  )}
                  {canManageShip && onRemoveShip && (
                    <button
                      type="button"
                      onClick={onRemoveShip}
                      title="Remove ship"
                      className="rounded-[2px] border border-[#963830]/70 bg-[#963830]/25 p-1 text-[#F09A93] hover:bg-[#963830]/55 hover:text-white"
                    >
                      <Trash2 className="h-2.5 w-2.5" />
                    </button>
                  )}
                  {onCollapseShip && (
                    <button
                      type="button"
                      onClick={onCollapseShip}
                      title="Collapse (Esc)"
                      className="rounded-[2px] border border-[#3B4352]/80 bg-[#14171D]/90 p-1 text-[#8B929E] hover:border-[#E6E8EC] hover:text-white"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* SVG Leader Lines + Underlines + Hull Dots */}
            <svg
              width={layout.stageW}
              height={layout.stageH}
              viewBox={`0 0 ${layout.stageW} ${layout.stageH}`}
              className="pointer-events-none absolute inset-0"
            >
              {layout.callouts.map((item) => {
                const isLeft = item.side === 'left';
                const isClosed = item.slot?.isClosed ?? false;
                const assignee = item.slot?.assignees[0];
                const isFilled = Boolean(assignee);
                const isTentative = Boolean(assignee && tentativeUserIds?.has(assignee.userId));
                const isMe = Boolean(currentUserId && assignee?.userId === currentUserId);

                const strokeColor = isClosed
                  ? '#464F5E'
                  : isTentative
                    ? '#A855F7'
                    : isMe
                      ? '#B5C244'
                      : isFilled
                        ? '#22C55E'
                        : '#C86428';

                const lineStartX = isLeft ? 4 : layout.stageW - CALLOUT_COL_W - 4;
                const lineEndX = isLeft ? CALLOUT_COL_W + 4 : layout.stageW - 4;
                const elbowX = isLeft ? lineEndX + 12 : lineStartX - 12;

                return (
                  <g key={item.pin.id}>
                    <polyline
                      points={`${item.dotX},${item.dotY} ${elbowX},${item.lineY} ${isLeft ? lineEndX : lineStartX},${item.lineY}`}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={isClosed ? '1' : '1.3'}
                      strokeDasharray={isClosed ? '3 3' : isTentative ? '6 3' : undefined}
                      opacity={isClosed ? 0.45 : 0.92}
                    />
                    <line
                      x1={lineStartX}
                      y1={item.lineY}
                      x2={lineEndX}
                      y2={item.lineY}
                      stroke={strokeColor}
                      strokeWidth={isClosed ? '1' : '1.5'}
                      strokeDasharray={isTentative ? '5 3' : undefined}
                      opacity={isClosed ? 0.45 : 1}
                    />
                    <circle
                      cx={item.dotX}
                      cy={item.dotY}
                      r="5.5"
                      fill="rgba(12,14,18,0.85)"
                      stroke={strokeColor}
                      strokeWidth="1.25"
                    />
                    <circle cx={item.dotX} cy={item.dotY} r="2.6" fill={strokeColor} />
                  </g>
                );
              })}
            </svg>

            {/* Interactive Callout Overlays */}
            {layout.callouts.map((item) => {
              const isLeft = item.side === 'left';
              const slot = item.slot;
              const isClosed = slot?.isClosed ?? false;
              const assignee = slot?.assignees[0];
              const isMe = Boolean(currentUserId && assignee?.userId === currentUserId);
              const isPreview = !eventShip;

              const boxLeft = isLeft ? 4 : layout.stageW - CALLOUT_COL_W - 4;

              return (
                <div
                  key={`label-${item.pin.id}`}
                  style={{
                    left: boxLeft,
                    top: item.lineY - 24,
                    width: CALLOUT_COL_W,
                  }}
                  className={`pointer-events-auto absolute flex flex-col ${
                    isLeft ? 'items-start text-left' : 'items-end text-right'
                  }`}
                >
                  <div className="flex h-[22px] w-full items-end justify-between gap-1 pb-0.5">
                    {isPreview ? (
                      <span
                        className={`font-mono-tech w-full truncate text-[10px] font-semibold tracking-wide uppercase ${
                          item.pin.isPilot ? 'text-[#22C55E]' : 'text-[#F2A679]/90'
                        } ${isLeft ? 'text-left' : 'text-right'}`}
                      >
                        {item.pin.isPilot ? '[ AUTO: PILOT ]' : '[ OPEN SLOT ]'}
                      </span>
                    ) : isClosed ? (
                      <span
                        className={`font-mono-tech w-full truncate text-[10px] tracking-wider text-[#6E7685] uppercase line-through ${
                          isLeft ? 'text-left' : 'text-right'
                        }`}
                      >
                        CLOSED
                      </span>
                    ) : assignee ? (
                      <button
                        type="button"
                        disabled={!isMe}
                        onClick={() => {
                          if (slot && isMe) onClaimOrLeaveSlot?.(slot.id);
                        }}
                        title={
                          isMe
                            ? 'Click to leave this seat'
                            : `${assignee.username}${tentativeUserIds?.has(assignee.userId) ? ' (Tentative)' : ''}`
                        }
                        className={`font-mono-tech w-full truncate text-[11px] font-bold transition ${
                          isLeft ? 'text-left' : 'text-right'
                        } ${
                          tentativeUserIds?.has(assignee.userId)
                            ? isMe
                              ? 'cursor-pointer text-[#D8B4FE] hover:text-[#F3E8FF]'
                              : 'cursor-default text-[#C084FC]'
                            : isMe
                              ? 'cursor-pointer text-[#DCE67A] hover:text-[#F2A679]'
                              : 'cursor-default text-[#E6E8EC]'
                        }`}
                      >
                        {assignee.username}
                        {tentativeUserIds?.has(assignee.userId) ? ' [TENT]' : isMe ? ' (YOU)' : ''}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (slot) onClaimOrLeaveSlot?.(slot.id);
                        }}
                        className={`font-mono-tech flex w-full cursor-pointer items-center gap-1 rounded-[2px] px-1 py-0.5 text-[10px] font-bold tracking-wider text-[#F2A679] uppercase transition hover:bg-[#C86428]/25 hover:text-[#FFD4B8] ${
                          isLeft ? 'justify-start' : 'justify-end'
                        }`}
                      >
                        <UserPlus className="h-3 w-3 shrink-0" />
                        <span>{item.pin.isPilot ? 'CLAIM PILOT' : 'SIGN UP'}</span>
                      </button>
                    )}
                  </div>

                  <div className="h-[4px]" />

                  <div
                    className={`flex w-full items-center gap-1 pt-0.5 ${
                      isLeft ? 'flex-row justify-between' : 'flex-row-reverse justify-between'
                    }`}
                  >
                    <span
                      className={`font-mono-tech truncate text-[10px] font-semibold tracking-[0.08em] uppercase ${
                        isClosed ? 'text-[#525D70]' : 'text-[#9BA3B0]'
                      }`}
                    >
                      {item.pin.label}
                    </span>

                    {!isPreview && canManageShip && slot && (
                      <button
                        type="button"
                        onClick={() => onToggleSlotClosed?.(slot.id)}
                        title={
                          isClosed
                            ? 'Reopen station'
                            : 'Lock / close station (prevents signups)'
                        }
                        className="shrink-0 rounded-[2px] p-0.5 text-[#6E7685] transition hover:bg-[#262C36] hover:text-[#E6E8EC]"
                      >
                        {isClosed ? (
                          <Unlock className="h-2.5 w-2.5" />
                        ) : (
                          <Lock className="h-2.5 w-2.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Ship-Attached Onboard Teams floating cleanly below the stage */}
            {eventShip && (customTeams.length > 0 || addingTeam) && (
              <div className="pointer-events-auto absolute top-full left-1/2 mt-2 w-max max-w-[520px] -translate-x-1/2 space-y-2">
                {customTeams.length > 0 && (
                  <div className="flex flex-wrap justify-center gap-2">
                    {customTeams.map((team) => {
                      const isMeInTeam = Boolean(
                        currentUserId && team.assignees.some((a) => a.userId === currentUserId),
                      );
                      const isFull = team.assignees.length >= team.max;
                      const meetsMin = team.assignees.length >= team.min;

                      return (
                        <div
                          key={team.id}
                          className="relative min-w-[245px] max-w-[280px] rounded-[2px] border border-[#3B4352]/75 bg-[#14171D]/90 px-2.5 py-2 shadow-lg backdrop-blur-xs"
                        >
                          <div className="absolute -top-3.5 -right-3">
                            <TeamTypeCornerEmblem type={team.teamType ?? 'Hangar'} size="sm" />
                          </div>
                          <div className="mb-1 flex items-start justify-between gap-2 pr-7">
                            <div className="min-w-0">
                              <div className="font-mono-tech flex items-center gap-1 truncate text-[10px] font-semibold text-[#E6E8EC] uppercase">
                                <TeamTypeInlineIcon type={team.teamType ?? 'Hangar'} />
                                <span className="truncate">{team.label}</span>
                              </div>
                              {team.description && (
                                <p className="mt-0.5 text-[10px] leading-snug text-[#8B929E]">
                                  {team.description}
                                </p>
                              )}
                              <div className="font-mono-tech mt-0.5 text-[9px] text-[#8B929E]">
                                {team.teamType ?? 'Hangar'} · {team.min}–{team.max} SLOTS ·{' '}
                                <span className={meetsMin ? 'text-[#22C55E]' : 'text-[#F2A679]'}>
                                  {team.assignees.length}/{team.max}
                                </span>
                              </div>
                            </div>
                          </div>
                          <div className="mb-1.5 flex items-center justify-end gap-1">
                            {isMeInTeam ? (
                              <button
                                type="button"
                                onClick={() => onClaimOrLeaveSlot?.(team.id)}
                                className="ref-btn-crimson font-mono-tech px-2 py-0.5 text-[9px] uppercase"
                              >
                                Leave
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isFull}
                                onClick={() => onClaimOrLeaveSlot?.(team.id)}
                                className="ref-btn-olive font-mono-tech px-2 py-0.5 text-[9px] uppercase disabled:opacity-40"
                              >
                                {isFull ? 'Full' : 'Join'}
                              </button>
                            )}
                            {canManageShip && onRemoveCustomTeam && (
                              <button
                                type="button"
                                onClick={() => onRemoveCustomTeam(team.id)}
                                title="Remove team slot"
                                className="p-0.5 text-[#6E7685] hover:text-[#DF857D]"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-1">
                            {team.assignees.length === 0 ? (
                              <span className="font-mono-tech text-[9px] text-[#6E7685]">Open</span>
                            ) : (
                              team.assignees.map((a) => {
                                const isTent = tentativeUserIds?.has(a.userId);
                                return (
                                  <span
                                    key={a.userId}
                                    className={`font-mono-tech rounded-[2px] border px-1.5 py-0.5 text-[9px] ${
                                      isTent
                                        ? 'border-[#A855F7]/70 bg-[#9333EA]/20 text-[#D8B4FE]'
                                        : a.userId === currentUserId
                                          ? 'border-[#9DA938] bg-[#9DA938]/20 text-[#DCE67A]'
                                          : 'border-[#3B4352] bg-[#131519] text-[#D3D8E0]'
                                    }`}
                                  >
                                    {a.username}
                                    {isTent ? ' (TENT)' : ''}
                                  </span>
                                );
                              })
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {addingTeam && (
                  <form
                    onSubmit={handleCreateTeam}
                    className="w-[360px] space-y-2 rounded-[2px] border border-[#C86428]/70 bg-[#121419]/95 p-3 shadow-xl"
                  >
                    <div>
                      <label className="font-mono-tech mb-1 block text-[9px] text-[#8B929E] uppercase">
                        Team Type
                      </label>
                      <TeamTypeSelector value={teamType} onChange={setTeamType} />
                    </div>
                    <div className="flex gap-2">
                      <div className="min-w-[150px] flex-1">
                        <label className="font-mono-tech mb-1 block text-[9px] text-[#8B929E] uppercase">
                          Onboard Team Name *
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. Hangar Deck Crew"
                          value={teamLabel}
                          onChange={(e) => setTeamLabel(e.target.value)}
                          className="ref-input w-full px-2 py-1 text-xs"
                        />
                      </div>
                      <div className="w-14">
                        <label className="font-mono-tech mb-1 block text-[9px] text-[#8B929E] uppercase">
                          Min
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={20}
                          value={teamMin}
                          onChange={(e) => setTeamMin(Number(e.target.value))}
                          className="ref-input w-full px-2 py-1 text-xs"
                        />
                      </div>
                      <div className="w-14">
                        <label className="font-mono-tech mb-1 block text-[9px] text-[#8B929E] uppercase">
                          Max
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={30}
                          value={teamMax}
                          onChange={(e) => setTeamMax(Number(e.target.value))}
                          className="ref-input w-full px-2 py-1 text-xs"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="font-mono-tech mb-1 block text-[9px] text-[#8B929E] uppercase">
                        Short Description (Optional)
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Re-arm, refuel, and launch embarked fighters"
                        value={teamDesc}
                        onChange={(e) => setTeamDesc(e.target.value)}
                        className="ref-input w-full px-2 py-1 text-xs"
                      />
                    </div>
                    <div className="flex justify-end gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => setAddingTeam(false)}
                        className="ref-btn-steel font-mono-tech px-2.5 py-1 text-[10px] uppercase"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="ref-btn-olive font-mono-tech px-3 py-1 text-[10px] uppercase"
                      >
                        Add Team
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

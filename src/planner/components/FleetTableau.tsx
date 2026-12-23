import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minus, Plus, Rocket, RotateCcw, Trash2, Users } from 'lucide-react';
import type { EventShip, EventSquad, PlannerEvent, ShipTemplate, TeamType } from '../types/planner';
import { getShipHullDimensions, ShipBlueprintCard } from './ShipBlueprintCard';
import { TeamTypeCornerEmblem, TeamTypeInlineIcon } from './TeamTypeIcon';

interface FleetTableauProps {
  event: PlannerEvent;
  shipTemplates: ShipTemplate[];
  currentUserId: string;
  isHostOrAdmin: boolean;
  disablePersistLayout?: boolean;
  onClaimOrLeaveSlot: (eventShipId: string, slotId: string) => void;
  onToggleSlotClosed: (eventShipId: string, slotId: string) => void;
  onSetAllSlotsClosed: (eventShipId: string, closeAll: boolean) => void;
  onAddCustomTeam: (
    eventShipId: string,
    label: string,
    min: number,
    max: number,
    teamType: TeamType,
    description?: string,
  ) => void;
  onRemoveCustomTeam: (eventShipId: string, slotId: string) => void;
  onRemoveShip: (eventShipId: string) => void;
  onSetCarrierAttachment: (eventShipId: string, carrierShipId?: string) => void;
  onJoinOrLeaveSquad: (squadId: string) => void;
  onRemoveSquad: (squadId: string) => void;
  onOpenAddShip: () => void;
  onOpenAddSquad: () => void;
}

type ZoomDetailOverride = 'auto' | 'compact' | 'detailed';

interface ShipAnchor {
  ship: EventShip;
  template: ShipTemplate;
  /** Top-left world coordinates of the hull box */
  x: number;
  y: number;
  /** Center world coordinates of the hull box (used for smooth camera centering) */
  cx: number;
  cy: number;
  hullW: number;
  hullH: number;
}

interface SquadAnchor {
  squad: EventSquad;
  x: number;
  y: number;
  cx: number;
  cy: number;
  width: number;
  height: number;
}

interface FormationBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const SQUAD_W = 350;
const SQUAD_H = 185;

/**
 * Computes unified, compact world-space formation anchors for BOTH ships and
 * standalone squad buckets so squads tuck cleanly next to ships in open row
 * space instead of falling off the bottom, plus exact bounding box for auto-fit!
 */
type LocalPositionsMap = Record<string, { x: number; y: number }>;

function loadLocalPositions(eventId: string): LocalPositionsMap {
  try {
    const raw = localStorage.getItem(`orgforge_planner_layout_v1:${eventId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as LocalPositionsMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveLocalPositions(eventId: string, map: LocalPositionsMap): void {
  try {
    if (Object.keys(map).length === 0) {
      localStorage.removeItem(`orgforge_planner_layout_v1:${eventId}`);
    } else {
      localStorage.setItem(`orgforge_planner_layout_v1:${eventId}`, JSON.stringify(map));
    }
  } catch {
    // Ignore storage quota errors
  }
}

interface LayoutRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function rectsOverlap(a: LayoutRect, b: LayoutRect, margin: number): boolean {
  return !(
    a.x + a.w + margin <= b.x ||
    b.x + b.w + margin <= a.x ||
    a.y + a.h + margin <= b.y ||
    b.y + b.h + margin <= a.y
  );
}

/**
 * Finds the snuggest non-overlapping position adjacent to existing placed items.
 * Works seamlessly whether existing ships were auto-placed OR manually dragged.
 */
function findSnugPlacement(
  itemW: number,
  itemH: number,
  placedRects: LayoutRect[],
  gapX: number,
  gapY: number,
  maxRowWidth: number,
  startX: number,
  startY: number,
  preferredAnchor?: LayoutRect,
): { x: number; y: number } {
  if (placedRects.length === 0) {
    return { x: startX, y: startY };
  }

  let curMinX = Infinity;
  let curMinY = Infinity;
  let curMaxX = -Infinity;
  let curMaxY = -Infinity;
  for (const r of placedRects) {
    curMinX = Math.min(curMinX, r.x);
    curMinY = Math.min(curMinY, r.y);
    curMaxX = Math.max(curMaxX, r.x + r.w);
    curMaxY = Math.max(curMaxY, r.y + r.h);
  }
  const clusterCx = (curMinX + curMaxX) / 2;
  const clusterCy = (curMinY + curMaxY) / 2;

  const candidates: { x: number; y: number; priority: number }[] = [];

  // Embarked ships strongly prefer sitting immediately to the right of their carrier
  if (preferredAnchor) {
    const p = preferredAnchor;
    candidates.push(
      { x: Math.round(p.x + p.w + gapX), y: Math.round(p.y + (p.h - itemH) / 2), priority: 0 },
      { x: Math.round(p.x + p.w + gapX), y: Math.round(p.y), priority: 1 },
      { x: Math.round(p.x + p.w + gapX), y: Math.round(p.y + p.h - itemH), priority: 2 },
      { x: Math.round(p.x), y: Math.round(p.y + p.h + gapY), priority: 3 },
      { x: Math.round(p.x + p.w / 2 - itemW / 2), y: Math.round(p.y + p.h + gapY), priority: 3 },
    );
  }

  for (const r of placedRects) {
    const midY = Math.round(r.y + (r.h - itemH) / 2);
    // Right of existing item (aligned top & vertically centered)
    candidates.push(
      { x: Math.round(r.x + r.w + gapX), y: midY, priority: 10 },
      { x: Math.round(r.x + r.w + gapX), y: Math.round(r.y), priority: 11 },
      // Below existing item (aligned left & centered)
      { x: Math.round(r.x), y: Math.round(r.y + r.h + gapY), priority: 14 },
      { x: Math.round(r.x + (r.w - itemW) / 2), y: Math.round(r.y + r.h + gapY), priority: 15 },
      // Left of existing item (only if cluster has room)
      { x: Math.round(r.x - itemW - gapX), y: midY, priority: 20 },
    );
  }

  // Fallback below the entire cluster aligned with cluster left edge
  candidates.push({ x: Math.round(curMinX), y: Math.round(curMaxY + gapY), priority: 30 });

  const clearance = Math.min(gapX, gapY) - 6;
  let best: { x: number; y: number } | null = null;
  let bestScore = Infinity;

  for (const cand of candidates) {
    const testRect: LayoutRect = { x: cand.x, y: cand.y, w: itemW, h: itemH };
    if (placedRects.some((r) => rectsOverlap(testRect, r, clearance))) continue;

    const nextMinX = Math.min(curMinX, cand.x);
    const nextMinY = Math.min(curMinY, cand.y);
    const nextMaxX = Math.max(curMaxX, cand.x + itemW);
    const nextMaxY = Math.max(curMaxY, cand.y + itemH);
    const nextW = nextMaxX - nextMinX;
    const nextH = nextMaxY - nextMinY;

    // Penalize overly wide single rows beyond maxRowWidth so fleet wraps cleanly
    const widthOverflowPenalty = nextW > maxRowWidth ? (nextW - maxRowWidth) * 1400 : 0;

    // Prefer tight bounding area + closeness to preferredAnchor (or cluster center)
    const refX = preferredAnchor ? preferredAnchor.x + preferredAnchor.w + itemW / 2 : clusterCx;
    const refY = preferredAnchor ? preferredAnchor.y + preferredAnchor.h / 2 : clusterCy;
    const dist = Math.hypot(cand.x + itemW / 2 - refX, cand.y + itemH / 2 - refY);

    const score =
      nextW * nextH +
      dist * 180 +
      cand.priority * 4000 +
      widthOverflowPenalty;

    if (score < bestScore) {
      bestScore = score;
      best = { x: cand.x, y: cand.y };
    }
  }

  return best ?? { x: Math.round(curMinX), y: Math.round(curMaxY + gapY) };
}

function computeFormationLayout(
  ships: EventShip[],
  squads: EventSquad[],
  shipTemplates: ShipTemplate[],
  expandedSpacing = false,
  localPositions: LocalPositionsMap = {},
): {
  anchors: ShipAnchor[];
  squadAnchors: SquadAnchor[];
  bounds: FormationBounds;
} {
  const anchors: ShipAnchor[] = [];
  const squadAnchors: SquadAnchor[] = [];

  const gapX = expandedSpacing ? 420 : 24;
  const gapY = expandedSpacing ? 175 : 34;
  const startX = expandedSpacing ? 220 : 44;
  const startY = expandedSpacing ? 76 : 40;
  const maxRowWidth = expandedSpacing ? 2100 : 960;

  // Order ships so embarked craft always pack tightly right next to their parent carrier
  const shipById = new Map(ships.map((s) => [s.id, s]));
  const orderedShips: EventShip[] = [];
  const placed = new Set<string>();
  for (const s of ships) {
    if (s.attachedToShipId && shipById.has(s.attachedToShipId)) continue;
    if (placed.has(s.id)) continue;
    placed.add(s.id);
    orderedShips.push(s);
    for (const child of ships) {
      if (child.attachedToShipId === s.id && !placed.has(child.id)) {
        placed.add(child.id);
        orderedShips.push(child);
      }
    }
  }
  for (const s of ships) {
    if (!placed.has(s.id)) orderedShips.push(s);
  }

  if (expandedSpacing) {
    // Wide callout grid mode
    let cursorX = startX;
    let cursorY = startY;
    let rowMaxH = 0;

    for (const ship of orderedShips) {
      const template = shipTemplates.find((t) => t.id === ship.shipTemplateId);
      if (!template) continue;
      const isEmbarked = Boolean(ship.attachedToShipId);
      const { hullW, hullH } = getShipHullDimensions(template.roleTags, isEmbarked);
      const itemTotalH = hullH + 46;

      if (cursorX > startX && cursorX + hullW > maxRowWidth) {
        cursorX = startX;
        cursorY += rowMaxH + gapY;
        rowMaxH = 0;
      }

      anchors.push({
        ship,
        template,
        x: cursorX,
        y: cursorY,
        cx: cursorX + hullW / 2,
        cy: cursorY + hullH / 2,
        hullW,
        hullH,
      });

      cursorX += hullW + gapX;
      rowMaxH = Math.max(rowMaxH, itemTotalH);
    }

    for (const squad of squads) {
      if (cursorX > startX && cursorX + SQUAD_W > maxRowWidth) {
        cursorX = startX;
        cursorY += rowMaxH + gapY;
        rowMaxH = 0;
      }
      const yOffset = rowMaxH > SQUAD_H ? Math.round((rowMaxH - SQUAD_H) / 2) : 0;
      squadAnchors.push({
        squad,
        x: cursorX,
        y: cursorY + yOffset,
        cx: cursorX + SQUAD_W / 2,
        cy: cursorY + yOffset + SQUAD_H / 2,
        width: SQUAD_W,
        height: SQUAD_H,
      });
      cursorX += SQUAD_W + gapX;
      rowMaxH = Math.max(rowMaxH, SQUAD_H);
    }
  } else {
    // Snug cluster-aware packing: honor custom dragged positions first, then tuck
    // any newly added ships/squads right beside the existing cluster!
    const placedRects: LayoutRect[] = [];
    const anchorByShipId = new Map<string, ShipAnchor>();
    const squadById = new Map<string, SquadAnchor>();

    // Pass 1: Place items that already have user-dragged localPositions
    for (const ship of orderedShips) {
      const custom = localPositions[ship.id];
      if (!custom) continue;
      const template = shipTemplates.find((t) => t.id === ship.shipTemplateId);
      if (!template) continue;
      const isEmbarked = Boolean(ship.attachedToShipId);
      const { hullW, hullH } = getShipHullDimensions(template.roleTags, isEmbarked);
      const anchor: ShipAnchor = {
        ship,
        template,
        x: custom.x,
        y: custom.y,
        cx: custom.x + hullW / 2,
        cy: custom.y + hullH / 2,
        hullW,
        hullH,
      };
      anchorByShipId.set(ship.id, anchor);
      placedRects.push({ x: custom.x, y: custom.y, w: hullW, h: hullH + 46 });
    }

    for (const squad of squads) {
      const custom = localPositions[squad.id];
      if (!custom) continue;
      const sa: SquadAnchor = {
        squad,
        x: custom.x,
        y: custom.y,
        cx: custom.x + SQUAD_W / 2,
        cy: custom.y + SQUAD_H / 2,
        width: SQUAD_W,
        height: SQUAD_H,
      };
      squadById.set(squad.id, sa);
      placedRects.push({ x: custom.x, y: custom.y, w: SQUAD_W, h: SQUAD_H });
    }

    // Pass 2: Snugly pack all remaining (unpositioned / newly added) ships
    for (const ship of orderedShips) {
      if (anchorByShipId.has(ship.id)) continue;
      const template = shipTemplates.find((t) => t.id === ship.shipTemplateId);
      if (!template) continue;
      const isEmbarked = Boolean(ship.attachedToShipId);
      const { hullW, hullH } = getShipHullDimensions(template.roleTags, isEmbarked);
      const itemTotalH = hullH + 46;

      const parentAnchor = ship.attachedToShipId
        ? anchorByShipId.get(ship.attachedToShipId)
        : undefined;
      const preferredRect = parentAnchor
        ? {
            x: parentAnchor.x,
            y: parentAnchor.y,
            w: parentAnchor.hullW,
            h: parentAnchor.hullH + 46,
          }
        : undefined;

      const pos = findSnugPlacement(
        hullW,
        itemTotalH,
        placedRects,
        gapX,
        gapY,
        maxRowWidth,
        startX,
        startY,
        preferredRect,
      );

      const anchor: ShipAnchor = {
        ship,
        template,
        x: pos.x,
        y: pos.y,
        cx: pos.x + hullW / 2,
        cy: pos.y + hullH / 2,
        hullW,
        hullH,
      };
      anchorByShipId.set(ship.id, anchor);
      placedRects.push({ x: pos.x, y: pos.y, w: hullW, h: itemTotalH });
    }

    // Pass 3: Snugly pack all remaining squads
    for (const squad of squads) {
      if (squadById.has(squad.id)) continue;
      const pos = findSnugPlacement(
        SQUAD_W,
        SQUAD_H,
        placedRects,
        gapX,
        gapY,
        maxRowWidth,
        startX,
        startY,
      );
      const sa: SquadAnchor = {
        squad,
        x: pos.x,
        y: pos.y,
        cx: pos.x + SQUAD_W / 2,
        cy: pos.y + SQUAD_H / 2,
        width: SQUAD_W,
        height: SQUAD_H,
      };
      squadById.set(squad.id, sa);
      placedRects.push({ x: pos.x, y: pos.y, w: SQUAD_W, h: SQUAD_H });
    }

    // Preserve deterministic render order
    for (const ship of orderedShips) {
      const a = anchorByShipId.get(ship.id);
      if (a) anchors.push(a);
    }
    for (const squad of squads) {
      const s = squadById.get(squad.id);
      if (s) squadAnchors.push(s);
    }
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const a of anchors) {
    minX = Math.min(minX, a.x);
    minY = Math.min(minY, a.y);
    maxX = Math.max(maxX, a.x + a.hullW);
    maxY = Math.max(maxY, a.y + a.hullH + 54);
  }
  for (const s of squadAnchors) {
    minX = Math.min(minX, s.x);
    minY = Math.min(minY, s.y - 20);
    maxX = Math.max(maxX, s.x + s.width + 20);
    maxY = Math.max(maxY, s.y + s.height + 16);
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 800;
    maxY = 500;
  }

  return { anchors, squadAnchors, bounds: { minX, minY, maxX, maxY } };
}

export function FleetTableau({
  event,
  shipTemplates,
  currentUserId,
  isHostOrAdmin,
  disablePersistLayout = false,
  onClaimOrLeaveSlot,
  onToggleSlotClosed,
  onSetAllSlotsClosed,
  onAddCustomTeam,
  onRemoveCustomTeam,
  onRemoveShip,
  onSetCarrierAttachment,
  onJoinOrLeaveSquad,
  onRemoveSquad,
  onOpenAddShip,
  onOpenAddSquad,
}: FleetTableauProps) {
  const [zoom, setZoom] = useState(0.88);
  const [pan, setPan] = useState({ x: 40, y: 36 });
  const [isPanning, setIsPanning] = useState(false);
  const [smoothCamera, setSmoothCamera] = useState(false);
  const [detailOverride, setDetailOverride] = useState<ZoomDetailOverride>('auto');
  const [focusedShipId, setFocusedShipId] = useState<string | null>(null);
  const [localPositions, setLocalPositions] = useState<LocalPositionsMap>(() =>
    disablePersistLayout ? {} : loadLocalPositions(event.id),
  );
  const [draggingItemId, setDraggingItemId] = useState<string | null>(null);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const panStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);
  const itemDragRef = useRef<{
    id: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);
  const suppressNextClickRef = useRef(false);
  const didDragRef = useRef(false);
  const preFocusCameraRef = useRef<{ zoom: number; pan: { x: number; y: number } } | null>(null);
  const transformRef = useRef({ zoom, pan });
  transformRef.current = { zoom, pan };

  useEffect(() => {
    if (disablePersistLayout) return;
    saveLocalPositions(event.id, localPositions);
  }, [event.id, localPositions, disablePersistLayout]);

  const tentativeUserIds = useMemo(
    () => new Set(event.attendees.filter((a) => a.status === 'tentative').map((a) => a.userId)),
    [event.attendees],
  );

  const restorePreFocusCamera = useCallback(() => {
    setSmoothCamera(true);
    setFocusedShipId(null);
    if (preFocusCameraRef.current) {
      setZoom(preFocusCameraRef.current.zoom);
      setPan(preFocusCameraRef.current.pan);
      preFocusCameraRef.current = null;
    } else {
      setZoom(event.ships.length > 3 ? 0.72 : 0.88);
      setPan({ x: 40, y: 36 });
    }
  }, [event.ships.length]);

  const { anchors, squadAnchors, bounds } = useMemo(
    () =>
      computeFormationLayout(
        event.ships,
        event.squads,
        shipTemplates,
        detailOverride === 'detailed',
        localPositions,
      ),
    [event.ships, event.squads, shipTemplates, detailOverride, localPositions],
  );

  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;

  /** Fits and centers the entire fleet + squad formation cleanly inside the viewport */
  const fitFormationToViewport = useCallback(
    (
      animate = true,
      overrideBounds?: { minX: number; minY: number; maxX: number; maxY: number },
    ) => {
      const el = viewportRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const b = overrideBounds ?? boundsRef.current;
      const contentW = Math.max(200, b.maxX - b.minX);
      const contentH = Math.max(200, b.maxY - b.minY);
      const padX = 56;
      const padY = 48;

      const scaleX = (rect.width - padX * 2) / contentW;
      const scaleY = (rect.height - padY * 2) / contentH;
      const fitZoom = Math.max(0.42, Math.min(0.96, Math.round(Math.min(scaleX, scaleY) * 100) / 100));

      const centerX = (b.minX + b.maxX) / 2;
      const centerY = (b.minY + b.maxY) / 2;
      const nextPanX = Math.round(rect.width / 2 - centerX * fitZoom);
      const nextPanY = Math.round(rect.height / 2 - centerY * fitZoom);

      setSmoothCamera(animate);
      setZoom(fitZoom);
      setPan({ x: nextPanX, y: nextPanY });
    },
    [],
  );

  // Auto-fit the tableau whenever switching events or adding/removing ships & squads (when not inspecting a ship)
  useEffect(() => {
    if (focusedShipId) return;
    const raf = requestAnimationFrame(() => fitFormationToViewport(true));
    return () => cancelAnimationFrame(raf);
  }, [event.id, event.ships.length, event.squads.length, focusedShipId, fitFormationToViewport]);

  // Escape key collapses any focused ship back to default/last camera view
  useEffect(() => {
    if (!focusedShipId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        restorePreFocusCamera();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusedShipId, restorePreFocusCamera]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const handleNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setSmoothCamera(false);

      const rect = el.getBoundingClientRect();
      const cursorX = e.clientX - rect.left;
      const cursorY = e.clientY - rect.top;

      const { zoom: oldZoom, pan: oldPan } = transformRef.current;
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      const nextZoom = Math.max(0.35, Math.min(1.85, Math.round(oldZoom * factor * 100) / 100));
      if (nextZoom === oldZoom) return;

      const worldX = (cursorX - oldPan.x) / oldZoom;
      const worldY = (cursorY - oldPan.y) / oldZoom;
      const nextPanX = cursorX - worldX * nextZoom;
      const nextPanY = cursorY - worldY * nextZoom;

      setZoom(nextZoom);
      setPan({ x: nextPanX, y: nextPanY });

      if (nextZoom < 0.82) {
        setFocusedShipId(null);
      }
    };

    el.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleNativeWheel);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input, select, form')) return;
    setSmoothCamera(false);
    setIsPanning(true);
    didDragRef.current = false;
    panStartRef.current = { x: e.clientX, y: e.clientY, origX: pan.x, origY: pan.y };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (itemDragRef.current) {
      const drag = itemDragRef.current;
      const dxClient = e.clientX - drag.startClientX;
      const dyClient = e.clientY - drag.startClientY;
      if (!drag.moved && Math.hypot(dxClient, dyClient) > 5) {
        drag.moved = true;
        setDraggingItemId(drag.id);
      }
      if (drag.moved) {
        const currentZoom = transformRef.current.zoom || 1;
        const nextX = Math.round(drag.origX + dxClient / currentZoom);
        const nextY = Math.round(drag.origY + dyClient / currentZoom);
        setLocalPositions((prev) => ({ ...prev, [drag.id]: { x: nextX, y: nextY } }));
      }
      return;
    }

    if (!isPanning || !panStartRef.current) return;
    const dx = e.clientX - panStartRef.current.x;
    const dy = e.clientY - panStartRef.current.y;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      didDragRef.current = true;
    }
    setPan({ x: panStartRef.current.origX + dx, y: panStartRef.current.origY + dy });
  };

  const stopPan = () => {
    if (itemDragRef.current) {
      if (itemDragRef.current.moved) {
        suppressNextClickRef.current = true;
        setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 60);
      }
      itemDragRef.current = null;
      setDraggingItemId(null);
    }
    setIsPanning(false);
    panStartRef.current = null;
  };

  const startItemDrag = (
    e: React.PointerEvent,
    id: string,
    currentX: number,
    currentY: number,
  ) => {
    if ((e.target as HTMLElement).closest('button, input, select, form')) return;
    e.stopPropagation();
    setSmoothCamera(false);
    itemDragRef.current = {
      id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: currentX,
      origY: currentY,
      moved: false,
    };
  };

  const handleFieldClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (didDragRef.current) return;
    if ((e.target as HTMLElement).closest('button, input, select, form')) return;
    if (focusedShipId) {
      restorePreFocusCamera();
    }
  };

  const handleResetView = () => {
    setFocusedShipId(null);
    preFocusCameraRef.current = null;
    setDetailOverride('auto');
    fitFormationToViewport(true);
  };

  /** Smoothly centers the camera onto the clicked ship and zooms in slightly */
  const handleFocusShip = (anchor: ShipAnchor) => {
    if (suppressNextClickRef.current) return;
    if (!focusedShipId) {
      preFocusCameraRef.current = { zoom, pan: { ...pan } };
    }
    setSmoothCamera(true);
    setFocusedShipId(anchor.ship.id);
    setDetailOverride('auto');

    const rect = viewportRef.current?.getBoundingClientRect();
    const targetZoom = Math.min(1.35, Math.max(Math.round(zoom * 1.16 * 100) / 100, 1.06));
    if (rect) {
      const targetPanX = rect.width / 2 - anchor.cx * targetZoom;
      const targetPanY = rect.height / 2 - anchor.cy * targetZoom;
      setZoom(targetZoom);
      setPan({ x: targetPanX, y: targetPanY });
    } else {
      setZoom(targetZoom);
    }
  };

  /**
   * Computes a smooth radial push-away offset for unfocused ships/squads so the
   * focused ship's expanded callout wings never overlap them, then slides them
   * cleanly back when unfocused.
   */
  const focusedAnchor = focusedShipId
    ? anchors.find((a) => a.ship.id === focusedShipId) ?? null
    : null;

  const computePushOffset = (targetCx: number, targetCy: number): { dx: number; dy: number } => {
    if (!focusedAnchor) return { dx: 0, dy: 0 };
    const vx = targetCx - focusedAnchor.cx;
    const vy = targetCy - focusedAnchor.cy;
    const dist = Math.hypot(vx, vy) || 1;

    // Push horizontally enough to clear the 208px callout wings + breathing room
    const pushX = Math.abs(vx) > 20 ? Math.sign(vx) * 230 : 0;
    const pushY = Math.abs(vy) > 20 ? Math.sign(vy) * 140 : (vy / dist) * 90;
    return { dx: Math.round(pushX), dy: Math.round(pushY) };
  };

  const resolveShipMode = (shipId: string): 'compact' | 'detailed' => {
    if (detailOverride === 'compact') return 'compact';
    if (detailOverride === 'detailed') return 'detailed';
    return focusedShipId === shipId ? 'detailed' : 'compact';
  };

  const hasContent = event.ships.length > 0 || event.squads.length > 0;
  const activeStatusLabel =
    detailOverride === 'detailed'
      ? 'ALL CALLOUTS'
      : focusedShipId
        ? 'SHIP FOCUSED (CLICK FIELD OR ESC TO COLLAPSE)'
        : 'FLEET OVERVIEW — CLICK ANY SHIP TO INSPECT';

  return (
    <div className="relative flex h-full min-h-0 flex-1 flex-col border border-[#525D70]/70 bg-[#17191E]">
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 pt-3 pb-1.5">
        <div className="ref-hatch-olive h-3.5 flex-1" />
        <span className="font-display shrink-0 text-base font-medium tracking-[0.12em] text-[#E6E8EC] uppercase">
          FLEET FIELD
        </span>
      </div>
      {/* Tableau Top Control Strip */}
      <div className="ref-strip z-10 shrink-0 flex-wrap">
        <div className="flex items-center gap-2">
          <span>// TACTICAL FLEET FIELD</span>
          <span className="rounded-[2px] bg-[#1D2027] px-1.5 py-0.5 text-[9px] text-[#9DA938]">
            {activeStatusLabel}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="hidden overflow-hidden rounded-[2px] border border-[#525D70] sm:flex">
            {(['auto', 'detailed'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setDetailOverride(m)}
                className={`px-2 py-0.5 text-[9px] uppercase transition ${
                  detailOverride === m
                    ? 'bg-[#9DA938] font-bold text-[#121316]'
                    : 'bg-[#1D2027] text-[#B8C0CC] hover:text-white'
                }`}
              >
                {m === 'detailed' ? 'All Callouts' : 'Dynamic'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setSmoothCamera(true);
              setZoom((z) => Math.max(0.35, Math.round((z - 0.15) * 100) / 100));
            }}
            title="Zoom out"
            className="ref-btn-steel p-1"
          >
            <Minus className="h-3 w-3" />
          </button>
          <span className="font-mono-tech w-10 text-center text-[10px] text-[#E6E8EC]">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => {
              setSmoothCamera(true);
              setZoom((z) => Math.min(1.85, Math.round((z + 0.15) * 100) / 100));
            }}
            title="Zoom in"
            className="ref-btn-steel p-1"
          >
            <Plus className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={handleResetView}
            title="Fit fleet to view"
            className="ref-btn-steel p-1"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
          {Object.keys(localPositions).length > 0 && (
            <button
              type="button"
              onClick={() => {
                setFocusedShipId(null);
                preFocusCameraRef.current = null;
                setLocalPositions({});
                const fresh = computeFormationLayout(
                  event.ships,
                  event.squads,
                  shipTemplates,
                  detailOverride === 'detailed',
                  {},
                );
                fitFormationToViewport(true, fresh.bounds);
              }}
              title="Reset your local dragged ship & squad arrangement"
              className="ref-btn-steel font-mono-tech inline-flex items-center gap-1 px-1.5 py-0.5 text-[9px] uppercase"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              Reset Layout
            </button>
          )}
        </div>
      </div>

      {/* Viewport-Locked Open Tactical Field */}
      <div
        ref={viewportRef}
        onClick={handleFieldClick}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={stopPan}
        onPointerLeave={stopPan}
        style={{
          background:
            'radial-gradient(ellipse at 50% 45%, #171B22 0%, #0E1014 62%, #080A0D 100%)',
        }}
        className={`relative min-h-0 flex-1 overflow-hidden ${
          isPanning ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, rgba(157, 169, 56, 0.2) 1px, transparent 0)',
            backgroundSize: '40px 40px',
          }}
        />

        {!hasContent ? (
          <div className="relative z-10 flex h-full flex-col items-center justify-center p-8 text-center">
            <Rocket className="mb-3 h-10 w-10 text-[#3B4352]" />
            <div className="font-display text-lg tracking-wider text-[#E6E8EC] uppercase">
              Open Fleet Field Ready
            </div>
            <p className="mt-1 max-w-md text-xs text-[#8B929E]">
              Deploy ships onto the field or open a standalone Assault / Ground Squad staging bucket
              for ship-less ops.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={onOpenAddShip}
                className="ref-btn-olive font-mono-tech inline-flex items-center gap-1.5 px-4 py-2 text-[11px] uppercase"
              >
                <Plus className="h-3.5 w-3.5" />
                Deploy Ship
              </button>
              {isHostOrAdmin && (
                <button
                  type="button"
                  onClick={onOpenAddSquad}
                  className="ref-btn-steel font-mono-tech inline-flex items-center gap-1.5 px-4 py-2 text-[11px] uppercase"
                >
                  <Users className="h-3.5 w-3.5 text-[#F2A679]" />
                  Add Squad Bucket
                </button>
              )}
            </div>
          </div>
        ) : (
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: '0 0',
              willChange: 'transform',
            }}
            className={`absolute top-0 left-0 ${
              smoothCamera ? 'transition-transform duration-300 ease-out' : ''
            }`}
          >
            {/* Subtle Architectural Carrier Bus hugging closely to the wireframes */}
            {anchors.some((a) => a.ship.attachedToShipId) && (
              <svg
                className="pointer-events-none absolute top-0 left-0 overflow-visible"
                width="1"
                height="1"
              >
                {anchors.map((parent) => {
                  const children = anchors.filter((c) => c.ship.attachedToShipId === parent.ship.id);
                  if (children.length === 0) return null;

                  const parentPush =
                    focusedAnchor && focusedAnchor.ship.id !== parent.ship.id
                      ? computePushOffset(parent.cx, parent.cy)
                      : { dx: 0, dy: 0 };

                  // Resolve child connection points right at the exact bottom edge of each embarked craft's ABOARD badge
                  const childPts = children
                    .map((child) => {
                      const childPush =
                        focusedAnchor && focusedAnchor.ship.id !== child.ship.id
                          ? computePushOffset(child.cx, child.cy)
                          : { dx: 0, dy: 0 };
                      const extraCaptionH =
                        (child.ship.callsign ? 14 : 0) + (child.ship.carrierCapacity ? 12 : 0);
                      return {
                        id: child.ship.id,
                        x: child.cx + childPush.dx,
                        y: child.y + child.hullH + 44 + extraCaptionH + childPush.dy,
                      };
                    })
                    .sort((a, b) => a.x - b.x);

                  const avgChildX =
                    childPts.reduce((acc, pt) => acc + pt.x, 0) / childPts.length;
                  const dir = avgChildX >= parent.cx + parentPush.dx ? 1 : -1;

                  // Start right along the lower-mid hull edge of the carrier (hugging the wireframe!)
                  const pX = parent.cx + dir * (parent.hullW * 0.22) + parentPush.dx;
                  const pY = parent.y + parent.hullH * 0.72 + parentPush.dy;

                  // Horizontal rail hugs tightly just beneath the embarked craft badges
                  const maxChildY = Math.max(...childPts.map((pt) => pt.y));
                  const busY = Math.max(pY + 14, maxChildY + 18);
                  const drop = Math.min(20, Math.max(10, busY - pY));
                  const stemEndX = pX + dir * drop;

                  const branches = childPts.map((pt) => {
                    const dy = Math.max(6, busY - pt.y);
                    const slant = Math.min(12, dy * 0.45);
                    const tapX = pt.x - dir * slant;
                    return { ...pt, tapX };
                  });

                  const railMinX = Math.min(stemEndX, ...branches.map((b) => b.tapX));
                  const railMaxX = Math.max(stemEndX, ...branches.map((b) => b.tapX));

                  const isAnyActive =
                    !focusedAnchor ||
                    focusedAnchor.ship.id === parent.ship.id ||
                    children.some((c) => c.ship.id === focusedAnchor.ship.id);

                  return (
                    <g
                      key={`bus-${parent.ship.id}`}
                      opacity={isAnyActive ? 0.48 : 0.14}
                      className="transition-opacity duration-300"
                    >
                      <line
                        x1={pX}
                        y1={pY}
                        x2={stemEndX}
                        y2={busY}
                        stroke="#6EA3C4"
                        strokeWidth="1.15"
                      />
                      <circle cx={pX} cy={pY} r="2.4" fill="#6EA3C4" />

                      <line
                        x1={railMinX}
                        y1={busY}
                        x2={railMaxX}
                        y2={busY}
                        stroke="#6EA3C4"
                        strokeWidth="1.15"
                      />

                      {branches.map((b) => (
                        <g key={`branch-${b.id}`}>
                          <line
                            x1={b.tapX}
                            y1={busY}
                            x2={b.x}
                            y2={b.y}
                            stroke="#6EA3C4"
                            strokeWidth="1.15"
                          />
                          <circle cx={b.tapX} cy={busY} r="1.6" fill="#6EA3C4" />
                          <circle
                            cx={b.x}
                            cy={b.y}
                            r="2.3"
                            fill="#0E1014"
                            stroke="#6EA3C4"
                            strokeWidth="1.15"
                          />
                        </g>
                      ))}
                    </g>
                  );
                })}
              </svg>
            )}

            {/* World-Anchored Ships (Unfocused ships smoothly slide away and fade while one is focused!) */}
            {anchors.map((anchor) => {
              const { ship, template } = anchor;
              const canManage = isHostOrAdmin || ship.ownerUserId === currentUserId;
              const mode = resolveShipMode(ship.id);
              const isFocused = focusedShipId === ship.id;
              const isDimmed = Boolean(focusedShipId && !isFocused && mode === 'compact');
              const push =
                focusedAnchor && !isFocused
                  ? computePushOffset(anchor.cx, anchor.cy)
                  : { dx: 0, dy: 0 };

              const embarkedShipLabels = event.ships
                .filter((s) => s.attachedToShipId === ship.id)
                .map((s) => {
                  const t = shipTemplates.find((tpl) => tpl.id === s.shipTemplateId);
                  return s.callsign || t?.name || 'Ship';
                });

              const parentCarrier = ship.attachedToShipId
                ? event.ships.find((s) => s.id === ship.attachedToShipId)
                : undefined;
              const parentCarrierLabel = parentCarrier
                ? parentCarrier.callsign ||
                  shipTemplates.find((t) => t.id === parentCarrier.shipTemplateId)?.name
                : undefined;

              const availableCarriers = event.ships
                .filter((s) => s.id !== ship.id && (s.carrierCapacity ?? 0) > 0)
                .map((c) => {
                  const cTpl = shipTemplates.find((t) => t.id === c.shipTemplateId);
                  const used = event.ships.filter((x) => x.attachedToShipId === c.id).length;
                  return {
                    id: c.id,
                    label: c.callsign || cTpl?.name || 'Carrier',
                    used,
                    capacity: c.carrierCapacity ?? 0,
                  };
                });

              return (
                <div
                  key={ship.id}
                  onPointerDown={(e) => {
                    if (mode === 'compact') startItemDrag(e, ship.id, anchor.x, anchor.y);
                  }}
                  style={{
                    left: anchor.x,
                    top: anchor.y,
                    transform: `translate(${push.dx}px, ${push.dy}px)`,
                  }}
                  className={`absolute ${
                    draggingItemId === ship.id
                      ? 'z-40 cursor-grabbing'
                      : 'transition-transform duration-300 ease-out'
                  } ${mode === 'detailed' ? 'z-30' : 'z-10'}`}
                >
                  <ShipBlueprintCard
                    template={template}
                    eventShip={ship}
                    mode={mode}
                    currentUserId={currentUserId}
                    tentativeUserIds={tentativeUserIds}
                    canManageShip={canManage}
                    isSelected={focusedShipId === ship.id}
                    isDimmed={isDimmed}
                    embarkedShipLabels={embarkedShipLabels}
                    parentCarrierLabel={parentCarrierLabel}
                    availableCarriers={availableCarriers}
                    onSetCarrierAttachment={(carrierId) =>
                      onSetCarrierAttachment(ship.id, carrierId)
                    }
                    onSelectShip={() => handleFocusShip(anchor)}
                    onCollapseShip={restorePreFocusCamera}
                    onClaimOrLeaveSlot={(slotId) => onClaimOrLeaveSlot(ship.id, slotId)}
                    onToggleSlotClosed={(slotId) => onToggleSlotClosed(ship.id, slotId)}
                    onSetAllSlotsClosed={(closeAll) => onSetAllSlotsClosed(ship.id, closeAll)}
                    onAddCustomTeam={(label, min, max, teamType, description) =>
                      onAddCustomTeam(ship.id, label, min, max, teamType, description)
                    }
                    onRemoveCustomTeam={(slotId) => onRemoveCustomTeam(ship.id, slotId)}
                    onRemoveShip={() => {
                      if (focusedShipId === ship.id) restorePreFocusCamera();
                      onRemoveShip(ship.id);
                    }}
                  />
                </div>
              );
            })}

            {/* Standalone Ground / Assault Squad Buckets packed cleanly into the formation */}
            {squadAnchors.map((sqAnchor) => {
              const push = focusedAnchor
                ? computePushOffset(sqAnchor.cx, sqAnchor.cy)
                : { dx: 0, dy: 0 };
              return (
                <div
                  key={sqAnchor.squad.id}
                  onPointerDown={(e) => startItemDrag(e, sqAnchor.squad.id, sqAnchor.x, sqAnchor.y)}
                  style={{
                    left: sqAnchor.x,
                    top: sqAnchor.y,
                    transform: `translate(${push.dx}px, ${push.dy}px)`,
                  }}
                  className={`absolute cursor-grab active:cursor-grabbing ${
                    draggingItemId === sqAnchor.squad.id
                      ? 'z-40'
                      : 'transition-all duration-300 ease-out'
                  } ${focusedAnchor ? 'z-10 opacity-30 hover:opacity-85' : 'z-10 opacity-100'}`}
                >
                  <SquadStagingBucket
                    squad={sqAnchor.squad}
                    currentUserId={currentUserId}
                    tentativeUserIds={tentativeUserIds}
                    canManage={isHostOrAdmin || sqAnchor.squad.createdByUserId === currentUserId}
                    onJoinOrLeave={() => onJoinOrLeaveSquad(sqAnchor.squad.id)}
                    onRemove={() => onRemoveSquad(sqAnchor.squad.id)}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function SquadStagingBucket({
  squad,
  currentUserId,
  tentativeUserIds,
  canManage,
  onJoinOrLeave,
  onRemove,
}: {
  squad: EventSquad;
  currentUserId: string;
  tentativeUserIds: Set<string>;
  canManage: boolean;
  onJoinOrLeave: () => void;
  onRemove: () => void;
}) {
  const isMe = squad.assignees.some((a) => a.userId === currentUserId);
  const isFull = squad.max !== null && squad.assignees.length >= squad.max;
  const meetsMin = squad.assignees.length >= squad.min;
  const targetLabel = squad.max === null ? `${squad.min}–any` : `${squad.min}–${squad.max}`;

  return (
    <div
      data-tour="planner-squad"
      onClick={(e) => e.stopPropagation()}
      className="relative w-[360px] rounded-[2px] border border-dashed border-[#C86428]/55 bg-[#12151B]/80 p-4 pt-3.5 backdrop-blur-xs select-none"
    >
      {/* Type-specific Holographic Emblem perched cleanly at the top-right corner */}
      <div className="pointer-events-none absolute -top-5 -right-4">
        <TeamTypeCornerEmblem type={squad.teamType} size="lg" />
      </div>

      <div className="mb-2 flex items-start justify-between gap-2 pr-12">
        <div className="min-w-0">
          <div className="font-mono-tech flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.12em] text-[#F2A679] uppercase">
            <TeamTypeInlineIcon type={squad.teamType} />
            {squad.teamType} SQUAD
          </div>
          <div className="font-display mt-0.5 text-base font-semibold tracking-wider text-[#ECEEF2] uppercase">
            {squad.name}
          </div>
          {squad.description && (
            <p className="mt-0.5 text-[11px] leading-snug text-[#8B929E]">{squad.description}</p>
          )}
        </div>
      </div>

      <div className="mb-2.5 flex items-center justify-between border-y border-[#262C36] py-1.5">
        <span className="font-mono-tech text-[10px] text-[#8B929E]">
          TARGET: {targetLabel} ·{' '}
          <strong className={meetsMin ? 'text-[#22C55E]' : 'text-[#F2A679]'}>
            {squad.assignees.length}
            {squad.max !== null ? `/${squad.max}` : ''} STAGED
          </strong>
        </span>

        <div className="flex items-center gap-1.5">
          {isMe ? (
            <button
              type="button"
              onClick={onJoinOrLeave}
              className="ref-btn-crimson font-mono-tech px-2.5 py-1 text-[10px] uppercase"
            >
              Leave Squad
            </button>
          ) : (
            <button
              type="button"
              disabled={isFull}
              onClick={onJoinOrLeave}
              className="ref-btn-olive font-mono-tech px-2.5 py-1 text-[10px] uppercase disabled:opacity-40"
            >
              {isFull ? 'Full' : 'Join Squad'}
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={onRemove}
              title="Remove squad bucket"
              className="p-1 text-[#6E7685] hover:text-[#DF857D]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {squad.assignees.length === 0 ? (
          <span className="font-mono-tech text-[10px] text-[#6E7685]">
            Open staging zone — click Join Squad to rally here
          </span>
        ) : (
          squad.assignees.map((a) => {
            const isTent = tentativeUserIds.has(a.userId);
            return (
              <span
                key={a.userId}
                className={`font-mono-tech rounded-[2px] border px-2 py-0.5 text-[10px] ${
                  isTent
                    ? 'border-[#A855F7]/75 bg-[#9333EA]/20 text-[#D8B4FE]'
                    : a.userId === currentUserId
                      ? 'border-[#9DA938] bg-[#9DA938]/20 text-[#DCE67A]'
                      : 'border-[#3B4352] bg-[#171A21] text-[#E6E8EC]'
                }`}
              >
                {a.username}
                {isTent ? ' (TENT)' : a.userId === currentUserId ? ' (YOU)' : ''}
              </span>
            );
          })
        )}
      </div>
    </div>
  );
}

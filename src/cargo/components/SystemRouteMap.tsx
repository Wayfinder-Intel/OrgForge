import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  Columns2,
  Compass,
  Maximize2,
  RotateCcw,
  Rows2,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { JUMP_POINTS, type StarSystem } from '../data/cargoLocations';
import type { CargoContract, PlannedRoute, RouteStop } from '../types/cargo';

interface SystemBody {
  name: string;
  x: number;
  y: number;
}

const SYSTEM_PLANETS: Record<StarSystem, SystemBody[]> = {
  stanton: [
    { name: 'Hurston', x: 12850.5, y: 0 },
    { name: 'Crusader', x: -18962.2, y: -2665 },
    { name: 'ArcCorp', x: 18587.7, y: -22151.9 },
    { name: 'microTech', x: 22462.1, y: 37185.7 },
  ],
  pyro: [
    { name: 'Pyro I', x: 1720, y: -8092 },
    { name: 'Monox (Pyro II)', x: 9198.4, y: 5310.7 },
    { name: 'Bloom (Pyro III)', x: -8900.8, y: -15417.1 },
    { name: 'Pyro IV / V', x: 42285.3, y: -7454.6 },
    { name: 'Terminus (Pyro VI)', x: -52336.5, y: -43918.2 },
  ],
  nyx: [
    { name: 'Nyx I', x: 6495.2, y: -3750 },
    { name: 'Nyx II', x: -3591.2, y: 9866.8 },
    { name: 'Nyx III', x: -29109.7, y: -24425.9 },
  ],
};

const SYSTEM_THEME: Record<
  StarSystem,
  {
    label: string;
    starColor: string;
    ringColor: string;
    badgeClass: string;
    accentHex: string;
    /** Clockwise rotation in degrees to match Star Citizen's default in-game 2D starmap view */
    rotateCwDeg: number;
  }
> = {
  stanton: {
    label: 'STANTON SYSTEM',
    starColor: '#F5E6B3',
    ringColor: 'rgba(137, 167, 199, 0.16)',
    badgeClass: 'border-[#5B84B1]/50 bg-[#5B84B1]/15 text-[#A8CBEF]',
    accentHex: '#89A7C7',
    rotateCwDeg: 0,
  },
  pyro: {
    label: 'PYRO SYSTEM',
    starColor: '#F28B50',
    ringColor: 'rgba(200, 100, 40, 0.18)',
    badgeClass: 'border-[#C86428]/50 bg-[#C86428]/15 text-[#F2A679]',
    accentHex: '#C86428',
    rotateCwDeg: 90,
  },
  nyx: {
    label: 'NYX SYSTEM',
    starColor: '#DCE67A',
    ringColor: 'rgba(157, 169, 56, 0.18)',
    badgeClass: 'border-[#9DA938]/50 bg-[#9DA938]/15 text-[#DCE67A]',
    accentHex: '#9DA938',
    rotateCwDeg: 0,
  },
};

function rotateMapCoords(x: number, y: number, rotateCwDeg: number): { x: number; y: number } {
  if (rotateCwDeg === 90) return { x: y, y: -x };
  if (rotateCwDeg === 180) return { x: -x, y: -y };
  if (rotateCwDeg === 270) return { x: -y, y: x };
  return { x, y };
}

interface MapWaypoint {
  key: string;
  label: string;
  badge: string;
  worldX: number;
  worldY: number;
  kind: 'start' | 'pickup' | 'dropoff' | 'both' | 'jump-out' | 'jump-in' | 'cluster';
  stop?: RouteStop;
  /** Populated when multiple stops on the same planet are clustered at system overview zoom */
  clusteredStops?: RouteStop[];
  clusterBody?: string;
}

interface SystemSegment {
  system: StarSystem;
  waypoints: MapWaypoint[];
}

function getJumpExitCoords(
  from: StarSystem,
  to: StarSystem,
): { x: number; y: number; name: string } | null {
  for (const j of JUMP_POINTS) {
    if (j.fromSystem === from && j.toSystem === to) {
      return { x: j.exit.x, y: j.exit.y, name: j.exitName };
    }
    if (j.fromSystem === to && j.toSystem === from) {
      return { x: j.entry.x, y: j.entry.y, name: j.entryName };
    }
  }
  return null;
}

function buildSystemSegments(route: PlannedRoute): SystemSegment[] {
  const segmentMap = new Map<StarSystem, MapWaypoint[]>();
  const systemOrder: StarSystem[] = [];

  const ensureSystem = (sys: StarSystem) => {
    if (!segmentMap.has(sys)) {
      segmentMap.set(sys, []);
      systemOrder.push(sys);
    }
    return segmentMap.get(sys)!;
  };

  // If user chose a Starting Location that isn't already Stop #1, plot a START pin
  const firstRealStop = route.stops.find((s) => !s.isJumpGate);
  if (route.startLocation && (!firstRealStop || firstRealStop.location.id !== route.startLocation.id)) {
    const startList = ensureSystem(route.startLocation.system);
    startList.push({
      key: `start-${route.startLocation.id}`,
      label: `START: ${route.startLocation.name}`,
      badge: 'S',
      worldX: route.startLocation.x,
      worldY: route.startLocation.y,
      kind: 'start',
    });
  }

  for (const stop of route.stops) {
    const sys = stop.location.system;
    const list = ensureSystem(sys);

    if (stop.isJumpGate && stop.jumpToSystem) {
      list.push({
        key: `jump-out-${stop.stopIndex}`,
        label: `To ${stop.jumpToSystem.toUpperCase()} Gate`,
        badge: 'JG',
        worldX: stop.location.x,
        worldY: stop.location.y,
        kind: 'jump-out',
        stop,
      });

      const destList = ensureSystem(stop.jumpToSystem);
      const exitCoords = getJumpExitCoords(sys, stop.jumpToSystem);
      destList.push({
        key: `jump-in-${stop.stopIndex}`,
        label: `From ${sys.toUpperCase()} Gate`,
        badge: 'IN',
        worldX: exitCoords?.x ?? 0,
        worldY: exitCoords?.y ?? 0,
        kind: 'jump-in',
        stop,
      });
      continue;
    }

    const kind: MapWaypoint['kind'] =
      stop.pickupScu > 0 && stop.dropoffScu > 0
        ? 'both'
        : stop.pickupScu > 0
          ? 'pickup'
          : 'dropoff';

    list.push({
      key: `stop-${stop.stopIndex}`,
      label: stop.location.name,
      badge: String(stop.stopIndex),
      worldX: stop.location.x,
      worldY: stop.location.y,
      kind,
      stop,
    });
  }

  return systemOrder.map((system) => ({
    system,
    waypoints: segmentMap.get(system) ?? [],
  }));
}

/** Produces crisp, tactical short labels for the 2D starmap (full name always shows on hover HUD). */
function formatMapShortLabel(name: string, maxChars: number): string {
  // Preserve START / Gate prefixes cleanly
  if (name.startsWith('START: ')) {
    return `START: ${formatMapShortLabel(name.slice(7), maxChars - 7)}`;
  }

  // Lagrange stations: "ARC-L4 Faint Glen Station" -> "ARC-L4"
  const lagrangeMatch = name.match(/^((?:HUR|CRU|ARC|MIC|PYR)-L\d+)\b/i);
  if (lagrangeMatch) return lagrangeMatch[1].toUpperCase();

  let short = name
    .replace(/\bDistribution\s+Cent(?:re|er)\b/gi, 'DC')
    .replace(/\bResearch\s+Outpost\b/gi, '')
    .replace(/\bMining\s+Area\b/gi, 'Mining')
    .replace(/\bWikelo\s+Emporium\s+/gi, 'Wikelo ')
    .replace(/\s+Station$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (short.length > maxChars) {
    short = `${short.slice(0, maxChars - 1).trim()}…`;
  }
  return short || name;
}

/** Computes the 2D convex hull (monotone chain) of a set of screen points. */
function convexHull2D(pts: Array<{ x: number; y: number }>): Array<{ x: number; y: number }> {
  if (pts.length <= 2) return pts;
  const sorted = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower: Array<{ x: number; y: number }> = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Array<{ x: number; y: number }> = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

/** Builds a smooth translucent SVG enclosure (exact capsule for 2 pts, padded smooth hull for 3+ pts). */
function buildBodyEnclosure(
  pts: Array<{ x: number; y: number }>,
  pad: number,
): { kind: 'rect'; x: number; y: number; w: number; h: number; rx: number; cx: number; cy: number; deg: number } | { kind: 'path'; d: string } | null {
  if (pts.length < 2) return null;
  if (pts.length === 2) {
    const [a, b] = pts;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    const cx = (a.x + b.x) / 2;
    const cy = (a.y + b.y) / 2;
    const w = d + pad * 2;
    const h = pad * 2;
    const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    return { kind: 'rect', x: cx - w / 2, y: cy - h / 2, w, h, rx: pad, cx, cy, deg };
  }

  const hull = convexHull2D(pts);
  if (hull.length === 2) return buildBodyEnclosure(hull, pad);

  const cx = hull.reduce((s, p) => s + p.x, 0) / hull.length;
  const cy = hull.reduce((s, p) => s + p.y, 0) / hull.length;
  const expanded = hull.map((p) => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const d = Math.hypot(dx, dy) || 1;
    return { x: p.x + (dx / d) * pad, y: p.y + (dy / d) * pad };
  });

  const n = expanded.length;
  const mid = (i: number, j: number) => ({
    x: (expanded[i].x + expanded[j].x) / 2,
    y: (expanded[i].y + expanded[j].y) / 2,
  });

  const start = mid(n - 1, 0);
  const parts = [`M ${start.x} ${start.y}`];
  for (let i = 0; i < n; i++) {
    const next = mid(i, (i + 1) % n);
    parts.push(`Q ${expanded[i].x} ${expanded[i].y} ${next.x} ${next.y}`);
  }
  parts.push('Z');
  return { kind: 'path', d: parts.join(' ') };
}

/** Builds an SVG arc path for segment `segIdx` of `totalSegs` (capped at 6 slots) around (cx, cy) with radius `r`. */
function describeRingSegment(
  cx: number,
  cy: number,
  r: number,
  segIdx: number,
  totalSegs: number,
): string {
  if (totalSegs <= 1) {
    // Full circle as two 180-deg arcs
    return `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx} ${cy + r} A ${r} ${r} 0 1 1 ${cx} ${cy - r}`;
  }
  const capped = Math.min(6, totalSegs);
  const gapDeg = capped <= 2 ? 18 : capped === 3 ? 16 : capped === 4 ? 14 : capped === 5 ? 12 : 10;
  const stepDeg = 360 / capped;
  const startDeg = -90 + segIdx * stepDeg + gapDeg / 2;
  const endDeg = -90 + (segIdx + 1) * stepDeg - gapDeg / 2;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const x1 = cx + r * Math.cos(toRad(startDeg));
  const y1 = cy + r * Math.sin(toRad(startDeg));
  const x2 = cx + r * Math.cos(toRad(endDeg));
  const y2 = cy + r * Math.sin(toRad(endDeg));
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2}`;
}

const SingleSystemMap = memo(function SingleSystemMap({
  segment,
  completedStops,
  onToggleStop,
  hoveredContract,
  contractColors,
  onHoverStopContracts,
  large = false,
  interactiveZoom = false,
  onExpand,
}: {
  segment: SystemSegment;
  completedStops: Record<number, boolean>;
  onToggleStop?: (stopIndex: number) => void;
  hoveredContract?: CargoContract | null;
  contractColors?: Record<string, string>;
  onHoverStopContracts?: (contractIds: string[]) => void;
  large?: boolean;
  interactiveZoom?: boolean;
  onExpand?: () => void;
}) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const panRef = useRef(pan);
  const panGroupRef = useRef<SVGGElement>(null);
  const draggingRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const dragRafRef = useRef<number | null>(null);
  const mapViewportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    panRef.current = pan;
  }, [pan]);

  useEffect(() => {
    return () => {
      if (dragRafRef.current !== null) {
        cancelAnimationFrame(dragRafRef.current);
      }
    };
  }, []);

  // Non-passive wheel listener on ALL maps (small, large & fullscreen) so zooming never scrolls the page
  useEffect(() => {
    const el = mapViewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const delta = e.deltaY < 0 ? 0.22 : -0.22;
      setZoom((z) => Math.max(0.7, Math.min(3.5, Number((z + delta).toFixed(2)))));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const theme = SYSTEM_THEME[segment.system];
  const planets = SYSTEM_PLANETS[segment.system];

  const W = interactiveZoom ? 960 : large ? 860 : 560;
  const H = interactiveZoom ? 560 : large ? 450 : 350;
  const PAD = interactiveZoom ? 74 : large ? 62 : 52;

  // Cluster SURFACE stops on the same parentBody when zoomed out (zoom < 1.55); break apart when zoomed in!
  const isClusteredZoom = zoom < 1.55;
  const effectiveWaypoints = useMemo(() => {
    if (!isClusteredZoom) return segment.waypoints;

    // Count how many real SURFACE stops share each parentBody
    const bodyCounts = new Map<string, number>();
    for (const wp of segment.waypoints) {
      if (
        wp.stop &&
        !wp.kind.startsWith('jump') &&
        wp.stop.location.surface &&
        wp.stop.location.parentBody
      ) {
        const b = wp.stop.location.parentBody;
        bodyCounts.set(b, (bodyCounts.get(b) ?? 0) + 1);
      }
    }

    const clusterByBody = new Map<string, MapWaypoint>();
    const out: MapWaypoint[] = [];

    for (const wp of segment.waypoints) {
      const body =
        wp.stop && !wp.kind.startsWith('jump') && wp.stop.location.surface
          ? wp.stop.location.parentBody
          : undefined;
      if (!body || (bodyCounts.get(body) ?? 0) < 2) {
        out.push(wp);
        continue;
      }

      let cluster = clusterByBody.get(body);
      if (!cluster) {
        cluster = {
          key: `cluster-${segment.system}-${body}`,
          label: `${body} (1 stop)`,
          badge: '1×',
          worldX: wp.worldX,
          worldY: wp.worldY,
          kind: 'cluster',
          clusteredStops: [wp.stop!],
          clusterBody: body,
        };
        clusterByBody.set(body, cluster);
        out.push(cluster);
      } else {
        cluster.clusteredStops!.push(wp.stop!);
        const count = cluster.clusteredStops!.length;
        cluster.badge = `${count}×`;
        cluster.label = `${body} (${count} stops)`;
        // Average cluster position
        const n = count;
        cluster.worldX = (cluster.worldX * (n - 1) + wp.worldX) / n;
        cluster.worldY = (cluster.worldY * (n - 1) + wp.worldY) / n;
      }
    }

    return out;
  }, [segment.waypoints, segment.system, isClusteredZoom]);

  const { project, plottedNodes, routeSamplePts } = useMemo(() => {
    const rot = theme.rotateCwDeg;
    const rotPlanets = planets.map((p) => rotateMapCoords(p.x, p.y, rot));
    const rotWaypoints = effectiveWaypoints.map((w) => rotateMapCoords(w.worldX, w.worldY, rot));

    const allX = [0, ...rotPlanets.map((p) => p.x), ...rotWaypoints.map((w) => w.x)];
    const allY = [0, ...rotPlanets.map((p) => p.y), ...rotWaypoints.map((w) => w.y)];
    const minX = Math.min(...allX);
    const maxX = Math.max(...allX);
    const minY = Math.min(...allY);
    const maxY = Math.max(...allY);

    const spanX = Math.max(1000, maxX - minX);
    const spanY = Math.max(1000, maxY - minY);
    const scale = Math.min((W - PAD * 2) / spanX, (H - PAD * 2) / spanY);
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;

    const proj = (wx: number, wy: number) => {
      const r = rotateMapCoords(wx, wy, rot);
      return {
        sx: W / 2 + (r.x - midX) * scale,
        sy: H / 2 - (r.y - midY) * scale,
        scale,
      };
    };

    const nodes = effectiveWaypoints.map((wp) => {
      const p = proj(wp.worldX, wp.worldY);
      return { wp, sx: p.sx, sy: p.sy, origX: p.sx, origY: p.sy };
    });

    // When zoomed in (unclustered), seed co-located stops (same planet/outpost cluster) in a clean
    // route-ordered fan-out so arrows flow naturally (1 -> 2 -> 3 -> 4) without crossing over each other!
    const zoomedSpacing = !isClusteredZoom;
    if (zoomedSpacing) {
      const coGroups = new Map<string, number[]>();
      nodes.forEach((n, idx) => {
        const key = `${Math.round(n.origX / 6)}:${Math.round(n.origY / 6)}`;
        const list = coGroups.get(key) ?? [];
        list.push(idx);
        coGroups.set(key, list);
      });

      const fanRadius = interactiveZoom ? 42 : 36;
      const expandedRings: Array<{ body?: string; memberIndices: Set<number>; cx: number; cy: number; r: number }> = [];

      for (const indices of coGroups.values()) {
        if (indices.length < 2) continue;
        // Aim the first stop slightly toward the previous waypoint and the last toward the next waypoint
        const firstIdx = indices[0];
        const lastIdx = indices[indices.length - 1];
        const prevNode = firstIdx > 0 ? nodes[firstIdx - 1] : null;
        const nextNode = lastIdx < nodes.length - 1 ? nodes[lastIdx + 1] : null;
        const cx = nodes[firstIdx].origX;
        const cy = nodes[firstIdx].origY;
        const groupBody = nodes[firstIdx].wp.stop?.location.parentBody;

        let baseAngle = 0;
        if (prevNode && Math.hypot(prevNode.origX - cx, prevNode.origY - cy) > 8) {
          baseAngle = Math.atan2(prevNode.origY - cy, prevNode.origX - cx);
        } else if (nextNode && Math.hypot(nextNode.origX - cx, nextNode.origY - cy) > 8) {
          baseAngle = Math.atan2(nextNode.origY - cy, nextNode.origX - cx) + Math.PI;
        }

        if (indices.length === 2) {
          // Place stop A toward prev and stop B away from prev, clamped so stop A never leapfrogs prev on compact maps
          const distToPrev =
            prevNode ? Math.hypot(prevNode.origX - cx, prevNode.origY - cy) : Infinity;
          const maxSafeSpan = Number.isFinite(distToPrev)
            ? Math.max(18, Math.min(interactiveZoom ? 38 : 30, distToPrev * 0.36))
            : interactiveZoom
              ? 38
              : 30;
          // If prev is very close (compact card), fan slightly perpendicular so prev never lands between A & B
          const fanAngle = distToPrev < 55 ? baseAngle + Math.PI / 3 : baseAngle;
          nodes[indices[0]].sx = cx + Math.cos(fanAngle) * maxSafeSpan;
          nodes[indices[0]].sy = cy + Math.sin(fanAngle) * maxSafeSpan;
          nodes[indices[1]].sx = cx - Math.cos(fanAngle) * maxSafeSpan;
          nodes[indices[1]].sy = cy - Math.sin(fanAngle) * maxSafeSpan;
          expandedRings.push({ body: groupBody, memberIndices: new Set(indices), cx, cy, r: maxSafeSpan });
        } else {
          // Clean circular ring in visit order starting facing the incoming stop
          const r = fanRadius + Math.min(28, (indices.length - 2) * 8);
          indices.forEach((nodeIdx, k) => {
            const angle = baseAngle + (k / indices.length) * Math.PI * 2;
            nodes[nodeIdx].sx = cx + Math.cos(angle) * r;
            nodes[nodeIdx].sy = cy + Math.sin(angle) * r;
          });
          expandedRings.push({ body: groupBody, memberIndices: new Set(indices), cx, cy, r });
        }
      }

      // Push any non-member stop (e.g. Levski) cleanly OUTSIDE any expanded surface-planet bubble!
      for (const ring of expandedRings) {
        const minOutDist = ring.r + (interactiveZoom ? 54 : 46);
        nodes.forEach((n, idx) => {
          if (ring.memberIndices.has(idx)) return;
          if (ring.body && n.wp.stop?.location.surface && n.wp.stop?.location.parentBody === ring.body) {
            return;
          }
          const dx = n.sx - ring.cx;
          const dy = n.sy - ring.cy;
          const d = Math.hypot(dx, dy);
          if (d < minOutDist) {
            const angle = d > 0.5 ? Math.atan2(dy, dx) : Math.PI * 0.75;
            n.sx = Math.max(28, Math.min(W - 28, ring.cx + Math.cos(angle) * minOutDist));
            n.sy = Math.max(28, Math.min(H - 28, ring.cy + Math.sin(angle) * minOutDist));
          }
        });
      }
    }

    // Generous spacing when zoomed in so labels, halos, pills, and arrows all have room to breathe
    const MIN_DIST = zoomedSpacing
      ? interactiveZoom
        ? 72
        : 64
      : interactiveZoom
        ? 46
        : large
          ? 40
          : 34;
    for (let iter = 0; iter < 28; iter++) {
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          let dx = nodes[j].sx - nodes[i].sx;
          let dy = nodes[j].sy - nodes[i].sy;
          let d = Math.hypot(dx, dy);
          if (d < MIN_DIST) {
            if (d < 0.01) {
              dx = 1;
              dy = -0.6;
              d = Math.hypot(dx, dy);
            }
            const push = (MIN_DIST - d) / 2;
            const ux = dx / d;
            const uy = dy / d;
            nodes[i].sx = Math.max(28, Math.min(W - 28, nodes[i].sx - ux * push));
            nodes[i].sy = Math.max(28, Math.min(H - 28, nodes[i].sy - uy * push));
            nodes[j].sx = Math.max(28, Math.min(W - 28, nodes[j].sx + ux * push));
            nodes[j].sy = Math.max(28, Math.min(H - 28, nodes[j].sy + uy * push));
          }
        }
      }
    }

    // Smart label placement with bounding-box collision avoidance so labels never stack on top of each other
    const baseR = interactiveZoom ? 13 : large ? 11.5 : 10.5;
    const maxChars = interactiveZoom ? 26 : large ? 22 : 18;
    const charW = interactiveZoom ? 7.2 : large ? 6.6 : 6.0;
    const labelH = interactiveZoom ? 16 : 14;

    const placedBoxes: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
    // Reserve stop circles/halos so labels don't sit on top of neighboring dots
    for (const n of nodes) {
      placedBoxes.push({
        x0: n.sx - baseR - 6,
        y0: n.sy - baseR - 6,
        x1: n.sx + baseR + 6,
        y1: n.sy + baseR + 6,
      });
    }

    // Also reserve sample points along every route segment so stop labels (like "Rat's Nest" or
    // "Sunset Mesa") automatically move to a clear side instead of sitting on top of arrows!
    const routeSamplePts: Array<{ x: number; y: number }> = [];
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1];
      const b = nodes[i];
      for (const t of [0.15, 0.3, 0.5, 0.7, 0.85]) {
        const px = a.sx + (b.sx - a.sx) * t;
        const py = a.sy + (b.sy - a.sy) * t;
        routeSamplePts.push({ x: px, y: py });
        placedBoxes.push({ x0: px - 9, y0: py - 9, x1: px + 9, y1: py + 9 });
      }
    }

    const overlapsAny = (box: { x0: number; y0: number; x1: number; y1: number }) =>
      placedBoxes.some(
        (b) => !(box.x1 < b.x0 || box.x0 > b.x1 || box.y1 < b.y0 || box.y0 > b.y1),
      );

    const nodesWithLabels = nodes.map((n) => {
      const shortLabel = formatMapShortLabel(n.wp.label, maxChars);
      const lw = shortLabel.length * charW + 6;
      const offset = baseR + 7;

      // Try 6 candidate anchors around the dot (right, left, above, below, right-up, right-down, left-up, left-down)
      const candidates: Array<{
        lx: number;
        ly: number;
        anchor: 'start' | 'end' | 'middle';
        box: { x0: number; y0: number; x1: number; y1: number };
      }> = [
        {
          lx: n.sx + offset,
          ly: n.sy + 3.5,
          anchor: 'start',
          box: { x0: n.sx + offset, y0: n.sy - labelH / 2, x1: n.sx + offset + lw, y1: n.sy + labelH / 2 },
        },
        {
          lx: n.sx - offset,
          ly: n.sy + 3.5,
          anchor: 'end',
          box: { x0: n.sx - offset - lw, y0: n.sy - labelH / 2, x1: n.sx - offset, y1: n.sy + labelH / 2 },
        },
        {
          lx: n.sx,
          ly: n.sy - offset - 2,
          anchor: 'middle',
          box: { x0: n.sx - lw / 2, y0: n.sy - offset - labelH, x1: n.sx + lw / 2, y1: n.sy - offset },
        },
        {
          lx: n.sx,
          ly: n.sy + offset + 10,
          anchor: 'middle',
          box: { x0: n.sx - lw / 2, y0: n.sy + offset, x1: n.sx + lw / 2, y1: n.sy + offset + labelH },
        },
        {
          lx: n.sx + offset,
          ly: n.sy - 12,
          anchor: 'start',
          box: { x0: n.sx + offset, y0: n.sy - 12 - labelH / 2, x1: n.sx + offset + lw, y1: n.sy - 12 + labelH / 2 },
        },
        {
          lx: n.sx + offset,
          ly: n.sy + 18,
          anchor: 'start',
          box: { x0: n.sx + offset, y0: n.sy + 18 - labelH / 2, x1: n.sx + offset + lw, y1: n.sy + 18 + labelH / 2 },
        },
        {
          lx: n.sx - offset,
          ly: n.sy - 12,
          anchor: 'end',
          box: { x0: n.sx - offset - lw, y0: n.sy - 12 - labelH / 2, x1: n.sx - offset, y1: n.sy - 12 + labelH / 2 },
        },
        {
          lx: n.sx - offset,
          ly: n.sy + 18,
          anchor: 'end',
          box: { x0: n.sx - offset - lw, y0: n.sy + 18 - labelH / 2, x1: n.sx - offset, y1: n.sy + 18 + labelH / 2 },
        },
      ];

      const inBounds = (b: { x0: number; y0: number; x1: number; y1: number }) =>
        b.x0 >= 6 && b.x1 <= W - 6 && b.y0 >= 8 && b.y1 <= H - 8;

      const best =
        candidates.find((c) => inBounds(c.box) && !overlapsAny(c.box)) ??
        candidates.find((c) => inBounds(c.box)) ??
        candidates[0];

      placedBoxes.push(best.box);
      return {
        ...n,
        shortLabel,
        labelX: best.lx,
        labelY: best.ly,
        labelAnchor: best.anchor,
      };
    });

    return { project: proj, plottedNodes: nodesWithLabels, routeSamplePts };
  }, [planets, effectiveWaypoints, isClusteredZoom, theme.rotateCwDeg, W, H, PAD, large, interactiveZoom]);

  const star = useMemo(() => project(0, 0), [project]);
  const hoveredNode = hoveredKey ? (plottedNodes.find((n) => n.wp.key === hoveredKey) ?? null) : null;
  const markerId = `arrow-${segment.system}-${interactiveZoom ? 'fs' : large ? 'lg' : 'sm'}`;

  // Memoize planetary orbital ring positions and route-collision checks
  const planetLayouts = useMemo(() => {
    const pCharW = interactiveZoom ? 7 : large ? 6.4 : 5.8;
    return planets.map((planet) => {
      const p = project(planet.x, planet.y);
      const r = Math.hypot(p.sx - star.sx, p.sy - star.sy);
      const pBox = {
        x0: p.sx + 6,
        y0: p.sy - 8,
        x1: p.sx + 8 + planet.name.length * pCharW,
        y1: p.sy + 8,
      };
      const labelCollidesWithRoute =
        routeSamplePts.some(
          (pt) =>
            pt.x >= pBox.x0 - 8 &&
            pt.x <= pBox.x1 + 8 &&
            pt.y >= pBox.y0 - 8 &&
            pt.y <= pBox.y1 + 8,
        ) ||
        plottedNodes.some((n) => {
          if (Math.hypot(n.sx - p.sx, n.sy - p.sy) < 42) return true;
          const nW = n.shortLabel.length * 6.5 + 10;
          const nx0 =
            n.labelAnchor === 'start'
              ? n.labelX - 4
              : n.labelAnchor === 'end'
                ? n.labelX - nW
                : n.labelX - nW / 2;
          const nx1 = nx0 + nW;
          const ny0 = n.labelY - 12;
          const ny1 = n.labelY + 6;
          return !(pBox.x1 < nx0 || pBox.x0 > nx1 || pBox.y1 < ny0 || pBox.y0 > ny1);
        });
      return { planet, sx: p.sx, sy: p.sy, r, labelCollidesWithRoute };
    });
  }, [planets, project, star, routeSamplePts, plottedNodes, large, interactiveZoom]);

  // Memoize convex-hull / capsule body enclosures for unclustered surface stop groups
  const bodyEnclosures = useMemo(() => {
    const byBody = new Map<string, Array<{ x: number; y: number }>>();
    for (const n of plottedNodes) {
      const body =
        n.wp.stop &&
        n.wp.stop.location.surface &&
        !n.wp.kind.startsWith('jump') &&
        n.wp.kind !== 'cluster'
          ? n.wp.stop.location.parentBody
          : undefined;
      if (!body) continue;
      const list = byBody.get(body) ?? [];
      list.push({ x: n.sx, y: n.sy });
      byBody.set(body, list);
    }
    const pad = (interactiveZoom ? 13 : large ? 11.5 : 10.5) + 12;
    const out: Array<{
      body: string;
      pad: number;
      shape: NonNullable<ReturnType<typeof buildBodyEnclosure>>;
      topPt: { x: number; y: number };
    }> = [];
    for (const [body, pts] of byBody.entries()) {
      if (pts.length < 2) continue;
      const shape = buildBodyEnclosure(pts, pad);
      if (!shape) continue;
      const topPt = pts.reduce((a, b) => (b.y < a.y ? b : a), pts[0]);
      out.push({ body, pad, shape, topPt });
    }
    return out;
  }, [plottedNodes, large, interactiveZoom]);

  // Memoize Bezier edge evasion paths between consecutive route waypoints
  const routeEdges = useMemo(() => {
    const edgeBaseR = interactiveZoom ? 13 : large ? 11.5 : 10.5;
    const trimStart = edgeBaseR + 8;
    const trimEnd = edgeBaseR + 11;

    const edges: Array<
      | { key: string; short: true; x1: number; y1: number; x2: number; y2: number }
      | { key: string; short: false; pathD: string; isEmptyLeg: boolean }
    > = [];

    for (let idx = 1; idx < plottedNodes.length; idx++) {
      const prev = plottedNodes[idx - 1];
      const node = plottedNodes[idx];
      const key = `edge-${prev.wp.key}-${node.wp.key}`;
      const dx = node.sx - prev.sx;
      const dy = node.sy - prev.sy;
      const dist = Math.hypot(dx, dy);

      if (dist <= trimStart + trimEnd + 4) {
        edges.push({ key, short: true, x1: prev.sx, y1: prev.sy, x2: node.sx, y2: node.sy });
        continue;
      }

      const ux = dx / dist;
      const uy = dy / dist;
      const others = plottedNodes.filter(
        (o) => o.wp.key !== prev.wp.key && o.wp.key !== node.wp.key,
      );
      const gentleCurve = Math.min(24, dist * 0.13);
      const medEvade = Math.max(48, dist * 0.36);
      const wideEvade = Math.max(76, dist * 0.55);

      const evalQuad = (cx: number, cy: number, t: number) => {
        const mt = 1 - t;
        return {
          x: mt * mt * prev.sx + 2 * mt * t * cx + t * t * node.sx,
          y: mt * mt * prev.sy + 2 * mt * t * cy + t * t * node.sy,
        };
      };

      const evaluateCurve = (sign: number, mag: number) => {
        const cx = (prev.sx + node.sx) / 2 - uy * mag * sign;
        const cy = (prev.sy + node.sy) / 2 + ux * mag * sign;
        const samples = [0.25, 0.5, 0.75].map((t) => evalQuad(cx, cy, t));
        let minClearance = Infinity;
        for (const o of others) {
          for (const pt of samples) {
            minClearance = Math.min(minClearance, Math.hypot(o.sx - pt.x, o.sy - pt.y));
          }
        }
        return { cx, cy, minClearance };
      };

      const candidates = [
        evaluateCurve(1, gentleCurve),
        evaluateCurve(-1, gentleCurve),
        evaluateCurve(1, medEvade),
        evaluateCurve(-1, medEvade),
        evaluateCurve(1, wideEvade),
        evaluateCurve(-1, wideEvade),
      ];
      const chosen =
        candidates.find((c) => c.minClearance >= 34) ??
        candidates.sort((a, b) => b.minClearance - a.minClearance)[0];

      const depDx = chosen.cx - prev.sx;
      const depDy = chosen.cy - prev.sy;
      const depLen = Math.hypot(depDx, depDy) || 1;
      const x1 = prev.sx + (depDx / depLen) * trimStart;
      const y1 = prev.sy + (depDy / depLen) * trimStart;

      const arrDx = node.sx - chosen.cx;
      const arrDy = node.sy - chosen.cy;
      const arrLen = Math.hypot(arrDx, arrDy) || 1;
      const x2 = node.sx - (arrDx / arrLen) * trimEnd;
      const y2 = node.sy - (arrDy / arrLen) * trimEnd;

      const pathD = `M ${x1} ${y1} Q ${chosen.cx} ${chosen.cy} ${x2} ${y2}`;
      const holdOnLeg =
        prev.wp.kind === 'start'
          ? 0
          : prev.wp.kind === 'cluster' && prev.wp.clusteredStops?.length
            ? prev.wp.clusteredStops[prev.wp.clusteredStops.length - 1].holdAfterScu
            : (prev.wp.stop?.holdAfterScu ?? 0);

      edges.push({ key, short: false, pathD, isEmptyLeg: holdOnLeg <= 0 });
    }

    return edges;
  }, [plottedNodes, large, interactiveZoom]);

  const formatTransform = (x: number, y: number, z: number) =>
    z !== 1 || x !== 0 || y !== 0
      ? `translate(${W / 2 + x}, ${H / 2 + y}) scale(${z}) translate(${-W / 2}, ${-H / 2})`
      : undefined;

  const finishDrag = () => {
    if (!draggingRef.current) return;
    if (dragRafRef.current !== null) {
      cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
    draggingRef.current = null;
    setPan({ x: panRef.current.x, y: panRef.current.y });
  };

  // Locations referenced by the currently hovered contract (works for both active & toggled-OFF contracts!)
  const hoveredContractLocIds = useMemo(() => {
    const s = new Set<string>();
    if (!hoveredContract) return s;
    for (const l of hoveredContract.legs) {
      if (l.originId) s.add(l.originId);
      if (l.destId) s.add(l.destId);
    }
    return s;
  }, [hoveredContract]);

  return (
    <div className="ref-panel relative overflow-hidden bg-[#0E1015]">
      {/* Header strip */}
      <div className="flex items-center justify-between border-b border-[#232833] bg-[#151820] px-3 py-1.5">
        <div className="flex items-center gap-2">
          <Compass className="h-3.5 w-3.5 text-[#8B929E]" />
          <span className="font-display text-xs font-bold tracking-wider text-[#ECEEF2] uppercase">
            {theme.label}
          </span>
          <span
            className={`border px-1.5 py-0.5 font-mono-tech text-[9px] uppercase ${theme.badgeClass}`}
          >
            {segment.waypoints.filter((w) => !w.kind.startsWith('jump') && w.kind !== 'start').length} STOPS
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3.5, Number((z + 0.55).toFixed(2))))}
            className="border border-[#2E3440] bg-[#111318] p-1 text-[#B8C0CC] hover:border-[#9DA938] hover:text-[#ECEEF2]"
            title="Zoom in (breaks planet clusters into individual stops)"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.55).toFixed(2))))}
            className="border border-[#2E3440] bg-[#111318] p-1 text-[#B8C0CC] hover:border-[#9DA938] hover:text-[#ECEEF2]"
            title="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className="border border-[#2E3440] bg-[#111318] p-1 text-[#DCE67A] hover:border-[#9DA938]"
              title="Reset zoom & pan"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
          {onExpand && (
            <button
              type="button"
              onClick={onExpand}
              className="flex items-center gap-1 border border-[#2E3440] bg-[#111318] px-2 py-0.5 font-mono-tech text-[9px] text-[#B8C0CC] uppercase transition hover:border-[#9DA938] hover:text-[#DCE67A]"
              title="Expand starmap fullscreen"
            >
              <Maximize2 className="h-3 w-3" />
              Expand
            </button>
          )}
        </div>
      </div>

      {/* SVG Holographic Starmap */}
      <div
        ref={mapViewportRef}
        className="relative cursor-grab overflow-hidden active:cursor-grabbing"
        onMouseDown={(e) => {
          draggingRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origX: panRef.current.x,
            origY: panRef.current.y,
          };
        }}
        onMouseMove={(e) => {
          const d = draggingRef.current;
          if (!d) return;
          panRef.current = {
            x: d.origX + (e.clientX - d.startX),
            y: d.origY + (e.clientY - d.startY),
          };
          if (dragRafRef.current === null) {
            dragRafRef.current = requestAnimationFrame(() => {
              dragRafRef.current = null;
              const g = panGroupRef.current;
              if (!g) return;
              const nextTransform = formatTransform(panRef.current.x, panRef.current.y, zoom);
              if (nextTransform) g.setAttribute('transform', nextTransform);
              else g.removeAttribute('transform');
            });
          }
        }}
        onMouseUp={finishDrag}
        onMouseLeave={finishDrag}
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full select-none"
          style={{
            backgroundImage:
              'radial-gradient(circle at 50% 50%, rgba(30,36,48,0.45) 0%, rgba(12,14,18,0.95) 80%)',
          }}
        >
          <defs>
            <marker
              id={markerId}
              viewBox="0 0 10 10"
              refX="7.5"
              refY="5"
              markerWidth="8.5"
              markerHeight="8.5"
              markerUnits="userSpaceOnUse"
              orient="auto-start-reverse"
            >
              <path
                d="M 1 1.8 L 8.8 5 L 1 8.2 L 2.8 5 z"
                fill="#DCE67A"
                stroke="#0E1015"
                strokeWidth="0.9"
                strokeLinejoin="round"
              />
            </marker>
          </defs>

          <g ref={panGroupRef} transform={formatTransform(pan.x, pan.y, zoom)}>
            {/* Subtle radar grid */}
            <line
              x1={0}
              y1={star.sy}
              x2={W}
              y2={star.sy}
              stroke="rgba(139,146,158,0.07)"
              strokeWidth="1"
            />
            <line
              x1={star.sx}
              y1={0}
              x2={star.sx}
              y2={H}
              stroke="rgba(139,146,158,0.07)"
              strokeWidth="1"
            />

            {/* Planetary orbital rings around Star (fade out any planet label that overlaps route elements) */}
            {planetLayouts.map(({ planet, sx, sy, r, labelCollidesWithRoute }) => (
              <g key={planet.name}>
                <circle
                  cx={star.sx}
                  cy={star.sy}
                  r={r}
                  fill="none"
                  stroke={theme.ringColor}
                  strokeWidth="1"
                  strokeDasharray="3 5"
                />
                <circle
                  cx={sx}
                  cy={sy}
                  r={large || interactiveZoom ? 3.8 : 3.2}
                  fill="#252C3A"
                  stroke="#4B5568"
                  strokeWidth="1"
                  opacity={labelCollidesWithRoute ? 0.35 : 0.7}
                />
                {!labelCollidesWithRoute && (
                  <text
                    x={sx + 8}
                    y={sy + 3.5}
                    fill="#5A6375"
                    fontSize={interactiveZoom ? '11' : large ? '10' : '9'}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {planet.name}
                  </text>
                )}
              </g>
            ))}

            {/* Central Star */}
            <circle cx={star.sx} cy={star.sy} r={10} fill={theme.starColor} opacity={0.14} />
            <circle cx={star.sx} cy={star.sy} r={4.5} fill={theme.starColor} />

            {/* Subtle grey rounded enclosures grouping 2+ unclustered SURFACE stops on the same planet/moon */}
            {bodyEnclosures.map(({ body, pad, shape, topPt }) => (
              <g key={`body-group-${body}`}>
                {shape.kind === 'rect' ? (
                  <rect
                    x={shape.x}
                    y={shape.y}
                    width={shape.w}
                    height={shape.h}
                    rx={shape.rx}
                    ry={shape.rx}
                    transform={`rotate(${shape.deg} ${shape.cx} ${shape.cy})`}
                    fill="rgba(139, 146, 158, 0.08)"
                    stroke="rgba(139, 146, 158, 0.36)"
                    strokeWidth="1.25"
                    strokeDasharray="4 3"
                  />
                ) : (
                  <path
                    d={shape.d}
                    fill="rgba(139, 146, 158, 0.08)"
                    stroke="rgba(139, 146, 158, 0.36)"
                    strokeWidth="1.25"
                    strokeDasharray="4 3"
                  />
                )}
                <text
                  x={topPt.x}
                  y={topPt.y - pad - 4}
                  textAnchor="middle"
                  fill="#7C8596"
                  fontSize="8.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {body.toUpperCase()}
                </text>
              </g>
            ))}

            {/* Directed route polylines (curves bow away from any intervening dots!) */}
            {routeEdges.map((edge) =>
              edge.short ? (
                <line
                  key={edge.key}
                  x1={edge.x1}
                  y1={edge.y1}
                  x2={edge.x2}
                  y2={edge.y2}
                  stroke="#9DA938"
                  strokeWidth="1.6"
                  strokeDasharray="3 3"
                  opacity={0.7}
                />
              ) : (
                <g key={edge.key}>
                  {/* Dark cartographic casing so the route line always separates cleanly from rings/pills */}
                  <path
                    d={edge.pathD}
                    fill="none"
                    stroke="#0E1015"
                    strokeWidth={interactiveZoom ? '4.6' : '4'}
                    strokeLinecap="round"
                    opacity={0.85}
                  />
                  <path
                    d={edge.pathD}
                    fill="none"
                    stroke={edge.isEmptyLeg ? '#8B929E' : '#9DA938'}
                    strokeWidth={interactiveZoom ? '2' : '1.75'}
                    strokeDasharray={edge.isEmptyLeg ? '5 4' : undefined}
                    opacity={edge.isEmptyLeg ? 0.72 : 0.92}
                    markerEnd={`url(#${markerId})`}
                  />
                </g>
              ),
            )}

            {/* Waypoint nodes */}
            {plottedNodes.map((node) => {
              const { wp, sx, sy } = node;
              const isHovered = hoveredKey === wp.key;
              const isJump = wp.kind === 'jump-in' || wp.kind === 'jump-out';
              const isStart = wp.kind === 'start';
              const isCluster = wp.kind === 'cluster';
              const isDone = isCluster
                ? Boolean(
                    wp.clusteredStops &&
                      wp.clusteredStops.every((s) => Boolean(completedStops[s.stopIndex])),
                  )
                : wp.stop
                  ? Boolean(completedStops[wp.stop.stopIndex])
                  : false;

              const fill = isStart
                ? '#ECEEF2'
                : isJump
                  ? '#1E2D3F'
                  : isCluster
                    ? '#232A36'
                    : '#1A202B';
              const stroke = isHovered
                ? '#FFFFFF'
                : isStart
                  ? '#9DA938'
                  : isJump
                    ? '#89A7C7'
                    : isCluster
                      ? '#DCE67A'
                      : '#4B5568';
              const textColor = isStart ? '#121316' : isJump ? '#A8CBEF' : isCluster ? '#DCE67A' : '#ECEEF2';

              const baseR = interactiveZoom ? 13 : large ? 11.5 : 10.5;

              // Determine distinct active contracts touching this stop (or cluster of stops)
              const stopContractIds = isCluster
                ? [
                    ...new Set(
                      (wp.clusteredStops ?? []).flatMap((s) => s.actions.map((a) => a.contractId)),
                    ),
                  ]
                : wp.stop
                  ? [...new Set(wp.stop.actions.map((a) => a.contractId))]
                  : [];
              const hoveredMatchIdx =
                hoveredContract && !isJump && !isStart
                  ? stopContractIds.indexOf(hoveredContract.id)
                  : -1;
              const hoveredSharesLocOnly =
                hoveredContract &&
                hoveredMatchIdx === -1 &&
                !isJump &&
                !isStart &&
                ((wp.stop && hoveredContractLocIds.has(wp.stop.location.id)) ||
                  Boolean(
                    wp.clusteredStops?.some((s) => hoveredContractLocIds.has(s.location.id)),
                  ));
              const isHighlightedByContract = hoveredMatchIdx >= 0 || Boolean(hoveredSharesLocOnly);
              const dimForContractHover =
                Boolean(hoveredContract) && !isHighlightedByContract && !isJump && !isStart;
              const ringR = baseR + (isCluster ? 7 : 5);

              return (
                <g
                  key={wp.key}
                  className="cursor-pointer transition-opacity duration-150"
                  opacity={dimForContractHover ? 0.35 : isDone ? 0.5 : 1}
                  onMouseEnter={() => {
                    setHoveredKey(wp.key);
                    if (onHoverStopContracts) {
                      onHoverStopContracts(stopContractIds);
                    }
                  }}
                  onMouseLeave={() => {
                    setHoveredKey(null);
                    if (onHoverStopContracts) {
                      onHoverStopContracts([]);
                    }
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isCluster) {
                      // Clicking a planet cluster zooms right in on it and breaks it into individual dots!
                      const targetZoom = 1.9;
                      setZoom(targetZoom);
                      setPan({
                        x: (W / 2 - sx) * targetZoom,
                        y: (H / 2 - sy) * targetZoom,
                      });
                      return;
                    }
                    if (wp.stop && !isJump && !isStart && onToggleStop) {
                      onToggleStop(wp.stop.stopIndex);
                    }
                  }}
                >
                  {Math.hypot(sx - node.origX, sy - node.origY) > 6 && (
                    <line
                      x1={node.origX}
                      y1={node.origY}
                      x2={sx}
                      y2={sy}
                      stroke="rgba(220,230,122,0.3)"
                      strokeWidth="1"
                      strokeDasharray="2 2"
                    />
                  )}

                  {/* Color-coded segmented contract halo ring:
                      - Each active contract gets its own colored arc around every stop it touches
                      - Shared hubs automatically split into 2 half-circles, 3 thirds, etc. in each contract's color
                      - Hovering a contract brightens ONLY that contract's arc(s) */}
                  {!isJump && !isStart && (stopContractIds.length >= 1 || isHighlightedByContract) && (
                    <g>
                      {hoveredSharesLocOnly ? (
                        <circle
                          cx={sx}
                          cy={sy}
                          r={ringR}
                          fill="none"
                          stroke={
                            (hoveredContract && contractColors?.[hoveredContract.id]) || '#F2A679'
                          }
                          strokeWidth={2.75}
                          strokeDasharray="4 3"
                        />
                      ) : (
                        stopContractIds.slice(0, 6).map((cid, segIdx, visibleIds) => {
                          const segColor = contractColors?.[cid] ?? '#DCE67A';
                          const isLit = hoveredContract ? cid === hoveredContract.id : false;
                          return (
                            <path
                              key={cid}
                              d={describeRingSegment(sx, sy, ringR, segIdx, visibleIds.length)}
                              fill="none"
                              stroke={segColor}
                              strokeWidth={isLit ? 3.5 : visibleIds.length >= 2 ? 2.2 : 1.8}
                              strokeLinecap="round"
                              opacity={
                                hoveredContract
                                  ? isLit
                                    ? 1
                                    : 0.2
                                  : visibleIds.length >= 2
                                    ? 0.85
                                    : 0.6
                              }
                            />
                          );
                        })
                      )}
                    </g>
                  )}

                  {isJump ? (
                    <polygon
                      points={`${sx},${sy - baseR - 1} ${sx + baseR + 1},${sy} ${sx},${sy + baseR + 1} ${sx - baseR - 1},${sy}`}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={isHovered ? 2 : 1.5}
                    />
                  ) : (
                    <circle
                      cx={sx}
                      cy={sy}
                      r={isHovered ? baseR + 1.5 : baseR}
                      fill={isDone ? '#273026' : fill}
                      stroke={isDone ? '#9DA938' : stroke}
                      strokeWidth={isHovered ? 2 : 1.5}
                    />
                  )}

                  <text
                    x={sx}
                    y={sy + 3.5}
                    textAnchor="middle"
                    fill={isDone ? '#DCE67A' : textColor}
                    fontSize={interactiveZoom ? '11' : '9.5'}
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {isDone ? '✓' : wp.badge}
                  </text>

                  <text
                    x={node.labelX}
                    y={node.labelY}
                    textAnchor={node.labelAnchor}
                    fill={
                      isHovered
                        ? '#FFFFFF'
                        : isDone
                          ? '#8B929E'
                          : isJump
                            ? '#A8CBEF'
                            : '#E6E8EC'
                    }
                    fontSize={interactiveZoom ? '12.5' : large ? '11.5' : '10.5'}
                    fontWeight={isHovered ? '700' : '500'}
                    textDecoration={isDone ? 'line-through' : undefined}
                    fontFamily="Barlow, sans-serif"
                    style={{ paintOrder: 'stroke', stroke: '#0E1015', strokeWidth: 3.5 }}
                  >
                    {node.shortLabel}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>

        {/* Bottom-left tactical HUD readout on hover */}
        {hoveredNode && (
          <div className="pointer-events-none absolute bottom-2 left-2 max-w-[85%] border border-[#363E4D] bg-[#12151C]/95 px-2.5 py-1.5 shadow-lg">
            <div className="font-display text-xs font-bold text-[#ECEEF2]">
              {hoveredNode.wp.kind === 'cluster'
                ? `${hoveredNode.wp.label} — Click to Zoom In`
                : hoveredNode.wp.kind === 'start' || hoveredNode.wp.kind.startsWith('jump')
                  ? hoveredNode.wp.label
                  : `Stop #${hoveredNode.wp.badge} · ${hoveredNode.wp.label}`}
            </div>
            {hoveredNode.wp.kind === 'cluster' && hoveredNode.wp.clusteredStops && (
              <div className="mt-1 space-y-0.5 font-mono-tech text-[10px] text-[#B8C0CC]">
                {hoveredNode.wp.clusteredStops.map((s) => (
                  <div key={s.stopIndex} className="flex items-center gap-2">
                    <span className="text-[#DCE67A]">#{s.stopIndex}</span>
                    <span className="truncate">{s.location.name}</span>
                    {s.pickupScu > 0 && <span className="text-[#DCE67A]">▲{s.pickupScu}</span>}
                    {s.dropoffScu > 0 && <span className="text-[#A8CBEF]">▼{s.dropoffScu}</span>}
                  </div>
                ))}
              </div>
            )}
            {hoveredNode.wp.stop && !hoveredNode.wp.kind.startsWith('jump') && (
              <div className="mt-0.5 flex flex-wrap gap-2 font-mono-tech text-[10px]">
                {hoveredNode.wp.stop.pickupScu > 0 && (
                  <span className="text-[#DCE67A]">▲ LOAD {hoveredNode.wp.stop.pickupScu} SCU</span>
                )}
                {hoveredNode.wp.stop.dropoffScu > 0 && (
                  <span className="text-[#A8CBEF]">
                    ▼ DROP {hoveredNode.wp.stop.dropoffScu} SCU
                  </span>
                )}
                <span className="text-[#8B929E]">
                  Hold after: {hoveredNode.wp.stop.holdAfterScu} SCU
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Compact Legend Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1E222B] bg-[#12141A] px-3 py-1.5 font-mono-tech text-[9px] text-[#8B929E]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full border-[1.5px] border-t-[#B6C744] border-r-[#E58548] border-b-[#5CB8D1] border-l-[#A688E8]" />
            Halo = Contract Color (split if shared)
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2 w-2 rotate-45 border border-[#89A7C7] bg-[#1E2D3F]" />{' '}
            Jump Gate
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-flex h-3.5 items-center rounded-full border border-[#DCE67A] bg-[#232A36] px-1 text-[8px] font-bold text-[#DCE67A]">
              2×
            </span>
            Planet Cluster
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-0.5 w-3 bg-[#9DA938]" /> Loaded
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block w-3 border-t-[1.5px] border-dashed border-[#8B929E]" /> Empty
          </span>
        </div>
        <span>
          {onToggleStop
            ? 'Scroll to zoom · Drag to pan · Click stop to tick off'
            : 'Scroll to zoom · Drag to pan · Hover stop for details'}
        </span>
      </div>
    </div>
  );
});

export function SystemRouteMap({
  route,
  completedStops,
  onToggleStop,
  hoveredContract,
  contractColors,
  onHoverStopContracts,
}: {
  route: PlannedRoute;
  completedStops: Record<number, boolean>;
  onToggleStop?: (stopIndex: number) => void;
  hoveredContract?: CargoContract | null;
  contractColors?: Record<string, string>;
  onHoverStopContracts?: (contractIds: string[]) => void;
}) {
  const segments = useMemo(() => buildSystemSegments(route), [route]);
  const [layoutMode, setLayoutMode] = useState<'large' | 'side-by-side'>('side-by-side');
  const [expandedSystem, setExpandedSystem] = useState<StarSystem | null>(null);

  useEffect(() => {
    if (!expandedSystem) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpandedSystem(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [expandedSystem]);

  if (segments.length === 0) return null;

  const expandedSegment = expandedSystem
    ? segments.find((s) => s.system === expandedSystem) ?? null
    : null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-mono-tech text-[10px] tracking-wider text-[#9BA3B0] uppercase">
          <Sparkles className="h-3 w-3 text-[#9DA938]" />
          STARMAP ROUTE VISUALIZATION ({segments.length} SYSTEM{segments.length === 1 ? '' : 'S'})
        </span>

        <div className="flex items-center gap-1.5">
          {segments.length >= 2 && (
            <div className="flex items-center border border-[#262C36] bg-[#14171D] p-0.5">
              <button
                type="button"
                onClick={() => setLayoutMode('large')}
                className={`flex items-center gap-1 px-2 py-0.5 font-mono-tech text-[9px] uppercase transition ${
                  layoutMode === 'large'
                    ? 'bg-[#26303F] text-[#DCE67A]'
                    : 'text-[#8B929E] hover:text-[#ECEEF2]'
                }`}
                title="Full-width large maps stacked vertically"
              >
                <Rows2 className="h-3 w-3" />
                Large
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('side-by-side')}
                className={`flex items-center gap-1 px-2 py-0.5 font-mono-tech text-[9px] uppercase transition ${
                  layoutMode === 'side-by-side'
                    ? 'bg-[#26303F] text-[#DCE67A]'
                    : 'text-[#8B929E] hover:text-[#ECEEF2]'
                }`}
                title="Compact side-by-side maps"
              >
                <Columns2 className="h-3 w-3" />
                Side-by-Side
              </button>
            </div>
          )}
        </div>
      </div>

      <div
        className={`grid grid-cols-1 gap-3 ${
          layoutMode === 'side-by-side' && segments.length >= 2 ? 'xl:grid-cols-2' : ''
        }`}
      >
        {segments.map((seg) => (
          <SingleSystemMap
            key={seg.system}
            segment={seg}
            completedStops={completedStops}
            onToggleStop={onToggleStop}
            hoveredContract={hoveredContract}
            contractColors={contractColors}
            onHoverStopContracts={onHoverStopContracts}
            large={layoutMode === 'large' || segments.length === 1}
            onExpand={() => setExpandedSystem(seg.system)}
          />
        ))}
      </div>

      {/* Fullscreen Tactical Starmap Modal */}
      {expandedSegment && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-6"
          onClick={() => setExpandedSystem(null)}
        >
          <div
            className="relative w-full max-w-6xl space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {segments.length > 1 &&
                  segments.map((seg) => (
                    <button
                      key={seg.system}
                      type="button"
                      onClick={() => setExpandedSystem(seg.system)}
                      className={`border px-3 py-1 font-mono-tech text-[10px] font-semibold uppercase transition ${
                        seg.system === expandedSegment.system
                          ? 'border-[#9DA938] bg-[#9DA938]/20 text-[#DCE67A]'
                          : 'border-[#2E3440] bg-[#14171D] text-[#8B929E] hover:text-[#ECEEF2]'
                      }`}
                    >
                      {seg.system}
                    </button>
                  ))}
              </div>
              <button
                type="button"
                onClick={() => setExpandedSystem(null)}
                className="flex items-center gap-1 border border-[#3A414E] bg-[#181B22] px-2.5 py-1 font-mono-tech text-[10px] text-[#E6E8EC] uppercase hover:border-[#9DA938]"
              >
                <X className="h-3.5 w-3.5" /> Close (Esc)
              </button>
            </div>

            <SingleSystemMap
              segment={expandedSegment}
              completedStops={completedStops}
              onToggleStop={onToggleStop}
              hoveredContract={hoveredContract}
              contractColors={contractColors}
              onHoverStopContracts={onHoverStopContracts}
              large
              interactiveZoom
            />
          </div>
        </div>
      )}
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CircleDollarSign,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Maximize2,
  Minus,
  Plus,
  Shield,
} from 'lucide-react';
import type { ShipTemplate } from '../../planner/types/planner';
import { getShipClassRank, type HangarOwnership } from '../types/hangar';

export interface FleetMassShipItem {
  id: string;
  template: ShipTemplate;
  ownership: HangarOwnership;
  notes?: string;
  callsign?: string;
  erkulUrl?: string;
  ownerUsername?: string;
}

interface PlacedShip {
  item: FleetMassShipItem;
  rank: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

const CLASS_BOX: Record<number, { w: number; h: number }> = {
  0: { w: 224, h: 112 }, // Capital
  1: { w: 152, h: 80 }, // Gunship
  2: { w: 120, h: 66 }, // Industrial / Freighter / Miner / Medical / Dropship
  3: { w: 84, h: 48 }, // Fighter
  4: { w: 58, h: 36 }, // Snub
  5: { w: 42, h: 28 }, // Ground Vehicle / Hoverbike (ATLS GEO, ROC, Ursa, Pulse, etc.)
};

export function computeConcentricFleetLayout(items: FleetMassShipItem[]): {
  placed: PlacedShip[];
  bounds: { minX: number; maxX: number; minY: number; maxY: number; width: number; height: number };
} {
  if (items.length === 0) {
    return {
      placed: [],
      bounds: { minX: -200, maxX: 200, minY: -120, maxY: 120, width: 400, height: 240 },
    };
  }

  const sorted = [...items]
    .map((item) => ({ item, rank: getShipClassRank(item.template.roleTags) }))
    .sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      const nameCmp = a.item.template.name.localeCompare(b.item.template.name);
      if (nameCmp !== 0) return nameCmp;
      return a.item.id.localeCompare(b.item.id);
    });

  const placed: PlacedShip[] = [];
  // Slight negative inset compensates for transparent margins around wireframe PNGs
  const packFactor = 0.82;
  const aspect = 1.5; // Widescreen oval formation

  const overlaps = (x: number, y: number, w: number, h: number): boolean => {
    const halfW = (w * packFactor) / 2;
    const halfH = (h * packFactor) / 2;
    for (const p of placed) {
      if (
        Math.abs(x - p.x) < halfW + (p.w * packFactor) / 2 &&
        Math.abs(y - p.y) < halfH + (p.h * packFactor) / 2
      ) {
        return true;
      }
    }
    return false;
  };

  for (let i = 0; i < sorted.length; i++) {
    const { item, rank } = sorted[i];
    const box = CLASS_BOX[rank] ?? CLASS_BOX[4];

    if (i === 0) {
      placed.push({ item, rank, x: 0, y: 0, w: box.w, h: box.h });
      continue;
    }

    // Tight Archimedean spiral outward with golden-angle phase offset
    let angle = i * 2.399963229728653;
    let radius = 6;
    let foundX = 0;
    let foundY = 0;

    for (let step = 0; step < 4000; step++) {
      const cx = Math.cos(angle) * radius * aspect;
      const cy = Math.sin(angle) * radius;
      if (!overlaps(cx, cy, box.w, box.h)) {
        foundX = cx;
        foundY = cy;
        break;
      }
      angle += 0.14;
      radius += 0.72;
    }

    placed.push({ item, rank, x: foundX, y: foundY, w: box.w, h: box.h });
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of placed) {
    minX = Math.min(minX, p.x - p.w / 2);
    maxX = Math.max(maxX, p.x + p.w / 2);
    minY = Math.min(minY, p.y - p.h / 2);
    maxY = Math.max(maxY, p.y + p.h / 2);
  }

  const pad = 20;
  minX -= pad;
  maxX += pad;
  minY -= pad;
  maxY += pad;

  return {
    placed,
    bounds: {
      minX,
      maxX,
      minY,
      maxY,
      width: Math.max(1, maxX - minX),
      height: Math.max(1, maxY - minY),
    },
  };
}

interface FleetMassViewProps {
  title: string;
  items: FleetMassShipItem[];
  emptyMessage?: string;
}

function formatHullDisplayName(manufacturer: string, name: string): string {
  const m = manufacturer.trim();
  const n = name.trim();
  if (!m || m.toLowerCase() === 'unknown') return n;
  if (n.toLowerCase().startsWith(m.toLowerCase())) return n;
  return `${m} ${n}`;
}

export function FleetMassView({ title, items, emptyMessage }: FleetMassViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState({ width: 1000, height: 620 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [showLabels, setShowLabels] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const transformRef = useRef({ zoom, pan });
  transformRef.current = { zoom, pan };

  const layout = useMemo(() => computeConcentricFleetLayout(items), [items]);

  const fitFleet = useCallback(
    (vpW: number, vpH: number) => {
      const scaleX = vpW / layout.bounds.width;
      const scaleY = vpH / layout.bounds.height;
      const nextZoom = Math.max(0.22, Math.min(3.4, Math.min(scaleX, scaleY) * 0.92));
      const centerX = (layout.bounds.minX + layout.bounds.maxX) / 2;
      const centerY = (layout.bounds.minY + layout.bounds.maxY) / 2;
      setZoom(nextZoom);
      setPan({
        x: vpW / 2 - centerX * nextZoom,
        y: vpH / 2 - centerY * nextZoom,
      });
    },
    [layout.bounds],
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewport({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    fitFleet(viewport.width, viewport.height);
  }, [fitFleet, viewport.width, viewport.height]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const { zoom: oldZoom, pan: oldPan } = transformRef.current;
      const factor = e.deltaY < 0 ? 1.14 : 0.88;
      const nextZoom = Math.max(0.2, Math.min(5.0, oldZoom * factor));
      const ratio = nextZoom / oldZoom;
      setPan({
        x: mx - (mx - oldPan.x) * ratio,
        y: my - (my - oldPan.y) * ratio,
      });
      setZoom(nextZoom);
    };

    el.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleNativeWheel);
  }, []);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    setDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({ x: dragStartRef.current.panX + dx, y: dragStartRef.current.panY + dy });
  };

  const handleMouseUp = () => {
    setDragging(false);
    dragStartRef.current = null;
  };

  const activeShip = useMemo(() => {
    const targetId = hoveredId ?? pinnedId;
    if (!targetId) return null;
    return layout.placed.find((p) => p.item.id === targetId)?.item ?? null;
  }, [hoveredId, pinnedId, layout.placed]);

  if (items.length === 0) {
    return (
      <div className="ref-panel font-mono-tech py-16 text-center text-xs text-[#8B929E]">
        {emptyMessage || 'No ships to display in Fleet View.'}
      </div>
    );
  }

  return (
    <section className="ref-panel flex flex-1 flex-col overflow-hidden">
      <div className="ref-strip">
        <span>
          // {title.toUpperCase()} · {items.length} UNIQUE HULL{items.length === 1 ? '' : 'S'}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowLabels((v) => !v)}
            className={`font-mono-tech inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[10px] uppercase transition ${
              showLabels
                ? 'border-[#89A7C7] bg-[#89A7C7]/20 text-[#DCE8F5]'
                : 'ref-btn-steel'
            }`}
          >
            {showLabels ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
            {showLabels ? 'Hide Labels' : 'Labels'}
          </button>
          <button
            type="button"
            onClick={() => setShowNotes((v) => !v)}
            className={`font-mono-tech inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[10px] uppercase transition ${
              showNotes
                ? 'border-[#9DA938] bg-[#9DA938]/20 text-[#DCE67A]'
                : 'ref-btn-steel'
            }`}
          >
            <FileText className="h-3 w-3" />
            {showNotes ? 'Hide Notes' : 'Notes'}
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.2, z * 0.85))}
            title="Zoom Out"
            className="ref-btn-steel p-1"
          >
            <Minus className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => fitFleet(viewport.width, viewport.height)}
            title="Fit Entire Fleet"
            className="ref-btn-steel font-mono-tech inline-flex items-center gap-1 px-2 py-0.5 text-[10px] uppercase"
          >
            <Maximize2 className="h-3 w-3" />
            Fit
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(5.0, z * 1.18))}
            title="Zoom In"
            className="ref-btn-steel p-1"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Interactive Holotable Canvas */}
      <div
        ref={containerRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onClick={(e) => {
          if (e.target === e.currentTarget) setPinnedId(null);
        }}
        className={`relative min-h-[540px] w-full flex-1 overflow-hidden bg-[#0E1014] select-none ${
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        style={{
          backgroundImage:
            'radial-gradient(circle at center, rgba(137, 167, 199, 0.08) 0%, rgba(14, 16, 20, 0) 68%), linear-gradient(to right, rgba(139,146,158,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(139,146,158,0.05) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 28px 28px, 28px 28px',
        }}
      >
        {/* World Transform Layer */}
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
          }}
          className="pointer-events-none absolute top-0 left-0"
        >
          {/* Subtle Concentric Radar Rings */}
          {[220, 420, 650, 900].map((r) => (
            <div
              key={r}
              style={{
                width: r * 2 * 1.48,
                height: r * 2,
                left: -r * 1.48,
                top: -r,
              }}
              className="pointer-events-none absolute rounded-full border border-dashed border-[#3B4352]/25"
            />
          ))}

          {/* Individual Unique Ship Hulls */}
          {layout.placed.map(({ item, rank, x, y, w, h }) => {
            const isActive = activeShip?.id === item.id;
            const isCapital = rank === 0;
            const isPledge = item.ownership === 'pledge';
            return (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setHoveredId(item.id)}
                onMouseLeave={() => setHoveredId((cur) => (cur === item.id ? null : cur))}
                onClick={(e) => {
                  e.stopPropagation();
                  setPinnedId((cur) => (cur === item.id ? null : item.id));
                }}
                style={{
                  left: x - w / 2,
                  top: y - h / 2,
                  width: w,
                  height: h,
                }}
                className="pointer-events-auto group absolute flex flex-col items-center justify-center p-1 transition-transform duration-150 hover:z-30 hover:scale-110 focus:outline-none"
              >
                <img
                  src={item.template.wireframeUrl}
                  alt={item.template.name}
                  draggable={false}
                  loading="lazy"
                  decoding="async"
                  className={`h-full w-full object-contain transition duration-150 ${
                    isActive
                      ? 'opacity-100 drop-shadow-[0_0_12px_rgba(220,230,122,0.7)]'
                      : isCapital
                        ? 'opacity-95 drop-shadow-[0_0_8px_rgba(200,100,40,0.3)] group-hover:opacity-100'
                        : 'opacity-82 group-hover:opacity-100'
                  }`}
                />

                {(showLabels || isActive || (showNotes && Boolean(item.notes))) && (
                  <div
                    style={{
                      transform: `translateX(-50%) scale(${1 / zoom})`,
                      transformOrigin: 'top center',
                    }}
                    className="pointer-events-none absolute top-[82%] left-1/2 z-40 flex flex-col items-center gap-px text-center"
                  >
                    {(showLabels || isActive) && (
                      <div className="whitespace-nowrap rounded-[2px] bg-[#0E1014]/65 px-1.5 py-px [text-shadow:0_1px_4px_rgba(0,0,0,0.95)]">
                        <span className="font-mono-tech text-[10px] font-semibold text-[#ECEEF2]">
                          {item.callsign ? item.callsign : item.template.name}
                        </span>
                        {item.ownerUsername && (
                          <span className="font-mono-tech ml-1 text-[9px] text-[#9DA938]">
                            · {item.ownerUsername}
                          </span>
                        )}
                        {isPledge && (
                          <span className="font-mono-tech ml-1 text-[9px] text-[#89A7C7]">$</span>
                        )}
                      </div>
                    )}
                    {showNotes && item.notes && (
                      <div className="max-w-[210px] truncate rounded-[2px] bg-[#0E1014]/60 px-1.5 py-px font-mono-tech text-[9px] text-[#DCE67A] [text-shadow:0_1px_4px_rgba(0,0,0,0.95)]">
                        {item.notes}
                      </div>
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Bottom-Left Tactical Hull Inspector HUD */}
        <div className="pointer-events-none absolute bottom-3 left-3 z-40">
          {activeShip ? (
            <div className="ref-panel pointer-events-auto flex items-center gap-3 px-3 py-2 shadow-2xl">
              <img
                src={activeShip.template.wireframeUrl}
                alt={activeShip.template.name}
                loading="lazy"
                decoding="async"
                className="h-10 w-14 shrink-0 object-contain"
              />
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="font-display text-sm font-bold tracking-wider text-[#ECEEF2] uppercase">
                    {formatHullDisplayName(activeShip.template.manufacturer, activeShip.template.name)}
                  </span>
                  {activeShip.ownership === 'pledge' && (
                    <span
                      title="Pledge Ship"
                      className="inline-flex items-center gap-0.5 rounded-[2px] border border-[#89A7C7]/50 bg-[#89A7C7]/15 px-1 py-px font-mono-tech text-[9px] font-bold text-[#89A7C7]"
                    >
                      <CircleDollarSign className="h-2.5 w-2.5" />
                      PLEDGE
                    </span>
                  )}
                </div>
                <div className="font-mono-tech flex flex-wrap items-center gap-2 text-[10px] text-[#8B929E]">
                  <span>{activeShip.template.roleTags.join(', ')}</span>
                  {activeShip.callsign && (
                    <span className="text-[#DCE67A]">&ldquo;{activeShip.callsign}&rdquo;</span>
                  )}
                  {activeShip.ownerUsername && (
                    <span className="inline-flex items-center gap-1 text-[#B8C0CC]">
                      <Shield className="h-2.5 w-2.5 text-[#9DA938]" />
                      {activeShip.ownerUsername}
                    </span>
                  )}
                </div>
                {(activeShip.notes || activeShip.erkulUrl) && (
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    {activeShip.notes && (
                      <span className="font-mono-tech text-[10px] text-[#D3D8E0]">
                        {activeShip.notes}
                      </span>
                    )}
                    {activeShip.erkulUrl && (
                      <a
                        href={activeShip.erkulUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono-tech inline-flex items-center gap-1 rounded-[2px] bg-[#89A7C7]/15 px-1.5 py-px text-[10px] font-semibold text-[#9EC2E6] transition hover:bg-[#89A7C7]/30 hover:text-white"
                      >
                        Erkul
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="font-mono-tech rounded-[2px] border border-[#2C3340] bg-[#121316]/85 px-2.5 py-1 text-[10px] text-[#8B929E]">
              Scroll to zoom · Drag to pan · Hover or click any hull to inspect
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MapPin, Search, X } from 'lucide-react';
import type { CargoLocation } from '../data/cargoLocations';
import { getLocationById, searchCargoLocations } from '../utils/locationMatcher';

interface LocationPickerProps {
  valueId: string | null;
  placeholder?: string;
  onChange: (loc: CargoLocation | null) => void;
  compact?: boolean;
  allowClear?: boolean;
  warning?: boolean;
}

const SYSTEM_BADGE: Record<string, string> = {
  stanton: 'border-[#5B84B1]/50 bg-[#5B84B1]/15 text-[#A8CBEF]',
  pyro: 'border-[#C86428]/50 bg-[#C86428]/15 text-[#F2A679]',
  nyx: 'border-[#9DA938]/50 bg-[#9DA938]/15 text-[#DCE67A]',
};

export function LocationPicker({
  valueId,
  placeholder = 'Search station, city, outpost...',
  onChange,
  compact = false,
  allowClear = false,
  warning = false,
}: LocationPickerProps) {
  const selected = useMemo(() => getLocationById(valueId), [valueId]);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [menuRect, setMenuRect] = useState<{ top: number; left: number; width: number } | null>(
    null,
  );
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const results = useMemo(() => searchCargoLocations(query, 16), [query]);

  // Position the portaled dropdown cleanly below (or above if near bottom of viewport)
  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const width = Math.max(r.width, 280);
    const left = Math.min(r.left, window.innerWidth - width - 12);
    const spaceBelow = window.innerHeight - r.bottom;
    const estHeight = 270;
    const top =
      spaceBelow < estHeight && r.top > estHeight
        ? Math.max(8, r.top - estHeight - 4)
        : r.bottom + 4;
    setMenuRect({ top, left: Math.max(8, left), width });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const onScrollOrResize = () => updatePosition();
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setQuery('');
        }}
        className={`flex w-full items-center justify-between gap-1.5 border text-left transition ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
        } ${
          warning
            ? 'border-[#C86428]/80 bg-[#C86428]/12 text-[#F2A679]'
            : 'border-[#2E3440] bg-[#14171D] text-[#E6E8EC] hover:border-[#4A5568]'
        }`}
      >
        <span className="flex min-w-0 items-center gap-1.5 truncate">
          <MapPin className="h-3 w-3 shrink-0 text-[#8B929E]" />
          {selected ? (
            <>
              <span className="truncate font-medium">{selected.name}</span>
              <span
                className={`shrink-0 border px-1 py-0.2 font-mono-tech text-[9px] uppercase ${
                  SYSTEM_BADGE[selected.system] ?? ''
                }`}
              >
                {selected.system.slice(0, 3)}
              </span>
            </>
          ) : (
            <span className="truncate text-[#8B929E]">{placeholder}</span>
          )}
        </span>
        {allowClear && selected && (
          <span
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              onChange(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.stopPropagation();
                onChange(null);
              }
            }}
            className="text-[#8B929E] hover:text-[#ECEEF2]"
            title="Clear location"
          >
            <X className="h-3 w-3" />
          </span>
        )}
      </button>

      {open &&
        menuRect &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              top: menuRect.top,
              left: menuRect.left,
              width: menuRect.width,
              zIndex: 100,
            }}
            className="ref-panel shadow-2xl"
          >
            <div className="flex items-center gap-1.5 border-b border-[#262C36] bg-[#121419] px-2.5 py-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-[#8B929E]" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Type station, outpost, planet, system..."
                className="w-full bg-transparent text-xs text-[#ECEEF2] placeholder-[#6B7280] focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="text-[#8B929E] hover:text-[#ECEEF2]"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
            <div className="max-h-60 overflow-y-auto divide-y divide-[#1E222B] bg-[#14171D]">
              {results.length === 0 ? (
                <div className="px-3 py-3 text-center font-mono-tech text-[11px] text-[#8B929E]">
                  No matching locations
                </div>
              ) : (
                results.map((loc) => (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => {
                      onChange(loc);
                      setOpen(false);
                    }}
                    className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left text-xs transition hover:bg-[#1E242E]"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-[#ECEEF2]">{loc.name}</div>
                      <div className="font-mono-tech text-[9px] text-[#8B929E] uppercase">
                        {loc.parentBody ? `${loc.parentBody} · ` : ''}
                        {loc.kind}
                        {loc.surface ? ' · surface' : ' · orbital'}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 border px-1.5 py-0.5 font-mono-tech text-[9px] uppercase ${
                        SYSTEM_BADGE[loc.system] ?? ''
                      }`}
                    >
                      {loc.system}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

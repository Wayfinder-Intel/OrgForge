import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface TourSpotlightBackdropProps {
  /** CSS selector (or comma-separated selectors) for the primary element to spotlight */
  targetSelector?: string;
  /** Optional secondary element to also keep un-dimmed (e.g. active nav tab alongside main workspace) */
  secondarySelector?: string;
  /** Optional extra padding around the target element in px */
  padding?: number;
  /** Accent color matching the current tour step */
  accent?: 'olive' | 'orange';
  /** Called whenever the card should anchor to 'top' vs 'bottom' to avoid covering the spotlight */
  onCardAnchorChange?: (anchor: 'top' | 'bottom') => void;
  /** Optional keyboard navigation hooks */
  onClose?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
}

function findVisibleTarget(selector: string): HTMLElement | null {
  const candidates = document.querySelectorAll<HTMLElement>(selector);
  for (const el of candidates) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      return el;
    }
  }
  return null;
}

/**
 * Full-screen dimmed spotlight backdrop with a live cutout around the active tour target.
 * Fades out the rest of the interface while framing the highlighted element with
 * OrgForge tactical corner brackets.
 */
export function TourSpotlightBackdrop({
  targetSelector,
  secondarySelector,
  padding = 8,
  accent = 'olive',
  onCardAnchorChange,
  onClose,
  onPrev,
  onNext,
}: TourSpotlightBackdropProps) {
  const [rect, setRect] = useState<SpotlightRect | null>(null);
  const [secondaryRect, setSecondaryRect] = useState<SpotlightRect | null>(null);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  // Keyboard shortcuts: Esc to exit, Left/Right arrows to navigate steps
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose?.();
      } else if (e.key === 'ArrowRight') {
        onNext?.();
      } else if (e.key === 'ArrowLeft') {
        onPrev?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, onPrev, onNext]);

  useEffect(() => {
    if (!targetSelector) {
      setRect(null);
      onCardAnchorChange?.('bottom');
      return;
    }

    let resizeObserver: ResizeObserver | null = null;
    let scrolledOnce = false;

    const measure = (allowScroll: boolean) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setViewport({ w: vw, h: vh });

      const el = findVisibleTarget(targetSelector);
      if (!el) {
        setRect(null);
        onCardAnchorChange?.('bottom');
        return;
      }

      const raw = el.getBoundingClientRect();
      // If the element is mostly off-screen, scroll it smoothly into view once per step
      if (allowScroll && !scrolledOnce && (raw.top < 72 || raw.bottom > vh - 40)) {
        scrolledOnce = true;
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      }

      // Clamp cutout neatly within the visible viewport
      const top = Math.max(4, raw.top - padding);
      const left = Math.max(4, raw.left - padding);
      const right = Math.min(vw - 4, raw.right + padding);
      const bottom = Math.min(vh - 4, raw.bottom + padding);
      const width = Math.max(0, right - left);
      const height = Math.max(0, bottom - top);

      if (width > 0 && height > 0) {
        setRect({ top, left, width, height });
        // If spotlight occupies the lower band where the floating tour dialog sits, flip dialog to top
        const bottomBandTop = vh - 260;
        const overlapsBottom = bottom > bottomBandTop && top > 210;
        onCardAnchorChange?.(overlapsBottom ? 'top' : 'bottom');
      } else {
        setRect(null);
        onCardAnchorChange?.('bottom');
      }

      if (secondarySelector) {
        const secEl = findVisibleTarget(secondarySelector);
        if (secEl) {
          const sr = secEl.getBoundingClientRect();
          const st = Math.max(4, sr.top - 5);
          const sl = Math.max(4, sr.left - 5);
          const sw = Math.max(0, Math.min(vw - 4, sr.right + 5) - sl);
          const sh = Math.max(0, Math.min(vh - 4, sr.bottom + 5) - st);
          setSecondaryRect(sw > 0 && sh > 0 ? { top: st, left: sl, width: sw, height: sh } : null);
        } else {
          setSecondaryRect(null);
        }
      } else {
        setSecondaryRect(null);
      }

      if (typeof ResizeObserver !== 'undefined' && !resizeObserver) {
        resizeObserver = new ResizeObserver(() => measure(false));
        resizeObserver.observe(el);
      }
    };

    measure(true);
    const t1 = window.setTimeout(() => measure(false), 90);
    const t2 = window.setTimeout(() => measure(false), 280);
    const t3 = window.setTimeout(() => measure(false), 520);

    const onViewportChange = () => measure(false);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
      resizeObserver?.disconnect();
    };
  }, [targetSelector, secondarySelector, padding, onCardAnchorChange]);

  const strokeColor = accent === 'orange' ? '#F2A679' : '#DCE67A';
  const glowColor =
    accent === 'orange' ? 'rgba(200, 100, 40, 0.42)' : 'rgba(157, 169, 56, 0.42)';

  const overlay = (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[45] transition-opacity duration-200"
    >
      <svg
        width={viewport.w}
        height={viewport.h}
        viewBox={`0 0 ${viewport.w} ${viewport.h}`}
        className="block h-full w-full"
      >
        <defs>
          <mask id="orgforge-tour-spotlight-mask">
            <rect x={0} y={0} width={viewport.w} height={viewport.h} fill="white" />
            {rect && (
              <rect
                x={rect.left}
                y={rect.top}
                width={rect.width}
                height={rect.height}
                rx={3}
                ry={3}
                fill="black"
              />
            )}
            {secondaryRect && (
              <rect
                x={secondaryRect.left}
                y={secondaryRect.top}
                width={secondaryRect.width}
                height={secondaryRect.height}
                rx={3}
                ry={3}
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          x={0}
          y={0}
          width={viewport.w}
          height={viewport.h}
          fill="rgba(7, 9, 13, 0.74)"
          mask="url(#orgforge-tour-spotlight-mask)"
        />
      </svg>

      {rect && (
        <div
          className="pointer-events-none fixed rounded-[3px] border transition-all duration-200 ease-out"
          style={{
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
            borderColor: strokeColor,
            boxShadow: `0 0 0 1px ${glowColor}, 0 0 28px ${glowColor}`,
          }}
        >
          <span
            className="absolute -top-0.5 -left-0.5 h-3 w-3 border-t-2 border-l-2"
            style={{ borderColor: strokeColor }}
          />
          <span
            className="absolute -top-0.5 -right-0.5 h-3 w-3 border-t-2 border-r-2"
            style={{ borderColor: strokeColor }}
          />
          <span
            className="absolute -bottom-0.5 -left-0.5 h-3 w-3 border-b-2 border-l-2"
            style={{ borderColor: strokeColor }}
          />
          <span
            className="absolute -right-0.5 -bottom-0.5 h-3 w-3 border-r-2 border-b-2"
            style={{ borderColor: strokeColor }}
          />
        </div>
      )}
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(overlay, document.body) : null;
}

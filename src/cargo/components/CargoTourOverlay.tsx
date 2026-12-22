import { useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clipboard,
  Compass,
  Navigation,
  Route,
  Ship,
  X,
} from 'lucide-react';
import { TourSpotlightBackdrop } from '../../components/TourSpotlightBackdrop';

interface CargoTourStep {
  idx: string;
  tag: string;
  targetSelector: string;
  title: string;
  subtitle: string;
  summary: string;
  bullets: string[];
  accent: 'olive' | 'orange';
  icon: typeof Ship;
}

export const CARGO_TOUR_STEPS: CargoTourStep[] = [
  {
    idx: '01',
    tag: 'STEP 01 // PICK HULL',
    targetSelector: '[data-tour="cargo-ship"]',
    title: 'Choose Your Ship (No Sign-In Needed)',
    subtitle: 'ALL SHIPS · CUSTOM SCU · OPTIONAL MY HANGAR',
    summary:
      'Cargo Route Planner works immediately without signing in. Pick any hauler in All Ships, enter Custom SCU, or optionally sign in with Discord to pull ships from your OrgForge Hangar.',
    bullets: [
      'Live telemetry watches Peak Hold SCU, Max Crate Fit, and Orbital-Only hulls (e.g. Hull C cannot land at surface outposts).',
      'Optionally pick a Starting Location so your first leg and deadhead transit are plotted from where you are parked.',
    ],
    accent: 'olive',
    icon: Ship,
  },
  {
    idx: '02',
    tag: 'STEP 02 // INGEST CONTRACTS',
    targetSelector: '[data-tour="cargo-ingest"]',
    title: 'Paste Screenshots with Ctrl+V',
    subtitle: '100% LOCAL BROWSER OCR · AUTO-MERGE SCROLLED SNIPS',
    summary:
      'Press PrintScreen (full screen) or Win+Shift+S (snip) on any Star Citizen hauling, Covalex delivery, courier, or package recovery contract, then press Ctrl+V anywhere on this page. Screenshots never leave your PC.',
    bullets: [
      'Reads pickups, drop-offs, SCU volumes (including .25 & 0.125 SCU hand-carry packages), rewards, and max container sizes.',
      'Long scrolling contract? Just scroll down and paste a second snip—overlapping legs merge automatically without doubling the payout.',
      'You can also drag-and-drop or browse image files in Panel 02.',
    ],
    accent: 'orange',
    icon: Clipboard,
  },
  {
    idx: '03',
    tag: 'STEP 03 // INSPECT MAPS & CULL',
    targetSelector: '[data-tour="cargo-maps"], [data-tour="cargo-pool"]',
    title: 'Read Color Halos, Deadhead Legs & Clusters',
    subtitle: 'ZOOM & PAN · HOVER SYNC · OPTIMIZE / NO MIX',
    summary:
      'Every visited star system gets its own interactive starmap. Toggle contracts on/off in Panel 03 to shape your run before committing.',
    bullets: [
      'Outer halos match each contract’s color on the left and split into halves/thirds/quarters on shared hubs. Hover a contract or a map dot to cross-highlight both sides.',
      'Solid olive lines mean cargo is onboard; dotted grey lines mean an empty zero-profit deadhead leg—easy to spot and cull.',
      'Scroll to zoom & drag to pan any map. Click a 2× / 3× planet cluster to zoom in and fan out surface stops into a neat planet bubble.',
      'Use Optimize to prune far-flung detours, or No Mix to guarantee duplicate commodities (like two Hydrogen jobs) are never in your hold at the same time.',
    ],
    accent: 'olive',
    icon: Route,
  },
  {
    idx: '04',
    tag: 'STEP 04 // FLY THE RUN',
    targetSelector: '[data-tour="cargo-flight-plan"]',
    title: 'Hit SET ROUTE & GO to Track Progress',
    subtitle: 'TICK OFF ON MAP OR LIST · LIVE CASH EARNED',
    summary:
      'Once your route looks clean, click SET ROUTE & GO to lock in your interactive Flight Plan checklist.',
    bullets: [
      'Tick off completed stops in the Flight Plan OR by clicking stop dots directly on the starmaps.',
      'Completed contracts automatically grey out in Panel 03 while your Cash Earned counter ticks up live.',
      'Watch for ▲ COLLECT (hand-carry package, not freight elevator) and ⚠ Keep Separate (duplicate commodity carried for 2+ contracts at once).',
    ],
    accent: 'orange',
    icon: Navigation,
  },
];

interface CargoTourOverlayProps {
  stepIndex: number;
  onChangeStep: (nextIndex: number) => void;
  onClose: () => void;
}

export function CargoTourOverlay({
  stepIndex,
  onChangeStep,
  onClose,
}: CargoTourOverlayProps) {
  const [cardAnchor, setCardAnchor] = useState<'top' | 'bottom'>('bottom');
  const step = CARGO_TOUR_STEPS[stepIndex] ?? CARGO_TOUR_STEPS[0];
  const Icon = step.icon;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === CARGO_TOUR_STEPS.length - 1;

  return (
    <>
      <TourSpotlightBackdrop
        targetSelector={step.targetSelector}
        accent={step.accent}
        onCardAnchorChange={setCardAnchor}
        onClose={onClose}
        onPrev={!isFirst ? () => onChangeStep(stepIndex - 1) : undefined}
        onNext={!isLast ? () => onChangeStep(stepIndex + 1) : undefined}
      />
      <div
        role="dialog"
        aria-label={`Cargo Tour Step ${step.idx}`}
        className={`fixed inset-x-3 z-50 mx-auto max-w-2xl transition-all duration-200 ${
          cardAnchor === 'top' ? 'top-20' : 'bottom-4'
        }`}
      >
      <div className="relative border border-[#B5C244]/85 bg-[#14161B]/98 shadow-[0_0_0_1px_rgba(157,169,56,0.22),0_18px_48px_rgba(0,0,0,0.75)] backdrop-blur-md">
        <span className="pointer-events-none absolute -top-px -left-px h-3 w-3 border-t-2 border-l-2 border-[#DCE67A]" />
        <span className="pointer-events-none absolute -top-px -right-px h-3 w-3 border-t-2 border-r-2 border-[#DCE67A]" />
        <span className="pointer-events-none absolute -bottom-px -left-px h-3 w-3 border-b-2 border-l-2 border-[#DCE67A]" />
        <span className="pointer-events-none absolute -right-px -bottom-px h-3 w-3 border-r-2 border-b-2 border-[#DCE67A]" />

        <div className="ref-strip">
          <div className="flex items-center gap-2">
            <Compass className="h-3.5 w-3.5 text-[#DCE67A]" />
            <span>
              // CARGO TOUR · STEP {step.idx} / 0{CARGO_TOUR_STEPS.length} · {step.tag}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tour"
            className="text-[#B8C0CC] transition hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div
          className={`${step.accent === 'orange' ? 'ref-hatch-orange' : 'ref-hatch-olive'} h-1 w-full opacity-85`}
        />

        <div className="space-y-3 p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] border ${
                step.accent === 'orange'
                  ? 'border-[#C86428]/60 bg-[#C86428]/15 text-[#F2A679]'
                  : 'border-[#9DA938]/60 bg-[#9DA938]/15 text-[#DCE67A]'
              }`}
            >
              <Icon className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold tracking-wider text-[#ECEEF2] uppercase">
                {step.title}
              </h3>
              <div className="font-mono-tech text-[10px] tracking-wider text-[#8B929E] uppercase">
                {step.subtitle}
              </div>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-[#D2DCE8]">{step.summary}</p>

          <ul className="space-y-1.5 text-xs text-[#B8C0CC]">
            {step.bullets.map((b) => (
              <li key={b} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9DA938]" />
                <span>{b}</span>
              </li>
            ))}
          </ul>

          <div className="flex items-center justify-between gap-2 border-t border-[#252B36] pt-3">
            <div className="flex items-center gap-1.5">
              {CARGO_TOUR_STEPS.map((s, i) => (
                <button
                  key={s.idx}
                  type="button"
                  onClick={() => onChangeStep(i)}
                  aria-label={`Go to step ${i + 1}`}
                  className={`h-1.5 rounded-[1px] transition-all ${
                    i === stepIndex ? 'w-6 bg-[#9DA938]' : 'w-2 bg-[#333B49] hover:bg-[#5A6577]'
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isFirst}
                onClick={() => onChangeStep(Math.max(0, stepIndex - 1))}
                className="ref-btn-steel font-display inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] uppercase disabled:opacity-35"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Back
              </button>
              {isLast ? (
                <button
                  type="button"
                  onClick={onClose}
                  className="ref-btn-olive font-display inline-flex items-center gap-1 px-3.5 py-1.5 text-[11px] uppercase"
                >
                  Done
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onChangeStep(Math.min(CARGO_TOUR_STEPS.length - 1, stepIndex + 1))}
                  className="ref-btn-olive font-display inline-flex items-center gap-1 px-3.5 py-1.5 text-[11px] uppercase"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
    </>
  );
}

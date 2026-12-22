import { useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  ImageDown,
  Rocket,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { TourSpotlightBackdrop } from '../../components/TourSpotlightBackdrop';
import type { HangarTab } from '../types/hangar';

export interface HangarTourStep {
  idx: string;
  tab: HangarTab;
  tag: string;
  targetSelector: string;
  secondarySelector?: string;
  title: string;
  subtitle: string;
  summary: string;
  bullets: string[];
  accent: 'olive' | 'orange';
  icon: typeof Rocket;
}

export const HANGAR_TOUR_STEPS: HangarTourStep[] = [
  {
    idx: '01',
    tab: 'my-hangar',
    tag: 'STEP 01 // REGISTER YOUR SHIPS',
    targetSelector: '[data-tour="hangar-add-bar"], [data-tour="hangar-tab-my-hangar"]',
    secondarySelector: '[data-tour="hangar-tab-my-hangar"]',
    title: 'Add Ships to Your Personal Hangar',
    subtitle: 'QUICK SEARCH · BROWSE ALL · PLEDGE VS. AUEC',
    summary:
      'Use the Quick Search bar to add any Star Citizen ship or ground vehicle in one click, or open Browse All to filter the full catalog by role.',
    bullets: [
      'Mark ships as Pledge ($) or In-Game (aUEC) — after a Star Citizen wipe, use Clear Non-Pledge to remove aUEC ships in one click.',
      'Add multiple copies of the same hull if you own duplicates, and attach custom callsigns, loadout notes, or Erkul build links.',
    ],
    accent: 'olive',
    icon: Rocket,
  },
  {
    idx: '02',
    tab: 'my-hangar',
    tag: 'STEP 02 // VIEWS, EXPORTS & SUITE SYNC',
    targetSelector: '[data-tour="hangar-view-export"], [data-tour="hangar-tab-my-hangar"]',
    secondarySelector: '[data-tour="hangar-tab-my-hangar"]',
    title: 'Switch Views, Export PNGs & Sync Across Tools',
    subtitle: 'CARDS · FLEET VIEW · OPS PLANNER & CARGO SYNC',
    summary:
      'Toggle between detailed Cards and the visual Fleet View armada, or click Copy PNG to drop a clean fleet graphic straight into Discord.',
    bullets: [
      'Every ship in your Hangar automatically appears in Ops Planner when deploying ships to an op.',
      'All cargo-capable hulls (from small 2–12 SCU couriers up to capital freighters) also appear automatically in Cargo Route Planner.',
    ],
    accent: 'orange',
    icon: ImageDown,
  },
  {
    idx: '03',
    tab: 'org-fleet',
    tag: 'STEP 03 // ORG FLEET REGISTRY',
    targetSelector: '[data-tour="hangar-org-telemetry"], [data-tour="hangar-tab-org-fleet"]',
    secondarySelector: '[data-tour="hangar-tab-org-fleet"]',
    title: 'Inspect Your Combined Org Fleet',
    subtitle: 'TOTAL HULLS · CAPITALS · DISCORD & PNG EXPORT',
    summary:
      'Switch to Org Fleet to see every registered pilot’s ships combined into one live org registry—total hulls, unique models, capitals, and pledge vs. aUEC split.',
    bullets: [
      'Click Discord Text for a formatted text manifest, or Copy Fleet Cards / Fleet View (PNG) to share a visual org fleet poster.',
      'Switching your active org in the top-right dropdown instantly updates the fleet registry for that org.',
    ],
    accent: 'olive',
    icon: Users,
  },
  {
    idx: '04',
    tab: 'org-fleet',
    tag: 'STEP 04 // FILTER & DRILL DOWN',
    targetSelector: '[data-tour="hangar-org-filters"], [data-tour="hangar-tab-org-fleet"]',
    secondarySelector: '[data-tour="hangar-tab-org-fleet"]',
    title: 'Filter by Hull, Pilot, Role or Ownership',
    subtitle: 'BY HULL · BY PILOT · FLEET VIEW',
    summary:
      'Search across ship names, manufacturers, pilots, callsigns, or loadout notes to see who can bring what to your next operation.',
    bullets: [
      'Click any hull card in By Hull view to inspect every orgmate who owns it, along with their notes and Erkul links.',
      'Use By Pilot to browse individual hangars, or Fleet View to see the entire org armada scaled side by side.',
    ],
    accent: 'orange',
    icon: SlidersHorizontal,
  },
];

interface HangarTourOverlayProps {
  stepIndex: number;
  onChangeStep: (nextIndex: number) => void;
  onClose: () => void;
}

export function HangarTourOverlay({
  stepIndex,
  onChangeStep,
  onClose,
}: HangarTourOverlayProps) {
  const [cardAnchor, setCardAnchor] = useState<'top' | 'bottom'>('bottom');
  const step = HANGAR_TOUR_STEPS[stepIndex] ?? HANGAR_TOUR_STEPS[0];
  const Icon = step.icon;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === HANGAR_TOUR_STEPS.length - 1;

  return (
    <>
      <TourSpotlightBackdrop
        targetSelector={step.targetSelector}
        secondarySelector={step.secondarySelector}
        accent={step.accent}
        onCardAnchorChange={setCardAnchor}
        onClose={onClose}
        onPrev={!isFirst ? () => onChangeStep(stepIndex - 1) : undefined}
        onNext={!isLast ? () => onChangeStep(stepIndex + 1) : undefined}
      />
      <div
        role="dialog"
        aria-label={`Hangar Tour Step ${step.idx}`}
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
                // HANGAR TOUR · STEP {step.idx} / 0{HANGAR_TOUR_STEPS.length} · {step.tag}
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
                {HANGAR_TOUR_STEPS.map((s, i) => (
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
                    onClick={() =>
                      onChangeStep(Math.min(HANGAR_TOUR_STEPS.length - 1, stepIndex + 1))
                    }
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

import { useState } from 'react';
import {
  CalendarRange,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Crosshair,
  Rocket,
  Users,
  X,
} from 'lucide-react';
import { TourSpotlightBackdrop } from '../../components/TourSpotlightBackdrop';
import type { PlannerTab } from '../types/planner';

export interface PlannerTourStep {
  idx: string;
  tab: PlannerTab;
  tag: string;
  targetSelector: string;
  title: string;
  subtitle: string;
  summary: string;
  bullets: string[];
  accent: 'olive' | 'orange';
  icon: typeof CalendarRange;
}

export const PLANNER_TOUR_STEPS: PlannerTourStep[] = [
  {
    idx: '01',
    tab: 'events',
    tag: 'STEP 01 // RSVP',
    targetSelector: '[data-tour="planner-rsvp"]',
    title: 'Join an Op & Set Your Status',
    subtitle: 'ATTENDING · TENTATIVE · UNASSIGNED POOL',
    summary:
      'Start in the left panel by clicking Attending—or Tentative if you are not 100% sure you can make it. Times are always shown in your own local timezone.',
    bullets: [
      'You start in the Unassigned Pool until you bring a ship or claim an open seat.',
      'Tentative players appear in purple so the host knows you might need a backup, and you can still pick the role you are aiming for.',
      'Check Op Roster Summary on the left anytime for a quick list of who is filling each role.',
    ],
    accent: 'olive',
    icon: Users,
  },
  {
    idx: '02',
    tab: 'events',
    tag: 'STEP 02 // CREW UP',
    targetSelector: '[data-tour="planner-field"]',
    title: 'Click Any Ship to Claim a Seat',
    subtitle: 'INSPECT STATIONS · SIGN UP · ZOOM BACK OUT',
    summary:
      'Click any ship on the field to zoom in and view its crew stations. Green ticks are filled seats; orange rings are open spots looking for crew.',
    bullets: [
      'Click SIGN UP above any open station line to claim that seat, or click your own name to step out.',
      'Click empty space or press Esc to return to the full fleet view.',
      'Scroll your mousewheel to zoom in or out, and drag the background to pan around.',
    ],
    accent: 'orange',
    icon: Crosshair,
  },
  {
    idx: '03',
    tab: 'events',
    tag: 'STEP 03 // BRING A SHIP OR SQUAD',
    targetSelector: '[data-tour="planner-deploy"]',
    title: 'Deploy Your Ship or Join a Squad',
    subtitle: 'ADD SHIP · DOCK ON CARRIERS · DRAG TO ARRANGE',
    summary:
      'Bringing your own ship or vehicle? Click Add Ship in the sidebar—you will automatically take the Pilot seat and your hull will appear on the field.',
    bullets: [
      'Lock unneeded turrets, add onboard teams (like a Hangar crew), or dock your fighter aboard a carrier ship.',
      'Running on foot? Click Join Squad on any ground or assault squad bucket.',
      'Drag ships or squads around to organize your personal view—it only changes your screen.',
    ],
    accent: 'olive',
    icon: Rocket,
  },
  {
    idx: '04',
    tab: 'events',
    tag: 'STEP 04 // HOSTING & SHARING',
    targetSelector: '[data-tour="planner-host-actions"]',
    title: 'Host Your Own Op & Share to Discord',
    subtitle: 'PLAN NEW OP · INVITE LINKS · OP CARD',
    summary:
      'Click Plan New Op to schedule a mission, set what ships or crew you need, and automatically post to your org Discord channel.',
    bullets: [
      'Use Copy Share Link to invite org mates or outside allies—anyone signed in with the link can join.',
      'Click Op Card anytime to copy a clean visual fleet & roster summary straight into Discord (Ctrl+V).',
    ],
    accent: 'orange',
    icon: CalendarRange,
  },
];

interface TourOverlayProps {
  stepIndex: number;
  onChangeStep: (nextIndex: number) => void;
  onClose: () => void;
}

export function TourOverlay({ stepIndex, onChangeStep, onClose }: TourOverlayProps) {
  const [cardAnchor, setCardAnchor] = useState<'top' | 'bottom'>('bottom');
  const step = PLANNER_TOUR_STEPS[stepIndex] ?? PLANNER_TOUR_STEPS[0];
  const Icon = step.icon;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === PLANNER_TOUR_STEPS.length - 1;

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
        aria-label={`Guided Tour Step ${step.idx}`}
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
              // LIVE TOUR · STEP {step.idx} / 0{PLANNER_TOUR_STEPS.length} · {step.tag}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Exit tour"
            className="ref-btn-steel p-1"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="space-y-3 p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] border ${
                step.accent === 'olive'
                  ? 'border-[#9DA938]/60 bg-[#9DA938]/15 text-[#DCE67A]'
                  : 'border-[#C86428]/60 bg-[#C86428]/15 text-[#F2A679]'
              }`}
            >
              <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-mono-tech text-[9px] tracking-[0.14em] text-[#8B929E] uppercase">
                {step.subtitle}
              </div>
              <h2 className="font-display text-lg font-semibold tracking-[0.1em] text-[#ECEEF2] uppercase">
                {step.title}
              </h2>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-[#C7CDD6]">{step.summary}</p>

          <ul className="space-y-1.5 border-t border-[#262C36] pt-2.5 text-xs text-[#9BA3B0]">
            {step.bullets.map((b) => (
              <li key={b} className="flex items-start gap-2">
                <CheckCircle2
                  className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                    step.accent === 'olive' ? 'text-[#9DA938]' : 'text-[#C86428]'
                  }`}
                />
                <span>{b}</span>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#262C36] pt-3">
            {/* Step indicator dots */}
            <div className="flex items-center gap-1.5">
              {PLANNER_TOUR_STEPS.map((s, idx) => (
                <button
                  key={s.idx}
                  type="button"
                  onClick={() => onChangeStep(idx)}
                  aria-label={`Go to step ${idx + 1}`}
                  className={`h-2 rounded-[1px] transition-all ${
                    idx === stepIndex
                      ? 'w-6 bg-[#9DA938]'
                      : 'w-2 bg-[#3B4352] hover:bg-[#6E7685]'
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-2">
              {!isFirst && (
                <button
                  type="button"
                  onClick={() => onChangeStep(stepIndex - 1)}
                  className="ref-btn-steel font-mono-tech inline-flex items-center gap-1 px-3 py-1.5 text-[10px] uppercase"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Back
                </button>
              )}
              {!isLast ? (
                <button
                  type="button"
                  onClick={() => onChangeStep(stepIndex + 1)}
                  className="ref-btn-olive font-mono-tech inline-flex items-center gap-1 px-4 py-1.5 text-[10px] uppercase"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="ref-btn-olive font-mono-tech inline-flex items-center gap-1.5 px-4 py-1.5 text-[10px] uppercase"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Finish Tour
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

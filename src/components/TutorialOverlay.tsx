import { useState } from 'react';
import {
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  LogIn,
  Pickaxe,
  ShoppingBag,
  Users,
  X,
} from 'lucide-react';
import { TourSpotlightBackdrop } from './TourSpotlightBackdrop';
import type { DashboardMode } from '../types/ops';

export interface TutorialStep {
  idx: string;
  mode: Exclude<DashboardMode, 'admin'>;
  funcKey: string;
  title: string;
  subtitle: string;
  summary: string;
  bullets: string[];
  accent: 'olive' | 'orange';
  icon: typeof ShoppingBag;
}

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    idx: '01',
    mode: 'orders',
    funcKey: 'FUNC-01 // ORDERS',
    title: 'Browse & Place Work Orders',
    subtitle: 'SCHEMATIC CATALOG · SETUP · NEW FEED',
    summary:
      'Search 460+ Star Citizen schematics in Grid or List view. Owned org blueprints are highlighted in olive-green — click any schematic to load it into the SETUP console.',
    bullets: [
      'High-Q (800+q) is toggled ON by default — flip it off for standard-grade builds.',
      'Unowned schematics switch the console to WISHLIST mode so you can request them.',
      'Check the NEW carousel below SETUP to see fresh blueprints your orgmates just synced.',
    ],
    accent: 'olive',
    icon: ShoppingBag,
  },
  {
    idx: '02',
    mode: 'wishlist',
    funcKey: 'FUNC-02 // WISHLIST',
    title: 'Wishlist & Where to Hunt',
    subtitle: 'UNOWNED TARGETS · HUNT GUIDE',
    summary:
      'Track schematics nobody in your org owns yet. Switch to HUNT GUIDE to group missing blueprints by where they drop in Stanton & Pyro.',
    bullets: [
      'Multiple orgmates can wishlist the same item so crafters know what is in demand.',
      'The moment any orgmate syncs a wishlisted blueprint, it auto-converts into a Logbook work order and pings Discord.',
    ],
    accent: 'orange',
    icon: Bookmark,
  },
  {
    idx: '03',
    mode: 'logbook',
    funcKey: 'FUNC-03 // LOGBOOK',
    title: 'Fair-Share Work Order Queue',
    subtitle: 'SEQUENTIAL QUEUE · CLAIMING JOBS',
    summary:
      'Every open org work order lives here, sorted by Fair-Share priority so new or low-volume requesters stay near the front of the line.',
    bullets: [
      'Toggle between SEQUENTIAL (fair-share priority) and BY SCHEMATIC (batch similar builds).',
      'Crafters who hold the required blueprint can CLAIM ORDER in one click, moving it to Crafter Ops.',
    ],
    accent: 'olive',
    icon: BookOpen,
  },
  {
    idx: '04',
    mode: 'claimed',
    funcKey: 'FUNC-04 // CRAFTER OPS',
    title: 'Crafter Ops & Material Needs',
    subtitle: 'ACTIVE BUILDS · ORE & GEM BILL · OP CARDS',
    summary:
      'Manage your claimed builds from Queued → Claimed → Crafted → Delivered while OrgForge automatically totals every SCU/cSCU of High-Q and Low-Q ore & gems you need.',
    bullets: [
      'Click the Globe icon on any mineral for Stanton, Pyro & Nyx mining spots, or the Bag icon when it is already in your hangar.',
      'Click OP CARD (for mining runs) or CARD (on Crafted/Delivered orders) to copy a shareable PNG straight to Discord.',
      'Marking an order Crafted with a pickup station @pings the requester in your org Discord.',
    ],
    accent: 'orange',
    icon: Pickaxe,
  },
  {
    idx: '05',
    mode: 'miners',
    funcKey: 'FUNC-05 // ROSTER & BPS',
    title: 'Sync Game Logs & Org Coverage',
    subtitle: 'LOCAL LOGBACKUPS SCANNER · ORG MATRIX',
    summary:
      'No manual blueprint entry required. Select your Star Citizen logbackups folder to scan unlocked schematics locally in your browser — your files never leave your PC.',
    bullets: [
      'Sync is strictly additive — previously saved blueprints are never removed.',
      'Check ORG COVERAGE on the right to see which orgmates hold each schematic across your roster.',
    ],
    accent: 'olive',
    icon: Users,
  },
];

/* ---------------------------------------------------------------------------
 * OPTION A: Live Spotlight Tour (floating terminal briefing bar that switches
 * tabs in real time and spotlights the active FUNC key)
 * ------------------------------------------------------------------------- */
interface LiveSpotlightTourProps {
  stepIndex: number;
  isSignedIn: boolean;
  onChangeStep: (nextIndex: number) => void;
  onClose: () => void;
  onOpenAuth?: () => void;
}

export function LiveSpotlightTour({
  stepIndex,
  isSignedIn,
  onChangeStep,
  onClose,
  onOpenAuth,
}: LiveSpotlightTourProps) {
  const [cardAnchor, setCardAnchor] = useState<'top' | 'bottom'>('bottom');
  const step = TUTORIAL_STEPS[stepIndex] ?? TUTORIAL_STEPS[0];
  const Icon = step.icon;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TUTORIAL_STEPS.length - 1;

  return (
    <>
      <TourSpotlightBackdrop
        targetSelector={`[data-tour="prod-tab-${step.mode}"]`}
        secondarySelector="[data-tour='prod-workspace']"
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
              // LIVE TOUR · STEP {step.idx} / 0{TUTORIAL_STEPS.length} · {step.funcKey}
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

        <div className="p-4">
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] border ${
                step.accent === 'olive'
                  ? 'border-[#9DA938]/70 bg-[#9DA938]/15 text-[#DCE67A]'
                  : 'border-[#C86428]/70 bg-[#C86428]/15 text-[#F2A679]'
              }`}
            >
              <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-mono-tech text-[10px] font-semibold tracking-wider text-[#C86428] uppercase">
                {step.subtitle}
              </div>
              <h3 className="font-display text-lg font-semibold tracking-[0.06em] text-[#F0F2F5] uppercase">
                {step.title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#B8C0CC]">{step.summary}</p>
              <ul className="mt-2 space-y-1 text-[11px] text-[#8B929E]">
                {step.bullets.map((b) => (
                  <li key={b} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1 w-1 shrink-0 bg-[#9DA938]" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
              {!isSignedIn && step.mode !== 'orders' && (
                <p className="font-mono-tech mt-2 text-[10px] text-[#DCE67A]">
                  SIGN IN WITH DISCORD TO UNLOCK THIS WORKSPACE TAB.
                </p>
              )}
            </div>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#2B323E] pt-3">
            {/* Step progress bars */}
            <div className="flex items-center gap-1.5">
              {TUTORIAL_STEPS.map((s, i) => (
                <button
                  key={s.idx}
                  type="button"
                  onClick={() => onChangeStep(i)}
                  aria-label={`Jump to step ${s.idx}`}
                  className={`h-1.5 rounded-[1px] transition-all ${
                    i === stepIndex
                      ? 'w-7 bg-[#9DA938]'
                      : i < stepIndex
                        ? 'w-3.5 bg-[#9DA938]/50'
                        : 'w-3.5 bg-[#3B4352] hover:bg-[#6E7685]'
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-2">
              {!isFirst && (
                <button
                  type="button"
                  onClick={() => onChangeStep(stepIndex - 1)}
                  className="ref-btn-steel font-mono-tech inline-flex items-center gap-1 px-3 py-1.5 text-[10px] tracking-wider uppercase"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Back</span>
                </button>
              )}

              {isLast && !isSignedIn && onOpenAuth && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAuth();
                  }}
                  className="ref-btn-orange font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] tracking-wider uppercase"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Sign In</span>
                </button>
              )}

              {isLast ? (
                <button
                  type="button"
                  onClick={onClose}
                  className="ref-btn-olive font-mono-tech inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[10px] tracking-wider uppercase"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Finish Tour</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onChangeStep(stepIndex + 1)}
                  className="ref-btn-olive font-mono-tech inline-flex items-center gap-1 px-3.5 py-1.5 text-[10px] tracking-wider uppercase"
                >
                  <span>Next</span>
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

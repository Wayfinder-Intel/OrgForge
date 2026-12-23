import { useState, type ComponentType, type ReactNode } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  X,
} from 'lucide-react';
import { TourSpotlightBackdrop } from './TourSpotlightBackdrop';

export interface GuidedTourStep {
  idx: string;
  tag: string;
  targetSelector?: string;
  secondarySelector?: string;
  title: string;
  subtitle: string;
  summary: string;
  bullets: string[];
  accent: 'olive' | 'orange';
  icon: ComponentType<{ className?: string }>;
}

export interface GuidedTourOverlayProps {
  /** Label shown in header strip, e.g. 'LIVE TOUR', 'HANGAR TOUR', 'CARGO TOUR' */
  tourLabel: string;
  /** Accessible dialog label prefix, e.g. 'Guided Tour', 'Hangar Tour', 'Cargo Tour' */
  ariaLabelPrefix?: string;
  steps: GuidedTourStep[];
  stepIndex: number;
  onChangeStep: (nextIndex: number) => void;
  onClose: () => void;
  /** Render the olive/orange accent hatch strip directly below the header bar */
  showAccentHatch?: boolean;
  /** Label for the final step button (defaults to 'Finish Tour') */
  finishLabel?: string;
  /** Optional extra notice rendered below the bullet list for the current step */
  stepNotice?: ReactNode;
  /** Optional extra action buttons rendered before Next/Done (e.g. Sign In CTA) */
  extraActions?: ReactNode;
  /** Shows a clear pill indicating temporary in-memory sample data is displayed for the tour */
  sampleDataActive?: boolean;
}

export function GuidedTourOverlay({
  tourLabel,
  ariaLabelPrefix = 'Guided Tour',
  steps,
  stepIndex,
  onChangeStep,
  onClose,
  showAccentHatch = false,
  finishLabel = 'Finish Tour',
  stepNotice,
  extraActions,
  sampleDataActive = false,
}: GuidedTourOverlayProps) {
  const [cardAnchor, setCardAnchor] = useState<'top' | 'bottom'>('bottom');
  const step = steps[stepIndex] ?? steps[0];
  if (!step) return null;

  const Icon = step.icon;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;
  const totalFormatted = String(steps.length).padStart(2, '0');

  const handlePrev = () => {
    if (!isFirst) onChangeStep(stepIndex - 1);
  };
  const handleNext = () => {
    if (!isLast) onChangeStep(stepIndex + 1);
  };

  return (
    <>
      <TourSpotlightBackdrop
        targetSelector={step.targetSelector}
        secondarySelector={step.secondarySelector}
        accent={step.accent}
        onCardAnchorChange={setCardAnchor}
        onClose={onClose}
        onPrev={!isFirst ? handlePrev : undefined}
        onNext={!isLast ? handleNext : undefined}
      />
      <div
        role="dialog"
        aria-label={`${ariaLabelPrefix} Step ${step.idx}`}
        className={`fixed inset-x-3 z-50 mx-auto max-w-2xl transition-all duration-200 ${
          cardAnchor === 'top' ? 'top-20' : 'bottom-4'
        }`}
      >
        <div className="relative border border-[#B5C244]/85 bg-[#14161B]/98 shadow-[0_0_0_1px_rgba(157,169,56,0.22),0_18px_48px_rgba(0,0,0,0.75)] backdrop-blur-md">
          <div className="ref-strip">
            <div className="flex flex-wrap items-center gap-2">
              <Compass className="h-3.5 w-3.5 text-[#DCE67A]" />
              <span>
                // {tourLabel} · STEP {step.idx} / {totalFormatted} · {step.tag}
              </span>
              {sampleDataActive && (
                <span className="rounded-[2px] border border-[#C86428]/70 bg-[#C86428]/20 px-1.5 py-0.5 font-mono-tech text-[9px] font-semibold tracking-wider text-[#F2A679] uppercase">
                  Sample Data Preview
                </span>
              )}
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

          {showAccentHatch && (
            <div
              className={`${
                step.accent === 'orange' ? 'ref-hatch-orange' : 'ref-hatch-olive'
              } h-1 w-full opacity-85`}
            />
          )}

          <div className="space-y-3 p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <div
                className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] border ${
                  step.accent === 'orange'
                    ? 'border-[#C86428]/65 bg-[#C86428]/15 text-[#F2A679]'
                    : 'border-[#9DA938]/65 bg-[#9DA938]/15 text-[#DCE67A]'
                }`}
              >
                <Icon className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-mono-tech text-[10px] font-semibold tracking-[0.12em] text-[#8B929E] uppercase">
                  {step.subtitle}
                </div>
                <h3 className="font-display text-lg font-semibold tracking-[0.08em] text-[#ECEEF2] uppercase">
                  {step.title}
                </h3>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-[#C7CDD6]">{step.summary}</p>

            <ul className="space-y-1.5 border-t border-[#262C36] pt-2.5 text-xs text-[#9BA3B0]">
              {step.bullets.map((b) => (
                <li key={b} className="flex items-start gap-2">
                  <CheckCircle2
                    className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                      step.accent === 'orange' ? 'text-[#C86428]' : 'text-[#9DA938]'
                    }`}
                  />
                  <span>{b}</span>
                </li>
              ))}
            </ul>

            {stepNotice}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#262C36] pt-3">
              {/* Step indicator dots */}
              <div className="flex items-center gap-1.5">
                {steps.map((s, i) => (
                  <button
                    key={s.idx}
                    type="button"
                    onClick={() => onChangeStep(i)}
                    aria-label={`Go to step ${i + 1}`}
                    className={`h-1.5 rounded-[1px] transition-all ${
                      i === stepIndex
                        ? 'w-6 bg-[#9DA938]'
                        : i < stepIndex
                          ? 'w-3 bg-[#9DA938]/50'
                          : 'w-2.5 bg-[#3B4352] hover:bg-[#6E7685]'
                    }`}
                  />
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isFirst}
                  onClick={handlePrev}
                  className="ref-btn-steel font-mono-tech inline-flex items-center gap-1 px-3 py-1.5 text-[10px] tracking-wider uppercase disabled:opacity-35"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Back</span>
                </button>

                {extraActions}

                {isLast ? (
                  <button
                    type="button"
                    onClick={onClose}
                    className="ref-btn-olive font-mono-tech inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[10px] tracking-wider uppercase"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{finishLabel}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleNext}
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

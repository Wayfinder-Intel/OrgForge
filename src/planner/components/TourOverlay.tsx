import {
  CalendarRange,
  Crosshair,
  LogIn,
  Rocket,
  Share2,
  UserCheck,
  Users,
} from 'lucide-react';
import { GuidedTourOverlay } from '../../components/GuidedTourOverlay';
import type { PlannerTab } from '../types/planner';

export interface PlannerTourStep {
  idx: string;
  tab: PlannerTab;
  tag: string;
  targetSelector: string;
  secondarySelector?: string;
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
    tag: 'SELECT OR CREATE AN OP',
    targetSelector: '[data-tour="planner-op-bar"]',
    title: 'Pick an Active Op or Plan a New One',
    subtitle: 'ACTIVE OP SWITCHER · PLAN NEW OP',
    summary:
      'Use the top bar to switch between scheduled ops, or click Plan New Op to create one for your org.',
    bullets: [
      'Click any op tab on the left to load its briefing, roster, and ships.',
      'Click Plan New Op on the right to set the time, location, and target fleet.',
    ],
    accent: 'olive',
    icon: CalendarRange,
  },
  {
    idx: '02',
    tab: 'events',
    tag: 'RSVP STATUS',
    targetSelector: '[data-tour="planner-rsvp"]',
    title: 'Set Your Attendance',
    subtitle: 'ATTENDING · TENTATIVE · LOCAL CLOCK',
    summary:
      'Click Attending or Tentative so the op host knows you are coming. Start times automatically convert to your local clock.',
    bullets: [
      'Mark Tentative if you are not 100% sure—you appear in purple so the host can plan a backup.',
      'Until you claim a ship seat or join a squad, you wait in the Unassigned Pool.',
    ],
    accent: 'orange',
    icon: UserCheck,
  },
  {
    idx: '03',
    tab: 'events',
    tag: 'OP ROSTER',
    targetSelector: '[data-tour="planner-roster"]',
    secondarySelector: '[data-tour="planner-unassigned"]',
    title: 'Check Who Is Seated & Unassigned',
    subtitle: 'OP ROSTER SUMMARY · UNASSIGNED POOL',
    summary:
      'Check the Op Roster and Unassigned Pool to see which roles are covered and who still needs a seat.',
    bullets: [
      'Each ship and squad lists seated crew names alongside their station.',
      'Check the Unassigned Pool below to see attending pilots still looking for a role.',
    ],
    accent: 'olive',
    icon: Users,
  },
  {
    idx: '04',
    tab: 'events',
    tag: 'FLEET FIELD',
    targetSelector: '[data-tour="planner-field"]',
    title: 'Click Any Ship to Claim a Seat',
    subtitle: 'GREEN = FILLED · ORANGE = OPEN SEAT',
    summary:
      'Click any ship on the Fleet Field to zoom in on its crew stations. Green pins are filled; orange pins are open seats you can claim.',
    bullets: [
      'Click SIGN UP on an open station to claim it, or click your own name to step out.',
      'Click empty space or press Esc to zoom back out; scroll to zoom and drag to pan.',
    ],
    accent: 'orange',
    icon: Crosshair,
  },
  {
    idx: '05',
    tab: 'events',
    tag: 'BRING A SHIP OR SQUAD',
    targetSelector: '[data-tour="planner-deploy"]',
    secondarySelector: '[data-tour="planner-squad"]',
    title: 'Add Your Ship or Join a Squad',
    subtitle: 'ADD SHIP · AUTO-PILOT · GROUND SQUADS',
    summary:
      'Click Add Ship to bring your own hull onto the field, or click Join Squad on a ground unit if you are running on foot.',
    bullets: [
      'Adding a ship automatically seats you as Pilot and lets you dock small craft on carriers.',
      'Running FPS or boarding? Click Join Squad directly on the squad card in the field.',
    ],
    accent: 'olive',
    icon: Rocket,
  },
  {
    idx: '06',
    tab: 'events',
    tag: 'SHARE & EXPORT',
    targetSelector: '[data-tour="planner-share"]',
    title: 'Invite Allies or Export an Op Card',
    subtitle: 'COPY SHARE LINK · OP CARD PNG',
    summary:
      'Copy the Share Link to invite allies, or export an Op Card PNG straight into Discord.',
    bullets: [
      'Anyone signed in with your Share Link can join—allies do not need to be in your org.',
      'Click Op Card to copy a visual fleet & roster graphic ready to paste (Ctrl+V) in Discord.',
    ],
    accent: 'orange',
    icon: Share2,
  },
];

interface TourOverlayProps {
  stepIndex: number;
  onChangeStep: (nextIndex: number) => void;
  onClose: () => void;
  sampleDataActive?: boolean;
  signInHref?: string;
}

export function TourOverlay({
  stepIndex,
  onChangeStep,
  onClose,
  sampleDataActive = false,
  signInHref,
}: TourOverlayProps) {
  const isLast = stepIndex === PLANNER_TOUR_STEPS.length - 1;

  return (
    <GuidedTourOverlay
      tourLabel="OPS PLANNER TOUR"
      ariaLabelPrefix="Ops Planner Tour"
      steps={PLANNER_TOUR_STEPS}
      stepIndex={stepIndex}
      onChangeStep={onChangeStep}
      onClose={onClose}
      finishLabel="Finish Tour"
      sampleDataActive={sampleDataActive}
      extraActions={
        isLast && signInHref ? (
          <a
            href={signInHref}
            className="ref-btn-orange font-mono-tech inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[10px] tracking-wider uppercase"
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>Sign In</span>
          </a>
        ) : undefined
      }
    />
  );
}

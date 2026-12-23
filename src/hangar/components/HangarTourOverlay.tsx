import {
  ImageDown,
  LogIn,
  PlusCircle,
  Rocket,
  Search,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { GuidedTourOverlay } from '../../components/GuidedTourOverlay';
import type { StoreBackendMode } from '../../data/wixStore';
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
    tag: 'ADD SHIPS',
    targetSelector: '[data-tour="hangar-add-bar"], [data-tour="hangar-tab-my-hangar"]',
    secondarySelector: '[data-tour="hangar-tab-my-hangar"]',
    title: 'Add Ships in Seconds',
    subtitle: 'MY HANGAR · QUICK SEARCH & CATALOG',
    summary:
      'Type any ship or vehicle name in Quick Search and press Enter (or click Add) to drop it straight into your hangar.',
    bullets: [
      'Click Browse All to filter the full Star Citizen catalog by role and add multiple ships at once.',
      'Click a ship more than once if you own duplicate hulls.',
    ],
    accent: 'olive',
    icon: PlusCircle,
  },
  {
    idx: '02',
    tab: 'my-hangar',
    tag: 'EDIT SHIP CARDS',
    targetSelector: '[data-tour="hangar-ship-card"], [data-tour="hangar-tab-my-hangar"]',
    secondarySelector: '[data-tour="hangar-tab-my-hangar"]',
    title: 'Tag Pledge Status, Callsigns & Loadouts',
    subtitle: 'MY HANGAR · PER-SHIP DETAILS',
    summary:
      'Click directly on any ship card to customize how it appears to your org and in fleet exports.',
    bullets: [
      'Click the $ icon (top-left) to toggle Pledge (wipe-safe) vs. in-game aUEC.',
      'Click build notes, callsign, or Erkul link to edit inline — changes save automatically.',
    ],
    accent: 'orange',
    icon: Rocket,
  },
  {
    idx: '03',
    tab: 'my-hangar',
    tag: 'VIEWS & EXPORTS',
    targetSelector: '[data-tour="hangar-view-export"], [data-tour="hangar-tab-my-hangar"]',
    secondarySelector: '[data-tour="hangar-tab-my-hangar"]',
    title: 'Switch Views, Copy PNG & Auto-Sync',
    subtitle: 'MY HANGAR · FLEET VIEW & SUITE SYNC',
    summary:
      'Toggle between Cards and scaled Fleet View, then click Copy PNG to paste a clean fleet graphic into Discord.',
    bullets: [
      'Your ships automatically appear in Ops Planner when deploying hulls to an op.',
      'Cargo-capable ships also sync straight into Cargo Route Planner.',
    ],
    accent: 'olive',
    icon: ImageDown,
  },
  {
    idx: '04',
    tab: 'org-fleet',
    tag: 'ORG TOTALS & EXPORT',
    targetSelector: '[data-tour="hangar-org-telemetry"], [data-tour="hangar-tab-org-fleet"]',
    secondarySelector: '[data-tour="hangar-org-export"]',
    title: 'Read Org Totals & Share Fleet Posters',
    subtitle: 'ORG FLEET · TELEMETRY & DISCORD EXPORT',
    summary:
      'Every member’s personal hangar rolls up here automatically — total hulls, unique models, capitals, and pledge split.',
    bullets: [
      'Click Discord Text to copy a formatted fleet manifest for org channels.',
      'Click Copy Fleet Cards / Fleet View (PNG) to export a shareable org poster.',
    ],
    accent: 'orange',
    icon: Users,
  },
  {
    idx: '05',
    tab: 'org-fleet',
    tag: 'FILTER & SWITCH VIEWS',
    targetSelector: '[data-tour="hangar-org-filters"], [data-tour="hangar-tab-org-fleet"]',
    secondarySelector: '[data-tour="hangar-org-roles"]',
    title: 'Filter by Role, Ownership or Pilot',
    subtitle: 'ORG FLEET · BY HULL · BY PILOT · FLEET VIEW',
    summary:
      'Search by ship, pilot, callsign, or loadout note, and narrow by Pledge/In-Game or role pills below.',
    bullets: [
      'Use By Hull to count org-wide availability, or By Pilot to browse individual hangars.',
      'Switch to Fleet View to see the filtered org armada scaled side by side.',
    ],
    accent: 'olive',
    icon: SlidersHorizontal,
  },
  {
    idx: '06',
    tab: 'org-fleet',
    tag: 'INSPECT HULL OWNERS',
    targetSelector: '[data-tour="hangar-org-grid"], [data-tour="hangar-tab-org-fleet"]',
    secondarySelector: '[data-tour="hangar-tab-org-fleet"]',
    title: 'Click Any Hull to See Who Owns It',
    subtitle: 'ORG FLEET · OWNER ROSTER & LOADOUTS',
    summary:
      'Click any hull card in the grid to open its owner roster and see which orgmates can bring it to an op.',
    bullets: [
      'Check each pilot’s custom callsign, build notes, Pledge badge, and Erkul link in one modal.',
      'Switch your active org in the top-right dropdown anytime to inspect another org’s fleet.',
    ],
    accent: 'orange',
    icon: Search,
  },
];

interface HangarTourOverlayProps {
  stepIndex: number;
  onChangeStep: (nextIndex: number) => void;
  onClose: () => void;
  sampleDataActive?: boolean;
  isSignedIn?: boolean;
  backendMode?: StoreBackendMode;
  onSignIn?: () => void;
}

export function HangarTourOverlay({
  stepIndex,
  onChangeStep,
  onClose,
  sampleDataActive = false,
  isSignedIn = true,
  backendMode = 'local',
  onSignIn,
}: HangarTourOverlayProps) {
  const isLast = stepIndex === HANGAR_TOUR_STEPS.length - 1;

  const extraActions =
    isLast && !isSignedIn ? (
      backendMode === 'netlify-wix' ? (
        <a
          href={`/api/auth/discord?returnTo=${encodeURIComponent('/hangar')}`}
          className="ref-btn-steel font-mono-tech inline-flex items-center gap-1.5 border-[#89A7C7]/70 px-3 py-1.5 text-[10px] tracking-wider text-[#DCE8F5] uppercase"
        >
          <LogIn className="h-3.5 w-3.5" />
          <span>Sign In</span>
        </a>
      ) : onSignIn ? (
        <button
          type="button"
          onClick={onSignIn}
          className="ref-btn-steel font-mono-tech inline-flex items-center gap-1.5 border-[#89A7C7]/70 px-3 py-1.5 text-[10px] tracking-wider text-[#DCE8F5] uppercase"
        >
          <LogIn className="h-3.5 w-3.5" />
          <span>Sign In</span>
        </button>
      ) : undefined
    ) : undefined;

  return (
    <GuidedTourOverlay
      tourLabel="HANGAR TOUR"
      ariaLabelPrefix="Hangar Tour"
      steps={HANGAR_TOUR_STEPS}
      stepIndex={stepIndex}
      onChangeStep={onChangeStep}
      onClose={onClose}
      showAccentHatch
      finishLabel="Done"
      sampleDataActive={sampleDataActive}
      extraActions={extraActions}
    />
  );
}

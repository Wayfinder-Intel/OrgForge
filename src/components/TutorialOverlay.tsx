import {
  Bookmark,
  BookOpen,
  FolderOpen,
  Hammer,
  LogIn,
  Pickaxe,
  Search,
  ShoppingBag,
  Users,
} from 'lucide-react';
import { GuidedTourOverlay, type GuidedTourStep } from './GuidedTourOverlay';
import type { DashboardMode } from '../types/ops';

export interface TutorialStep {
  idx: string;
  mode: Exclude<DashboardMode, 'admin'>;
  funcKey: string;
  targetSelector: string;
  secondarySelector?: string;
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
    funcKey: 'FUNC-01 // CATALOG',
    targetSelector: '[data-tour="prod-orders-catalog"]',
    secondarySelector: '[data-tour="prod-tab-orders"]',
    title: 'Find a Schematic',
    subtitle: 'ORDERS · SCHEMATIC CATALOG',
    summary:
      'Use the search bar or category filters to find the ship component, weapon, or gear you need.',
    bullets: [
      'Green cards are blueprints your org already owns; muted cards are unowned.',
      'Click any card to load it into the Setup panel on the right.',
    ],
    accent: 'olive',
    icon: Search,
  },
  {
    idx: '02',
    mode: 'orders',
    funcKey: 'FUNC-01 // SETUP',
    targetSelector: '[data-tour="prod-orders-setup"]',
    secondarySelector: '[data-tour="prod-tab-orders"]',
    title: 'Configure & Submit Order',
    subtitle: 'ORDERS · SETUP CONSOLE',
    summary:
      'Once a schematic is selected, set your quantity, quality target, and a short note for the crafter.',
    bullets: [
      'Leave High-Q (800+q) toggled ON for top-grade mats, or switch it off for a standard build.',
      'Click Confirm Work Order for owned items, or Add to Wishlist if nobody in your org owns it yet.',
    ],
    accent: 'orange',
    icon: ShoppingBag,
  },
  {
    idx: '03',
    mode: 'wishlist',
    funcKey: 'FUNC-02 // WISHLIST',
    targetSelector: '[data-tour="prod-wishlist-controls"]',
    secondarySelector: '[data-tour="prod-wishlist-list"]',
    title: 'Track Missing BPs & Hunt Guide',
    subtitle: 'WISHLIST · DEMAND & LOOT SOURCES',
    summary:
      'See which unowned blueprints your orgmates want most and where to loot them.',
    bullets: [
      'Click Hunt Guide to group missing blueprints by contract or loot source.',
      'When anyone syncs a wishlisted blueprint, it automatically turns into an Order Book job.',
    ],
    accent: 'orange',
    icon: Bookmark,
  },
  {
    idx: '04',
    mode: 'logbook',
    funcKey: 'FUNC-03 // ORDER BOOK',
    targetSelector: '[data-tour="prod-logbook-queue"]',
    secondarySelector: '[data-tour="prod-tab-logbook"]',
    title: 'Scan Queue & Claim a Job',
    subtitle: 'ORDER BOOK · FAIR-SHARE QUEUE',
    summary:
      'Open work orders line up here in Fair-Share order so everyone gets a turn.',
    bullets: [
      'Switch between Sequential (fair-share priority) and By Schematic (batch similar builds).',
      'Click Claim Order on any blueprint you own to move it into your Crafter Log.',
    ],
    accent: 'olive',
    icon: BookOpen,
  },
  {
    idx: '05',
    mode: 'claimed',
    funcKey: 'FUNC-04 // ACTIVE BUILDS',
    targetSelector: '[data-tour="prod-claimed-orders"]',
    secondarySelector: '[data-tour="prod-tab-claimed"]',
    title: 'Move Builds to Pickup',
    subtitle: 'CRAFTER LOG · ACTIVE WORK ORDERS',
    summary:
      'Track each claimed job from Claimed → Crafted → Delivered in one place.',
    bullets: [
      'Click Mark Crafted to set a pickup station and notify the requester.',
      'Click Collect / Delivered once the handoff is done, or Release to put a job back in the queue.',
    ],
    accent: 'orange',
    icon: Hammer,
  },
  {
    idx: '06',
    mode: 'claimed',
    funcKey: 'FUNC-04 // MATERIAL BILL',
    targetSelector: '[data-tour="prod-claimed-materials"]',
    secondarySelector: '[data-tour="prod-tab-claimed"]',
    title: 'Check Your Ore & Gem List',
    subtitle: 'CRAFTER LOG · MATERIAL NEEDS',
    summary:
      'All ore and gems needed for your claimed builds are totaled here, split by High-Q and Low-Q.',
    bullets: [
      'Click the Globe icon on any mineral to see Stanton, Pyro, and Nyx mining spots.',
      'Click the Bag icon to cross off materials you already have in your hangar, or type your stockpile.',
    ],
    accent: 'olive',
    icon: Pickaxe,
  },
  {
    idx: '07',
    mode: 'miners',
    funcKey: 'FUNC-05 // LOG SYNC',
    targetSelector: '[data-tour="prod-miners-scanner"]',
    secondarySelector: '[data-tour="prod-tab-miners"]',
    title: 'Sync Your Star Citizen Logs',
    subtitle: 'ROSTER & BPS · LOCAL SCANNER',
    summary:
      'Import your unlocked blueprints automatically without typing them in by hand.',
    bullets: [
      'Click Select logbackups Folder and pick your Star Citizen logbackups directory (files never leave your PC).',
      'Click Save Profile to add newly detected blueprints to your org roster.',
    ],
    accent: 'olive',
    icon: FolderOpen,
  },
  {
    idx: '08',
    mode: 'miners',
    funcKey: 'FUNC-05 // ORG COVERAGE',
    targetSelector: '[data-tour="prod-miners-coverage"]',
    secondarySelector: '[data-tour="prod-tab-miners"]',
    title: 'Check Who Can Craft What',
    subtitle: 'ROSTER & BPS · ORG COVERAGE',
    summary:
      'Search any schematic to see which orgmates currently hold the blueprint.',
    bullets: [
      'Owned schematics list every crafter who has synced that blueprint.',
      'Use the search bar to spot gaps your org should add to the Wishlist.',
    ],
    accent: 'orange',
    icon: Users,
  },
];

/* ---------------------------------------------------------------------------
 * Live Spotlight Tour (floating terminal briefing bar that switches tabs in
 * real time and spotlights concrete UI controls inside each tab)
 * ------------------------------------------------------------------------- */
interface LiveSpotlightTourProps {
  stepIndex: number;
  isSignedIn: boolean;
  sampleDataActive?: boolean;
  onChangeStep: (nextIndex: number) => void;
  onClose: () => void;
  onOpenAuth?: () => void;
}

const GUIDED_TUTORIAL_STEPS: GuidedTourStep[] = TUTORIAL_STEPS.map((s) => ({
  idx: s.idx,
  tag: s.funcKey,
  targetSelector: s.targetSelector,
  secondarySelector: s.secondarySelector,
  title: s.title,
  subtitle: s.subtitle,
  summary: s.summary,
  bullets: s.bullets,
  accent: s.accent,
  icon: s.icon,
}));

export function LiveSpotlightTour({
  stepIndex,
  isSignedIn,
  sampleDataActive = false,
  onChangeStep,
  onClose,
  onOpenAuth,
}: LiveSpotlightTourProps) {
  const isLast = stepIndex === TUTORIAL_STEPS.length - 1;

  return (
    <GuidedTourOverlay
      tourLabel="LIVE TOUR"
      ariaLabelPrefix="Guided Tour"
      steps={GUIDED_TUTORIAL_STEPS}
      stepIndex={stepIndex}
      onChangeStep={onChangeStep}
      onClose={onClose}
      finishLabel="Finish Tour"
      sampleDataActive={sampleDataActive}
      extraActions={
        isLast && !isSignedIn && onOpenAuth ? (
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
        ) : null
      }
    />
  );
}

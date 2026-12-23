import { Clipboard, Navigation, Play, Route, Ship, SlidersHorizontal } from 'lucide-react';
import { GuidedTourOverlay, type GuidedTourStep } from '../../components/GuidedTourOverlay';

export const CARGO_TOUR_STEPS: GuidedTourStep[] = [
  {
    idx: '01',
    tag: 'PICK HULL',
    targetSelector: '[data-tour="cargo-ship"]',
    secondarySelector: '[data-tour="cargo-telemetry"]',
    title: 'Pick Your Ship & Start Point',
    subtitle: 'ALL SHIPS · CUSTOM SCU · OPTIONAL HANGAR',
    summary:
      'Works right away without signing in. Choose a hull in All Ships, enter Custom SCU, or sign in to pull ships from your Hangar.',
    bullets: [
      'Optionally set a Starting Location so your first leg routes from where you are parked.',
      'Watch Peak Hold Load and Max Crate Fit up top—warnings flag hold overflows or orbital-only ships.',
    ],
    accent: 'olive',
    icon: Ship,
  },
  {
    idx: '02',
    tag: 'PASTE CONTRACTS',
    targetSelector: '[data-tour="cargo-ingest"]',
    title: 'Paste Contract Screenshots',
    subtitle: 'PRINTSCREEN OR WIN+SHIFT+S · CTRL+V ANYWHERE',
    summary:
      'Take a screenshot of any Star Citizen hauling or courier contract and press Ctrl+V anywhere on the page. OCR runs 100% locally in your browser.',
    bullets: [
      'Reads pickups, drop-offs, SCU counts, payouts, and max container size automatically.',
      'Long contract? Scroll down and paste a second snip—overlapping legs merge without doubling the payout.',
    ],
    accent: 'orange',
    icon: Clipboard,
  },
  {
    idx: '03',
    tag: 'SHAPE YOUR RUN',
    targetSelector: '[data-tour="cargo-pool"]',
    title: 'Toggle Contracts or Auto-Optimize',
    subtitle: 'CONTRACT POOL · OPTIMIZE · NO MIX',
    summary:
      'Check or uncheck contracts in your pool to build a clean run, or click any row to inspect and fix a location.',
    bullets: [
      'Click Optimize to automatically drop far-flung detours and fit your active ship.',
      'Click No Mix to avoid carrying duplicate commodities for two contracts at the same time.',
    ],
    accent: 'olive',
    icon: SlidersHorizontal,
  },
  {
    idx: '04',
    tag: 'READ STARMAP',
    targetSelector: '[data-tour="cargo-maps"]',
    title: 'Inspect Your Route on the Starmap',
    subtitle: 'LOADED VS DEADHEAD · HOVER SYNC · ZOOM & PAN',
    summary:
      'Each visited star system renders an interactive map so you can spot empty detours before launching.',
    bullets: [
      'Solid olive lines = loaded cargo leg; dotted grey lines = empty deadhead jump.',
      'Hover any contract or stop dot to highlight both sides—color halos match each contract.',
      'Scroll to zoom, drag to pan, and click 2× / 3× planet clusters to fan out surface stops.',
    ],
    accent: 'orange',
    icon: Route,
  },
  {
    idx: '05',
    tag: 'LOCK ROUTE',
    targetSelector: '[data-tour="cargo-set-route"]',
    title: 'Hit SET ROUTE & GO',
    subtitle: 'LOCK IN YOUR CHECKLIST',
    summary:
      'Once your contracts and starmap look right, click SET ROUTE & GO to lock the run and open your interactive Flight Plan.',
    bullets: [
      'Turns the payout card into a live Cash Earned counter for your active run.',
      'Need to tweak contracts mid-prep? Click Locked · Edit anytime to unlock.',
    ],
    accent: 'olive',
    icon: Play,
  },
  {
    idx: '06',
    tag: 'FLY & CHECK OFF',
    targetSelector: '[data-tour="cargo-flight-plan"]',
    secondarySelector: '[data-tour="cargo-telemetry"]',
    title: 'Tick Off Stops as You Fly',
    subtitle: 'FLIGHT PLAN · MAP CLICK · LIVE CASH EARNED',
    summary:
      'Follow the ordered stops from top to bottom—each stop lists exactly what to load, collect, or drop off.',
    bullets: [
      'Click a stop number here—or its dot on the starmap—to check it off and watch Cash Earned tick up.',
      'Watch for ▲ COLLECT (hand-carry package) and ⚠ Keep Separate (stack by contract color in your hold).',
    ],
    accent: 'orange',
    icon: Navigation,
  },
];

interface CargoTourOverlayProps {
  stepIndex: number;
  onChangeStep: (nextIndex: number) => void;
  onClose: () => void;
  sampleDataActive?: boolean;
}

export function CargoTourOverlay({
  stepIndex,
  onChangeStep,
  onClose,
  sampleDataActive = false,
}: CargoTourOverlayProps) {
  return (
    <GuidedTourOverlay
      tourLabel="CARGO TOUR"
      ariaLabelPrefix="Cargo Tour"
      steps={CARGO_TOUR_STEPS}
      stepIndex={stepIndex}
      onChangeStep={onChangeStep}
      onClose={onClose}
      sampleDataActive={sampleDataActive}
      showAccentHatch
      finishLabel="Done"
    />
  );
}

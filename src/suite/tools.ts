export type ToolAccent = 'olive' | 'orange' | 'steel';

export type ToolIconName = 'hammer' | 'calendar-range' | 'warehouse' | 'route' | 'gem';

export interface OrgForgeTool {
  id: 'production' | 'planner' | 'hangar' | 'cargo' | 'vault';
  code: string;
  moduleTag: string;
  name: string;
  path: string;
  accent: ToolAccent;
  icon: ToolIconName;
  shortDescription: string;
  tagline: string;
  highlights: string[];
  wireframeSrc: string;
  wireframeAlt: string;
  ctaLabel: string;
}

export interface ToolTelemetryStat {
  label: string;
  value: string;
  tone?: 'olive' | 'orange' | 'neutral';
}

export interface ToolTelemetry {
  headline?: string;
  stats: ToolTelemetryStat[];
}

export const ORGFORGE_TOOLS: OrgForgeTool[] = [
  {
    id: 'production',
    code: 'MOD-01',
    moduleTag: 'INDUSTRIAL LOGISTICS',
    name: 'Production Center',
    path: '/production',
    accent: 'olive',
    icon: 'hammer',
    shortDescription: 'Blueprints, orders & mining bills',
    tagline:
      'Coordinate org crafting with pooled item orders, shared blueprint tracking, and order queue resource list.',
    highlights: [
      'Item orders move step by step from Queued → Claimed → Crafted → Delivered',
      'Shared blueprint catalog, wishlist unlock alerts & crafter rank badges',
      'Discord integration for order alerts and updates',
    ],
    wireframeSrc: '/wireframes/fabricator.png',
    wireframeAlt: 'Star Citizen fabricator schematic wireframe',
    ctaLabel: 'Open Production Center',
  },
  {
    id: 'planner',
    code: 'MOD-02',
    moduleTag: 'TACTICAL OPERATIONS',
    name: 'Ops Planner',
    path: '/planner',
    accent: 'orange',
    icon: 'calendar-range',
    shortDescription: 'Events, fleet tableau & crew signups',
    tagline:
      'Plan multi-ship org operations on an interactive wireframe fleet field with live crew station signups and Discord briefings.',
    highlights: [
      'Zoomable tactical fleet field with class-scaled ship & vehicle wireframes',
      'Interactive station pins, carrier hangar docking & standalone squad buckets',
      'RSVP tracking, Discord integration, target readiness checks & shareable PNG Op Manifests',
    ],
    wireframeSrc: '/wireframes/carrack.png',
    wireframeAlt: 'Anvil Carrack fleet schematic wireframe',
    ctaLabel: 'Open Ops Planner',
  },
  {
    id: 'hangar',
    code: 'MOD-03',
    moduleTag: 'FLEET REGISTRY',
    name: 'Hangar',
    path: '/hangar',
    accent: 'steel',
    icon: 'warehouse',
    shortDescription: 'Org fleet roster & personal hangar',
    tagline:
      'Register your personal fleet, view combined org hulls by ship or pilot, export PNG Fleet Cards, and deploy straight into Ops Planner.',
    highlights: [
      'Visual org fleet overview by hull, by pilot, or concentric Fleet View armada',
      'One-click Pledge ($) toggles, wipe-day cleanup & optional ship callsigns',
      'Shareable PNG Org Fleet Cards & one-click "From My Hangar" for Ops Planner and Cargo Route Planner deployment',
    ],
    wireframeSrc: '/wireframes/polaris.png',
    wireframeAlt: 'RSI Polaris fleet hangar schematic wireframe',
    ctaLabel: 'Open Hangar',
  },
  {
    id: 'cargo',
    code: 'MOD-04',
    moduleTag: 'CARGO LOGISTICS · MVP',
    name: 'Cargo Route Planner',
    path: '/cargo',
    accent: 'olive',
    icon: 'route',
    shortDescription: 'Gemini Vision contract ingest & multi-drop routing',
    tagline:
      'Paste Star Citizen hauling contract screenshots, pick a hull from My Hangar, and generate an optimal multi-drop interstellar route.',
    highlights: [
      'Ctrl+V Gemini Flash-Lite Vision ingest for MobiGlas hauling & delivery contracts',
      'Per-system Stanton, Pyro & Nyx starmaps with color-coded multi-contract halos',
      'My Hangar ship capacity, max-crate & orbital-only checks + No Mix hold protection',
    ],
    wireframeSrc: '/wireframes/scu-box.png',
    wireframeAlt: '1 SCU Star Citizen cargo container wireframe',
    ctaLabel: 'Open Cargo Planner',
  },
  {
    id: 'vault',
    code: 'MOD-05',
    moduleTag: 'REFINERY & CRAFTING STOCKPILE',
    name: 'Material Vault',
    path: '/vault',
    accent: 'orange',
    icon: 'gem',
    shortDescription: 'Refinery Vision scan, mineral lots & craft deductions',
    tagline:
      'Track your personal refined materials, gems & salvage by quality — paste Refinery or Fabrication Kiosk screenshots to auto-add or deduct lots.',
    highlights: [
      'Auto-detects Completed Refinery Orders (+ Add) & Fabrication Kiosk crafts (− Deduct) via Ctrl+V',
      'Handles multi-card screens, vertical & horizontal scroll stitching, and duplicate-order checks',
      'Links directly to Production Center to show vaulted stock & auto-mark crafted orders',
    ],
    wireframeSrc: '/wireframes/golem-ore-pod.png',
    wireframeAlt: 'Star Citizen refined mineral ore pod wireframe',
    ctaLabel: 'Open Material Vault',
  },
];

export const TOOL_ACCENT_STYLES: Record<
  ToolAccent,
  {
    hatchClass: string;
    iconTextClass: string;
    badgeClass: string;
    borderHoverClass: string;
    buttonClass: string;
    dotClass: string;
  }
> = {
  olive: {
    hatchClass: 'ref-hatch-olive',
    iconTextClass: 'text-[#9DA938]',
    badgeClass: 'border-[#9DA938]/50 bg-[#9DA938]/12 text-[#DCE67A]',
    borderHoverClass: 'hover:border-[#9DA938]/70',
    buttonClass: 'ref-btn-olive',
    dotClass: 'bg-[#9DA938]',
  },
  orange: {
    hatchClass: 'ref-hatch-orange',
    iconTextClass: 'text-[#C86428]',
    badgeClass: 'border-[#C86428]/50 bg-[#C86428]/12 text-[#F2A679]',
    borderHoverClass: 'hover:border-[#C86428]/70',
    buttonClass: 'ref-btn-orange',
    dotClass: 'bg-[#C86428]',
  },
  steel: {
    hatchClass: 'ref-hatch-steel',
    iconTextClass: 'text-[#89A7C7]',
    badgeClass: 'border-[#525D70]/60 bg-[#3B4352]/25 text-[#D2DCE8]',
    borderHoverClass: 'hover:border-[#89A7C7]/70',
    buttonClass: 'ref-btn-steel',
    dotClass: 'bg-[#89A7C7]',
  },
};

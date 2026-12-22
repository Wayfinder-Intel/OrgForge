import { ExternalLink, Sparkles, X } from 'lucide-react';

export const APP_VERSION = 'v2.3';
export const GITHUB_REPO_URL = 'https://github.com/Wayfinder-Intel/OrgForge';
export const GITHUB_FEEDBACK_URL = `${GITHUB_REPO_URL}/issues/new/choose`;

interface ChangelogEntry {
  version: string;
  date: string;
  items: string[];
}

const CHANGELOG: ChangelogEntry[] = [
  {
    version: 'v2.3',
    date: 'Dec 2026',
    items: [
      'Launched OrgForge // Cargo Route Planner (/cargo) — Tool #4 in the OrgForge Suite (100% usable without signing in; Discord login is optional for pulling your My Hangar hulls).',
      '100% Local Browser OCR Ingest: press Ctrl+V (or drag-and-drop) any MobiGlas hauling, Covalex delivery, courier, or package recovery screenshot to extract pickups, drop-offs, SCU volumes (including .25 & 0.125 SCU hand-carry packages), rewards, and max crate sizes — with smart auto-merge for scrolled multi-screenshot contracts.',
      'Per-System Interactive Starmaps (Stanton, Pyro & Nyx): real game-file 3D coordinates, authentic 90° Pyro orientation, Jump Gate transitions, scroll-to-zoom & drag-to-pan on all maps, planet clustering that fans out into surface-only bubbles on zoom, color-coded contract halos (up to 6 slots), solid loaded vs. dotted grey deadhead legs, and bidirectional Map ↔ Contract Pool hover.',
      'Hold Safety & Smart Routing: My Hangar / All Ships / Custom SCU picker with Peak Hold, Max Crate Fit, Orbital-Only (Hull C) surface warnings, simultaneous Hold Mix ("⚠ Keep Separate") detection, ▲ COLLECT vs. ▲ LOAD badges, and 1-click Optimize / No Mix route selection.',
      'Active Run Cockpit & 4-Step Guide: hit SET ROUTE & GO to tick off stops on the Flight Plan or directly on the Starmaps while completed contracts grey out and Cash Earned ticks up live, plus a built-in 4-step Cargo Guide.',
      'Sys-Admin Sync Upgrade: refreshing blueprints from scunpacked-data now refreshes Cargo starmap locations & jump points in parallel (upstream automatically supersedes temporary Nyx I fallbacks as game files update).',
    ],
  },
  {
    version: 'v2.2',
    date: 'Dec 2026',
    items: [
      'Launched OrgForge // Hangar (/hangar) — Tool #3 in the OrgForge Suite, uniting Personal Hangar management and an Org-wide Fleet Registry under your shared Discord login.',
      'My Hangar: quick-search or visually browse all imported ship & vehicle wireframes, mark Pledge ($) ships with a compact wipe-safe toggle, clear non-pledge ships on wipe days, and add inline Build Notes, Callsigns, and clickable Erkul loadout links.',
      'Org Fleet & Concentric Fleet View: inspect your org fleet By Hull, By Pilot, or in an interactive zoomable Fleet View armada (Capitals centered, surrounded by smaller hulls) with toggleable Labels & Notes and hover/click inspection.',
      'View-Aware PNG Export: copy or download high-res Cards PNG or Fleet View Armada PNG directly from both My Hangar and Org Fleet, plus Discord fleet text briefs.',
      'Ops Planner Integration: Deploy Ship modal now defaults to a taller scrollable My Hangar list (pre-filling your callsign and showing build notes) with a 1-click toggle to All Verified Hulls and ORG ×N ownership badges.',
    ],
  },
  {
    version: 'v2.1',
    date: 'Dec 2026',
    items: [
      'Launched OrgForge Suite Hub (/) — modular home and launcher page with wireframe schematic cards and live per-org activity telemetry (active orders, ready pickups, org blueprints, upcoming ops & crew counts).',
      'Moved Production Center to /production and unified the shared ORGFORGE // MODULE ▾ switcher across Hub, Production Center, and Ops Planner (clicking OrgForge returns to the Hub).',
      'Preserved returnTo routes across Discord OAuth sign-in so logging in from /production or /planner?event=... returns directly to that tool.',
      'Standardized header layout across all pages: org selector & settings now sit consistently on the right beside notifications, and narrower windows drop section tabs cleanly below the banner.',
    ],
  },
  {
    version: 'v2.0',
    date: 'Dec 2026',
    items: [
      'Launched OrgForge // Ops Planner (/planner) — a visual, interactive fleet & mission planning tool sharing your Discord login and Org Discord webhooks.',
      'Interactive Zoomable Tactical Fleet Field: frameless class-scaled ship & vehicle wireframes (Capital > Industrial > Fighter > Snub/Vehicle), click-to-inspect callout blueprints with smooth push-away animations, local drag-to-arrange, carrier hangar docking with schematic bus lines, and standalone Assault/Hangar/Engineering/Medical/Recon/Logistics squad buckets.',
      '58 curated Star Citizen ship & vehicle hulls with Admin & promoted Architect Ship Pin Editor, verification queue (Pending → Live), and Violet Tentative RSVP indicators.',
      'Copyable Op Manifest Cards (high-legibility PNG with indented carrier hangars + formatted Discord text brief) and a 4-step Guided Tour.',
      'Unified Full-Width OrgForge Suite redesign: Production Center now spans full browser width with wireframes in blueprint tiles, inline top navigation, and the ORGFORGE // MODULE ▾ switcher to jump seamlessly between Production Center and Ops Planner.',
      'Fixed scunpacked-data MinQuality classification in catalogSync so standard MinQuality: 1 slots properly classify by slot role.',
    ],
  },
  {
    version: 'v1.2',
    date: 'Dec 2026',
    items: [
      'Complete Star Citizen Production Center visual redesign with unified diagonal-hatch module headers, corner anchors, and matte graphite / olive / industrial orange hierarchy across all tabs.',
      'Added 29 custom Star Citizen technical wireframe schematics across the auto-cycling NEW org schematics carousel, Catalog List view, Wishlist, Logbook, Crafter Ops, Sign-In Gate, and System Info modal.',
      'Added shareable Canvas Manifest Cards: 1-click OP CARD for Extraction Op ore/gem manifests and CARD for Crafted/Delivered Work Order pickup receipts (ready to Copy & Paste straight into Discord or Download as PNG).',
      'Upgraded Discord #OrgForge webhooks to @ping the customer directly when orders are Ready for Pickup or when Wishlisted blueprints unlock.',
      'Added System Administrator Activity Log tracking sign-ups, new orgs, orders, claims, crafted/delivered updates, wishlists, and blueprint syncs.',
      'Workflow & UI polish: High-Q (800+q) enabled by default on new orders, Crafter Ops defaults to your own Material Needs, unified Queued → Claimed → Crafted → Delivered progress pipeline in Logbook, and clickable OF-V1.2 version badge.',
    ],
  },
  {
    version: 'v1.1',
    date: 'Dec 2026',
    items: [
      'Fixed all 460+ recipes directly from Star Citizen game files (no more guessed Iron placeholders — unknown recipes show "Unknown") + added Admin Recipe Editor.',
      'Per-org Discord #OrgForge webhook integration with step-by-step setup guide in Org Admin (posts new orders, crafted pickup alerts, notes, wishlist unlocks, and new members).',
      'Added Pickup Location + optional Crafter Note when marking Crafted, Quality Target selector on Orders, and "Craftable in Org" filter.',
      'Added Delivery Confirmation & Crafter 👍 Thumbs-Up Achievements (tiered crafter rank badges across the site).',
      'Added Wishlist "Where to Hunt" Mission Guide, Founder Org Password Change, Org Profiles (logo & bio), Org Activity Dashboard, and Public Orgs Directory.',
    ],
  },
  {
    version: 'v1.0',
    date: 'Dec 2026',
    items: [
      'Wishlist unlock alerts: teammates who wishlisted an item are automatically notified when a crafter syncs that blueprint.',
      'Streamlined Crafter Admin log scanner with a "What\'s New" report and instant org wishlist match highlights.',
      'Added this About & Changelog modal with direct link to the public GitHub repository.',
    ],
  },
  {
    version: 'v0.9',
    date: 'Dec 2026',
    items: [
      'Added Crafted order stage (Queued → Claimed → Crafted → Delivered) that clears completed items from the mining bill.',
      'Added per-order Ingredients pills in Logbook & Crafter Dashboard, Stanton/Pyro/Nyx mining location popups, and Hangar Bag toggles.',
      'Added top-right Bell notification system for order claims, crafting completions, deliveries, and new org members.',
    ],
  },
  {
    version: 'v0.8',
    date: 'Dec 2026',
    items: [
      'Upgraded all 460+ catalog items to Star Citizen Class/Size/Grade notation (Mil/1/A, Ind/3/B, S2, Light/Medium/Heavy).',
      'Added Org Admin panel (gear icon) with passwordless Discord-style invite links, member booting, co-admins, and ownership transfer.',
      'Opened public blueprint browsing on the home page with a 4-step intro panel for signed-out visitors.',
    ],
  },
  {
    version: 'v0.7',
    date: 'Dec 2026',
    items: [
      'Launched Discord OAuth sign-in, password-protected multi-org workspaces, and owner-only Admin Control Panel.',
    ],
  },
];

interface AboutModalProps {
  onClose: () => void;
}

export function AboutModal({ onClose }: AboutModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#121316]/85 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="About OrgForge"
      onClick={onClose}
    >
      <div
        className="ref-panel max-h-[88vh] w-full max-w-lg overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ref-strip">
          <span>// SYSTEM INFO · ORGFORGE {APP_VERSION}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="ref-btn-steel p-1"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="p-5 sm:p-6">
          <div className="flex items-center gap-4 border-b border-[#2B323E] pb-4">
            <div
              className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-[2px] border border-[#3B4352]/80 bg-[#101216]"
              style={{
                backgroundImage:
                  'linear-gradient(to right, rgba(139,146,158,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(139,146,158,0.07) 1px, transparent 1px)',
                backgroundSize: '12px 12px',
              }}
            >
              <span className="pointer-events-none absolute top-1 left-1 h-1.5 w-1.5 border-t border-l border-[#9DA938]/80" />
              <span className="pointer-events-none absolute top-1 right-1 h-1.5 w-1.5 border-t border-r border-[#9DA938]/80" />
              <span className="pointer-events-none absolute bottom-1 left-1 h-1.5 w-1.5 border-b border-l border-[#9DA938]/80" />
              <span className="pointer-events-none absolute right-1 bottom-1 h-1.5 w-1.5 border-r border-b border-[#9DA938]/80" />
              <img
                src="/wireframes/fabricator.png"
                alt="OrgForge Fabricator"
                className="h-[88%] w-[88%] object-contain drop-shadow-[0_0_6px_rgba(34,211,238,0.28)]"
              />
            </div>
            <div>
              <h2 className="font-display text-xl font-semibold tracking-[0.12em] text-[#E6E8EC] uppercase">
                OrgForge
              </h2>
              <p className="text-xs text-[#8B929E]">
                Free &amp; Open-Source Star Citizen Operations Suite
              </p>
            </div>
          </div>

        <div className="mt-4 space-y-4">
          <p className="text-xs leading-relaxed text-slate-300">
            OrgForge is a free, open-source (MIT) web suite for Star Citizen organizations uniting{' '}
            <strong className="text-slate-100">Production Center</strong> (blueprints, crafting
            orders &amp; mining bills), <strong className="text-slate-100">Ops Planner</strong>{' '}
            (visual fleet operations &amp; crew signups),{' '}
            <strong className="text-slate-100">Hangar</strong> (personal &amp; org fleet registry
            with concentric Armada View &amp; Erkul links), and{' '}
            <strong className="text-slate-100">Cargo Route Planner</strong> (local OCR contract
            ingest &amp; multi-drop interstellar starmap routing).
          </p>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between gap-2 rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-xs font-medium text-slate-200 transition hover:border-sky-500/50 hover:text-sky-200"
            >
              <span>GitHub Repo (MIT License)</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            </a>
            <a
              href={GITHUB_FEEDBACK_URL}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between gap-2 rounded-lg border border-[#9DA938]/50 bg-[#9DA938]/10 px-3.5 py-2.5 text-xs font-medium text-[#DCE67A] transition hover:border-[#9DA938] hover:bg-[#9DA938]/20"
            >
              <span>Send Feedback / Report a Bug</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#DCE67A]" />
            </a>
          </div>

          <div className="rounded-lg border border-slate-800/90 bg-slate-950/70 p-3 text-[11px] leading-relaxed text-slate-400">
            <div className="font-mono-tech mb-1.5 text-[10px] font-semibold tracking-wider text-[#DCE67A] uppercase">
              // Data Sources, Open-Source Tooling &amp; Thanks
            </div>
            <ul className="space-y-1 text-slate-300">
              <li>
                <a
                  href="https://github.com/StarCitizenWiki/scunpacked-data"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-sky-300 hover:underline"
                >
                  StarCitizenWiki / scunpacked-data
                </a>{' '}
                — Extracted Star Citizen blueprints, crafting recipes, starmap locations, 3D
                coordinates &amp; jump points.
              </li>
              <li>
                <a
                  href="https://github.com/naptha/tesseract.js"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-sky-300 hover:underline"
                >
                  Tesseract.js
                </a>{' '}
                — 100% client-side in-browser OCR powering private contract screenshot ingest.
              </li>
              <li>
                <a
                  href="https://github.com/MrKraken/StarStrings"
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-[#DCE67A] underline-offset-2 hover:underline"
                >
                  Mr Kraken&apos;s StarStrings
                </a>{' '}
                — Community localization support (flagging <code className="text-[#F2A679]">[!]</code>{' '}
                cargo &amp; cleanly parsing StarStrings contract headers).
              </li>
              <li>
                <a
                  href="https://www.erkul.games/"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-sky-300 hover:underline"
                >
                  Erkul Games
                </a>{' '}
                — Community ship loadout calculator linked directly from Hangar &amp; Org Fleet.
              </li>
            </ul>
          </div>

          <div className="rounded-lg border border-slate-800/90 bg-slate-950/70 p-3 text-[11px] leading-relaxed text-slate-400">
            <div className="font-mono-tech mb-1 text-[10px] font-semibold tracking-wider text-slate-300 uppercase">
              // Unofficial Fan Project · CIG Intellectual Property Notice
            </div>
            <p>
              This is an unofficial, community-made Star Citizen fan project and is not affiliated
              with, endorsed by, or sponsored by the Cloud Imperium group of companies.{' '}
              <em>Star Citizen&reg;</em>, <em>Roberts Space Industries&reg;</em>,{' '}
              <em>Cloud Imperium&reg;</em>, and all related ship names, trademarks, game data, and
              intellectual property belong exclusively to{' '}
              <strong className="text-slate-300">Cloud Imperium Rights LLC</strong> and{' '}
              <strong className="text-slate-300">Cloud Imperium Rights Ltd</strong>.
            </p>
          </div>

          <div className="border-t border-slate-800 pt-4">
            <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              <span>Recent Changes</span>
            </div>

            <div className="space-y-3">
              {CHANGELOG.map((release) => (
                <div
                  key={release.version}
                  className="rounded-lg border border-slate-800/90 bg-slate-950/60 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tech text-xs font-semibold text-sky-300">
                      {release.version}
                    </span>
                    <span className="text-[11px] text-slate-500">{release.date}</span>
                  </div>
                  <ul className="mt-1.5 space-y-1 text-xs text-slate-300">
                    {release.items.map((item) => (
                      <li key={item} className="flex items-start gap-1.5">
                        <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-slate-500" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
}

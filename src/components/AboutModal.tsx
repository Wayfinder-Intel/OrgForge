import { ExternalLink, Info, Sparkles, X } from 'lucide-react';

export const APP_VERSION = 'v1.1';
export const GITHUB_REPO_URL = 'https://github.com/Wayfinder-Intel/OrgForge';

interface ChangelogEntry {
  version: string;
  date: string;
  items: string[];
}

const CHANGELOG: ChangelogEntry[] = [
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="About OrgForge"
      onClick={onClose}
    >
      <div
        className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-800 bg-slate-900 p-5 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30">
              <Info className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-lg font-bold tracking-wide text-slate-100">
                  OrgForge
                </h2>
                <span className="font-mono-tech rounded bg-sky-500/15 px-2 py-0.5 text-xs font-semibold text-sky-300 ring-1 ring-sky-500/30">
                  {APP_VERSION}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Star Citizen Org Crafting, Blueprint Logbook &amp; Mining Ops
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg border border-slate-800 bg-slate-950 p-1.5 text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <p className="text-xs leading-relaxed text-slate-300">
            OrgForge helps Star Citizen organizations coordinate blueprint ownership, crafting
            orders, wishlists, and ore/gem mining bills in private org workspaces — powered by
            Discord sign-in and local browser log scanning.
          </p>

          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between gap-2 rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-xs font-medium text-slate-200 transition hover:border-sky-500/50 hover:text-sky-200"
          >
            <span>View OrgForge on GitHub (Wayfinder-Intel/OrgForge)</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          </a>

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
  );
}

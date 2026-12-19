# OrgForge — Star Citizen Operations Suite (v2.2)

**OrgForge** is a **free, open-source (MIT)** modular web platform for *Star Citizen* organizations uniting **Suite Hub** (`/`), **Production Center** (`/production`), **Ops Planner** (`/planner`), and **Hangar** (`/hangar`) under one shared Discord login, multi-org workspace system, and per-org Discord webhook integration.

- **Suite Hub (Home):** https://zingy-baklava-9d0342.netlify.app/
- **Production Center:** https://zingy-baklava-9d0342.netlify.app/production
- **Ops Planner:** https://zingy-baklava-9d0342.netlify.app/planner
- **Hangar:** https://zingy-baklava-9d0342.netlify.app/hangar

---

## Suite Hub (`/`)

- **Modular Tool Launcher** — Star Citizen matte refinery-console home page displaying all live OrgForge modules in a responsive 3-column grid with wireframe schematic previews and one-click launch, driven by a single tool registry (`src/suite/tools.ts`).
- **Live Per-Org Activity Telemetry** — When signed in to an org, each module card surfaces live org status at a glance (active orders, ready pickups, org blueprints, upcoming ops & crew counts, org hulls & capitals).
- **Unified Suite Navigation & Comms Log** — Consistent top bar across every module with the `ORGFORGE // MODULE ▾` switcher, active org selector + Org Admin settings, shared `// COMMS LOG` notification bell, Public Orgs Directory, and Discord OAuth with `returnTo` route preservation.

---

## Module 1 — Production Center (`/production`)

- **Browse 460+ Star Citizen Blueprints** — Full-width schematic catalog with custom wireframe thumbnails, authentic SC `Class/Size/Grade` notation (`Mil/1/A`, `Ind/3/B`, `Stl/1/A`, `Civ/2/C`), and real game-file recipes from `scunpacked-data`.
- **Private Multi-Org Workspaces** — Sign in with Discord (`identify` scope only), join one or more orgs via password or a passwordless `?invite=<code>` link, or start your own org. Orders and wishlists stay isolated per org while your unlocked blueprints follow your Discord account everywhere.
- **Pooled Orders, Wishlist & Fair-Share Logbook** — Request craftable items from teammates, wishlist missing blueprints (with automatic unlock alerts & Discord `@pings`), and claim queued orders in fair-share priority order.
- **Crafter Ops & Mining Bill** — Track builds through **`Queued` → `Claimed` → `Crafted` → `Delivered`**, totaling High-Q (800+q) and Low-Q (500–800q) ores and gems with **Stanton / Pyro / Nyx mining guides**, **In-Hangar toggles**, and copyable **Canvas Manifest Cards**.
- **100% Local Game Log Scanner** — Scan your Star Citizen `logbackups` folder directly in the browser (files never leave your PC) to sync unlocked blueprints.

---

## Module 2 — Ops Planner (`/planner`)

- **Schedule & Share Fleet Ops** — Create Mining, Hauling, PVP, Mission, Contracts, Salvage, Exploration, Assault/Ground, or Mixed Ops displayed in each viewer's local timezone, with composition targets, cross-org `?event=<slug>` invite links, Org Discord webhook embeds, 15-minute reminders, and 8-hour past-op host cleanup prompts.
- **Interactive Zoomable Tactical Fleet Field** — Frameless, class-scaled holographic wireframes (`Capital` > `Industrial` > `Fighter` > `Snub / Vehicle`) with cursor-centered mousewheel zoom, auto-fit camera, local drag-to-arrange, and click-to-inspect callout blueprints (`dot → elbow → ___`) that glide neighboring ships out of the way.
- **My Hangar Integration** — Deploying a ship into an op defaults directly to a scrollable **My Hangar** list (pre-filling your callsign and displaying build notes), with a 1-click toggle to **All Verified Hulls** and `ORG ×N` ownership badges.
- **Multi-Crew Signups, Carriers & Squads** — Claim open turrets/stations directly on the wireframe, RSVP **Attending** or **Tentative** (distinct violet indicators), lock unneeded stations, dock fighters/vehicles aboard carriers with schematic hangar bus lines, or rally in standalone Assault/Hangar/Engineering/Medical/Recon/Logistics squads.
- **Copyable Op Manifest Cards & Architect Editor** — One-click high-legibility PNG manifest or Discord markdown brief, plus an Admin & promoted **Architect** Ship Pin Editor with `Pending → Live` verification queue.

---

## Module 3 — Hangar (`/hangar`)

- **My Hangar (Personal Fleet)** — Quick-search or visually browse all imported Star Citizen ship & vehicle wireframes, add ships to your personal hangar (automatically shared across all orgs your Discord account belongs to), toggle wipe-safe **Pledge (`$`)** status, clear non-pledge ships on wipe days, and attach inline **Build Notes**, **Callsigns**, and clickable **Erkul** loadout links.
- **Org Fleet Registry** — View your entire organization's combined fleet **By Hull** (click any hull to inspect owners, notes, callsigns, and Erkul links) or **By Pilot**, searchable by ship, manufacturer, pilot, callsign, or build notes.
- **Concentric Fleet View (Armada Canvas)** — Available in both **My Hangar** and **Org Fleet**: see every individual ship uniquely on screen at once in a dense concentric holotable formation (Capitals centered, surrounded by Gunships, Industrial hulls, Fighters, and Snubs/Vehicles) with zoom/pan, toggleable **Labels** and **Notes**, and interactive hull inspection with clickable Erkul links.
- **View-Aware PNG & Discord Exports** — Copy or download high-resolution **Cards PNG** or **Fleet View Armada PNG** directly from either **My Hangar** or **Org Fleet** depending on your active view, plus formatted Discord fleet briefs.

---

## Tech Stack

- **Frontend:** React 19, TypeScript 5.8, Tailwind CSS v4, Vite 6, `lucide-react`, Vitest 3
- **Auth & API:** Netlify Functions (`/api/auth/*`, `/api/orgs`, `/api/ops`, `/api/planner`, `/api/hangar`, `/api/admin`) with Discord OAuth2 + HMAC-SHA256 `HttpOnly` session cookies
- **Database:** Wix Headless CMS (`Orgs`, `OrgUsers`, `BlueprintsCatalog`, `Miners`, `CraftingOrders`, `BlueprintWishlist`, `PlannerShips`, `PlannerEvents`)
- **Game Data:** Enriched from [`StarCitizenWiki/scunpacked-data`](https://github.com/StarCitizenWiki/scunpacked-data)

---

## Free, Open Source & Self-Hosting

OrgForge is **100% free and open-source software** released under the [MIT License](LICENSE). Anyone is welcome to fork, modify, self-host for their own organization, or open pull requests and issues.

### Local Development (Zero Backend Setup Needed)

```bash
npm install
npm run dev       # Local Preview mode with seeded multi-org demo data (/, /production, /planner, /hangar)
npm test          # Run Vitest unit suite
npm run build     # TypeScript check + Vite production bundle
```

### Production Deployment (Netlify + Discord OAuth + Wix CMS)

1. Copy [`.env.example`](.env.example) and configure the environment variables in Netlify (`DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `SESSION_SECRET`, `WIX_API_KEY`, `WIX_SITE_ID`, `ADMIN_DISCORD_IDS`).
2. [`netlify.toml`](netlify.toml) automatically routes `/api/*` to `netlify/functions/*` and enables SPA fallback routing for `/production`, `/planner`, and `/hangar`.

---

## Unofficial Fan Project & CIG Intellectual Property Notice

OrgForge is an **unofficial, community-made *Star Citizen* fan project**. It is not affiliated with, endorsed by, or sponsored by the Cloud Imperium group of companies.

*Star Citizen®*, *Roberts Space Industries®*, *Cloud Imperium®*, and all related ship names, trademarks, game files, and intellectual property belong exclusively to **Cloud Imperium Rights LLC** and **Cloud Imperium Rights Ltd**.

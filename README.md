# OrgForge — Star Citizen Operations Suite (v2.1)

**OrgForge** is a modular web platform for *Star Citizen* organizations uniting **Suite Hub** (`/`), **Production Center** (`/production`), and **Ops Planner** (`/planner`) under one shared Discord login, multi-org workspace system, and per-org Discord webhook integration.

- **Suite Hub (Home):** https://zingy-baklava-9d0342.netlify.app/
- **Production Center:** https://zingy-baklava-9d0342.netlify.app/production
- **Ops Planner:** https://zingy-baklava-9d0342.netlify.app/planner

---

## Suite Hub (`/`)

- **Modular Tool Launcher** — Clean Star Citizen refinery-console home page displaying all live OrgForge modules with wireframe schematic previews and one-click launch, built on a single data-driven tool registry (`src/suite/tools.ts`) so new tools slot in seamlessly.
- **Live Per-Org Activity Strips** — When signed in to an org, each module card surfaces live status at a glance (active orders, ready pickups, org blueprints, upcoming ops, next op crew & fleet count).
- **Unified Suite Navigation & Comms Log** — Consistent header bar across every page with the `ORGFORGE // MODULE ▾` switcher, active org selector + Org Admin settings, shared `// COMMS LOG` notification bell, Public Orgs Directory, and Discord OAuth with `returnTo` route preservation.

---

## Module 1 — Production Center (`/production`)

- **Browse 460+ Star Citizen Blueprints** — Full-width schematic catalog with custom wireframe thumbnails, authentic SC `Class/Size/Grade` notation (`Mil/1/A`, `Ind/3/B`, `Stl/1/A`, `Civ/2/C`), and real game-file recipes.
- **Private Multi-Org Workspaces** — Sign in with Discord (`identify` scope only), join one or more orgs via password or a passwordless `?invite=<code>` link, or start your own org. Orders and wishlists stay isolated per org while your unlocked blueprints follow your Discord account everywhere.
- **Pooled Orders, Wishlist & Fair-Share Logbook** — Request craftable items from teammates, wishlist missing blueprints (with automatic unlock alerts & Discord `@pings`), and claim queued orders in fair-share priority order.
- **Crafter Ops & Mining Bill** — Track builds through **`Queued` → `Claimed` → `Crafted` → `Delivered`**, totaling High-Q (800+q) and Low-Q (500–800q) ores and gems with **Stanton / Pyro / Nyx mining guides**, **In-Hangar toggles**, and copyable **Canvas Manifest Cards**.
- **100% Local Game Log Scanner** — Scan your Star Citizen `logbackups` folder directly in the browser (files never leave your PC) to sync unlocked blueprints.

---

## Module 2 — Ops Planner (`/planner`)

- **Schedule & Share Operations** — Plan Mining, Hauling, PVP, Mission, Contracts, Salvage, Exploration, or Assault ops in each viewer's local timezone with flexible host composition targets (`2–5 Fighters`, `1–any Miners`, etc.), shareable cross-org invite links (`?event=<slug>`), Org Discord webhook embeds, and automated 15-minute start reminders.
- **Interactive Tactical Fleet Field** — Frameless, class-scaled holographic wireframes (`Capital` > `Industrial` > `Fighter` > `Snub / Vehicle`) with mousewheel cursor-zoom, auto-fit camera, local drag-to-arrange, and click-to-inspect callout blueprints (`dot → elbow → ___________`) that smoothly glide neighboring ships out of the way.
- **Multi-Crew Signups, Carriers & Squads** — Claim open turrets/stations directly on the wireframe, mark **Attending** or **Tentative** (distinct violet indicators across every view), lock unneeded turrets, attach custom onboard teams, dock fighters/vehicles aboard carriers with schematic hangar bus lines, or rally in standalone Assault/Hangar/Engineering/Medical/Recon/Logistics squad buckets.
- **Copyable Op Manifest Cards** — One-click high-legibility PNG manifest (with indented hangar craft, wireframes, and crew roles) or Discord markdown brief ready for `Ctrl+V`.
- **Curated Ship Catalog & Architects** — 58 pre-populated Star Citizen ship & vehicle wireframes with an Admin & promoted **Architect** Ship Pin Editor and `Pending → Live` verification queue.
- **Past-Op Host Cleanup** — Ops more than 8 hours past their scheduled start prompt their host on revisit to clean them up, with the *"Ping all signed-up users & Discord"* toggle defaulted **OFF** for any past-due op.

---

## Tech Stack

- **Frontend:** React 19, TypeScript 5.8, Tailwind CSS v4, Vite 6, `lucide-react`, Vitest 3
- **Auth & API:** Netlify Functions (`/api/auth/*`, `/api/orgs`, `/api/ops`, `/api/planner`, `/api/admin`, plus scheduled `planner-reminders`) with Discord OAuth2 + HMAC-SHA256 `HttpOnly` session cookies
- **Database:** Wix Headless CMS (`Orgs`, `OrgUsers`, `BlueprintsCatalog`, `Miners`, `CraftingOrders`, `BlueprintWishlist`, `PlannerShips`, `PlannerEvents`)
- **Game Data:** Enriched from `StarCitizenWiki/scunpacked-data`

## Local Development

```bash
npm install
npm run dev       # Local Preview mode with seeded multi-org demo data (/, /production, /planner)
npm test          # Run Vitest unit suite
npm run build     # TypeScript check + Vite production bundle
```

See [`.env.example`](.env.example) for the Netlify environment variables required for production deployment, and [`ORGFORGE_CONTEXT.md`](ORGFORGE_CONTEXT.md) for the full technical architecture & roadmap briefing.

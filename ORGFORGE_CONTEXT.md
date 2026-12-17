# OrgForge — Project Briefing & Brainstorming Context

> **Instructions for Gemini:** This document describes **OrgForge**, a live web application suite I built for *Star Citizen* organizations. Use this as full context so we can brainstorm **Tool #3 ideas**, new features, UX improvements, architecture upgrades, or v2.2+ roadmap priorities together. Ask clarifying questions when helpful and keep ideas grounded in the current stack (or explicitly flag when an idea would require a backend/infra shift).

---

## 1. Executive Summary

- **App Name:** OrgForge Suite (`sc-crafting-ops`)
- **Current Version:** `v2.1` (Dec 2026)
- **Live Site:**
  - **Suite Hub (Home):** https://zingy-baklava-9d0342.netlify.app/
  - **Production Center:** https://zingy-baklava-9d0342.netlify.app/production
  - **Ops Planner:** https://zingy-baklava-9d0342.netlify.app/planner
- **GitHub Repo:** https://github.com/Wayfinder-Intel/OrgForge
- **What It Is:** A modular, multi-org web operations suite for *Star Citizen* organizations built around a shared Discord login, multi-org workspaces, Discord webhooks, and a cohesive Star Citizen matte refinery-console UI.
- **Current Modules (2 Live, Designed to Grow):**
  1. **Suite Hub (`/`)** — Unified launcher home with wireframe module cards, shared org switcher/comms log, and **live per-org activity telemetry** pulled from each module.
  2. **Production Center (`/production`)** — Pooled org crafting orders, shared blueprint tracking (460+ real game-file blueprints), wishlist unlock alerts, fair-share crafter queues, mining bills, and Discord alerts.
  3. **Ops Planner (`/planner`)** — Interactive wireframe fleet & mission planner with class-scaled ship/vehicle hulls, station crew signups, carrier hangar docking, standalone squads, 15-minute reminders, past-op host cleanup, and copyable PNG/Discord Op Manifests.

---

## 2. Tech Stack & Architecture

### Frontend
- **Framework:** React 19 + TypeScript 5.8 + Vite 6
- **Styling & Icons:** Tailwind CSS v4 (Star Citizen matte refinery-console design system: `#121316` graphite screen, `.ref-panel`, `.ref-strip`, olive `#9DA938` / industrial orange `#C86428` diagonal hatch bars, `Barlow` display + `JetBrains Mono` tech font) + `lucide-react`
- **Client-Side Suite Router (`src/main.tsx`):**
  - `/` → `HubPage` (`OrgForge // Suite Hub`)
  - `/production` → `App` (`OrgForge // Production Center`)
  - `/planner` → `PlannerApp` (`OrgForge // Ops Planner`)
- **Extensible Tool Registry (`src/suite/tools.ts`):**
  - Single `ORGFORGE_TOOLS` registry drives both the Hub launcher grid (auto-adapting from 2-column to 3-column at 3+ tools) and the shared `SuiteSwitcherDropdown` across every page.
  - Optional per-tool live telemetry hook in `src/suite/hubTelemetry.ts` (`Promise.allSettled` so modules fail independently).
- **Testing:** Vitest 3 — 30 passing unit tests across `src/__tests__/ops.test.ts` (26 tests) and `src/__tests__/opTiming.test.ts` (4 tests).
- **Local Preview Mode:** Runs offline with seeded multi-org demo data when `VITE_USE_NETLIFY_API` is unset; connects to Netlify Functions in production.

### Backend & Auth
- **Hosting & Serverless API:** Netlify (`netlify.toml` maps `/api/*` → `/.netlify/functions/*`, SPA fallback `/*` → `/index.html`, bundled with `esbuild`).
- **Authentication:** Discord OAuth2 (`identify` scope only — no guild/email permissions required). Preserves `returnTo` across OAuth login so signing in from `/production` or `/planner?event=<slug>` returns directly to that page, and supports passwordless `?invite=<code>` auto-join.
- **Sessions:** Stateless HMAC-SHA256 signed `HttpOnly; SameSite=Lax; Secure` cookies (`orgforge_session`, 30-day TTL).
- **Password Hashing:** `crypto.scryptSync` with 16-byte random salt and `timingSafeEqual` for org join passwords.

### Database
- **Wix Headless CMS** (`@wix/sdk` + `@wix/data`) accessed strictly server-side from Netlify Functions via `WIX_API_KEY` + `WIX_SITE_ID`.
- **8 Collections:**
  1. `Orgs` — org profile (`name`, `bio`, `logoUrl`), `ownerDiscordId`, `adminDiscordIds`, hashed password, `inviteCode`, `discordWebhookUrl`.
  2. `OrgUsers` — `discordId`, `username`, `avatarUrl`, `orgIds[]`, `activeOrgId`, `crafterScore`, `notifications[]`, ban metadata.
  3. `BlueprintsCatalog` — 460+ SC blueprints synced from `StarCitizenWiki/scunpacked-data` (`blueprintId`, `name`, `aliases`, `category`, `size`, `grade`, `description`, `recommendedFor`, `sourceHint`, `recipe[]`).
  4. `Miners` — crafter/miner blueprint rosters keyed by `discordId` (global across all orgs a user belongs to).
  5. `CraftingOrders` — org-scoped orders (`orgId`, `blueprintId`, `quantity`, `requesterName/DiscordId`, `note`, `qualityPreference`, `status`, `assignedCrafter/DiscordId`, `pickupLocation`, `crafterNote`, `deliveryConfirmed`, `thumbsUpGiven`).
  6. `BlueprintWishlist` — org-scoped wishlist entries for blueprints nobody in the org owns yet.
  7. `PlannerShips` — 58+ curated ship & vehicle wireframe templates (`shipId`, `name`, `manufacturer`, `roleTags`, `wireframeUrl`, `pins`, `verified`, `defaultCarrierCapacity`, `sourceFile`) + Architect role config (`__config_architects__`).
  8. `PlannerEvents` — scheduled fleet operations (`slug`, `title`, `opType`, `location`, `description`, `startTimeUtc`, `durationMinutes`, `hostUserId`, `hostUsername`, `orgId`, `discordNotify`, `targets`, `attendees`, `ships`, `squads`).

### API Endpoints (`netlify/functions/`)
- `/api/auth/discord`, `/api/auth/callback`, `/api/auth/logout`, `/api/auth/me`
- `/api/orgs` — `create`, `join`, `joinByInvite`, `switch`, `leave`, `manage`, `regenerateInvite`, `kickMember`, `setOrgAdmin`, `transferOwnership`, `updateOrgSettings`, `testWebhook`
- `/api/ops` — `createOrder`, `deleteOrder`, `claimOrder`, `unclaimOrder`, `updateOrderStatus`, `confirmDelivery`, `addWishlist`, `removeWishlist`, `saveMinerBlueprints`, `removeMinerBlueprint`, `markNotificationsRead`, `clearNotifications`, `syncCatalog`
- `/api/planner` — `GET` bootstrap (auto-merges curated ship/vehicle wireframes + events + architects), `POST` actions (`createEvent`, `saveEvent`, `deleteEvent`, `saveShip`, `deleteShip`, `grantArchitect`, `revokeArchitect`) + live Org Discord webhook embeds
- `planner-reminders.ts` — Scheduled Netlify function that pings Discord ~15 minutes before upcoming ops with `discordNotify` enabled
- `/api/admin` — global site-owner actions (`ADMIN_DISCORD_IDS` gated): `banUsers`, `unbanUsers`, `deleteUsers`, `addUserToOrg`, `removeUserFromOrg`, `deleteOrg`, `resetOrgPassword`, `renameOrg`, `updateBlueprintRecipe`

---

## 3. Complete Feature Set (Current State — v2.1)

### A. OrgForge Suite Hub (`/`) & Shared Shell
- **Modular Home / Launcher:** Displays registered tool cards with technical wireframe banners (`fabricator.png`, `carrack.png`), concise feature highlights, and one-click launch into any module.
- **Live Per-Org Activity Telemetry:** When signed in with an active org, each Hub card displays a live summary strip:
  - **Production Center:** Active Orders, Ready Pickup, Org Blueprints + status headline.
  - **Ops Planner:** Upcoming Ops, Next Op Crew, Fleet Ships + next op countdown.
- **Unified Top Bar Across All Pages:**
  - Left: `OrgForge` brand (clicks back to `/`), `MODULE ▾` suite switcher dropdown, `OF-V2.1` About/Changelog badge, `ORGS` public directory, and module-specific inline tabs (which drop neatly beneath the banner on narrower viewports).
  - Right: Consistent toned-down steel Org Selector (`+` join/create, `⚙` Org Settings), Notification Bell (`// COMMS LOG` drawer with `READ`/`CLR`), and User Identity / Sign Out.
- **Multi-Org Workspaces & Invites:** One Discord account can belong to multiple orgs via password or passwordless `?invite=<code>` link. Orders/wishlists/events are org-scoped while a player's unlocked blueprints follow their Discord account across every org.

### B. Module 1 — Production Center (`/production`)
- **460+ Star Citizen Blueprints:** Grouped into `Components`, `Mining`, `Weapons`, and `FPS / Gear` with custom technical wireframes, authentic SC `Class/Size/Grade` notation (`Mil/1/A`, `Ind/3/B`, `Stl/1/A`, `Civ/2/C`), and real game-file recipes from `scunpacked-data` split into **High-Q (800+q)** and **Low-Q (500–800q)** slots.
- **Orders & Wishlist:**
  - Pooled item ordering with "Craftable in Org" filter, Quality Target (`Standard` vs `High-Q (800+q)` default), notes, and Delivery Confirmation + 👍 Thumbs-Up crafter rating.
  - Wishlist for missing blueprints with "Where to Hunt" guide and automatic unlock alerts (Bell + Discord `@ping`) the moment any crafter syncs a wishlisted blueprint.
- **Fair-Share Crafter Logbook:** Orders queued with per-order ingredient pills and fair-share priority (`first-in-line` → `low-volume` → `balanced` → `high-volume`) so heavy requesters don't hog crafters.
- **Crafter Ops & Mining Bill:**
  - 4-stage pipeline: `Queued` → `Claimed` → `Crafted` (with Pickup Location + Crafter Note + Discord `@ping`) → `Delivered`.
  - Auto-aggregated Mining Bill split by High-Q vs Low-Q and Ores (`SCU`/`cSCU`) vs Gems (`units`), with Stanton/Pyro/Nyx mineral location popups, local Hangar Bag toggles, and shareable PNG **Op Manifest Cards** & **Pickup Receipt Cards**.
- **100% Local Browser Game Log Scanner:** Streams the player's Star Citizen `logbackups` folder in 2 MB chunks entirely client-side (zero uploads), diffs "What's New", and highlights org wishlist matches before saving.
- **6-Tier Crafter Rank Badges:** `New Crafter` → `Apprentice Crafter` → `Journeyman Artisan` → `Master Forger` → `Quartermaster Elite` → `Legendary Industrialist`.

### C. Module 2 — Ops Planner (`/planner`)
- **Schedule & Share Ops:** Create Mining, Hauling, PVP, Mission, Contracts, Salvage, Exploration, Assault/Ground, or Mixed Ops displayed in each viewer's local timezone, with composition targets (`2–5 Fighters`, `1–any Miners`), cross-org invite links (`?event=<slug>`), and Org Discord webhook embeds + 15-min reminders.
- **Interactive Zoomable Tactical Fleet Field:** Frameless, class-scaled ship & vehicle wireframes (`Capital` > `Industrial` > `Fighter` > `Snub / Vehicle`), cursor-centered mousewheel zoom, auto-fit camera, local drag-to-arrange, and click-to-inspect callout blueprints (`dot → elbow → ___`) that smoothly push neighboring ships aside.
- **Crew Signups, Carriers & Squads:** Claim open turrets/stations on the wireframe, RSVP **Attending** or **Tentative** (distinct violet indicators), lock unneeded stations, add custom onboard teams, dock ships/vehicles inside carriers with schematic bus lines, or join standalone Assault/Hangar/Engineering/Medical/Recon/Logistics squads.
- **58 Curated Ship & Vehicle Hulls + Architect Editor:** Admin & promoted Fleet Architects can upload wireframes, place/edit station pins, set carrier capacities, and approve `Pending → Live` ships.
- **Copyable Op Manifest Cards:** One-click high-legibility PNG manifest (indented carrier hangars + crew roles) or Discord markdown brief.
- **Past-Op Host Cleanup & Smart Ping Defaults (v2.1):**
  - When an op is **8+ hours past its scheduled start**, its host gets a `// PAST OP CLEANUP` popup on revisit asking whether to **Delete Op** or **Keep Op** (dismissed per browser session if kept).
  - Any op past its scheduled date/time defaults the **"Ping all signed-up users & Discord"** delete toggle to **OFF** so cleaning up old ops doesn't spam Discord.

### D. Org Admin & Site Admin Controls
- **Org Admin Modal** (Founders & Co-Admins): Invite link management, org profile (logo & bio), join password management, per-org Discord `#OrgForge` webhook setup + test button, member roster & roles, and Org Activity Dashboard with Top Crafters leaderboard.
- **Global Site Admin Tab** (app owner only): Cross-org stats, System Administrator Activity Log, user moderation, org management, one-click `scunpacked-data` Patch Sync, and Admin Recipe Editor.

---

## 4. Known Constraints & Architectural Tradeoffs

Keep these in mind when brainstorming:
1. **Wix Headless CMS Backend:** Easy to maintain with zero DB server ops, but has no SQL joins or WebSockets. Endpoints paginate collections via `queryAll()` and notifications use 60-second client polling.
2. **Local-Only Stockpile & Hangar Toggles:** Crafter stockpiles and "In-Hangar" checkmarks live in browser `localStorage` — not yet shared across devices or with an org's mining team.
3. **Desktop-Dependent Log Scanning:** Scanning Star Citizen's `logbackups` folder only works on the PC where the game is installed; mobile users browse, order, RSVP, check ops/notifications, and manage orgs.
4. **One-Way Discord Integration:** Uses Discord OAuth (`identify`) + outgoing Webhooks. No interactive Discord Bot (slash commands / button interactions) yet.
5. **No PWA / Push Notifications Yet:** Mobile users rely on their org's Discord channel unless they open the web app.

---

## 5. Brainstorming Starters (Especially Tool #3!)

Now that OrgForge has a scalable **Suite Hub** (`/`), adding Tool #3 is just one entry in `src/suite/tools.ts` + a new route. Directions worth exploring:

- **Tool #3 Candidates:**
  1. **Org Fleet & Hangar Registry (`/fleet`):** Members tick off ships/vehicles they own (reusing our 58 wireframes) + home station → org-wide fleet capability overview + 1-click *"Deploy from my Hangar"* inside Ops Planner.
  2. **Haul & Payout Splitter (`/payouts` / `/treasury`):** Post-op aUEC split calculator (import crew straight from an Ops Planner event, subtract refining/fuel/org cut, generate Discord payout receipt + optional org bank ledger).
  3. **Org Stockpile & Armory (`/armory`):** Shared org inventory of rare FPS gear, ship components, and refined ore tracked by station & holder — pairs directly with Production Center.
  4. **Intel & Scouting Board (`/intel`):** Org notebook for Stanton/Pyro/Nyx mining hotspots, exec hangar timers, contested zone notes, and hostile sightings.
  5. **Internal Contract Board (`/contracts`):** Non-crafting org job board (escorts, hauling, turret gunners, medical rescues) with claim/complete flow + Discord pings.
- **Cross-Suite Upgrades:**
  - Deep links between tools (e.g., *"Order missing loadout gear"* from Fleet/Planner → Production Center; *"Split payout"* from a completed Op → Payouts).
  - PWA installability + mobile quick-actions.
  - Interactive Discord Bot (`/order`, `/op`, `/rsvp`) vs keeping lightweight webhooks.

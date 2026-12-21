# OrgForge — Project Briefing & Brainstorming Context

> **Instructions for Gemini:** This document describes **OrgForge**, a live, free, open-source (MIT) web application suite built for *Star Citizen* organizations. Use this as full context so we can brainstorm **Tool #4 ideas**, new features, UX improvements, architecture upgrades, or v2.3+ roadmap priorities together. Ask clarifying questions when helpful and keep ideas grounded in the current stack (or explicitly flag when an idea would require a backend/infra shift).

---

## 1. Executive Summary

- **App Name:** OrgForge Suite (`sc-crafting-ops`)
- **Current Version:** `v2.3` (Dec 2026)
- **License:** Free & Open Source ([MIT License](LICENSE)) — unofficial fan-made Star Citizen project (all Star Citizen® / RSI® IP belongs to Cloud Imperium Rights LLC / Cloud Imperium Rights Ltd).
- **Live Site:**
  - **Suite Hub (Home):** https://zingy-baklava-9d0342.netlify.app/
  - **Production Center:** https://zingy-baklava-9d0342.netlify.app/production
  - **Ops Planner:** https://zingy-baklava-9d0342.netlify.app/planner
  - **Hangar:** https://zingy-baklava-9d0342.netlify.app/hangar *(also accepts `/hanger`)*
  - **Cargo Route Planner:** https://zingy-baklava-9d0342.netlify.app/cargo
- **GitHub Repo:** https://github.com/Wayfinder-Intel/OrgForge
- **What It Is:** A modular, multi-org web operations suite for *Star Citizen* organizations built around a shared Discord login, multi-org workspaces, Discord webhooks, and a cohesive Star Citizen matte refinery-console UI.
- **Current Modules (4 Live + Suite Hub):**
  1. **Suite Hub (`/`)** — Unified 4-module launcher home with wireframe module cards, shared org switcher/comms log, and **live per-org activity telemetry** pulled from each module.
  2. **Production Center (`/production`)** — Pooled org crafting orders, shared blueprint tracking (460+ real game-file blueprints), wishlist unlock alerts, fair-share crafter queues, mining bills, and Discord alerts.
  3. **Ops Planner (`/planner`)** — Interactive wireframe fleet & mission planner with class-scaled ship/vehicle hulls, station crew signups, My Hangar ship deployment, carrier hangar docking, standalone squads, 15-minute reminders, past-op host cleanup, and copyable PNG/Discord Op Manifests.
  4. **Hangar (`/hangar`)** — Personal Hangar & Org-wide Fleet Registry with quick-search + visual catalog adding, wipe-safe Pledge (`$`) toggles, inline Build Notes, Callsigns, clickable Erkul loadout links, Concentric Fleet View armada canvas, and view-aware PNG/Discord exports.
  5. **Cargo Route Planner (`/cargo`)** — Zero-login-required multi-drop hauling & courier planner with 100% local `tesseract.js` `Ctrl+V` screenshot OCR, auto-merged scrolled contracts, per-system interactive Stanton/Pyro/Nyx starmaps (planet clustering, surface bubbles, color halos, solid loaded vs. dotted deadhead legs), My Hangar ship capacity/orbital-only/hold-mix checks, `Optimize` / `No Mix` selection, active run checklist with live Cash Earned ticker, and 4-step Guided Tour.

---

## 2. Tech Stack & Architecture

### Frontend
- **Framework:** React 19 + TypeScript 5.8 + Vite 6
- **Styling & Icons:** Tailwind CSS v4 (Star Citizen matte refinery-console design system: `#121316` graphite screen, `.ref-panel`, `.ref-strip`, olive `#9DA938` / industrial orange `#C86428` / steel `#89A7C7` accents, `Barlow` display + `JetBrains Mono` tech font) + `lucide-react`
- **Client-Side Suite Router (`src/main.tsx`):**
  - `/` → `HubPage` (`OrgForge // Suite Hub`)
  - `/production` → `App` (`OrgForge // Production Center`)
  - `/planner` → `PlannerApp` (`OrgForge // Ops Planner`)
  - `/hangar` (and `/hanger` alias) → `HangarApp` (`OrgForge // Hangar`)
- **Extensible Tool Registry (`src/suite/tools.ts`):**
  - Single `ORGFORGE_TOOLS` registry drives both the Hub launcher grid and the shared `SuiteSwitcherDropdown` across every page.
  - Per-tool live telemetry hook in `src/suite/hubTelemetry.ts` (`Promise.allSettled` so modules fail independently).
- **Testing:** Vitest 3 — 47 passing unit tests across `src/__tests__/ops.test.ts` (27), `src/__tests__/opTiming.test.ts` (4), `src/__tests__/hangar.test.ts` (6), and `src/__tests__/cargo.test.ts` (10).
- **Local Preview Mode:** Runs offline with seeded multi-org demo data when `VITE_USE_NETLIFY_API` is unset; connects to Netlify Functions in production.

### Backend & Auth
- **Hosting & Serverless API:** Netlify (`netlify.toml` maps `/api/*` → `/.netlify/functions/*`, SPA fallback `/*` → `/index.html`, bundled with `esbuild`).
- **Authentication:** Discord OAuth2 (`identify` scope only). Preserves `returnTo` across OAuth login so signing in from any module returns directly to that page, and supports passwordless `?invite=<code>` auto-join.
- **Sessions:** Stateless HMAC-SHA256 signed `HttpOnly; SameSite=Lax; Secure` cookies (`orgforge_session`, 30-day TTL).
- **Password Hashing:** `crypto.scryptSync` with 16-byte random salt and `timingSafeEqual` for org join passwords.

### Database
- **Wix Headless CMS** (`@wix/sdk` + `@wix/data`) accessed strictly server-side from Netlify Functions via `WIX_API_KEY` + `WIX_SITE_ID`.
- **8 Collections:**
  1. `Orgs` — org profile (`name`, `bio`, `logoUrl`), `ownerDiscordId`, `adminDiscordIds`, hashed password, `inviteCode`, `discordWebhookUrl`.
  2. `OrgUsers` — `discordId`, `username`, `avatarUrl`, `orgIds[]`, `activeOrgId`, `crafterScore`, `notifications[]`, `hangarShips` (JSON array of `HangarShipEntry`), `hangarUpdatedAt`, ban metadata.
  3. `BlueprintsCatalog` — 460+ SC blueprints synced from `StarCitizenWiki/scunpacked-data`.
  4. `Miners` — crafter/miner blueprint rosters keyed by `discordId` (global across all orgs).
  5. `CraftingOrders` — org-scoped orders (`Queued` → `Claimed` → `Crafted` → `Delivered`).
  6. `BlueprintWishlist` — org-scoped wishlist entries for blueprints nobody in the org owns yet.
  7. `PlannerShips` — curated ship & vehicle wireframe templates + Architect role config (`__config_architects__`).
  8. `PlannerEvents` — scheduled fleet operations.

### API Endpoints (`netlify/functions/`)
- `/api/auth/discord`, `/api/auth/callback`, `/api/auth/logout`, `/api/auth/me`
- `/api/orgs` — org creation, joining, invite links, settings, webhooks, member/admin management
- `/api/ops` — crafting orders, wishlists, miner blueprint sync, notifications, catalog sync
- `/api/planner` — fleet ops, ship templates, architect roles, Discord webhook embeds
- `/api/hangar` — `GET` org & personal hangars + all imported ship wireframes; `POST` `saveMyHangar` persisting `hangarShips` on `OrgUsers` (including Pledge flag, Build Notes, Callsign, and validated Erkul URLs)
- `planner-reminders.ts` — Scheduled Netlify function pinging Discord ~15 minutes before upcoming ops
- `/api/admin` — global site-owner admin controls (`ADMIN_DISCORD_IDS` gated)

---

## 3. Complete Feature Set (Current State — v2.2)

### A. Suite Hub (`/`) & Shared Shell
- 3-column modular launcher with live per-org telemetry for Production Center, Ops Planner, and Hangar.
- Unified top bar across all 4 routes with `ORGFORGE // MODULE ▾` switcher, `OF-V2.2` About/Changelog/CIG-Notice modal, Public Orgs Directory, steel-framed Org Selector, shared `// COMMS LOG` bell, and Discord auth.

### B. Module 1 — Production Center (`/production`)
- 460+ Star Citizen blueprints with real game-file recipes (`High-Q 800+q` & `Low-Q 500–800q`), pooled orders, wishlist unlock alerts + Discord `@pings`, fair-share crafter logbook, mining bills with Stanton/Pyro/Nyx location guides, 100% local browser `logbackups` scanner, shareable PNG Op/Pickup cards, and 6-tier crafter rank badges.

### C. Module 2 — Ops Planner (`/planner`)
- Interactive zoomable tactical fleet field with class-scaled wireframes, click-to-inspect callouts, carrier hangar docking, standalone squads, RSVP Attending/Tentative, 15-min Discord reminders, 8-hour past-op host cleanup popup + past-due ping-off default, Architect Ship Pin Editor, and copyable PNG/Discord Op Manifests.
- **Hangar Integration (v2.2):** Add Ship modal features a taller scrollable list with an inline **My Hangar | All Verified Hulls** toggle (auto-defaulting to My Hangar when you have verified ships in your hangar, pre-filling callsigns & displaying build notes, plus `ORG ×N` ownership badges).

### D. Module 3 — Hangar (`/hangar`)
- **My Hangar (First/Default Tab):** Displays only your owned ships in **Cards** or **Fleet View**; add ships via instant quick-search dropdown or the visual **Browse All Ships** modal (all imported Planner wireframes available immediately). Each owned card has a compact circle **`$`** Pledge toggle, **Clear Non-Pledge** wipe-day cleanup, and 3 inline fields: **Build Notes**, **Callsign**, and clickable **Erkul ↗** loadout link.
- **Org Fleet:** View the org's combined fleet **By Hull** (click any hull for full owner roster, notes, callsigns, and Erkul links), **By Pilot**, or in **Fleet View**, searchable by ship, manufacturer, pilot, callsign, or build notes.
- **Concentric Fleet View Armada (`FleetMassView.tsx`):** Packs every individual ship uniquely on screen at once — Capitals centered, surrounded by Gunships, Industrial hulls, Fighters, and Snubs/Vehicles — with zoom/pan, counter-scaled borderless **Labels** & **Notes** toggles, and bottom-left tactical hull inspection with clickable Erkul links.
- **View-Aware PNG Export:** Exports high-res **Cards PNG** or **Fleet View Armada PNG** directly from both My Hangar and Org Fleet depending on the current view, plus Discord fleet text briefs.

---

## 4. Known Constraints & Architectural Tradeoffs

1. **Wix Headless CMS Backend:** Zero DB server ops, but no SQL joins or WebSockets; endpoints paginate via `queryAll()` and notifications use 60-second client polling.
2. **Local-Only Crafter Stockpile:** Crafter ore stockpiles live in browser `localStorage` rather than a shared org warehouse.
3. **Desktop-Dependent Log Scanning:** Star Citizen `logbackups` scanning works on desktop PCs where the game is installed; mobile users browse, order, RSVP, manage hangars, and check notifications.
4. **One-Way Discord Integration:** Discord OAuth (`identify`) + outgoing Webhooks (no interactive Discord Bot yet).

---

## 5. Brainstorming Starters (Tool #4 & v2.3+)

- **Tool #4 Candidates:**
  1. **Haul & Payout Splitter (`/payouts` / `/treasury`):** Post-op aUEC split calculator importing crew straight from Ops Planner, subtracting refining/fuel/org cut, generating Discord payout receipts + optional org bank ledger.
  2. **Org Stockpile & Armory (`/armory`):** Shared org inventory of rare FPS gear, ship components, and refined ore tracked by holder & location — pairing directly with Production Center.
  3. **Intel & Scouting Board (`/intel`):** Shared org notebook for Stanton/Pyro/Nyx mining hotspots, exec hangar timers, contested zone notes, and hostile sightings.
  4. **Internal Contract Board (`/contracts`):** Non-crafting org job board (escorts, hauling, turret gunners, medical rescues) with claim/complete flow + Discord pings.
- **Cross-Suite Ideas:**
  - Deep-link from Hangar ship notes/loadout → Production Center (*"Order missing components"*).
  - PWA installability + Web Push notifications.
  - Interactive Discord Bot (`/order`, `/op`, `/rsvp`, `/hangar`).

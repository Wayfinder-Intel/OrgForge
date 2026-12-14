# OrgForge — Project Briefing & Brainstorming Context

> **Instructions for Gemini:** This document describes **OrgForge**, a live web application I built for *Star Citizen* organizations. Use this as full context so we can brainstorm new features, UX improvements, architecture upgrades, community/growth ideas, or v1.2+ roadmap priorities together. Ask clarifying questions when helpful and keep ideas grounded in the current stack (or explicitly flag when an idea would require a backend/infra shift).

---

## 1. Executive Summary

- **App Name:** OrgForge Suite (`sc-crafting-ops`) — **Production Center** (`/`) + **Ops Planner** (`/planner`)
- **Current Version:** `v2.0` (Dec 2026)
- **Live Site:** https://zingy-baklava-9d0342.netlify.app/ (Ops Planner: https://zingy-baklava-9d0342.netlify.app/planner)
- **GitHub Repo:** https://github.com/Wayfinder-Intel/OrgForge
- **What It Is:** A unified multi-org web platform for *Star Citizen* organizations combining **Production Center** (blueprint ownership, crafting orders, wishlists, fair-share queues, and ore/gem mining logistics) and **Ops Planner** (visual fleet planning, interactive wireframe crew signups, carrier hangar docking, squad buckets, and shareable Op Manifest Cards).
- **Core Value Proposition:**
  - Members browse 460+ Star Citizen blueprints (with real game-file recipes) and place crafting orders or wishlist missing blueprints.
  - Crafters scan their local Star Citizen `logbackups` folder in the browser (100% locally, never uploaded) to sync their unlocked blueprints across all their orgs.
  - Crafters claim queued orders using a fair-share priority queue and get an auto-calculated **Mining Bill** split by High-Q (800+q) and Low-Q (500–800q) ores/gems, complete with Stanton/Pyro/Nyx mining location guides.

---

## 2. Tech Stack & Architecture

### Frontend
- **Framework:** React 19 + TypeScript 5.8 + Vite 6
- **Styling & Icons:** Tailwind CSS v4 (dark slate/industrial sci-fi UI) + `lucide-react`
- **Testing:** Vitest 3 (`src/__tests__/ops.test.ts`)
- **Local Preview Mode:** Runs offline with seeded multi-org demo data when `VITE_USE_NETLIFY_API` is unset; connects to Netlify Functions in production.

### Backend & Auth
- **Hosting & Serverless API:** Netlify (`netlify.toml` maps `/api/*` → `/.netlify/functions/*`, bundled with `esbuild`).
- **Authentication:** Discord OAuth2 (`identify` scope only — no guild/email permissions required).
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
  7. `PlannerShips` — curated ship & vehicle wireframe templates (`shipId`, `name`, `manufacturer`, `roleTags`, `wireframeUrl`, `pins`, `verified`, `defaultCarrierCapacity`, `sourceFile`) + Architect role config (`__config_architects__`).
  8. `PlannerEvents` — scheduled fleet operations (`slug`, `title`, `opType`, `location`, `description`, `startTimeUtc`, `durationMinutes`, `hostUserId`, `hostUsername`, `orgId`, `discordNotify`, `targets`, `attendees`, `ships`, `squads`).

### API Endpoints (`netlify/functions/`)
- `/api/auth/discord`, `/api/auth/callback`, `/api/auth/logout`, `/api/auth/me`
- `/api/orgs` — `create`, `join`, `joinByInvite`, `switch`, `leave`, `manage`, `regenerateInvite`, `kickMember`, `setOrgAdmin`, `transferOwnership`, `updateOrgSettings`, `testWebhook`
- `/api/ops` — `createOrder`, `deleteOrder`, `claimOrder`, `unclaimOrder`, `updateOrderStatus`, `confirmDelivery`, `addWishlist`, `removeWishlist`, `saveMinerBlueprints`, `removeMinerBlueprint`, `markNotificationsRead`, `clearNotifications`, `syncCatalog`
- `/api/planner` — `GET` bootstrap (auto-merges 58 curated ship/vehicle wireframes + events + architects), `POST` actions (`createEvent`, `saveEvent`, `deleteEvent`, `saveShip`, `deleteShip`, `grantArchitect`, `revokeArchitect`) + live Org Discord webhook embeds
- `/api/admin` — global site-owner actions (`ADMIN_DISCORD_IDS` gated): `banUsers`, `unbanUsers`, `deleteUsers`, `addUserToOrg`, `removeUserFromOrg`, `deleteOrg`, `resetOrgPassword`, `renameOrg`, `updateBlueprintRecipe`

---

## 3. Complete Feature Set (Current State — v1.1)

### A. Guest Mode, Discord Auth & Multi-Org Workspaces
- **Public Browsing:** Signed-out visitors can browse the entire 460+ blueprint catalog and see a 4-step onboarding guide before signing in.
- **Multi-Org Support:** One Discord account can join multiple orgs via **password** or a **Discord-style passwordless invite link** (`?invite=<code>`), or create their own org.
- **Data Isolation vs Portability:** Orders, wishlists, and org rosters are strictly isolated per org, while a player's **unlocked blueprints follow their Discord account** across every org they join.
- **Public Orgs Directory:** Modal showing public org profiles (logo, bio, member count) so players can discover orgs using OrgForge.

### B. Blueprint Catalog & Game Data
- **460+ Star Citizen Blueprints** grouped into `Components`, `Mining`, `Weapons`, and `FPS / Gear` (Shield Generators, Quantum Drives, Power Plants, Coolers, Radars, Mining Lasers, Ship Weapons, Armor, Backpacks, FPS Weapons, Magazines).
- **Authentic SC Notation:** Displays ship components in player-standard `Class/Size/Grade` format (e.g., `Mil/1/A`, `Ind/3/B`, `Stl/1/A`, `Civ/2/C`).
- **Real Game-File Recipes:** Pulled from `StarCitizenWiki/scunpacked-data/master/blueprints.json`, classifying slots into **High-Q (800+q)** performance slots and **Low-Q (500–800q)** structural/frame/casing slots, with an **Admin Recipe Editor** for manual overrides/fixes.

### C. Orders & Wishlist Tabs
- **Orders Tab:**
  - Search/filter by category, text, or **"Craftable in Org"** (shows only blueprints at least one org member owns).
  - Order form supports quantity, **Quality Target** (`Standard` vs `High-Q (800+q)`), and custom requester notes.
  - Requesters can track their order status, cancel queued orders, and **Confirm Delivery + give a 👍 Thumbs-Up** once crafted/delivered.
- **Wishlist Tab:**
  - Request blueprints nobody in the org owns yet.
  - Includes a **"Where to Hunt" Mission Guide** for finding blueprints.
  - **Automatic Unlock Alerts:** The moment any crafter in the org syncs a wishlisted blueprint, everyone who wishlisted it gets an automatic Bell notification (and Discord webhook alert).

### D. Fair-Share Crafter Logbook
- Displays queued orders with **per-order ingredient pills** and a **Fair-Share Priority** system so high-volume requesters don't monopolize crafters:
  - Tiers: `first-in-line` → `low-volume` → `balanced` → `high-volume`
  - Sort score: `(deliveredOrders * 2) + totalOrders`, tie-broken by oldest `createdAt`.
- Crafters who own the matching blueprint can claim orders directly from the Logbook.

### E. Crafter Dashboard & Mining Bill (`ClaimedMiningTab`)
- **4-Stage Order Pipeline:** `Queued` → `Claimed` → `Crafted` → `Delivered`.
  - Moving to `Crafted` clears the item from the active Mining Bill and prompts for a **Pickup Location** (presets: Seraphim, Everus Harbor, Baijini Point, Port Tressler, Checkmate, Orbituary, Ruin Station, or custom) + optional **Crafter Note**.
- **Aggregated Mining Bill:**
  - Scope toggle: `All Claimed`, `My Claimed`, or `Entire Queue`.
  - Groups materials by **High-Q (800+q)** vs **Low-Q (500–800q)** and **Ores (`SCU` / `cSCU` toggle)** vs **Gems (`units`)**.
  - Shows contributing orders per material row.
  - **Local Stockpile Input & In-Hangar Bag Toggles:** Crafters can enter owned amounts or mark materials "In Hangar" (stored in browser `localStorage`) to calculate remaining ore/gems needed.
- **Mineral Location Popups:** Clicking any mineral opens a guide with mining method (`Ship Mining`, `ROC / Hand Mining`, `Cave / FPS Mining`), cracking/module tips, and specific **Stanton, Pyro, and Nyx** spawn locations.

### F. Crafter Reputation & Achievements
- When a requester confirms delivery with a 👍 Thumbs-Up (non-self-crafted), the crafter earns `+1 crafterScore`.
- **6-Tier Rank Badges** displayed across the app and org leaderboard:
  1. `New Crafter` (0)
  2. `Apprentice Crafter` (1+)
  3. `Journeyman Artisan` (3+)
  4. `Master Forger` (6+)
  5. `Quartermaster Elite` (12+)
  6. `Legendary Industrialist` (25+)

### G. 100% Local Browser Game Log Scanner (`Miners & BPs` Tab)
- Players select their Star Citizen `logbackups` folder (or `.log`, `.txt`, `.json`, `.csv` files) directly in the browser.
- Streams files in 2 MB chunks entirely client-side (zero files uploaded), extracts `Received Blueprint:` lines, and reconciles names via exact + normalized alias matching.
- Outputs a **"What's New"** diff report, unmatched blueprint names, and **instant highlights for org wishlist matches** before saving.
- Also supports manual blueprint toggling and removing individual blueprints.

### H. Notifications & Discord Webhook Integration
- **In-App Bell Drawer** (polled every 60s): Tracks `order_claimed`, `order_crafted`, `order_delivered`, `delivery_confirmed`, `wishlist_unlocked`, `order_wishlisted`, and `member_joined`.
- **Per-Org Discord `#OrgForge` Webhook:** Configurable in Org Admin with a built-in step-by-step setup guide + "Test Webhook" button. Posts rich alerts for new orders, crafted pickup-ready notices, crafter notes, wishlist unlocks, and new members.

### I. Org Admin & Site Admin Controls
- **Org Admin Modal** (Founders & promoted Co-Admins):
  - Copy or regenerate passwordless invite link.
  - Edit org profile (logo URL, bio), change org join password (Founder only), configure Discord webhook.
  - Member roster with roles, blueprint counts, crafter scores; promote/demote Co-Admins, kick members, or transfer Founder ownership.
  - **Org Activity Dashboard:** Order totals, blueprint coverage (`X / 460+`), wishlist count, and Top Crafters leaderboard.
- **Global Site Admin Tab** (app owner only):
  - Cross-org stats, user moderation (ban/unban/delete), org management (rename, reset password, delete, move users), one-click `scunpacked-data` **Patch Sync**, and **Admin Recipe Editor**.

---

## 4. Known Constraints & Architectural Tradeoffs

Keep these in mind when brainstorming:
1. **Wix Headless CMS Backend:** Simple to manage without running a DB server, but has no SQL joins or WebSockets. Backend endpoints currently paginate collections via `queryAll()` and notifications rely on 60-second client polling.
2. **Local-Only Stockpile & Hangar Toggles:** Crafter stockpiles and "In-Hangar" checkmarks are stored in `localStorage` on one browser — not synced across devices or shared with an org's mining team.
3. **Desktop-Dependent Log Scanning:** Scanning Star Citizen's `logbackups` folder only works on the PC where the game is installed; mobile users currently use the site to browse, place orders, check status/notifications, or manage orgs.
4. **One-Way Discord Integration:** Currently uses Discord OAuth (`identify`) + outgoing Webhooks. There is no interactive Discord Bot (e.g., slash commands or button interactions inside Discord).
5. **No PWA / Push Notifications Yet:** Mobile users must open the browser tab to see Bell alerts unless they rely on their org's Discord webhook channel.

---

## 5. Brainstorming Starters (For Our Phone Chat)

Feel free to explore any of these directions — or pitch wilder ones:
- **Mining & Refining Ops:** Shared org-wide ore stockpile / quartermaster warehouse? Refinery work-order timer tracker (with pickup alerts)? Mining run party planner / split calculator?
- **Order Workflow Upgrades:** Ship loadout presets / multi-item bundled orders (e.g., "Outfit my F7C-M Mk II")? Material contribution ("I'll supply the Quantainium if you craft it")? Optional aUEC tip / material cost estimator?
- **Discord & Mobile Experience:** PWA installability + Web Push notifications? Interactive Discord Bot (`/order`, `/claim`, `/miningbill`)? Mobile-first quick-actions for checking orders & confirming deliveries while playing?
- **Blueprint & Game Loop Depth:** Blueprint rarity / drop-location tracker crowd-sourced by orgs? Patch-to-patch diff highlights when Star Citizen updates?
- **Inter-Org & Community Features:** Public "Open Marketplace" or allied-org blueprint sharing? Org recruitment cards in the Public Directory? Crafter seasonal leaderboards or badges?

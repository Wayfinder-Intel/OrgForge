# OrgForge — Star Citizen Org Crafting & Mining Ops

**OrgForge** is a web app for Star Citizen organizations to coordinate blueprint ownership, crafting orders, wishlists, and ore/gem mining logistics inside private, password- or invite-protected org workspaces.

**Live App:** https://zingy-baklava-9d0342.netlify.app/

---

## What OrgForge Does

- **Browse 460+ Star Citizen Blueprints** — Ship components in authentic SC `Class/Size/Grade` notation (`Mil/1/A`, `Ind/3/B`, `Stl/1/A`, `Civ/2/C`), ship weapons, mining lasers, and FPS gear, complete with descriptions and material recipes.
- **Private Multi-Org Workspaces** — Sign in with Discord (`identify` scope only), join one or more orgs via password or a Discord-style direct invite link, or start your own org. Orders, wishlists, and crafter rosters stay isolated per org while your unlocked blueprints follow your Discord account everywhere.
- **Orders & Wishlist** — Request craftable items from teammates who own the blueprint, or wishlist missing blueprints so your org knows what to hunt next. When a crafter unlocks a wishlisted blueprint, everyone who wishlisted it gets an automatic Bell notification.
- **Fair-Share Crafter Logbook** — View queued orders with per-order ingredient bills and fair-share priority so crafters with matching blueprints can claim them.
- **Crafter Dashboard & Mining Bill** — Track claimed orders through **`Queued` → `Claimed` → `Crafted` → `Delivered`**. Automatically totals High-Q (800+q) and Low-Q (500–800q) ores and gems (SCU / cSCU / units), with **Stanton / Pyro / Nyx mining location popups** and **In-Hangar toggles** on every ingredient.
- **Local Game Log Scanner** — Point your browser at your Star Citizen `logbackups` folder (`Received Blueprint:` lines are read 100% locally in your browser — never uploaded) for an instant **"What's New"** report and org wishlist match highlights.
- **Org Admin Controls** — Org Founders and promoted Org Admins can copy/reset direct invite links, view members, boot users, delegate Org Admin rights, and transfer ownership.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Vite
- **Auth & API:** Netlify Functions (Discord OAuth2 + HMAC-SHA256 `HttpOnly` session cookies)
- **Database:** Wix Headless CMS (`Orgs`, `OrgUsers`, `BlueprintsCatalog`, `Miners`, `CraftingOrders`, `BlueprintWishlist`)
- **Game Data:** Enriched from `StarCitizenWiki/scunpacked-data`

## Local Development

```bash
npm install
npm run dev       # Local Preview mode with seeded multi-org demo data
npm test          # Run Vitest unit suite
npm run build     # TypeScript check + Vite production bundle
```

See [`.env.example`](.env.example) for the Netlify environment variables required for production deployment.

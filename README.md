# OrgForge — Star Citizen Org Crafting & Mining Operations Board

A responsive single-page web application (React + TypeScript + Tailwind CSS) for Star Citizen organizations to coordinate blueprint ownership, crafting requests, fair-share order fulfillment, and Low-Quality vs. High-Quality mining logistics. Designed for **Wix Headless** backed by **Wix CMS** (`@wix/sdk` + `@wix/data`), with seamless `localStorage` + seed data fallback for immediate local testing.

## Quick Start (Local Preview Mode)

```bash
npm install
npm run dev
```

When `VITE_WIX_CLIENT_ID` is unset, `src/data/wixStore.ts` automatically runs in **Local Preview** mode using `localStorage` pre-seeded with the 5 initial Star Citizen blueprints, sample miners, and sample orders.

## Running Tests & Production Build

```bash
npm test
npm run build
```

## Wix Headless CMS Configuration

1. Copy `.env.example` to `.env` and set your Wix Headless OAuth Client ID:
   ```env
   VITE_WIX_CLIENT_ID=your-wix-headless-client-id
   ```
2. Create three Wix CMS collections (or customize names via `VITE_WIX_COLLECTION_*` env vars):
   - **`BlueprintsCatalog`**: `blueprintId` (Text), `name` (Text), `aliases` (Array/JSON), `category` (Text), `size` (Text), `grade` (Text), `description` (Text), `recipe` (Array/JSON of `RecipeSlot`)
   - **`Miners`**: `name` (Text), `discordHandle` (Text), `blueprintIds` (Array/JSON), `updatedAt` (Text)
   - **`CraftingOrders`**: `blueprintId` (Text), `itemName` (Text), `quantity` (Number), `requesterName` (Text), `note` (Text), `status` (Text: `Queued` | `Mining` | `Crafting` | `Delivered`), `assignedCrafter` (Text), `createdAt` (Text), `updatedAt` (Text)
3. Configure collection permissions in Wix CMS as appropriate for your org members/headless client.

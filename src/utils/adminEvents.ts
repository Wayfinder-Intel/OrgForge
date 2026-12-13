import type {
  AdminEventRow,
  CraftingOrder,
  MinerProfile,
  OrgSummary,
  OrgUser,
  WishlistEntry,
} from '../types/ops';

function safeTimeMs(iso: string | undefined): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
}

export function buildAdminEvents(input: {
  users: OrgUser[];
  orgs: OrgSummary[];
  orders: CraftingOrder[];
  wishlist: WishlistEntry[];
  miners: MinerProfile[];
  limit?: number;
}): AdminEventRow[] {
  const { users, orgs, orders, wishlist, miners, limit = 200 } = input;
  const orgNameById = new Map<string, string>();
  for (const org of orgs) {
    orgNameById.set(org.id, org.name);
  }
  const usernameByDiscord = new Map<string, string>();
  for (const u of users) {
    if (u.discordId) usernameByDiscord.set(u.discordId, u.username);
  }

  const events: AdminEventRow[] = [];

  for (const u of users) {
    if (!u.createdAt) continue;
    events.push({
      id: `evt-user-${u.id}`,
      kind: 'user_signup',
      timestamp: u.createdAt,
      actor: u.username,
      summary: `${u.username} signed up`,
      detail: u.discordId ? 'Discord OAuth' : 'Legacy profile',
    });
  }

  for (const org of orgs) {
    if (!org.createdAt) continue;
    const owner = org.ownerDiscordId ? usernameByDiscord.get(org.ownerDiscordId) : undefined;
    events.push({
      id: `evt-org-${org.id}`,
      kind: 'org_created',
      timestamp: org.createdAt,
      actor: owner ?? 'Founder',
      orgName: org.name,
      summary: owner ? `${owner} created org ${org.name}` : `Org ${org.name} created`,
      detail: org.hasDiscordWebhook ? 'Discord webhook enabled' : undefined,
    });
  }

  for (const order of orders) {
    const orgName = orgNameById.get(order.orgId);
    const qtyLabel = `${order.quantity}× ${order.itemName}`;
    const qTag = order.qualityPreference === 'High-Q (800+q)' ? '800+q' : 'Standard';

    if (order.createdAt) {
      events.push({
        id: `evt-ord-new-${order.id}`,
        kind: 'order_created',
        timestamp: order.createdAt,
        actor: order.requesterName,
        orgName,
        summary: `${order.requesterName} ordered ${qtyLabel}`,
        detail: [qTag, order.note ? `“${order.note}”` : ''].filter(Boolean).join(' · '),
      });
    }

    const statusTs = order.updatedAt || order.createdAt;
    if (order.status === 'Claimed' && order.assignedCrafter && statusTs) {
      events.push({
        id: `evt-ord-claim-${order.id}`,
        kind: 'order_claimed',
        timestamp: statusTs,
        actor: order.assignedCrafter,
        orgName,
        summary: `${order.assignedCrafter} claimed ${qtyLabel} for ${order.requesterName}`,
      });
    } else if (order.status === 'Crafted' && statusTs) {
      const crafter = order.assignedCrafter || 'Crafter';
      events.push({
        id: `evt-ord-craft-${order.id}`,
        kind: 'order_crafted',
        timestamp: statusTs,
        actor: crafter,
        orgName,
        summary: `${crafter} marked ${qtyLabel} crafted for ${order.requesterName}`,
        detail: [
          order.pickupLocation ? `Pickup: ${order.pickupLocation}` : '',
          order.crafterNote ? `“${order.crafterNote}”` : '',
        ]
          .filter(Boolean)
          .join(' · ') || undefined,
      });
    } else if (order.status === 'Delivered' && statusTs) {
      const crafter = order.assignedCrafter;
      events.push({
        id: `evt-ord-deliv-${order.id}`,
        kind: 'order_delivered',
        timestamp: statusTs,
        actor: crafter || order.requesterName,
        orgName,
        summary: `${qtyLabel} delivered to ${order.requesterName}`,
        detail: [
          crafter ? `Crafted by ${crafter}` : '',
          order.thumbsUpGiven ? '👍 Confirmed' : order.deliveryConfirmed ? 'Confirmed' : '',
        ]
          .filter(Boolean)
          .join(' · ') || undefined,
      });
    }
  }

  for (const w of wishlist) {
    if (!w.createdAt) continue;
    events.push({
      id: `evt-wish-${w.id}`,
      kind: 'wishlist_added',
      timestamp: w.createdAt,
      actor: w.requesterName,
      orgName: orgNameById.get(w.orgId),
      summary: `${w.requesterName} wishlisted ${w.itemName}`,
      detail: w.note ? `“${w.note}”` : undefined,
    });
  }

  for (const m of miners) {
    if (!m.updatedAt || m.blueprintIds.length === 0) continue;
    events.push({
      id: `evt-bp-${m.id}`,
      kind: 'blueprints_synced',
      timestamp: m.updatedAt,
      actor: m.name,
      summary: `${m.name} synced blueprints`,
      detail: `${m.blueprintIds.length} unlocked`,
    });
  }

  return events
    .sort((a, b) => safeTimeMs(b.timestamp) - safeTimeMs(a.timestamp))
    .slice(0, limit);
}

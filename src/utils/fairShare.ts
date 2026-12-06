import type { CraftingOrder, RequesterFairShareStats } from '../types/ops';

export function computeRequesterFairShare(
  orders: CraftingOrder[],
): Map<string, RequesterFairShareStats> {
  const byKey = new Map<
    string,
    {
      displayName: string;
      activeOrders: number;
      deliveredOrders: number;
      totalOrders: number;
      totalUnits: number;
    }
  >();

  for (const order of orders) {
    const cleanName = order.requesterName.trim() || 'Unknown';
    const key = cleanName.toLowerCase();
    const current = byKey.get(key) ?? {
      displayName: cleanName,
      activeOrders: 0,
      deliveredOrders: 0,
      totalOrders: 0,
      totalUnits: 0,
    };

    if (order.status === 'Delivered') {
      current.deliveredOrders += 1;
    } else {
      current.activeOrders += 1;
    }
    current.totalOrders += 1;
    current.totalUnits += order.quantity;
    byKey.set(key, current);
  }

  const result = new Map<string, RequesterFairShareStats>();

  for (const [key, entry] of byKey.entries()) {
    let tier: RequesterFairShareStats['tier'] = 'balanced';
    if (entry.totalOrders <= 1 && entry.deliveredOrders === 0) {
      tier = 'first-in-line';
    } else if (entry.deliveredOrders === 0 && entry.totalOrders <= 2) {
      tier = 'low-volume';
    } else if (entry.totalOrders >= 3 || entry.deliveredOrders >= 2) {
      tier = 'high-volume';
    }

    result.set(key, {
      requesterName: entry.displayName,
      activeOrders: entry.activeOrders,
      deliveredOrders: entry.deliveredOrders,
      totalOrders: entry.totalOrders,
      totalUnits: entry.totalUnits,
      tier,
    });
  }

  return result;
}

export function sortOrdersByFairShare(
  orders: CraftingOrder[],
  statsMap: Map<string, RequesterFairShareStats>,
): CraftingOrder[] {
  return [...orders].sort((a, b) => {
    const aDone = a.status === 'Delivered' ? 1 : 0;
    const bDone = b.status === 'Delivered' ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;

    const aStats = statsMap.get(a.requesterName.trim().toLowerCase());
    const bStats = statsMap.get(b.requesterName.trim().toLowerCase());

    const aScore = (aStats?.deliveredOrders ?? 0) * 2 + (aStats?.totalOrders ?? 0);
    const bScore = (bStats?.deliveredOrders ?? 0) * 2 + (bStats?.totalOrders ?? 0);
    if (aScore !== bScore) return aScore - bScore;

    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });
}

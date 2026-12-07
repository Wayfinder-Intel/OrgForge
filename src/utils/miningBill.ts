import type {
  BlueprintItem,
  CraftingOrder,
  MiningBillRow,
  QualityBucket,
  StockpileMap,
} from '../types/ops';

export function makeMiningBillKey(qualityBucket: QualityBucket, material: string): string {
  return `${qualityBucket}::${material}`;
}

function roundQty(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function computeMiningBill(
  orders: CraftingOrder[],
  catalog: BlueprintItem[],
  stockpile: StockpileMap = {},
): MiningBillRow[] {
  const catalogById = new Map(catalog.map((item) => [item.id, item]));
  const buckets = new Map<string, MiningBillRow>();

  for (const order of orders) {
    if (order.status === 'Crafted' || order.status === 'Delivered') continue;

    const blueprint = catalogById.get(order.blueprintId);
    if (!blueprint) continue;

    for (const slot of blueprint.recipe) {
      const key = makeMiningBillKey(slot.qualityBucket, slot.material);
      const addedAmount = roundQty(slot.amount * order.quantity);

      const existing = buckets.get(key);
      if (existing) {
        existing.requiredAmount = roundQty(existing.requiredAmount + addedAmount);
        existing.hasEstimate = existing.hasEstimate || Boolean(slot.isEstimate);
        existing.contributingOrders.push({
          orderId: order.id,
          itemName: order.itemName,
          quantity: order.quantity,
          amount: addedAmount,
        });
      } else {
        const stock = Math.max(0, Number(stockpile[key] ?? 0) || 0);
        buckets.set(key, {
          key,
          material: slot.material,
          materialType: slot.materialType,
          qualityBucket: slot.qualityBucket,
          unit: slot.unit,
          requiredAmount: addedAmount,
          stockpileAmount: stock,
          remainingAmount: Math.max(0, roundQty(addedAmount - stock)),
          hasEstimate: Boolean(slot.isEstimate),
          contributingOrders: [
            {
              orderId: order.id,
              itemName: order.itemName,
              quantity: order.quantity,
              amount: addedAmount,
            },
          ],
        });
      }
    }
  }

  const rows = Array.from(buckets.values()).map((row) => {
    const stock = Math.max(0, Number(stockpile[row.key] ?? 0) || 0);
    return {
      ...row,
      stockpileAmount: stock,
      remainingAmount: Math.max(0, roundQty(row.requiredAmount - stock)),
    };
  });

  rows.sort((a, b) => {
    if (a.qualityBucket !== b.qualityBucket) {
      return a.qualityBucket === 'high' ? -1 : 1;
    }
    if (a.materialType !== b.materialType) {
      return a.materialType === 'ore' ? -1 : 1;
    }
    return a.material.localeCompare(b.material);
  });

  return rows;
}

export function formatOreAmount(scuAmount: number, useCscu: boolean): string {
  if (useCscu) {
    const cscu = Math.round(scuAmount * 100);
    return `${cscu} cSCU`;
  }
  const formatted = Number(scuAmount.toFixed(2)).toString();
  return `${formatted} SCU`;
}

export function formatMaterialAmount(
  amount: number,
  unit: 'SCU' | 'units',
  useCscu: boolean,
): string {
  if (unit === 'units') {
    const rounded = Math.ceil(amount);
    return `${rounded} ${rounded === 1 ? 'unit' : 'units'}`;
  }
  return formatOreAmount(amount, useCscu);
}

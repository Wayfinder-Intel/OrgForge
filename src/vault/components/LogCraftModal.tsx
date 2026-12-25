import { useEffect, useMemo, useState } from 'react';
import { Hammer, Search, X } from 'lucide-react';
import type { BlueprintItem, CraftingOrder } from '../../types/ops';
import { computeMiningBill } from '../../utils/miningBill';
import { formatShortQuantity } from '../data/materialsCatalog';
import type {
  CraftRequirementInput,
  DeductionPlan,
  DeductionStrategy,
  VaultLot,
} from '../types/vault';
import { planCraftDeduction } from '../utils/vaultLedger';

const QUICK_PICKUP_STATIONS = [
  'Seraphim',
  'Everus Harbor',
  'Baijini Point',
  'Port Tressler',
  'Checkmate',
  'Ruin Station',
  'Levski',
];

interface LogCraftModalProps {
  catalog: BlueprintItem[];
  currentLots: VaultLot[];
  orgOrders: CraftingOrder[];
  currentUsername?: string;
  onConfirm: (payload: {
    blueprint: BlueprintItem;
    quantity: number;
    strategy: DeductionStrategy;
    plan: DeductionPlan;
    fulfillOrderId?: string;
    pickupLocation?: string;
    crafterNote?: string;
  }) => void;
  onClose: () => void;
}

export function LogCraftModal({
  catalog,
  currentLots,
  orgOrders,
  currentUsername,
  onConfirm,
  onClose,
}: LogCraftModalProps) {
  const [search, setSearch] = useState('');
  const [selectedBpId, setSelectedBpId] = useState<string>(() => {
    // Default to the user's first claimed order's blueprint if available
    const mine = orgOrders.find(
      (o) =>
        o.status === 'Claimed' &&
        currentUsername &&
        o.assignedCrafter?.toLowerCase() === currentUsername.toLowerCase(),
    );
    return mine?.blueprintId || catalog[0]?.id || '';
  });
  const [quantity, setQuantity] = useState<number>(1);
  const [strategy, setStrategy] = useState<DeductionStrategy>('optimal');
  const [markOrderCrafted, setMarkOrderCrafted] = useState<boolean>(false);
  const [fulfillOrderId, setFulfillOrderId] = useState<string>('');
  const [pickupLocation, setPickupLocation] = useState<string>('');
  const [crafterNote, setCrafterNote] = useState<string>('');

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? catalog.filter(
          (bp) =>
            bp.name.toLowerCase().includes(q) ||
            bp.category.toLowerCase().includes(q),
        )
      : catalog;
    return list.slice(0, 60);
  }, [catalog, search]);

  const selectedBp = useMemo(
    () => catalog.find((bp) => bp.id === selectedBpId) ?? filteredCatalog[0] ?? null,
    [catalog, selectedBpId, filteredCatalog],
  );

  // Find matching open/claimed orders for the selected blueprint (prioritizing orders claimed by current user)
  const matchingOrders = useMemo(() => {
    if (!selectedBp) return [];
    const me = currentUsername?.trim().toLowerCase();
    return orgOrders
      .filter(
        (o) =>
          o.status !== 'Crafted' &&
          o.status !== 'Delivered' &&
          (o.blueprintId === selectedBp.id ||
            o.itemName.trim().toLowerCase() === selectedBp.name.trim().toLowerCase()),
      )
      .sort((a, b) => {
        const aMine = a.status === 'Claimed' && me && a.assignedCrafter?.toLowerCase() === me ? 0 : 1;
        const bMine = b.status === 'Claimed' && me && b.assignedCrafter?.toLowerCase() === me ? 0 : 1;
        if (aMine !== bMine) return aMine - bMine;
        return a.status === 'Claimed' ? -1 : 1;
      });
  }, [selectedBp, orgOrders, currentUsername]);

  // Sync default fulfillment selection when selected blueprint changes
  useEffect(() => {
    if (matchingOrders.length > 0) {
      setFulfillOrderId(matchingOrders[0].id);
      setMarkOrderCrafted(matchingOrders[0].status === 'Claimed');
      setQuantity(Math.max(1, matchingOrders[0].quantity || 1));
    } else {
      setFulfillOrderId('');
      setMarkOrderCrafted(false);
    }
  }, [selectedBp?.id, matchingOrders.length]);

  const requirements: CraftRequirementInput[] = useMemo(() => {
    if (!selectedBp) return [];
    const syntheticOrder: CraftingOrder = {
      id: 'sim',
      orgId: 'sim',
      blueprintId: selectedBp.id,
      itemName: selectedBp.name,
      quantity: Math.max(1, quantity),
      requesterName: currentUsername || 'Pilot',
      status: 'Claimed',
      note: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const bill = computeMiningBill([syntheticOrder], [selectedBp], {});
    return bill.map((row) => ({
      material: row.material,
      unit: row.materialType === 'gem' ? 'units' : 'cSCU',
      amount:
        row.materialType === 'gem'
          ? Math.max(1, Math.round(row.requiredAmount))
          : Math.max(1, Math.round(row.requiredAmount * 100)),
      qualityTier: row.qualityBucket === 'high' ? 'High-Q' : 'Low-Q',
    }));
  }, [selectedBp, quantity, currentUsername]);

  const plan = useMemo(
    () => planCraftDeduction(currentLots, requirements, strategy),
    [currentLots, requirements, strategy],
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden border border-[#525D70] bg-[#14161B] shadow-2xl">
        <div className="ref-strip">
          <span>// LOG MANUAL CRAFT · DEDUCT FROM MATERIAL VAULT</span>
          <button
            type="button"
            onClick={onClose}
            className="text-[#8B929E] transition hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="ref-hatch-orange h-1.5 w-full opacity-90" />

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {/* Blueprint Search & Picker */}
          <div className="grid grid-cols-12 gap-2.5 border border-[#2B323E] bg-[#17191E] p-3">
            <div className="col-span-9 space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6E7685]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search blueprint (e.g. Helix II, NDB-30, Aril Core)..."
                  className="ref-input w-full py-1.5 pr-2.5 pl-8 text-xs placeholder:text-[#5F6673]"
                />
              </div>
              <select
                aria-label="Select blueprint"
                value={selectedBp?.id ?? ''}
                onChange={(e) => setSelectedBpId(e.target.value)}
                className="ref-input w-full px-2.5 py-1.5 text-xs"
              >
                {filteredCatalog.map((bp) => (
                  <option key={bp.id} value={bp.id} className="bg-[#17191E]">
                    {bp.name} ({bp.category})
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-3">
              <label className="font-mono-tech mb-1 block text-[9px] tracking-wider text-[#8B929E] uppercase">
                QUANTITY
              </label>
              <input
                type="number"
                min={1}
                max={99}
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
                className="ref-input w-full px-2.5 py-1.5 font-mono-tech text-sm"
              />
            </div>
          </div>

          {/* Deduction Strategy */}
          <div className="border border-[#2B323E] bg-[#17191E] p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono-tech text-[10px] font-bold tracking-wider text-[#B8C0CC] uppercase">
                // QUALITY SELECTION STRATEGY
              </span>
              <div className="inline-flex border border-[#525D70] bg-[#121316]">
                {(
                  [
                    { id: 'optimal', label: 'OPTIMAL (BEST CORE / WORST SHELL)' },
                    { id: 'best', label: 'BEST Q' },
                    { id: 'worst', label: 'WORST Q' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStrategy(opt.id)}
                    className={`font-mono-tech px-2 py-0.5 text-[9px] font-bold tracking-wider uppercase ${
                      strategy === opt.id
                        ? 'bg-[#9DA938] text-[#121316]'
                        : 'text-[#8B929E] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Required Recipe + Vault Deduction Preview */}
            {plan.allocations.length > 0 ? (
              <div className="space-y-1.5">
                {plan.allocations.map((a, i) => (
                  <div
                    key={`${a.lotId}-${i}`}
                    className="flex items-center justify-between rounded-[2px] border border-[#262C36] bg-[#121316] px-2.5 py-1.5 text-xs"
                  >
                    <span className="text-[#E6E8EC]">
                      <strong>{a.material}</strong>{' '}
                      <span className="font-mono-tech text-[10px] text-[#DCE67A]">
                        {a.quality}q
                      </span>
                      {a.location && (
                        <span className="font-mono-tech ml-1.5 text-[10px] text-[#8B929E]">
                          @ {a.location}
                        </span>
                      )}
                    </span>
                    <span className="font-mono-tech text-[11px]">
                      <span className="text-[#F2A679]">
                        −{formatShortQuantity(a.deductAmount, a.unit)}
                      </span>
                      <span className="ml-2 text-[#6E7685]">
                        → {formatShortQuantity(a.remainingAfter, a.unit)} left
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="font-mono-tech text-[11px] text-[#8B929E]">
                No matching lots currently in your Material Vault.
              </p>
            )}

            {plan.shortfalls.length > 0 && (
              <div className="mt-2 rounded-[2px] border border-[#C86428]/50 bg-[#C86428]/10 px-2.5 py-1.5 font-mono-tech text-[10px] text-[#FFD8BF]">
                Not tracked in vault:{' '}
                {plan.shortfalls
                  .map((s) => `${formatShortQuantity(s.missingAmount, s.unit)} ${s.material}`)
                  .join(', ')}
              </div>
            )}
          </div>

          {/* Matching Production Order */}
          {matchingOrders.length > 0 && (
            <div className="border border-[#9DA938]/60 bg-[#9DA938]/10 p-3">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={markOrderCrafted}
                  onChange={(e) => setMarkOrderCrafted(e.target.checked)}
                  className="accent-[#9DA938]"
                />
                <Hammer className="h-3.5 w-3.5 text-[#DCE67A]" />
                <span className="font-mono-tech text-[11px] font-bold tracking-wider text-[#DCE67A] uppercase">
                  Yes, this was for a Production Order — Mark Crafted
                </span>
              </label>

              {markOrderCrafted && (
                <div className="mt-3 space-y-2.5 border-t border-[#9DA938]/30 pt-2.5">
                  <select
                    value={fulfillOrderId}
                    onChange={(e) => setFulfillOrderId(e.target.value)}
                    className="ref-input w-full px-2.5 py-1.5 text-xs"
                  >
                    {matchingOrders.map((o) => {
                      const isMine =
                        o.status === 'Claimed' &&
                        currentUsername &&
                        o.assignedCrafter?.toLowerCase() === currentUsername.toLowerCase();
                      return (
                        <option key={o.id} value={o.id} className="bg-[#17191E]">
                          {isMine ? '[CLAIMED BY YOU] ' : `[${o.status.toUpperCase()}] `}
                          {o.quantity}× {o.itemName} — Req: {o.requesterName}
                        </option>
                      );
                    })}
                  </select>

                  <div className="flex flex-wrap gap-1">
                    {QUICK_PICKUP_STATIONS.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setPickupLocation(st)}
                        className={`font-mono-tech rounded-[2px] px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase transition ${
                          pickupLocation === st
                            ? 'bg-[#9DA938] text-[#121316]'
                            : 'border border-[#3B4352] bg-[#131519] text-[#B8C0CC] hover:border-[#C86428]'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={pickupLocation}
                      onChange={(e) => setPickupLocation(e.target.value)}
                      placeholder="Pickup station (e.g. Seraphim)"
                      className="ref-input px-2.5 py-1.5 text-xs placeholder:text-[#5F6673]"
                    />
                    <input
                      type="text"
                      value={crafterNote}
                      onChange={(e) => setCrafterNote(e.target.value)}
                      placeholder="Optional crafter note"
                      className="ref-input px-2.5 py-1.5 text-xs placeholder:text-[#5F6673]"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#2B323E] bg-[#17191E] px-4 py-3">
          <span className="font-mono-tech text-[10px] tracking-wider text-[#8B929E] uppercase">
            {plan.allocations.length} LOT DEDUCTION(S)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="ref-btn-steel font-mono-tech px-3 py-1.5 text-[10px] tracking-wider uppercase"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!selectedBp}
              onClick={() => {
                if (!selectedBp) return;
                onConfirm({
                  blueprint: selectedBp,
                  quantity,
                  strategy,
                  plan,
                  fulfillOrderId:
                    markOrderCrafted && fulfillOrderId ? fulfillOrderId : undefined,
                  pickupLocation: pickupLocation.trim() || undefined,
                  crafterNote: crafterNote.trim() || undefined,
                });
              }}
              className="ref-btn-orange font-mono-tech px-4 py-1.5 text-[10px] tracking-wider uppercase disabled:opacity-45"
            >
              {markOrderCrafted && fulfillOrderId ? 'Deduct & Mark Crafted' : 'Log Craft & Deduct'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

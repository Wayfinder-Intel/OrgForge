import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Hammer,
  Loader2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { CraftingOrder } from '../../types/ops';
import {
  KNOWN_REFINERY_STATIONS,
  MATERIALS_CATALOG,
  formatShortQuantity,
  getMaterialEntry,
} from '../data/materialsCatalog';
import type {
  CraftRequirementInput,
  DeductionPlan,
  ParsedFabricatorCraft,
  ParsedRefineryCard,
  ParsedRefineryRow,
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

export interface RefineryIngestModalProps {
  mode: 'refinery';
  station: string;
  cards: ParsedRefineryCard[];
  skippedProcessingCount: number;
  skippedSetupCount: number;
  hasMoreCardsRight: boolean;
  confirmDeliveryDetected: boolean;
  scanningAdditional: boolean;
  stitchBanner: string | null;
  modelBadge?: string;
  onStationChange: (station: string) => void;
  onUpdateCards: (cards: ParsedRefineryCard[]) => void;
  onConfirm: (selectedCards: ParsedRefineryCard[], station: string) => void;
  onClose: () => void;
}

export interface FabricatorIngestModalProps {
  mode: 'fabricator';
  craft: ParsedFabricatorCraft;
  currentLots: VaultLot[];
  matchingOrders: CraftingOrder[];
  currentUsername?: string;
  modelBadge?: string;
  onConfirm: (payload: {
    craft: ParsedFabricatorCraft;
    plan: DeductionPlan;
    fulfillOrderId?: string;
    pickupLocation?: string;
    crafterNote?: string;
  }) => void;
  onClose: () => void;
}

export type VaultIngestModalProps = RefineryIngestModalProps | FabricatorIngestModalProps;

export function VaultIngestModal(props: VaultIngestModalProps) {
  if (props.mode === 'refinery') {
    return <RefineryModalBody {...props} />;
  }
  return <FabricatorModalBody {...props} />;
}

function RefineryModalBody({
  station,
  cards,
  skippedProcessingCount,
  skippedSetupCount,
  hasMoreCardsRight,
  confirmDeliveryDetected,
  scanningAdditional,
  stitchBanner,
  modelBadge,
  onStationChange,
  onUpdateCards,
  onConfirm,
  onClose,
}: RefineryIngestModalProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    for (const c of cards) {
      if (!c.alreadyIngested && c.rows.length > 0) initial.add(c.id);
    }
    return initial;
  });

  // Auto-select newly added cards when horizontal scroll adds more orders
  useEffect(() => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const c of cards) {
        if (!c.alreadyIngested && c.rows.length > 0 && !prev.has(c.id)) {
          next.add(c.id);
        }
      }
      return next;
    });
  }, [cards.length]);

  const anyScrolled = cards.some((c) => c.looksScrolled);

  const toggleCard = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const updateRow = (cardId: string, rowIdx: number, patch: Partial<ParsedRefineryRow>) => {
    onUpdateCards(
      cards.map((c) => {
        if (c.id !== cardId) return c;
        const nextRows = c.rows.map((r, i) => {
          if (i !== rowIdx) return r;
          const updated = { ...r, ...patch };
          if (patch.material) {
            const entry = getMaterialEntry(patch.material);
            updated.material = entry.name;
            updated.category = entry.category;
            updated.unit = entry.unit;
          }
          return updated;
        });
        const rowsSumCscu = nextRows.reduce((s, r) => s + r.quantity, 0);
        return { ...c, rows: nextRows, rowsSumCscu };
      }),
    );
  };

  const removeRow = (cardId: string, rowIdx: number) => {
    onUpdateCards(
      cards.map((c) => {
        if (c.id !== cardId) return c;
        const nextRows = c.rows.filter((_, i) => i !== rowIdx);
        return {
          ...c,
          rows: nextRows,
          rowsSumCscu: nextRows.reduce((s, r) => s + r.quantity, 0),
        };
      }),
    );
  };

  const addBlankRow = (cardId: string) => {
    onUpdateCards(
      cards.map((c) => {
        if (c.id !== cardId) return c;
        const nextRows: ParsedRefineryRow[] = [
          ...c.rows,
          { material: 'Iron', category: 'ore', unit: 'cSCU', quality: 500, quantity: 10 },
        ];
        return {
          ...c,
          rows: nextRows,
          rowsSumCscu: nextRows.reduce((s, r) => s + r.quantity, 0),
        };
      }),
    );
  };

  const selectedCards = cards.filter((c) => selectedIds.has(c.id) && c.rows.length > 0);
  const totalLotsToAdd = selectedCards.reduce((sum, c) => sum + c.rows.length, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden border border-[#525D70] bg-[#14161B] shadow-2xl">
        <div className="ref-strip">
          <div className="flex items-center gap-2">
            <span>// REFINERY INGEST · CONFIRM &amp; ADD TO VAULT</span>
            {modelBadge && (
              <span className="rounded-[2px] border border-[#525D70] bg-[#14161B] px-1.5 py-px text-[9px] text-[#DCE67A]">
                {modelBadge}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#8B929E] transition hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="ref-hatch-olive h-1.5 w-full opacity-90" />

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {/* Station + Status Notices */}
          <div className="flex flex-wrap items-center justify-between gap-3 border border-[#2B323E] bg-[#17191E] p-3">
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="vault-ingest-station"
                className="font-mono-tech text-[10px] font-bold tracking-wider text-[#B8C0CC] uppercase"
              >
                STATION (OPTIONAL):
              </label>
              <input
                id="vault-ingest-station"
                list="vault-known-stations"
                type="text"
                value={station}
                onChange={(e) => onStationChange(e.target.value)}
                placeholder="e.g. Pyro Gateway, Levski..."
                className="ref-input w-52 px-2.5 py-1 text-xs"
              />
              <datalist id="vault-known-stations">
                {KNOWN_REFINERY_STATIONS.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>
            <div className="font-mono-tech flex items-center gap-2 text-[10px] text-[#8B929E]">
              {scanningAdditional ? (
                <span className="inline-flex items-center gap-1.5 text-[#DCE67A]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  SCANNING ADDITIONAL SCREENSHOT...
                </span>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <ClipboardPaste className="h-3.5 w-3.5 text-[#9DA938]" />
                  CTRL+V HERE TO MERGE SCROLLED ORDERS
                </span>
              )}
            </div>
          </div>

          {stitchBanner && (
            <div className="flex items-center gap-2 rounded-[2px] border border-[#9DA938]/60 bg-[#9DA938]/12 px-3 py-2 text-xs text-[#DCE67A]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{stitchBanner}</span>
            </div>
          )}

          {(anyScrolled || hasMoreCardsRight) && (
            <div className="flex items-start gap-2.5 rounded-[2px] border border-[#C86428]/70 bg-[#C86428]/15 px-3 py-2.5 text-xs text-[#FFD8BF]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F2A679]" />
              <div className="space-y-1">
                {anyScrolled && (
                  <p>
                    <strong>Partial work order detected:</strong> Visible rows sum below the card
                    yield total. Scroll up or down in-game to show the remaining rows, press{' '}
                    <strong>PrintScreen</strong>, and hit <strong>Ctrl+V</strong> right here to
                    merge them.
                  </p>
                )}
                {hasMoreCardsRight && (
                  <p>
                    <strong>More orders off-screen to the right:</strong> Scroll the refinery deck
                    right, press <strong>PrintScreen</strong>, and hit <strong>Ctrl+V</strong> here
                    to append the remaining completed orders (duplicates auto-skip).
                  </p>
                )}
              </div>
            </div>
          )}

          {confirmDeliveryDetected && (
            <div className="flex items-center gap-2 rounded-[2px] border border-[#525D70] bg-[#1C2028] px-3 py-2 text-xs text-[#B8C0CC]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#F2A679]" />
              <span>
                In-game <strong>Confirm Delivery</strong> popup was on screen — verify no second
                work order was hidden behind it.
              </span>
            </div>
          )}

          {(skippedProcessingCount > 0 || skippedSetupCount > 0) && (
            <div className="font-mono-tech text-[10px] tracking-wider text-[#8B929E] uppercase">
              IGNORED:{' '}
              {[
                skippedProcessingCount > 0 ? `${skippedProcessingCount} PROCESSING` : '',
                skippedSetupCount > 0 ? `${skippedSetupCount} SETUP` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}

          {/* Completed Cards List */}
          {cards.length === 0 ? (
            <div className="border border-[#2B323E] bg-[#17191E] p-6 text-center font-mono-tech text-xs text-[#8B929E] uppercase">
              No completed refinery orders found in this screenshot.
            </div>
          ) : (
            <div className="space-y-3">
              {cards.map((card, idx) => {
                const isSelected = selectedIds.has(card.id);
                return (
                  <div
                    key={card.id}
                    className={`border transition ${
                      isSelected
                        ? 'border-[#9DA938]/70 bg-[#17191E]'
                        : 'border-[#2B323E] bg-[#14161B] opacity-65'
                    }`}
                  >
                    <div className="ref-strip flex-wrap gap-2">
                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleCard(card.id)}
                          className="accent-[#9DA938]"
                        />
                        <span>
                          // WORK ORDER {card.workOrderNumber ?? idx + 1} · {card.rows.length}{' '}
                          {card.rows.length === 1 ? 'LOT' : 'LOTS'}
                        </span>
                      </label>
                      <div className="flex items-center gap-2">
                        {card.alreadyIngested && (
                          <span className="rounded-[2px] border border-[#C86428]/70 bg-[#C86428]/20 px-1.5 py-0.5 text-[9px] text-[#F2A679]">
                            ALREADY INGESTED
                          </span>
                        )}
                        {card.reportedTotalCscu ? (() => {
                          const diff = Math.abs(card.reportedTotalCscu - card.rowsSumCscu);
                          const hasMismatch = diff > Math.max(12, card.rows.length * 2);
                          return (
                            <span
                              className={`text-[10px] ${
                                card.looksScrolled || hasMismatch ? 'text-[#F2A679]' : 'text-[#DCE67A]'
                              }`}
                            >
                              {card.rowsSumCscu} / {card.reportedTotalCscu} cSCU
                              {card.looksScrolled
                                ? ' (PARTIAL · PASTE MORE)'
                                : hasMismatch
                                  ? ' (CHECK ROW)'
                                  : ' ✓'}
                            </span>
                          );
                        })() : (
                          <span className="text-[10px] text-[#DCE67A]">
                            {card.rowsSumCscu} cSCU
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="divide-y divide-[#232832] px-3 py-1.5">
                      {card.rows.map((row, rowIdx) => (
                        <div
                          key={`${card.id}-${rowIdx}`}
                          className="grid grid-cols-12 items-center gap-2 py-1.5"
                        >
                          <div className="col-span-5">
                            <select
                              aria-label="Material"
                              value={row.material}
                              onChange={(e) =>
                                updateRow(card.id, rowIdx, { material: e.target.value })
                              }
                              className="ref-input w-full px-2 py-1 text-xs"
                            >
                              {MATERIALS_CATALOG.map((m) => (
                                <option key={m.name} value={m.name} className="bg-[#17191E]">
                                  {m.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="col-span-3 flex items-center gap-1">
                            <span className="font-mono-tech text-[10px] text-[#8B929E]">Q</span>
                            <input
                              type="number"
                              min={0}
                              max={1000}
                              value={row.quality}
                              onChange={(e) =>
                                updateRow(card.id, rowIdx, {
                                  quality: Math.min(1000, Math.max(0, Number(e.target.value) || 0)),
                                })
                              }
                              title={
                                row.category !== 'salvage' && row.quality < 100
                                  ? 'Low/uncertain OCR quality — double check against screenshot'
                                  : undefined
                              }
                              className={`ref-input w-full px-2 py-1 font-mono-tech text-xs ${
                                row.category !== 'salvage' && row.quality < 100
                                  ? '!border-[#C86428] !bg-[#C86428]/15 text-[#FFD8BF]'
                                  : ''
                              }`}
                            />
                          </div>
                          <div className="col-span-3 flex items-center gap-1">
                            <input
                              type="number"
                              min={1}
                              max={99999}
                              value={row.quantity}
                              onChange={(e) =>
                                updateRow(card.id, rowIdx, {
                                  quantity: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              title={
                                row.quantity <= 1
                                  ? 'Placeholder/uncertain OCR yield — double check against screenshot'
                                  : undefined
                              }
                              className={`ref-input w-full px-2 py-1 font-mono-tech text-xs ${
                                row.quantity <= 1 ? '!border-[#C86428] !bg-[#C86428]/15 text-[#FFD8BF]' : ''
                              }`}
                            />
                            <span className="font-mono-tech text-[10px] text-[#8B929E]">
                              {row.unit}
                            </span>
                          </div>
                          <div className="col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => removeRow(card.id, rowIdx)}
                              className="p-1 text-[#6E7685] transition hover:text-[#FF8A80]"
                              title="Remove row"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}

                      <div className="pt-1.5 pb-1">
                        <button
                          type="button"
                          onClick={() => addBlankRow(card.id)}
                          className="font-mono-tech inline-flex items-center gap-1 text-[10px] tracking-wider text-[#9DA938] uppercase hover:text-[#DCE67A]"
                        >
                          <Plus className="h-3 w-3" />
                          <span>Add missing row</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#2B323E] bg-[#17191E] px-4 py-3">
          <span className="font-mono-tech text-[10px] tracking-wider text-[#8B929E] uppercase">
            {selectedCards.length} ORDER(S) · {totalLotsToAdd} LOT(S) READY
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
              disabled={totalLotsToAdd === 0}
              onClick={() => onConfirm(selectedCards, station.trim())}
              className="ref-btn-olive font-mono-tech px-4 py-1.5 text-[10px] tracking-wider uppercase disabled:opacity-45"
            >
              Confirm &amp; Add to Vault
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function FabricatorModalBody({
  craft: initialCraft,
  currentLots,
  matchingOrders,
  currentUsername,
  modelBadge,
  onConfirm,
  onClose,
}: FabricatorIngestModalProps) {
  const [craft, setCraft] = useState<ParsedFabricatorCraft>(initialCraft);
  const [fulfillOrderId, setFulfillOrderId] = useState<string>(matchingOrders[0]?.id ?? '');
  const [markOrderCrafted, setMarkOrderCrafted] = useState<boolean>(matchingOrders.length > 0);
  const [pickupLocation, setPickupLocation] = useState<string>('');
  const [crafterNote, setCrafterNote] = useState<string>('');

  const requirements: CraftRequirementInput[] = useMemo(
    () =>
      craft.slots.map((s) => ({
        slotName: s.slotName,
        material: s.material,
        unit: s.unit,
        amount: s.amount,
        targetQuality: s.avgQuality,
      })),
    [craft.slots],
  );

  const plan = useMemo(
    () => planCraftDeduction(currentLots, requirements, 'exact'),
    [currentLots, requirements],
  );

  const updateSlot = (idx: number, patch: Partial<ParsedFabricatorCraft['slots'][number]>) => {
    setCraft((prev) => ({
      ...prev,
      slots: prev.slots.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }));
  };

  const removeSlot = (idx: number) => {
    setCraft((prev) => ({
      ...prev,
      slots: prev.slots.filter((_, i) => i !== idx),
    }));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden border border-[#525D70] bg-[#14161B] shadow-2xl">
        <div className="ref-strip">
          <div className="flex items-center gap-2">
            <span>// FABRICATION KIOSK · DEDUCT CRAFTED MATERIALS</span>
            {modelBadge && (
              <span className="rounded-[2px] border border-[#525D70] bg-[#14161B] px-1.5 py-px text-[9px] text-[#F2A679]">
                {modelBadge}
              </span>
            )}
          </div>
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
          {/* Crafted Item Header */}
          <div className="grid grid-cols-12 gap-2 border border-[#2B323E] bg-[#17191E] p-3">
            <div className="col-span-9">
              <label className="font-mono-tech mb-1 block text-[9px] tracking-wider text-[#8B929E] uppercase">
                FABRICATED ITEM
              </label>
              <input
                type="text"
                value={craft.itemName}
                onChange={(e) => setCraft((prev) => ({ ...prev, itemName: e.target.value }))}
                className="ref-input w-full px-2.5 py-1.5 font-display text-sm font-semibold tracking-wider text-[#F0F2F5] uppercase"
              />
            </div>
            <div className="col-span-3">
              <label className="font-mono-tech mb-1 block text-[9px] tracking-wider text-[#8B929E] uppercase">
                QTY
              </label>
              <input
                type="number"
                min={1}
                max={999}
                value={craft.quantity}
                onChange={(e) =>
                  setCraft((prev) => ({
                    ...prev,
                    quantity: Math.max(1, Number(e.target.value) || 1),
                  }))
                }
                className="ref-input w-full px-2.5 py-1.5 font-mono-tech text-sm"
              />
            </div>
          </div>

          {/* Parsed Ingredients */}
          <div className="border border-[#2B323E] bg-[#17191E]">
            <div className="ref-strip">
              <span>// MATERIALS CONSUMED ({craft.slots.length} SLOTS)</span>
            </div>
            <div className="divide-y divide-[#232832] px-3 py-1.5">
              {craft.slots.map((slot, idx) => (
                <div key={`${slot.slotName}-${idx}`} className="grid grid-cols-12 items-center gap-2 py-1.5">
                  <div className="col-span-3 font-mono-tech truncate text-[10px] text-[#8B929E] uppercase">
                    {slot.slotName}
                  </div>
                  <div className="col-span-3">
                    <select
                      aria-label="Material"
                      value={slot.material}
                      onChange={(e) => {
                        const entry = getMaterialEntry(e.target.value);
                        updateSlot(idx, {
                          material: entry.name,
                          category: entry.category,
                          unit: entry.unit,
                        });
                      }}
                      className="ref-input w-full px-2 py-1 text-xs"
                    >
                      {MATERIALS_CATALOG.map((m) => (
                        <option key={m.name} value={m.name} className="bg-[#17191E]">
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-2 flex items-center gap-1">
                    <span className="font-mono-tech text-[10px] text-[#8B929E]">Q</span>
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      value={slot.avgQuality}
                      onChange={(e) =>
                        updateSlot(idx, {
                          avgQuality: Math.min(1000, Math.max(0, Number(e.target.value) || 0)),
                        })
                      }
                      className="ref-input w-full px-1.5 py-1 font-mono-tech text-xs"
                    />
                  </div>
                  <div className="col-span-3 flex items-center gap-1">
                    <input
                      type="number"
                      min={1}
                      max={99999}
                      value={slot.amount}
                      onChange={(e) =>
                        updateSlot(idx, { amount: Math.max(1, Number(e.target.value) || 1) })
                      }
                      className="ref-input w-full px-1.5 py-1 font-mono-tech text-xs"
                    />
                    <span className="font-mono-tech text-[10px] text-[#8B929E]">{slot.unit}</span>
                  </div>
                  <div className="col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => removeSlot(idx)}
                      className="p-1 text-[#6E7685] hover:text-[#FF8A80]"
                      title="Remove slot"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Vault Deduction Preview */}
          <div className="border border-[#2B323E] bg-[#17191E] p-3">
            <div className="font-mono-tech mb-2 text-[10px] font-bold tracking-wider text-[#B8C0CC] uppercase">
              // VAULT LOT DEDUCTION PREVIEW
            </div>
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
                No matching lots currently in your vault (craft will still be logged in history).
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

          {/* Matching Production Center Build Queue Order */}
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
                  {matchingOrders.length > 1 ? (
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
                  ) : (
                    <div className="text-xs text-[#E6E8EC]">
                      {matchingOrders[0].status === 'Claimed' &&
                        currentUsername &&
                        matchingOrders[0].assignedCrafter?.toLowerCase() ===
                          currentUsername.toLowerCase() && (
                          <span className="font-mono-tech mr-1.5 rounded-[2px] border border-[#9DA938]/70 bg-[#9DA938]/20 px-1.5 py-0.5 text-[9px] font-bold text-[#DCE67A] uppercase">
                            CLAIMED BY YOU
                          </span>
                        )}
                      <strong>
                        {matchingOrders[0].quantity}× {matchingOrders[0].itemName}
                      </strong>{' '}
                      <span className="text-[#B8C0CC]">
                        · Req: {matchingOrders[0].requesterName} ({matchingOrders[0].status})
                      </span>
                    </div>
                  )}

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
              onClick={() =>
                onConfirm({
                  craft,
                  plan,
                  fulfillOrderId:
                    markOrderCrafted && fulfillOrderId ? fulfillOrderId : undefined,
                  pickupLocation: pickupLocation.trim() || undefined,
                  crafterNote: crafterNote.trim() || undefined,
                })
              }
              className="ref-btn-orange font-mono-tech px-4 py-1.5 text-[10px] tracking-wider uppercase"
            >
              {markOrderCrafted && fulfillOrderId
                ? 'Deduct & Mark Crafted'
                : 'Confirm Deduction'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

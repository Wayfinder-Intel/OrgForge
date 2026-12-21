import { Trash2 } from 'lucide-react';
import type { CargoLocation } from '../data/cargoLocations';
import type { CargoContract, CargoLeg } from '../types/cargo';
import { LocationPicker } from './LocationPicker';

interface ContractStopsViewProps {
  contract: CargoContract;
  onUpdateLeg: (contractId: string, legId: string, patch: Partial<CargoLeg>) => void;
  onUpdateGroupLocation: (
    contractId: string,
    legIds: string[],
    field: 'origin' | 'dest',
    loc: CargoLocation | null,
  ) => void;
  onRemoveLeg: (contractId: string, legId: string) => void;
}

interface LocationGroup {
  key: string;
  locationId: string | null;
  rawLabel: string;
  legs: CargoLeg[];
  totalScu: number;
}

function groupLegsBy(legs: CargoLeg[], field: 'origin' | 'dest'): LocationGroup[] {
  const map = new Map<string, LocationGroup>();
  for (const leg of legs) {
    const locId = field === 'origin' ? leg.originId : leg.destId;
    const raw = field === 'origin' ? leg.originRaw : leg.destRaw;
    const key = locId ? `id:${locId}` : `raw:${raw.toLowerCase() || 'missing'}`;
    let group = map.get(key);
    if (!group) {
      group = { key, locationId: locId, rawLabel: raw, legs: [], totalScu: 0 };
      map.set(key, group);
    }
    group.legs.push(leg);
    group.totalScu = Math.round((group.totalScu + leg.scu) * 1000) / 1000;
  }
  return [...map.values()];
}

export function ContractStopsView({
  contract,
  onUpdateLeg,
  onUpdateGroupLocation,
  onRemoveLeg,
}: ContractStopsViewProps) {
  const pickupGroups = groupLegsBy(contract.legs, 'origin');
  const dropoffGroups = groupLegsBy(contract.legs, 'dest');

  return (
    <div className="space-y-2.5 border-t border-[#1F242E] bg-[#101217] px-3 py-2.5">
      {/* PICKUP GROUPS */}
      <div className="space-y-1.5">
        {pickupGroups.map((grp) => {
          const needsFix = !grp.locationId;
          const legIds = grp.legs.map((l) => l.id);
          return (
            <div
              key={`pick-${grp.key}`}
              className={`border ${
                needsFix
                  ? 'border-[#C86428]/70 bg-[#C86428]/8'
                  : 'border-[#252C38] bg-[#161920]'
              }`}
            >
              {/* Stop Header */}
              <div className="flex items-center gap-2 border-b border-[#212631] px-2.5 py-1.5">
                <span className="shrink-0 border border-[#9DA938]/50 bg-[#9DA938]/15 px-1.5 py-0.5 font-mono-tech text-[9px] font-bold text-[#DCE67A] uppercase">
                  ▲ PICKUP
                </span>
                <div className="min-w-0 flex-1">
                  <LocationPicker
                    valueId={grp.locationId}
                    onChange={(loc) =>
                      onUpdateGroupLocation(contract.id, legIds, 'origin', loc)
                    }
                    placeholder={
                      grp.rawLabel ? `Fix pickup: "${grp.rawLabel}"` : 'Select pickup...'
                    }
                    compact
                    warning={needsFix}
                  />
                </div>
                <span className="shrink-0 font-mono-tech text-[10px] font-semibold text-[#DCE67A]">
                  {grp.totalScu} SCU
                </span>
              </div>

              {/* Items loaded at this pickup */}
              <div className="divide-y divide-[#1D212B] px-2.5 py-1">
                {grp.legs.map((leg) => {
                  const needsScu = leg.scu <= 0;
                  return (
                    <div
                      key={`p-${leg.id}`}
                      className="flex items-center justify-between gap-2 py-1 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="font-mono-tech text-[9px] text-[#9DA938]">▲</span>
                        {leg.flagged && (
                          <span className="border border-[#C86428]/60 bg-[#C86428]/20 px-1 font-mono-tech text-[9px] font-bold text-[#F2A679]">
                            [!]
                          </span>
                        )}
                        <span className="truncate text-[#E6E8EC]">{leg.commodity}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={leg.scu}
                          onChange={(e) =>
                            onUpdateLeg(contract.id, leg.id, {
                              scu: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className={`w-14 border px-1.5 py-0.5 text-right font-mono-tech text-[11px] focus:outline-none ${
                            needsScu
                              ? 'border-[#C86428] bg-[#C86428]/20 text-[#F2A679]'
                              : 'border-[#2B313D] bg-[#121419] text-[#DCE67A]'
                          }`}
                        />
                        <span className="font-mono-tech text-[9px] text-[#8B929E]">SCU</span>
                        <button
                          type="button"
                          onClick={() => onRemoveLeg(contract.id, leg.id)}
                          className="text-[#6B7280] hover:text-[#F2A0A0]"
                          title="Delete item"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* DROP-OFF GROUPS */}
      <div className="space-y-1.5">
        {dropoffGroups.map((grp) => {
          const needsFix = !grp.locationId;
          const legIds = grp.legs.map((l) => l.id);
          return (
            <div
              key={`drop-${grp.key}`}
              className={`border ${
                needsFix
                  ? 'border-[#C86428]/70 bg-[#C86428]/8'
                  : 'border-[#252C38] bg-[#161920]'
              }`}
            >
              {/* Stop Header */}
              <div className="flex items-center gap-2 border-b border-[#212631] px-2.5 py-1.5">
                <span className="shrink-0 border border-[#5B84B1]/50 bg-[#5B84B1]/15 px-1.5 py-0.5 font-mono-tech text-[9px] font-bold text-[#A8CBEF] uppercase">
                  ▼ DROP-OFF
                </span>
                <div className="min-w-0 flex-1">
                  <LocationPicker
                    valueId={grp.locationId}
                    onChange={(loc) =>
                      onUpdateGroupLocation(contract.id, legIds, 'dest', loc)
                    }
                    placeholder={
                      grp.rawLabel ? `Fix drop-off: "${grp.rawLabel}"` : 'Select drop-off...'
                    }
                    compact
                    warning={needsFix}
                  />
                </div>
                <span className="shrink-0 font-mono-tech text-[10px] font-semibold text-[#A8CBEF]">
                  {grp.totalScu} SCU
                </span>
              </div>

              {/* Items unloaded at this drop-off */}
              <div className="divide-y divide-[#1D212B] px-2.5 py-1">
                {grp.legs.map((leg) => (
                  <div
                    key={`d-${leg.id}`}
                    className="flex items-center justify-between gap-2 py-1 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="font-mono-tech text-[9px] text-[#5B84B1]">▼</span>
                      {leg.flagged && (
                        <span className="border border-[#C86428]/60 bg-[#C86428]/20 px-1 font-mono-tech text-[9px] font-bold text-[#F2A679]">
                          [!]
                        </span>
                      )}
                      <span className="truncate text-[#D2DCE8]">{leg.commodity}</span>
                    </div>
                    <span className="font-mono-tech text-[10px] text-[#A8CBEF]">
                      {leg.scu} SCU
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

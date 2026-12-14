import {
  Crosshair,
  HeartPulse,
  Package,
  Radar,
  Warehouse,
  Wrench,
} from 'lucide-react';
import { ALL_TEAM_TYPES, type TeamType } from '../types/planner';

/**
 * Corner / emblem badge for each Squad or Onboard Team type.
 * Clean unified circular cyan holographic badges across all team types.
 */
export function TeamTypeCornerEmblem({
  type = 'Assault',
  size = 'lg',
}: {
  type?: TeamType;
  size?: 'sm' | 'lg';
}) {
  const iconMap: Record<TeamType, typeof Wrench> = {
    Assault: Crosshair,
    Hangar: Warehouse,
    Engineering: Wrench,
    Medical: HeartPulse,
    Recon: Radar,
    Logistics: Package,
  };
  const Icon = iconMap[type];

  const boxClass =
    size === 'lg'
      ? 'h-13 w-13 rounded-full border border-[#38BDF8]/60 bg-[#0D131C]/95 shadow-[0_0_14px_rgba(56,189,248,0.32)]'
      : 'h-8 w-8 rounded-full border border-[#38BDF8]/50 bg-[#0D131C]/95 shadow-[0_0_8px_rgba(56,189,248,0.28)]';
  const iconClass = size === 'lg' ? 'h-6 w-6 text-[#38BDF8]' : 'h-4 w-4 text-[#38BDF8]';

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none flex items-center justify-center ${boxClass}`}
    >
      <Icon className={iconClass} />
    </div>
  );
}

/** Small inline icon for headers & badges */
export function TeamTypeInlineIcon({ type = 'Assault' }: { type?: TeamType }) {
  const iconMap: Record<TeamType, typeof Crosshair> = {
    Assault: Crosshair,
    Hangar: Warehouse,
    Engineering: Wrench,
    Medical: HeartPulse,
    Recon: Radar,
    Logistics: Package,
  };
  const Icon = iconMap[type];
  return <Icon className="h-3 w-3 shrink-0 text-[#38BDF8]" />;
}

/** Clickable word-pill selector for choosing a Team or Squad Type */
export function TeamTypeSelector({
  value,
  onChange,
}: {
  value: TeamType;
  onChange: (next: TeamType) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {ALL_TEAM_TYPES.map((t) => {
        const active = t === value;
        return (
          <button
            key={t}
            type="button"
            onClick={() => onChange(t)}
            className={`font-mono-tech inline-flex items-center gap-1 rounded-[2px] border px-2 py-1 text-[10px] font-semibold uppercase transition ${
              active
                ? 'border-[#38BDF8] bg-[#38BDF8]/20 text-[#E0F2FE]'
                : 'border-[#2C3340] bg-[#131519] text-[#8B929E] hover:border-[#C86428]/60 hover:text-[#E6E8EC]'
            }`}
          >
            <TeamTypeInlineIcon type={t} />
            {t}
          </button>
        );
      })}
    </div>
  );
}

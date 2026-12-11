import { Award, Crown, Hammer, Sparkles, Wrench } from 'lucide-react';
import { getCrafterRank } from '../utils/crafterRanks';

interface CrafterRankBadgeProps {
  score?: number;
  showTitle?: boolean;
}

export function CrafterRankBadge({ score, showTitle = false }: CrafterRankBadgeProps) {
  const rank = getCrafterRank(score);
  if (rank.tier === 0) return null;

  const Icon =
    rank.tier === 5
      ? Sparkles
      : rank.tier === 4
        ? Crown
        : rank.tier === 3
          ? Award
          : rank.tier === 2
            ? Hammer
            : Wrench;

  return (
    <span
      title={`${rank.title} (${rank.score} confirmed 👍)`}
      className={`font-mono-tech inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] tracking-[0.12em] uppercase ${rank.badgeClass}`}
    >
      <Icon className="h-2.5 w-2.5 shrink-0" />
      <span>{showTitle ? `${rank.title} · ${rank.score}` : rank.score}</span>
    </span>
  );
}

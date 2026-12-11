export interface CrafterRankInfo {
  title: string;
  tier: 0 | 1 | 2 | 3 | 4 | 5;
  score: number;
  badgeClass: string;
  shortLabel: string;
}

export function getCrafterRank(score: number | undefined): CrafterRankInfo {
  const s = Math.max(0, Math.floor(score ?? 0));
  if (s >= 25) {
    return {
      title: 'Legendary Industrialist',
      tier: 5,
      score: s,
      badgeClass: 'border-[#EA580C]/70 bg-[#EA580C]/20 text-[#FDBA74]',
      shortLabel: 'Legend',
    };
  }
  if (s >= 12) {
    return {
      title: 'Quartermaster Elite',
      tier: 4,
      score: s,
      badgeClass: 'border-[#EAB308]/60 bg-[#EAB308]/15 text-[#FDE047]',
      shortLabel: 'Elite',
    };
  }
  if (s >= 6) {
    return {
      title: 'Master Forger',
      tier: 3,
      score: s,
      badgeClass: 'border-[#F97316]/50 bg-[#F97316]/15 text-[#FED7AA]',
      shortLabel: 'Master',
    };
  }
  if (s >= 3) {
    return {
      title: 'Journeyman Artisan',
      tier: 2,
      score: s,
      badgeClass: 'border-[#84CC16]/50 bg-[#84CC16]/15 text-[#BEF264]',
      shortLabel: 'Artisan',
    };
  }
  if (s >= 1) {
    return {
      title: 'Apprentice Crafter',
      tier: 1,
      score: s,
      badgeClass: 'border-[#D6BD9E]/35 bg-[#1F1A15] text-[#EFE9DD]',
      shortLabel: 'Crafter',
    };
  }
  return {
    title: 'New Crafter',
    tier: 0,
    score: 0,
    badgeClass: '',
    shortLabel: '',
  };
}

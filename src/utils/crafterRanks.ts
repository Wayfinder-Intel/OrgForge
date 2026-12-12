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
      badgeClass: 'border-[#9DA938] bg-[#9DA938]/25 text-[#E4EE88]',
      shortLabel: 'Legend',
    };
  }
  if (s >= 12) {
    return {
      title: 'Quartermaster Elite',
      tier: 4,
      score: s,
      badgeClass: 'border-[#C86428] bg-[#C86428]/20 text-[#F2A679]',
      shortLabel: 'Elite',
    };
  }
  if (s >= 6) {
    return {
      title: 'Master Forger',
      tier: 3,
      score: s,
      badgeClass: 'border-[#9DA938]/65 bg-[#9DA938]/15 text-[#C9D464]',
      shortLabel: 'Master',
    };
  }
  if (s >= 3) {
    return {
      title: 'Journeyman Artisan',
      tier: 2,
      score: s,
      badgeClass: 'border-[#525D70] bg-[#3B4352]/50 text-[#E6E8EC]',
      shortLabel: 'Artisan',
    };
  }
  if (s >= 1) {
    return {
      title: 'Apprentice Crafter',
      tier: 1,
      score: s,
      badgeClass: 'border-[#525D70]/60 bg-[#242933] text-[#B8C0CC]',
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

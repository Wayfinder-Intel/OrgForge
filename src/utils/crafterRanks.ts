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
      badgeClass: 'border-rose-400/50 bg-rose-500/15 text-rose-200',
      shortLabel: 'Legend',
    };
  }
  if (s >= 12) {
    return {
      title: 'Quartermaster Elite',
      tier: 4,
      score: s,
      badgeClass: 'border-indigo-400/50 bg-indigo-500/15 text-indigo-200',
      shortLabel: 'Elite',
    };
  }
  if (s >= 6) {
    return {
      title: 'Master Forger',
      tier: 3,
      score: s,
      badgeClass: 'border-amber-400/50 bg-amber-500/15 text-amber-200',
      shortLabel: 'Master',
    };
  }
  if (s >= 3) {
    return {
      title: 'Journeyman Artisan',
      tier: 2,
      score: s,
      badgeClass: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200',
      shortLabel: 'Artisan',
    };
  }
  if (s >= 1) {
    return {
      title: 'Apprentice Crafter',
      tier: 1,
      score: s,
      badgeClass: 'border-sky-400/40 bg-sky-500/15 text-sky-200',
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

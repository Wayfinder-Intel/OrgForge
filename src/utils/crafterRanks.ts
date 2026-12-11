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
      badgeClass: 'border-amber-400/60 bg-amber-400/15 text-amber-200',
      shortLabel: 'Legend',
    };
  }
  if (s >= 12) {
    return {
      title: 'Quartermaster Elite',
      tier: 4,
      score: s,
      badgeClass: 'border-sky-400/50 bg-sky-400/15 text-sky-200',
      shortLabel: 'Elite',
    };
  }
  if (s >= 6) {
    return {
      title: 'Master Forger',
      tier: 3,
      score: s,
      badgeClass: 'border-amber-400/40 bg-amber-400/10 text-amber-300',
      shortLabel: 'Master',
    };
  }
  if (s >= 3) {
    return {
      title: 'Journeyman Artisan',
      tier: 2,
      score: s,
      badgeClass: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300',
      shortLabel: 'Artisan',
    };
  }
  if (s >= 1) {
    return {
      title: 'Apprentice Crafter',
      tier: 1,
      score: s,
      badgeClass: 'border-sky-400/35 bg-sky-400/10 text-sky-300',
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

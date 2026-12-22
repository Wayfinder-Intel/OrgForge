import { lookupComponentClass, type ComponentClass } from '../data/componentClasses';

export interface FallbackBlueprintCopy {
  description: string;
  recommendedFor: string[];
}

const CLASS_ABBREV: Record<string, string> = {
  military: 'Mil',
  mil: 'Mil',
  industrial: 'Ind',
  ind: 'Ind',
  stealth: 'Stl',
  stl: 'Stl',
  civilian: 'Civ',
  civ: 'Civ',
  competition: 'Comp',
  comp: 'Comp',
};

const CLASS_FULL: Record<string, ComponentClass> = {
  military: 'Military',
  mil: 'Military',
  industrial: 'Industrial',
  ind: 'Industrial',
  stealth: 'Stealth',
  stl: 'Stealth',
  civilian: 'Civilian',
  civ: 'Civilian',
  competition: 'Competition',
  comp: 'Competition',
};

const GRADE_LETTER_MAP: Record<string, string> = {
  '1': 'A',
  '2': 'B',
  '3': 'C',
  '4': 'D',
  a: 'A',
  b: 'B',
  c: 'C',
  d: 'D',
};

export function formatComponentSpec(
  className: string | undefined,
  size: string | number | undefined,
  grade: string | number | undefined,
): string {
  const cls = className ? CLASS_ABBREV[className.trim().toLowerCase()] : undefined;
  const sizeMatch = String(size ?? '').match(/(\d+)/);
  const sizeNum = sizeMatch ? sizeMatch[1] : undefined;
  const gradeRaw = String(grade ?? '').trim().replace(/^grade\s+/i, '').toLowerCase();
  const gradeLetter = GRADE_LETTER_MAP[gradeRaw];

  if (cls && sizeNum && gradeLetter) {
    return `${cls}/${sizeNum}/${gradeLetter}`;
  }
  if (sizeNum && gradeLetter) {
    return `S${sizeNum}/${gradeLetter}`;
  }
  if (sizeNum) {
    return `S${sizeNum}`;
  }
  return '';
}

/**
 * Formats a blueprint's subtitle cleanly in Star Citizen player notation:
 * - Ship components: "Shield Generator · S2 / A · Military"
 * - Weapons / mining heads: "Laser Cannon · S3" or "Mining Laser · S1"
 * - FPS / Modules (no ship class/grade): "FPS Armor · Medium" or "Mining Module"
 */
export function formatBlueprintMeta(item: {
  name?: string;
  category: string;
  size?: string;
  grade?: string;
}): string {
  const cat = (item.category || '').trim();
  const rawSize = (item.size || '').trim();
  const rawGrade = (item.grade || '').trim();

  // 1. Parse compact notation like "Mil/1/A" or "Military/2/B"
  const compactMatch = rawGrade.match(/^(Mil|Ind|Stl|Civ|Comp|Military|Industrial|Stealth|Civilian|Competition)\/(\d+)\/([A-D])$/i);
  if (compactMatch) {
    const fullCls = CLASS_FULL[compactMatch[1].toLowerCase()] ?? compactMatch[1];
    return `${cat} · S${compactMatch[2]} / ${compactMatch[3].toUpperCase()} · ${fullCls}`;
  }

  // 2. Parse legacy seed format like size="Size 1" + grade="Mil A" or "Stealth A"
  const seedGradeMatch = rawGrade.match(/^(Mil|Ind|Stl|Civ|Comp|Military|Industrial|Stealth|Civilian|Competition)\s+([A-D])$/i);
  const sizeNumMatch = rawSize.match(/(?:^|\b)(?:Size\s*|S0?)(\d+)(?:\b|$)/i);
  if (seedGradeMatch && sizeNumMatch) {
    const fullCls = CLASS_FULL[seedGradeMatch[1].toLowerCase()] ?? seedGradeMatch[1];
    return `${cat} · S${sizeNumMatch[1]} / ${seedGradeMatch[2].toUpperCase()} · ${fullCls}`;
  }

  // 3. Parse "S2/A" or "2 / A" or size="S2" + grade="Grade A" / "A" / "1"
  const gradeSlashMatch = rawGrade.match(/^S?(\d+)\s*\/\s*([A-D])$/i);
  const simpleGradeLetter = rawGrade.match(/^(?:Grade\s+)?([A-D])$/i)?.[1]?.toUpperCase();
  const resolvedClass = lookupComponentClass(item.name);

  if (gradeSlashMatch) {
    const spec = `S${gradeSlashMatch[1]} / ${gradeSlashMatch[2].toUpperCase()}`;
    return [cat, spec, resolvedClass].filter(Boolean).join(' · ');
  }

  if (sizeNumMatch && simpleGradeLetter) {
    const spec = `S${sizeNumMatch[1]} / ${simpleGradeLetter}`;
    return [cat, spec, resolvedClass].filter(Boolean).join(' · ');
  }

  // Filter out placeholder/numeric-only grade noise like "Grade 1", "1", "Standard"
  const isJunkSize = !rawSize || /^standard$/i.test(rawSize) || /^grade\s*\d+$/i.test(rawSize);
  const isJunkGrade =
    !rawGrade ||
    /^standard$/i.test(rawGrade) ||
    /^(?:grade\s*)?\d+$/i.test(rawGrade);

  const cleanSize = isJunkSize
    ? ''
    : /^size\s*(\d+)$/i.test(rawSize)
      ? `S${rawSize.replace(/^size\s*/i, '')}`
      : rawSize;
  const cleanGrade = isJunkGrade ? '' : rawGrade;

  return [cat, cleanSize, cleanGrade, resolvedClass].filter(Boolean).join(' · ');
}

export function getFallbackBlueprintCopy(
  name: string,
  category: string,
  size: string,
  grade: string,
): FallbackBlueprintCopy {
  const n = name.toLowerCase();
  const c = category.toLowerCase();
  const isScCode = /^(Mil|Ind|Stl|Civ|Comp)\/\d+\/[A-D]$/i.test(grade);
  const gradeLabel = isScCode
    ? grade
    : grade && grade !== 'Standard' && !/^(?:grade\s*)?\d+$/i.test(grade)
      ? grade
      : '';
  const sizeLabel =
    !isScCode && size && size !== 'Standard' && !/^grade\s*\d+$/i.test(size) ? size : '';
  const specPrefix = [sizeLabel, gradeLabel].filter(Boolean).join(' ');
  const prefix = specPrefix ? `${specPrefix} ` : '';

  if (c.includes('shield')) {
    if (n.includes('stealth') || n.includes('mirage') || n.includes('umbra') || n.includes('shimmer') || n.includes('veil')) {
      return {
        description: `${prefix}stealth shield generator built for low EM signature and rapid recharge delay.`.trim(),
        recommendedFor: ['Stealth fighters', 'Covert recon', 'Low-signature builds'],
      };
    }
    return {
      description: `${prefix}craftable shield generator balancing defensive pool capacity and regeneration rate.`.trim(),
      recommendedFor: ['Combat refits', 'Escort wings', 'Daily driver upgrades'],
    };
  }

  if (c.includes('quantum')) {
    return {
      description: `${prefix}craftable quantum drive tuning spool speed, travel velocity, and fuel efficiency.`.trim(),
      recommendedFor: ['Cross-system transit', 'Fleet response', 'Daily travel'],
    };
  }

  if (c.includes('power')) {
    return {
      description: `${prefix}craftable power plant supplying steady energy pips for shields, thrusters, and weapons.`.trim(),
      recommendedFor: ['Energy weapon builds', 'Shield-heavy hulls', 'Ship refits'],
    };
  }

  if (c.includes('cooler')) {
    return {
      description: `${prefix}craftable thermal cooler managing sustained weapon and thruster heat output.`.trim(),
      recommendedFor: ['Sustained combat', 'Thermal management', 'Stealth or fleet refits'],
    };
  }

  if (c.includes('radar')) {
    return {
      description: `${prefix}craftable ship radar suite enhancing target detection range and signature scanning.`.trim(),
      recommendedFor: ['Recon & scouting', 'Bounty hunting', 'Mining prospecting'],
    };
  }

  if (c.includes('mining')) {
    return {
      description: `${prefix}craftable mining laser head calibrated for fracturing resistance and charge stability.`.trim(),
      recommendedFor: ['MISC Prospector', 'ARGO MOLE', 'Org mining ops'],
    };
  }

  if (c.includes('gatling')) {
    return {
      description: `${prefix}craftable rotary ballistic gatling delivering sustained shield-piercing hull damage.`.trim(),
      recommendedFor: ['Aggressive dogfighting', 'Sub-capital brawls', 'PvE & PvP combat'],
    };
  }

  if (c.includes('ballistic')) {
    return {
      description: `${prefix}craftable ballistic ship cannon punching heavy kinetic rounds through shields.`.trim(),
      recommendedFor: ['Burst damage builds', 'Anti-medium combat', 'Bounty hunting'],
    };
  }

  if (c.includes('repeater')) {
    return {
      description: `${prefix}craftable ship repeater offering high fire rate and reliable target tracking.`.trim(),
      recommendedFor: ['Light & medium fighters', 'PvP dogfighting', 'Bounty hunting'],
    };
  }

  if (c.includes('cannon') || c.includes('ship weapon')) {
    return {
      description: `${prefix}craftable ship weapon delivering crisp alpha damage for fleet and bounty engagements.`.trim(),
      recommendedFor: ['Heavy fighters', 'Gunships', 'VHRT / ERT bounties'],
    };
  }

  if (c.includes('sidearm') || n.includes('pistol')) {
    return {
      description: `Craftable personal sidearm for backup defense and close-quarters ground encounters.`,
      recommendedFor: ['Pilot backup', 'Bunker clears', 'Boarding ops'],
    };
  }

  if (c.includes('magazine') || n.includes('mag')) {
    return {
      description: `Craftable weapon magazine / battery pack for keeping org ground squads resupplied.`,
      recommendedFor: ['Bunker runs', 'Distribution centers', 'Squad resupply'],
    };
  }

  if (c.includes('backpack')) {
    return {
      description: `Craftable personal backpack expanding carry capacity for loot, ammo, and mining gems.`,
      recommendedFor: ['Loot runs', 'Hand mining', 'Extended ground ops'],
    };
  }

  if (c.includes('armor')) {
    const piece = n.includes('helmet')
      ? 'helmet'
      : n.includes('core') || n.includes('torso')
        ? 'chest armor'
        : n.includes('arms')
          ? 'arm armor'
          : n.includes('legs')
            ? 'leg armor'
            : 'armor piece';
    return {
      description: `Craftable personal ${piece} offering ballistic protection and environmental durability.`,
      recommendedFor: ['Bunker clears', 'Ground ops', 'Boarding teams'],
    };
  }

  if (c.includes('primary weapon') || c.includes('fps')) {
    const role = n.includes('sniper')
      ? 'precision sniper rifle for long-range overwatch'
      : n.includes('lmg')
        ? 'squad LMG for sustained suppression'
        : n.includes('shotgun')
          ? 'close-quarters shotgun for tight corridors'
          : n.includes('smg')
            ? 'compact SMG for fast room clearing'
            : 'personal primary firearm for ground combat';
    return {
      description: `Craftable ${role}.`,
      recommendedFor: ['Bunker defense', 'Distribution centers', 'Org FPS squads'],
    };
  }

  return {
    description: `${prefix}craftable ${category.toLowerCase()} blueprint available for org fabrication.`.trim(),
    recommendedFor: ['Org loadouts', 'Fleet refits'],
  };
}

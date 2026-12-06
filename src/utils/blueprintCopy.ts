export interface FallbackBlueprintCopy {
  description: string;
  recommendedFor: string[];
}

export function getFallbackBlueprintCopy(
  name: string,
  category: string,
  size: string,
  grade: string,
): FallbackBlueprintCopy {
  const n = name.toLowerCase();
  const c = category.toLowerCase();
  const gradeLabel = grade && grade !== 'Standard' ? `Grade ${grade.replace(/^Grade\s+/i, '')}` : '';
  const sizeLabel = size && size !== 'Standard' && !size.startsWith('Grade') ? size : '';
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

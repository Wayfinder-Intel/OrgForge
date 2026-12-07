export interface MineralLocationInfo {
  name: string;
  method: 'Ship Mining' | 'ROC / Hand Mining' | 'Cave / FPS Mining';
  tip: string;
  stanton: string[];
  pyro: string[];
  nyx: string[];
}

const MINERAL_LOCATIONS: Record<string, MineralLocationInfo> = {
  // --- Rare & High-Tier Ores ---
  quantainium: {
    name: 'Quantainium',
    method: 'Ship Mining',
    tip: 'Highly volatile once extracted — keep a clean route to a refinery. Helix / Hofstede + Surge or Sabir helps crack large rocks.',
    stanton: ['Lyria (surface)', 'Aaron Halo (Bands 4–6)', 'Yela Asteroid Belt', 'HUR-L3 / CRU-L1 Lagrange'],
    pyro: ['Pyro I & Pyro IV (surface)', 'Terminus (surface)', 'Adir & Fairo (moons)', 'Pyro Asteroid Clusters'],
    nyx: ['Glaciem Ring (asteroid belt)', 'Delamar (surface & craters)'],
  },
  stileron: {
    name: 'Stileron',
    method: 'Ship Mining',
    tip: 'Rare high-value Pyro/Nyx ore with high resistance — bring a Helix or Impact head with Sabir/Rieger modules.',
    stanton: ['Very rare — occasional spawns in Aaron Halo & Yela Belt'],
    pyro: ['Pyro I (surface)', 'Bloom (surface)', 'Ignis & Vatra (Pyro V moons)', 'Terminus (surface)'],
    nyx: ['Glaciem Ring (outer asteroid clusters)', 'Delamar (deep rock deposits)'],
  },
  riccite: {
    name: 'Riccite',
    method: 'Ship Mining',
    tip: 'High-density rare ore prized for top-tier crafting slots; watch for high instability spikes.',
    stanton: ['Very rare — sporadic deep Aaron Halo bands'],
    pyro: ['Pyro IV (surface)', 'Fairo & Fuego (Pyro V moons)', 'Monox (surface)', 'Pyro Asteroid Belts'],
    nyx: ['Glaciem Ring (dense metallic asteroids)', 'Delamar (highland ridges)'],
  },
  savrilium: {
    name: 'Savrilium',
    method: 'Ship Mining',
    tip: 'Tough, high-resistance crafting ore — MOLE multi-laser or Helix II + Sabir recommended.',
    stanton: ['Not native to Stanton (import from Pyro / Nyx)'],
    pyro: ['Pyro I & Pyro IV (surface)', 'Adir & Vatra (moons)', 'Terminus (surface)'],
    nyx: ['Glaciem Ring (inner & mid belt)', 'Delamar (surface)'],
  },
  lindinium: {
    name: 'Lindinium',
    method: 'Ship Mining',
    tip: 'Valuable specialty ore found mainly in frontier systems; moderate instability.',
    stanton: ['Rare — occasional Lagrange asteroid clusters'],
    pyro: ['Monox (surface)', 'Bloom (surface)', 'Ignis & Fairo (moons)'],
    nyx: ['Glaciem Ring (asteroid clusters)', 'Delamar (surface)'],
  },
  torite: {
    name: 'Torite',
    method: 'Ship Mining',
    tip: 'Mid-high crafting ore — cracks cleanly with Hofstede or Helix heads.',
    stanton: ['Aaron Halo (Bands 3–6)', 'Cellin & Daymar (surface)', 'Yela Belt'],
    pyro: ['Bloom (surface)', 'Terminus (surface)', 'Adir (moon)'],
    nyx: ['Glaciem Ring', 'Delamar (surface)'],
  },
  ouratite: {
    name: 'Ouratite',
    method: 'Ship Mining',
    tip: 'Frontier crafting ore with solid purity in medium-sized rocks.',
    stanton: ['Very rare — deep Lagrange clusters'],
    pyro: ['Pyro I (surface)', 'Fuego & Vatra (moons)', 'Pyro Asteroid Clusters'],
    nyx: ['Glaciem Ring', 'Delamar (surface)'],
  },

  // --- Classic High-Value Ship Ores ---
  taranite: {
    name: 'Taranite',
    method: 'Ship Mining',
    tip: 'High value and stable — great solo Prospector target on moons and in the Aaron Halo.',
    stanton: ['Aaron Halo (Bands 3–7)', 'Lyria & Wala (surface)', 'Cellin & Yela (surface)', 'Yela Belt'],
    pyro: ['Bloom (surface)', 'Monox (surface)', 'Ignis & Adir (moons)'],
    nyx: ['Glaciem Ring', 'Delamar (surface)'],
  },
  bexalite: {
    name: 'Bexalite',
    method: 'Ship Mining',
    tip: 'Common on Crusader and ArcCorp moons; watch for moderate instability on large rocks.',
    stanton: ['Yela, Cellin & Daymar (surface)', 'Lyria & Wala (surface)', 'Aaron Halo'],
    pyro: ['Pyro IV (surface)', 'Vatra & Fairo (moons)', 'Terminus (surface)'],
    nyx: ['Delamar (surface)', 'Glaciem Ring'],
  },
  gold: {
    name: 'Gold',
    method: 'Ship Mining',
    tip: 'Very reliable and easy to crack — abundant on Hurston moons and in the Aaron Halo.',
    stanton: ['Aaron Halo (Bands 2–6)', 'Aberdeen, Arial, Magda & Ita (surface)', 'Yela Belt'],
    pyro: ['Monox (surface)', 'Bloom (surface)', 'Pyro V moons (Ignis, Vatra)'],
    nyx: ['Glaciem Ring', 'Delamar (surface)'],
  },
  agricium: {
    name: 'Agricium',
    method: 'Ship Mining',
    tip: 'Frequent in Stanton asteroid fields and moons; easy crack with any S1/S2 laser.',
    stanton: ['Yela Belt', 'Daymar & Cellin (surface)', 'Aaron Halo', 'CRU-L1 / ARC-L1 Lagrange'],
    pyro: ['Bloom (surface)', 'Adir & Fairo (moons)'],
    nyx: ['Delamar (surface)', 'Glaciem Ring'],
  },
  laranite: {
    name: 'Laranite',
    method: 'Ship Mining',
    tip: 'Classic all-rounder ore found across moons and Lagrange asteroid belts.',
    stanton: ['Arial, Aberdeen & Magda (surface)', 'Wala & Lyria (surface)', 'Aaron Halo'],
    pyro: ['Monox (surface)', 'Terminus (surface)', 'Pyro Asteroid Clusters'],
    nyx: ['Glaciem Ring', 'Delamar (surface)'],
  },

  // --- Mid-Tier & Industrial Ship Ores ---
  beryl: {
    name: 'Beryl',
    method: 'Ship Mining',
    tip: 'Plentiful on Hurston and microTech moons; easy extraction.',
    stanton: ['Ita, Magda & Aberdeen (surface)', 'Clio, Calliope & Euterpe (surface)', 'Aaron Halo'],
    pyro: ['Bloom (surface)', 'Terminus (surface)'],
    nyx: ['Glaciem Ring', 'Delamar (surface)'],
  },
  borase: {
    name: 'Borase',
    method: 'Ship Mining',
    tip: 'Often found alongside Taranite and Gold in asteroid belts.',
    stanton: ['Aaron Halo', 'Yela Belt', 'HUR-L1 / HUR-L2 Lagrange', 'Lyria (surface)'],
    pyro: ['Monox (surface)', 'Ignis & Adir (moons)'],
    nyx: ['Glaciem Ring'],
  },
  hephaestanite: {
    name: 'Hephaestanite',
    method: 'Ship Mining',
    tip: 'Abundant on microTech moons and cold asteroid belts.',
    stanton: ['Clio, Calliope & Euterpe (surface)', 'microTech (surface)', 'MIC-L1 Lagrange'],
    pyro: ['Terminus (surface)', 'Fuego (moon)'],
    nyx: ['Glaciem Ring (icy outer belt)'],
  },
  titanium: {
    name: 'Titanium',
    method: 'Ship Mining',
    tip: 'Common structural ore — easy to find in large quantities on moons and belts.',
    stanton: ['Arial, Aberdeen & Ita (surface)', 'Daymar & Cellin (surface)', 'Aaron Halo'],
    pyro: ['Pyro I & Pyro IV (surface)', 'Monox (surface)', 'Pyro Asteroid Clusters'],
    nyx: ['Delamar (surface)', 'Glaciem Ring'],
  },
  tungsten: {
    name: 'Tungsten',
    method: 'Ship Mining',
    tip: 'Common across rocky moons and asteroid belts; low instability.',
    stanton: ['Cellin, Daymar & Yela (surface)', 'Wala & Lyria (surface)', 'Yela Belt'],
    pyro: ['Monox (surface)', 'Bloom (surface)', 'Adir & Fairo (moons)'],
    nyx: ['Delamar (surface)', 'Glaciem Ring'],
  },
  copper: {
    name: 'Copper',
    method: 'Ship Mining',
    tip: 'Very common base metal across all systems — easy to gather in bulk.',
    stanton: ['Daymar, Cellin & Yela (surface)', 'Hurston moons (surface)', 'Aaron Halo & Lagrange'],
    pyro: ['Monox & Bloom (surface)', 'Pyro V moons', 'Pyro Asteroid Clusters'],
    nyx: ['Delamar (surface)', 'Glaciem Ring'],
  },
  corundum: {
    name: 'Corundum',
    method: 'Ship Mining',
    tip: 'Common industrial ore on moons and Lagrange asteroids.',
    stanton: ['Aberdeen, Arial & Magda (surface)', 'Clio & Calliope (surface)', 'Aaron Halo'],
    pyro: ['Pyro IV & Terminus (surface)', 'Pyro Asteroid Clusters'],
    nyx: ['Delamar (surface)', 'Glaciem Ring'],
  },
  iron: {
    name: 'Iron',
    method: 'Ship Mining',
    tip: 'Abundant everywhere — check any rocky moon or asteroid belt.',
    stanton: ['All Crusader, Hurston, ArcCorp & microTech moons', 'Aaron Halo & Yela Belt'],
    pyro: ['All Pyro planets, moons & asteroid clusters'],
    nyx: ['Delamar (surface)', 'Glaciem Ring'],
  },
  quartz: {
    name: 'Quartz',
    method: 'Ship Mining',
    tip: 'Common mineral in rocky deposits and asteroid fields.',
    stanton: ['Daymar, Yela & Wala (surface)', 'Aaron Halo', 'Lagrange clusters'],
    pyro: ['Bloom & Monox (surface)', 'Pyro Asteroid Clusters'],
    nyx: ['Delamar (surface)', 'Glaciem Ring'],
  },
  tin: {
    name: 'Tin',
    method: 'Ship Mining',
    tip: 'Found in Frontier and Stanton belts; easy crack.',
    stanton: ['Lagrange asteroid clusters (HUR-L1, CRU-L1)', 'Aaron Halo'],
    pyro: ['Monox (surface)', 'Pyro IV (surface)', 'Pyro Asteroid Clusters'],
    nyx: ['Glaciem Ring', 'Delamar (surface)'],
  },
  silicon: {
    name: 'Silicon',
    method: 'Ship Mining',
    tip: 'Common in sandy/rocky moons and belts.',
    stanton: ['Daymar, Aberdeen & Magda (surface)', 'Aaron Halo'],
    pyro: ['Monox & Bloom (surface)', 'Adir (moon)'],
    nyx: ['Delamar (surface)', 'Glaciem Ring'],
  },
  aluminum: {
    name: 'Aluminum',
    method: 'Ship Mining',
    tip: 'Common lightweight structural ore across moons and belts.',
    stanton: ['Yela, Cellin & Wala (surface)', 'Clio & Euterpe (surface)', 'Aaron Halo'],
    pyro: ['Bloom & Terminus (surface)', 'Pyro V moons'],
    nyx: ['Glaciem Ring', 'Delamar (surface)'],
  },
  ice: {
    name: 'Ice',
    method: 'Ship Mining',
    tip: 'Abundant on frozen moons and icy asteroid belts.',
    stanton: ['Yela (surface & belt)', 'microTech, Clio, Calliope & Euterpe (surface)'],
    pyro: ['Terminus (surface)', 'Outer Pyro asteroid clusters'],
    nyx: ['Glaciem Ring (icy clusters)'],
  },

  // --- ROC & Hand-Mineable Gems ---
  hadanite: {
    name: 'Hadanite',
    method: 'ROC / Hand Mining',
    tip: 'Top ROC gem — scan for small surface gem clusters (~0.6–0.9 km ping signature) on hot moons.',
    stanton: ['Aberdeen (surface — best)', 'Arial (surface)', 'Daymar (surface)', 'Sand & rock caves'],
    pyro: ['Monox (surface)', 'Ignis & Adir (moons)', 'Pyro caves'],
    nyx: ['Delamar (surface clusters & caves)'],
  },
  feynmaline: {
    name: 'Feynmaline',
    method: 'ROC / Hand Mining',
    tip: 'High-value ROC/hand gem frequently used in High-Q crafting slots; watch power carefully.',
    stanton: ['Aberdeen & Daymar (surface)', 'Magda & Ita (surface)', 'Stanton caves'],
    pyro: ['Bloom (surface)', 'Ignis & Vatra (moons)', 'Pyro caves'],
    nyx: ['Delamar (surface & cave networks)'],
  },
  aphorite: {
    name: 'Aphorite',
    method: 'ROC / Hand Mining',
    tip: 'Very common ROC gem — easy to spot in surface clusters and caves.',
    stanton: ['Aberdeen, Arial & Daymar (surface)', 'Lyria & Wala (surface)', 'Stanton caves'],
    pyro: ['Monox & Bloom (surface)', 'Pyro V moons'],
    nyx: ['Delamar (surface & caves)'],
  },
  dolivine: {
    name: 'Dolivine',
    method: 'ROC / Hand Mining',
    tip: 'Common ROC/hand gem on temperate and icy moons.',
    stanton: ['Daymar, Cellin & Yela (surface)', 'microTech moons (surface)', 'Stanton caves'],
    pyro: ['Bloom & Terminus (surface)', 'Pyro caves'],
    nyx: ['Delamar (surface & caves)'],
  },
  janalite: {
    name: 'Janalite',
    method: 'Cave / FPS Mining',
    tip: 'Ultra-rare hand-mineable gem found exclusively deep inside planetary sand & rock caves.',
    stanton: ['Daymar, Aberdeen & Hurston caves (rare deep pockets)'],
    pyro: ['Pyro planetary caves (Bloom, Monox — rare)'],
    nyx: ['Delamar deep caves (rare)'],
  },
  beradom: {
    name: 'Beradom',
    method: 'ROC / Hand Mining',
    tip: 'Specialty ROC/hand gem found in frontier planetary deposits and caves.',
    stanton: ['Rare — occasional Stanton cave spawns'],
    pyro: ['Pyro I & Monox (surface)', 'Ignis & Fairo (moons)', 'Pyro caves'],
    nyx: ['Delamar (surface & caves)'],
  },
  glacosite: {
    name: 'Glacosite',
    method: 'ROC / Hand Mining',
    tip: 'Cold-world ROC/hand gem — check frozen moons and ice caves.',
    stanton: ['microTech, Clio, Calliope & Euterpe (surface & caves)', 'Yela (surface)'],
    pyro: ['Terminus (surface & caves)'],
    nyx: ['Delamar (shaded craters & caves)'],
  },
  carinite: {
    name: 'Carinite',
    method: 'ROC / Hand Mining',
    tip: 'High-value frontier gem found on volcanic/hot moons and caves.',
    stanton: ['Aberdeen & Arial (rare surface/cave pockets)'],
    pyro: ['Pyro I & Pyro IV (surface)', 'Adir & Vatra (moons)'],
    nyx: ['Delamar (deep cave deposits)'],
  },
};

export function getMineralLocationInfo(
  materialName: string,
  materialType: 'ore' | 'gem',
): MineralLocationInfo {
  const key = materialName.trim().toLowerCase();
  if (MINERAL_LOCATIONS[key]) {
    return MINERAL_LOCATIONS[key];
  }

  // Fuzzy partial match (e.g., "Raw Stileron" or "Hadanite Gem")
  for (const [k, info] of Object.entries(MINERAL_LOCATIONS)) {
    if (key.includes(k) || k.includes(key)) {
      return info;
    }
  }

  // Helpful fallback for any newly added Star Citizen patch mineral
  if (materialType === 'gem') {
    return {
      name: materialName,
      method: 'ROC / Hand Mining',
      tip: 'Scan planetary surfaces for low-signature gem clusters or explore planetary caves with a Pyro RYT Multi-Tool.',
      stanton: ['Aberdeen, Daymar & Arial (surface)', 'Hurston & microTech caves'],
      pyro: ['Bloom & Monox (surface)', 'Pyro V moons & caves'],
      nyx: ['Delamar (surface & cave networks)'],
    };
  }

  return {
    name: materialName,
    method: 'Ship Mining',
    tip: 'Scan rocky moons and asteroid belts with a Prospector, MOLE, or Golem.',
    stanton: ['Aaron Halo (asteroid belt)', 'Yela Belt', 'Crusader & Hurston moons'],
    pyro: ['Bloom, Monox & Terminus (surface)', 'Pyro Asteroid Clusters'],
    nyx: ['Glaciem Ring (asteroid belt)', 'Delamar (surface)'],
  };
}

import type { CargoContract } from '../types/cargo';
import { matchCargoLocation } from '../utils/locationMatcher';

function makeLeg(
  id: string,
  commodity: string,
  originRaw: string,
  destRaw: string,
  scu: number,
  flagged = false,
) {
  const o = matchCargoLocation(originRaw);
  const d = matchCargoLocation(destRaw);
  return {
    id,
    commodity,
    flagged,
    originId: o?.location.id ?? null,
    originRaw,
    originConfidence: o?.score ?? 0,
    destId: d?.location.id ?? null,
    destRaw,
    destConfidence: d?.score ?? 0,
    scu,
  };
}

/**
 * Sample 4-contract interstellar stack matching real 4.x Pyro <-> Stanton hauling offers.
 */
export function buildSampleContracts(): CargoContract[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'sample-1',
      title: "Rookie | DIRECT Interstellar Bulk Haul | Rat's Nest",
      contractor: 'Red Wind Linehaul',
      rewardAuec: 308250,
      maxContainerScu: 8,
      source: 'sample',
      createdAt: now,
      legs: [
        makeLeg('s1-1', 'Distilled Spirits', "Rat's Nest", 'Teasa Spaceport in Lorville', 32),
        makeLeg('s1-2', 'Diamond', "Rat's Nest", 'Teasa Spaceport in Lorville', 8),
        makeLeg('s1-3', 'Fresh Food', "Rat's Nest", 'Teasa Spaceport in Lorville', 16),
        makeLeg('s1-4', 'Gold', "Rat's Nest", 'Teasa Spaceport in Lorville', 8),
        makeLeg('s1-5', 'Aphorite', "Rat's Nest", 'Teasa Spaceport in Lorville', 2),
      ],
    },
    {
      id: 'sample-2',
      title: 'Ling Family Rookie Haul - Small Scale | Sunset Mesa',
      contractor: 'Ling Family Hauling',
      rewardAuec: 198000,
      maxContainerScu: 2,
      source: 'sample',
      createdAt: now,
      legs: [
        makeLeg('s2-1', 'Sunset Berries', 'Sunset Mesa', 'Rayari McGrath Research Outpost on Clio', 4),
        makeLeg('s2-2', 'Golden Medmon', 'Sunset Mesa', 'Rayari McGrath Research Outpost on Clio', 2),
      ],
    },
    {
      id: 'sample-3',
      title: "Rookie | Interstellar Large Haul | from Jackson's Swap",
      contractor: 'Red Wind Linehaul',
      rewardAuec: 523000,
      maxContainerScu: 16,
      source: 'sample',
      createdAt: now,
      legs: [
        makeLeg(
          's3-1',
          'Revenant Tree Pollen',
          "Jackson's Swap",
          "Shallow Fields Station at Crusader's L4 Lagrange point",
          48,
          true,
        ),
        makeLeg(
          's3-2',
          'Tritium',
          "Jackson's Swap",
          "Shallow Fields Station at Crusader's L4 Lagrange point",
          8,
        ),
        makeLeg(
          's3-3',
          'Revenant Tree Pollen',
          "Jackson's Swap",
          "Beautiful Glen Station at Crusader's L5 Lagrange point",
          48,
          true,
        ),
        makeLeg(
          's3-4',
          'Tritium',
          "Jackson's Swap",
          "Beautiful Glen Station at Crusader's L5 Lagrange point",
          8,
        ),
      ],
    },
    {
      id: 'sample-4',
      title: 'Red Wind Seeking New Haulers',
      contractor: 'Red Wind Linehaul',
      rewardAuec: 301250,
      maxContainerScu: 8,
      source: 'sample',
      createdAt: now,
      legs: [
        makeLeg('s4-1', 'Carbon', 'Checkmate', "Jackson's Swap on Pyro II", 348),
      ],
    },
  ];
}

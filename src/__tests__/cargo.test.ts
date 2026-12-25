import { describe, expect, it } from 'vitest';
import { shouldEscalateCargoToFlash } from '../../netlify/functions/_lib/cargoVisionServer';
import { CARGO_SHIP_CATALOG, lookupCargoSpecForShipName } from '../cargo/data/cargoShips';
import { buildSampleContracts } from '../cargo/data/sampleContracts';
import {
  extractContractMeta,
  mergeIncomingContract,
  normalizeCargoVisionPayload,
  parseObjectivesLines,
} from '../cargo/utils/contractOcr';
import { matchCargoLocation } from '../cargo/utils/locationMatcher';
import { optimizeContractSelection, planCargoRoute } from '../cargo/utils/routePlanner';

describe('Cargo Route Planner MVP', () => {
  it('fuzzy-matches Star Citizen contract location phrasing and OCR typos', () => {
    expect(matchCargoLocation('Teasa Spaceport in Lorville')?.location.name).toBe('Lorville');
    expect(
      matchCargoLocation("Shallow Fields Station at Crusader's L4 Lagrange point")?.location.name,
    ).toBe('CRU-L4 Shallow Fields Station');
    expect(
      matchCargoLocation("Beautiful Glen Station at Crusader's LS Lagrange point")?.location.name,
    ).toBe('CRU-L5 Beautiful Glen Station');
    expect(matchCargoLocation("Jackson's Swap on Pyro II")?.location.name).toBe("Jackson's Swap");
  });

  it('parses wrapped Primary Objectives lines including StarStrings [!] flags', () => {
    const lines = [
      '◇ Deliver [!] Revenant Tree Pollen to Shallow Fields Station',
      "at Crusader's L4 Lagrange point: 0/48 SCU",
      "◇ Collect [!] Revenant Tree Pollen from Jackson's",
      'Swap.',
      '◇ Deliver Tritium to Beautiful Glen Station at Crusader’s L5 Lagrange point: 0/8 SCU',
      "◇ Collect Tritium from Jackson's Swap.",
    ];
    const legs = parseObjectivesLines(lines);
    expect(legs).toHaveLength(2);
    expect(legs[0].commodity).toBe('Revenant Tree Pollen');
    expect(legs[0].flagged).toBe(true);
    expect(legs[0].scu).toBe(48);
    expect(legs[0].originId).toBeTruthy();
    expect(legs[0].destId).toBeTruthy();
    expect(legs[1].commodity).toBe('Tritium');
    expect(legs[1].scu).toBe(8);
  });

  it('parses alternate ICC / Special Delivery phrasing (Deliver 0/1 SCU of X to NB Int. Spaceport)', () => {
    const lines = [
      '◇ Deliver 0/1 SCU of Cryopod to NB Int. Spaceport on',
      'microTech.',
      '◇ Collect Cryopod from Wikelo Emporium Selo Station.',
    ];
    const legs = parseObjectivesLines(lines);
    expect(legs).toHaveLength(1);
    expect(legs[0].commodity).toBe('Cryopod');
    expect(legs[0].scu).toBe(1);
    expect(legs[0].originId).toBeTruthy();
    expect(legs[0].destId).toBeTruthy();
    expect(matchCargoLocation('NB Int. Spaceport on microTech')?.location.name).toBe('New Babbage');
    expect(matchCargoLocation('Wikelo Emporium Selo Station')?.location.name).toBe(
      'Wikelo Emporium Selo Station',
    );
  });

  it('plans an interstellar Pyro <-> Stanton route with jump gate, capacity checks, and reverse load order', () => {
    const contracts = buildSampleContracts();
    const c2 = CARGO_SHIP_CATALOG.find((s) => s.id === 'c2-hercules')!;
    const route = planCargoRoute(contracts, c2);

    expect(route.unresolvedLegs).toHaveLength(0);
    expect(route.totalRewardAuec).toBe(308250 + 198000 + 523000 + 301250);
    expect(route.jumpCount).toBeGreaterThanOrEqual(1);
    expect(route.stops.some((s) => s.isJumpGate)).toBe(true);
    expect(route.overCapacity).toBe(false);
    expect(route.boxTooLarge).toBe(false);

    // After collecting 348 SCU Carbon at Checkmate, drop it off at Jackson's Swap BEFORE Sunset Mesa
    const stopNames = route.stops.filter((s) => !s.isJumpGate).map((s) => s.location.name);
    expect(stopNames.indexOf('Checkmate')).toBe(0);
    expect(stopNames.indexOf("Jackson's Swap")).toBeLessThan(stopNames.indexOf('Sunset Mesa'));

    // Reverse load order: highest dropoff stop index is loaded FIRST (priority 1)
    expect(route.loadOrder.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < route.loadOrder.length; i++) {
      expect(route.loadOrder[i - 1].dropoffStopIndex).toBeGreaterThan(
        route.loadOrder[i].dropoffStopIndex,
      );
    }

    // Small ship triggers overCapacity & boxTooLarge warnings
    const cutlass = CARGO_SHIP_CATALOG.find((s) => s.id === 'cutlass-black')!;
    const smallRoute = planCargoRoute(contracts, cutlass);
    expect(smallRoute.overCapacity).toBe(true);
  });

  it('optimizes contract selection subsets to fit ship capacity and max box limits', () => {
    const contracts = buildSampleContracts();
    const raft = CARGO_SHIP_CATALOG.find((s) => s.id === 'argo-raft')!; // 192 SCU, max 32 box
    // All 4 contracts together exceed 192 SCU (because sample-4 alone is 348 SCU)
    const maxPay = optimizeContractSelection(contracts, raft, 'max-payout');
    expect(maxPay.selectedIds.length).toBeGreaterThanOrEqual(2);
    expect(maxPay.selectedIds).not.toContain('sample-4');

    const chosen = contracts.filter((c) => maxPay.selectedIds.includes(c.id));
    const chosenRoute = planCargoRoute(chosen, raft);
    expect(chosenRoute.overCapacity).toBe(false);
    expect(chosenRoute.boxTooLarge).toBe(false);

    // Cleanest Stack on a C2 stacks multiple contracts (never trivially picks just 1 when 2+ fit!)
    const c2 = CARGO_SHIP_CATALOG.find((s) => s.id === 'c2-hercules')!;
    const cleanest = optimizeContractSelection(contracts, c2, 'shortest');
    expect(cleanest.selectedIds.length).toBeGreaterThanOrEqual(2);
    const cleanestRoute = planCargoRoute(
      contracts.filter((c) => cleanest.selectedIds.includes(c.id)),
      c2,
    );
    expect(cleanestRoute.overCapacity).toBe(false);
  });

  it('auto-merges scrolled screenshots of the same contract without duplicating legs or reward', () => {
    const scan1 = {
      id: 'c1',
      title: 'Rookie | Interstellar Large Haul | from ArcCorp Mining Area 048',
      rewardAuec: 747000,
      maxContainerScu: 16,
      source: 'ocr' as const,
      createdAt: '2026-12-21T00:00:00Z',
      legs: parseObjectivesLines([
        "Deliver 0/32 SCU of Ship Ammunition to Sacren's Plot on Pyro IV.",
        'Collect Ship Ammunition from ArcCorp Mining Area 048.',
        "Deliver 0/32 SCU of Hydrogen to Sacren's Plot on Pyro IV.",
        'Collect Hydrogen from ArcCorp Mining Area 048.',
      ]),
    };
    const scan2 = {
      id: 'c2',
      title: 'Rookie | Interstellar Large Haul | from ArcCorp Mining Area 048',
      rewardAuec: 747000,
      maxContainerScu: 16,
      source: 'ocr' as const,
      createdAt: '2026-12-21T00:00:05Z',
      legs: parseObjectivesLines([
        "Deliver 0/32 SCU of Hydrogen to Sacren's Plot on Pyro IV.",
        'Collect Hydrogen from ArcCorp Mining Area 048.',
        "Deliver 0/20 SCU of Medical Supplies to Jackson's Swap on Pyro II.",
        'Collect Medical Supplies from ArcCorp Mining Area 048.',
      ]),
    };

    const merged = mergeIncomingContract([scan1], scan2);
    expect(merged.merged).toBe(true);
    expect(merged.addedLegs).toBe(1);
    expect(merged.skippedDuplicates).toBe(1);
    expect(merged.contracts).toHaveLength(1);
    expect(merged.contracts[0].legs).toHaveLength(3);
    expect(merged.contracts[0].rewardAuec).toBe(747000);

    // Two distinct contracts with the same generic title & tier reward (49,750) but 0 overlapping legs MUST NOT merge
    const covalexA = {
      id: 'cov-1',
      title: 'Med. Distance Covalex Delivery Stanton',
      rewardAuec: 49750,
      maxContainerScu: 1,
      source: 'ocr' as const,
      createdAt: '2026-12-22T00:00:00Z',
      legs: parseObjectivesLines([
        'Deliver Organics to HDPC-Farnesway.',
        "Collect Organics from Modern Express Station at ArcCorp's L3 Lagrange point.",
      ]),
    };
    const covalexB = {
      id: 'cov-2',
      title: 'Med. Distance Covalex Delivery Stanton',
      rewardAuec: 49750,
      maxContainerScu: 1,
      source: 'ocr' as const,
      createdAt: '2026-12-22T00:00:05Z',
      legs: parseObjectivesLines([
        'Deliver Argon to HDPC-Cassillo.',
        "Collect Argon from Faint Glen Station at ArcCorp's L4 Lagrange point.",
      ]),
    };
    const separate = mergeIncomingContract([covalexA], covalexB);
    expect(separate.merged).toBe(false);
    expect(separate.contracts).toHaveLength(2);
  });

  it('flags surface stops when an orbital-only hull (Hull C) is selected', () => {
    const contracts = buildSampleContracts();
    const hullC = CARGO_SHIP_CATALOG.find((s) => s.id === 'hull-c')!;
    const route = planCargoRoute(contracts, hullC);
    expect(route.surfaceWarningStops.length).toBeGreaterThan(0);
  });

  it('extracts SCU from Details ("can carry 1 SCU cargo containers") for Covalex Delivery contracts', () => {
    const meta = extractContractMeta(
      'Med. Distance Covalex Delivery Stanton\nReward 70,250\nLooking for a contractor with a ship that can carry 1 SCU cargo containers to run a delivery for us across Stanton.',
    );
    expect(meta.rewardAuec).toBe(70250);
    expect(meta.maxContainerScu).toBe(1);

    const legs = parseObjectivesLines([
      '◇ Deliver Molina Mold Sample to Sakura Sun Magnolia Workcenter.',
      "◇ Collect Molina Mold Sample from Modern Express Station at ArcCorp's L3 Lagrange point.",
      '◇ Deliver Medical Supplies to ARC-L2 Lively Pathway Station.',
      "◇ Collect Medical Supplies from Modern Express Station at ArcCorp's L3 Lagrange point.",
    ]);
    expect(legs).toHaveLength(2);
    expect(legs[0].originId).toBeTruthy();
    expect(legs[0].destId).toBeTruthy();
  });

  it('handles fractional .25 SCU courier boxes, hand-carry package/blackbox missions, and wreck sites near planets', () => {
    // Decimal .25 SCU from Details ("ability to lift up to .25 SCU boxes")
    const courierMeta = extractContractMeta(
      'ENTRY LVL. COURIER NEEDED IN STANTON\nReward 37,250\nInterested contractors need the ability to lift up to .25 SCU boxes.',
    );
    expect(courierMeta.maxContainerScu).toBe(0.25);

    // Hand-carry package / blackbox recovery detection (0.125 SCU)
    const pkgMeta = extractContractMeta(
      'Red Wind Package Recovery\nReward 33,750\nPACKAGES TO RECOVER\n1x Corundum',
    );
    expect(pkgMeta.isHandCarryBox).toBe(true);
    expect(pkgMeta.maxContainerScu).toBeNull();

    const bbMeta = extractContractMeta(
      'Blackbox Recovery Request: Probationary\nReward 33,750\nNeed an operative to extract the blackbox from a destroyed ship.',
    );
    expect(bbMeta.isHandCarryBox).toBe(true);

    // Imprecise & wrapper location matching
    expect(matchCargoLocation('wreck site near ArcCorp')?.location.name).toBe('ArcCorp');
    expect(matchCargoLocation('the Terra Mills outpost on Cellin')?.location.name).toBe(
      'Terra Mills HydroFarm',
    );
    expect(matchCargoLocation('a Landing Pad Locker in New Babbage')?.location.name).toBe(
      'New Babbage',
    );
    expect(matchCargoLocation('HDPC-Farnesway')?.location.name).toBe('HDPC-Farnesway');
    expect(matchCargoLocation('Loveridge Mineral Reserve')?.location.name).toBe(
      'Loveridge Mineral Reserve',
    );

    // Nyx courier: Jump Point station alias ("Nyx - Pyro Jump Point" -> Pyro Gateway in Nyx)
    const nyxJp = matchCargoLocation('Nyx - Pyro Jump Point');
    expect(nyxJp?.location.name).toBe('Pyro Gateway');
    expect(nyxJp?.location.system).toBe('nyx');
    expect(matchCargoLocation("People's Service Station Alpha")?.location.system).toBe('nyx');

    // Nyx I surface outposts
    expect(matchCargoLocation('Shubin Center FTK-723')?.location.parentBody).toBe('Nyx I');
    expect(matchCargoLocation('Shubin Complex FOE-759')?.location.parentBody).toBe('Nyx I');
    expect(matchCargoLocation('Rayari Cuadrado Orchard')?.location.parentBody).toBe('Nyx I');
    expect(matchCargoLocation('Covalex Main Site Q3MF14')?.location.parentBody).toBe('Nyx I');
    expect(matchCargoLocation("Drury's Capital")?.location.parentBody).toBe('Nyx I');
  });

  it('detects simultaneous duplicate commodities in hold and supports No Mix optimization', () => {
    const contracts = buildSampleContracts();
    const c2 = CARGO_SHIP_CATALOG.find((s) => s.id === 'c2-hercules')!;
    // sample-3 carries Revenant Tree Pollen & Tritium simultaneously for both CRU-L4 and CRU-L5
    const fullRoute = planCargoRoute(contracts, c2);
    expect(fullRoute.overlappingCommodities).toContain('Revenant Tree Pollen');
    expect(fullRoute.overlapLegIds.length).toBeGreaterThanOrEqual(2);

    // No Mix optimizer strictly excludes any subset with simultaneous hold commodity overlap
    const noMix = optimizeContractSelection(contracts, c2, 'shortest', null, {
      noCargoOverlap: true,
    });
    expect(noMix.selectedIds.length).toBeGreaterThanOrEqual(2);
    expect(noMix.selectedIds).not.toContain('sample-3');
    const noMixRoute = planCargoRoute(
      contracts.filter((c) => noMix.selectedIds.includes(c.id)),
      c2,
    );
    expect(noMixRoute.overlappingCommodities).toHaveLength(0);
  });

  it('matches all cargo-grid ships including small ships (315p, M80, Syulen) and excludes non-cargo variants', () => {
    expect(lookupCargoSpecForShipName('Origin 315p')).toMatchObject({ scu: 12, maxBoxScu: 4 });
    expect(lookupCargoSpecForShipName('M80')).toMatchObject({ scu: 2, maxBoxScu: 1 });
    expect(lookupCargoSpecForShipName('Gatac Syulen')).toMatchObject({ scu: 6, maxBoxScu: 1 });
    expect(lookupCargoSpecForShipName('Crusader Spirit C1')).toMatchObject({ scu: 64, maxBoxScu: 32 });
    expect(lookupCargoSpecForShipName('Drake Ironclad Assault')).toMatchObject({ scu: 1152, maxBoxScu: 32 });
    expect(lookupCargoSpecForShipName('Starlancer TAC')).toMatchObject({ scu: 96, maxBoxScu: 16 });
    expect(lookupCargoSpecForShipName('Esperia Prowler Utility')).toMatchObject({ scu: 32, maxBoxScu: 8 });
    expect(lookupCargoSpecForShipName('Anvil C8X Pisces Expedition')).toMatchObject({ scu: 4, maxBoxScu: 2 });

    // Non-cargo combat / medical variants must not falsely match
    expect(lookupCargoSpecForShipName('Esperia Prowler')).toBeNull();
    expect(lookupCargoSpecForShipName('Aegis Gladius')).toBeNull();
    expect(lookupCargoSpecForShipName('Cyclone TR')).toBeNull();
    expect(lookupCargoSpecForShipName('Drake Cutlass Steel')).toBeNull();
  });

  it('normalizes Gemini Vision cargo payloads and escalates empty/incomplete scans to Flash', () => {
    const cleanPayload = {
      title: 'Med. Distance Covalex Delivery Stanton',
      contractor: 'Covalex Independent Contractors',
      rewardAuec: 70250,
      maxContainerScu: 1,
      isHandCarryBox: false,
      legs: [
        {
          commodity: '[!] Revenant Tree Pollen',
          flagged: true,
          origin: "Jackson's Swap",
          destination: "Shallow Fields Station at Crusader's L4 Lagrange point",
          scu: 48,
          deliveredScu: 0,
        },
        {
          commodity: 'Medical Supplies',
          origin: '',
          destination: 'ARC-L2 Lively Pathway Station',
          scu: 0,
          deliveredScu: 0,
        },
      ],
    };
    expect(shouldEscalateCargoToFlash(cleanPayload)).toBe(false);
    expect(shouldEscalateCargoToFlash({ title: 'Test', legs: [] })).toBe(true);
    expect(
      shouldEscalateCargoToFlash({
        title: '',
        legs: [{ commodity: 'Iron', origin: 'Levski', destination: 'Orison', scu: 12 }],
      }),
    ).toBe(true);

    const contract = normalizeCargoVisionPayload(cleanPayload);
    expect(contract.title).toBe('Med. Distance Covalex Delivery Stanton');
    expect(contract.rewardAuec).toBe(70250);
    expect(contract.legs).toHaveLength(2);
    expect(contract.legs[0]).toMatchObject({
      commodity: 'Revenant Tree Pollen',
      flagged: true,
      scu: 48,
    });
    expect(contract.legs[0].originId).toBeTruthy();
    expect(contract.legs[0].destId).toBeTruthy();
    // Second leg inherits single known origin and maxContainerScu fallback (1 SCU)
    expect(contract.legs[1].originId).toBe(contract.legs[0].originId);
    expect(contract.legs[1].scu).toBe(1);
  });
});

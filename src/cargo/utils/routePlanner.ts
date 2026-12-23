import {
  JUMP_POINTS,
  type CargoLocation,
  type StarSystem,
} from '../data/cargoLocations';
import type {
  CargoContract,
  CargoLeg,
  CargoShipSpec,
  LoadOrderGroup,
  PlannedRoute,
  RouteStop,
  RouteStopAction,
} from '../types/cargo';
import { getLocationById } from './locationMatcher';

/** High-contrast refinery palette for color-coding drop-off stops in the load plan */
export const STOP_COLORS = [
  { name: 'Olive', bg: 'bg-[#9DA938]/18', border: 'border-[#9DA938]/60', text: 'text-[#DCE67A]', dot: 'bg-[#9DA938]' },
  { name: 'Amber', bg: 'bg-[#C86428]/18', border: 'border-[#C86428]/60', text: 'text-[#F2A679]', dot: 'bg-[#C86428]' },
  { name: 'Steel', bg: 'bg-[#5B84B1]/18', border: 'border-[#5B84B1]/60', text: 'text-[#A8CBEF]', dot: 'bg-[#5B84B1]' },
  { name: 'Teal', bg: 'bg-[#2E9E8F]/18', border: 'border-[#2E9E8F]/60', text: 'text-[#7EE6D8]', dot: 'bg-[#2E9E8F]' },
  { name: 'Violet', bg: 'bg-[#8B6CC9]/18', border: 'border-[#8B6CC9]/60', text: 'text-[#CBB5F5]', dot: 'bg-[#8B6CC9]' },
  { name: 'Crimson', bg: 'bg-[#B84A4A]/18', border: 'border-[#B84A4A]/60', text: 'text-[#F2A0A0]', dot: 'bg-[#B84A4A]' },
  { name: 'Gold', bg: 'bg-[#C9A227]/18', border: 'border-[#C9A227]/60', text: 'text-[#F5DC7E]', dot: 'bg-[#C9A227]' },
  { name: 'Slate', bg: 'bg-[#7A869A]/18', border: 'border-[#7A869A]/60', text: 'text-[#D0D7E2]', dot: 'bg-[#7A869A]' },
];

function roundScu(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function dist3d(
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/** Find jump-point bridge between two star systems (direct or via Pyro) */
function findJumpPath(from: StarSystem, to: StarSystem): StarSystem[] {
  if (from === to) return [from];
  // Direct link check
  const hasDirect = JUMP_POINTS.some(
    (j) =>
      (j.fromSystem === from && j.toSystem === to) ||
      (j.fromSystem === to && j.toSystem === from),
  );
  if (hasDirect) return [from, to];
  // Stanton <-> Nyx routes through Pyro
  return [from, 'pyro', to];
}

function getJumpLinkCoords(from: StarSystem, to: StarSystem) {
  for (const j of JUMP_POINTS) {
    if (j.fromSystem === from && j.toSystem === to) {
      return {
        entryName: j.entryName,
        exitName: j.exitName,
        entry: j.entry,
        exit: j.exit,
      };
    }
    if (j.fromSystem === to && j.toSystem === from) {
      return {
        entryName: j.exitName,
        exitName: j.entryName,
        entry: j.exit,
        exit: j.entry,
      };
    }
  }
  return null;
}

/**
 * Estimates travel cost (distance in Mm + weighted transit minutes) between two locations.
 * Accounts for planetary/moon clustering, atmospheric descent/ascent penalties, and Jump Gates.
 */
function estimateLegTransit(
  from: CargoLocation,
  to: CargoLocation,
): { distanceMm: number; estMinutes: number; jumps: number } {
  if (from.id === to.id) return { distanceMm: 0, estMinutes: 0, jumps: 0 };

  // Atmospheric landing / takeoff penalty (cities like Lorville/Orison take longer than orbital stations)
  const atmoPenalty =
    (to.kind === 'city' ? 4.5 : to.surface ? 2.5 : 1.0) +
    (from.kind === 'city' ? 2.5 : from.surface ? 1.2 : 0.4);

  if (from.system === to.system) {
    const distanceMm = dist3d(from, to);
    // Avg freighter QT speed ~180 Mm/s -> ~10,800 Mm/min, plus spool/alignment overhead
    const qtMinutes = distanceMm > 50 ? 0.8 + distanceMm / 9500 : 0.35;
    // Slight bonus for staying on the same planet/moon
    const sameBodyBonus =
      from.parentBody && to.parentBody && from.parentBody === to.parentBody ? -0.6 : 0;
    return {
      distanceMm: Math.round(distanceMm),
      estMinutes: Math.max(1, Number((qtMinutes + atmoPenalty + sameBodyBonus).toFixed(1))),
      jumps: 0,
    };
  }

  // Interstellar transit via Jump Point(s)
  const sysPath = findJumpPath(from.system, to.system);
  let totalDist = 0;
  let curPos = { x: from.x, y: from.y, z: from.z };
  let jumps = 0;

  for (let i = 0; i < sysPath.length - 1; i++) {
    const link = getJumpLinkCoords(sysPath[i], sysPath[i + 1]);
    if (link) {
      totalDist += dist3d(curPos, link.entry);
      curPos = link.exit;
      jumps++;
    }
  }
  totalDist += dist3d(curPos, to);

  const qtMinutes = 1.5 + totalDist / 9500;
  const jumpMinutes = jumps * 4.5; // Jump gate alignment + tunnel transit
  return {
    distanceMm: Math.round(totalDist),
    estMinutes: Number((qtMinutes + jumpMinutes + atmoPenalty).toFixed(1)),
    jumps,
  };
}

interface ResolvedLeg {
  contractId: string;
  contractTitle: string;
  leg: CargoLeg;
  origin: CargoLocation;
  dest: CargoLocation;
}

/**
 * Precedence-constrained multi-drop route planner:
 * - Never delivers a leg before its pickup is collected.
 * - Strongly prefers completing pickups/deliveries in the current star system before jumping.
 * - Prefers nearby stops & same-planet clustering, and respects ship SCU capacity when possible
 *   (dropping off cargo first if another pickup would overflow the hold!).
 */
export function planCargoRoute(
  contracts: CargoContract[],
  ship: CargoShipSpec,
  startLocationId?: string | null,
): PlannedRoute {
  const resolved: ResolvedLeg[] = [];
  const unresolvedLegs: Array<{ contractTitle: string; leg: CargoLeg }> = [];

  let totalRewardAuec = 0;
  let totalCargoScu = 0;
  let maxRequiredBoxScu = 0;

  for (const c of contracts) {
    if (c.rewardAuec) totalRewardAuec += c.rewardAuec;
    if (c.maxContainerScu && c.maxContainerScu > maxRequiredBoxScu) {
      maxRequiredBoxScu = c.maxContainerScu;
    }
    for (const leg of c.legs) {
      const origin = getLocationById(leg.originId);
      const dest = getLocationById(leg.destId);
      if (!origin || !dest || leg.scu <= 0) {
        unresolvedLegs.push({ contractTitle: c.title, leg });
        continue;
      }
      totalCargoScu += leg.scu;
      resolved.push({
        contractId: c.id,
        contractTitle: c.title,
        leg,
        origin,
        dest,
      });
    }
  }

  if (resolved.length === 0) {
    return {
      startLocation: getLocationById(startLocationId),
      stops: [],
      totalDistanceMm: 0,
      totalEstMinutes: 0,
      totalRewardAuec,
      totalCargoScu: 0,
      peakHoldScu: 0,
      maxRequiredBoxScu,
      overCapacity: false,
      boxTooLarge: maxRequiredBoxScu > ship.maxBoxScu,
      surfaceWarningStops: [],
      overlappingCommodities: [],
      overlapLegIds: [],
      jumpCount: 0,
      loadOrder: [],
      unresolvedLegs,
    };
  }

  // Track status of every leg: 'pending' -> 'onboard' -> 'delivered'
  const legState = new Map<string, 'pending' | 'onboard' | 'delivered'>();
  for (const r of resolved) legState.set(r.leg.id, 'pending');

  // Choose initial location: user's chosen start hub, OR the pickup hub with the most outgoing SCU
  const startLoc = getLocationById(startLocationId);
  let currentLoc: CargoLocation | null = startLoc;

  if (!currentLoc) {
    const pickupWeightByLoc = new Map<string, { loc: CargoLocation; scu: number }>();
    for (const r of resolved) {
      const prev = pickupWeightByLoc.get(r.origin.id);
      if (prev) prev.scu += r.leg.scu;
      else pickupWeightByLoc.set(r.origin.id, { loc: r.origin, scu: r.leg.scu });
    }
    // Prefer a system that has pickups (if multiple systems, start in the one with most pickup SCU)
    const bestOrigin = [...pickupWeightByLoc.values()].sort((a, b) => b.scu - a.scu)[0];
    currentLoc = bestOrigin.loc;
  }

  const orderedLocs: Array<{
    loc: CargoLocation;
    pickups: ResolvedLeg[];
    dropoffs: ResolvedLeg[];
  }> = [];

  let currentHoldScu = 0;
  let guard = 0;

  while (guard++ < 200) {
    // Collect all candidate locations that currently have actionable pickups or dropoffs
    const candidates = new Map<
      string,
      { loc: CargoLocation; pickups: ResolvedLeg[]; dropoffs: ResolvedLeg[] }
    >();

    for (const r of resolved) {
      const st = legState.get(r.leg.id);
      if (st === 'pending') {
        const entry = candidates.get(r.origin.id) ?? {
          loc: r.origin,
          pickups: [],
          dropoffs: [],
        };
        entry.pickups.push(r);
        candidates.set(r.origin.id, entry);
      } else if (st === 'onboard') {
        const entry = candidates.get(r.dest.id) ?? {
          loc: r.dest,
          pickups: [],
          dropoffs: [],
        };
        entry.dropoffs.push(r);
        candidates.set(r.dest.id, entry);
      }
    }

    if (candidates.size === 0) break;

    // Score each candidate stop (lower score = visit sooner)
    let chosen: { loc: CargoLocation; pickups: ResolvedLeg[]; dropoffs: ResolvedLeg[] } | null =
      null;
    let bestScore = Infinity;

    for (const cand of candidates.values()) {
      const transit = currentLoc
        ? estimateLegTransit(currentLoc, cand.loc)
        : { distanceMm: 0, estMinutes: 0, jumps: 0 };

      const dropScu = cand.dropoffs.reduce((s, r) => s + r.leg.scu, 0);
      const pickScu = cand.pickups.reduce((s, r) => s + r.leg.scu, 0);
      const projectedHold = currentHoldScu - dropScu + pickScu;

      let score = transit.estMinutes;

      // Strong preference: stay in current star system while work remains here
      if (currentLoc && cand.loc.system !== currentLoc.system) {
        score += 120;
      }

      // If picking up here would overflow the ship, penalize unless it also drops off cargo
      if (projectedHold > ship.scu && dropScu === 0) {
        score += 80;
      }

      // Prioritize freeing hold space: when a nearby stop drops off cargo we're carrying
      // (especially heavy loads or combined drop+pickup hubs like Jackson's Swap), visit it
      // before pure-pickup stops on the same planet/cluster.
      if (dropScu > 0 && currentLoc && cand.loc.system === currentLoc.system) {
        score -= 1.8 + Math.min(3.5, dropScu / 100);
      }

      // Slight preference to clear pickups in the same system before jumping out
      if (cand.pickups.length > 0 && currentLoc && cand.loc.system === currentLoc.system) {
        score -= 1.0;
      }

      // If we are already at this exact location, visit immediately
      if (currentLoc && cand.loc.id === currentLoc.id) {
        score = -1000;
      }

      if (score < bestScore) {
        bestScore = score;
        chosen = cand;
      }
    }

    if (!chosen) break;

    // Execute dropoffs first, then pickups at the chosen stop
    for (const d of chosen.dropoffs) {
      legState.set(d.leg.id, 'delivered');
      currentHoldScu -= d.leg.scu;
    }
    for (const p of chosen.pickups) {
      legState.set(p.leg.id, 'onboard');
      currentHoldScu += p.leg.scu;
    }

    orderedLocs.push(chosen);
    currentLoc = chosen.loc;
  }

  // Assign a stop number (1-based) to each visited stop, inserting Jump Gate waypoint cards when systems change
  const rawStops: RouteStop[] = [];
  const dropoffStopIndexByLeg = new Map<string, number>();
  const pickupStopIndexByLeg = new Map<string, number>();
  const destColorByLocId = new Map<string, number>();
  let nextColorIdx = 0;

  // First pass: build stops + jump gate transitions so we know final stop numbers
  let prevLoc: CargoLocation | null = startLoc ?? null;
  let totalDistanceMm = 0;
  let totalEstMinutes = 0;
  let jumpCount = 0;
  let runningHold = 0;
  let peakHoldScu = 0;

  for (const step of orderedLocs) {
    // Insert interstellar jump gate transition if system changed
    if (prevLoc && prevLoc.system !== step.loc.system) {
      const sysPath = findJumpPath(prevLoc.system, step.loc.system);
      for (let i = 0; i < sysPath.length - 1; i++) {
        const link = getJumpLinkCoords(sysPath[i], sysPath[i + 1]);
        const fromSys = sysPath[i];
        const toSys = sysPath[i + 1];
        const distToGate = link ? Math.round(dist3d(prevLoc, link.entry)) : 0;
        const gateLoc: CargoLocation = {
          id: `jump-${fromSys}-${toSys}-${rawStops.length}`,
          name: link?.entryName ?? `${fromSys.toUpperCase()} → ${toSys.toUpperCase()} Jump Point`,
          system: fromSys,
          kind: 'station',
          surface: false,
          x: link?.entry.x ?? 0,
          y: link?.entry.y ?? 0,
          z: link?.entry.z ?? 0,
        };
        const gateMins = Number((4.5 + distToGate / 9500).toFixed(1));
        totalDistanceMm += distToGate;
        totalEstMinutes += gateMins;
        jumpCount++;

        rawStops.push({
          stopIndex: rawStops.length + 1,
          location: gateLoc,
          isJumpGate: true,
          jumpToSystem: toSys,
          jumpLabel: `${fromSys.toUpperCase()} → ${toSys.toUpperCase()} JUMP GATE`,
          distanceFromPrevMm: distToGate,
          estMinutesFromPrev: gateMins,
          actions: [],
          pickupScu: 0,
          dropoffScu: 0,
          holdAfterScu: runningHold,
          peakHoldScu: runningHold,
          overCapacity: runningHold > ship.scu,
        });

        // Advance prevLoc to the exit gate in the destination system
        prevLoc = {
          ...gateLoc,
          system: toSys,
          x: link?.exit.x ?? 0,
          y: link?.exit.y ?? 0,
          z: link?.exit.z ?? 0,
        };
      }
    }

    const transit = prevLoc
      ? estimateLegTransit(prevLoc, step.loc)
      : { distanceMm: 0, estMinutes: 0, jumps: 0 };

    totalDistanceMm += transit.distanceMm;
    totalEstMinutes += transit.estMinutes;

    const stopIdx = rawStops.length + 1;
    const dropoffScu = roundScu(step.dropoffs.reduce((s, r) => s + r.leg.scu, 0));
    const pickupScu = roundScu(step.pickups.reduce((s, r) => s + r.leg.scu, 0));

    // Assign destination color if this stop has dropoffs
    if (step.dropoffs.length > 0 && !destColorByLocId.has(step.loc.id)) {
      destColorByLocId.set(step.loc.id, nextColorIdx++ % STOP_COLORS.length);
    }

    for (const d of step.dropoffs) dropoffStopIndexByLeg.set(d.leg.id, stopIdx);
    for (const p of step.pickups) pickupStopIndexByLeg.set(p.leg.id, stopIdx);

    const holdAfterDrop = roundScu(runningHold - dropoffScu);
    const holdAfterPick = roundScu(holdAfterDrop + pickupScu);
    const stopPeak = roundScu(Math.max(runningHold, holdAfterPick));
    runningHold = holdAfterPick;
    if (stopPeak > peakHoldScu) peakHoldScu = stopPeak;

    const actions: RouteStopAction[] = [
      ...step.dropoffs.map((d) => ({
        kind: 'dropoff' as const,
        contractId: d.contractId,
        contractTitle: d.contractTitle,
        legId: d.leg.id,
        commodity: d.leg.commodity,
        flagged: d.leg.flagged,
        scu: d.leg.scu,
        destColorIndex: destColorByLocId.get(d.dest.id) ?? 0,
        partnerLocationName: d.origin.name,
      })),
      ...step.pickups.map((p) => ({
        kind: 'pickup' as const,
        contractId: p.contractId,
        contractTitle: p.contractTitle,
        legId: p.leg.id,
        commodity: p.leg.commodity,
        flagged: p.leg.flagged,
        scu: p.leg.scu,
        partnerLocationName: p.dest.name,
      })),
    ];

    rawStops.push({
      stopIndex: stopIdx,
      location: step.loc,
      distanceFromPrevMm: transit.distanceMm,
      estMinutesFromPrev: transit.estMinutes,
      actions,
      pickupScu,
      dropoffScu,
      holdAfterScu: runningHold,
      peakHoldScu: stopPeak,
      overCapacity: stopPeak > ship.scu,
    });

    prevLoc = step.loc;
  }

  // Second pass: backfill dropoffStopIndex & destColorIndex onto pickup actions
  const resolvedByLegId = new Map<string, ResolvedLeg>();
  for (const r of resolved) {
    resolvedByLegId.set(r.leg.id, r);
  }
  for (const stop of rawStops) {
    for (const act of stop.actions) {
      if (act.kind === 'pickup') {
        act.dropoffStopIndex = dropoffStopIndexByLeg.get(act.legId);
        const legObj = resolvedByLegId.get(act.legId);
        if (legObj) {
          act.destColorIndex = destColorByLocId.get(legObj.dest.id) ?? 0;
        }
      }
    }
  }

  // Build Reverse-Order Load Plan ("Last-Out Loaded First")
  // Group all deliveries by their dropoff stop, sorted DESCENDING by dropoffStopIndex
  const loadMap = new Map<number, LoadOrderGroup>();
  for (const r of resolved) {
    const dropIdx = dropoffStopIndexByLeg.get(r.leg.id);
    const pickIdx = pickupStopIndexByLeg.get(r.leg.id) ?? 1;
    if (!dropIdx) continue;
    let group = loadMap.get(dropIdx);
    if (!group) {
      group = {
        loadPriority: 0,
        dropoffStopIndex: dropIdx,
        dropoffLocationName: r.dest.name,
        dropoffSystem: r.dest.system,
        colorIndex: destColorByLocId.get(r.dest.id) ?? 0,
        totalScu: 0,
        items: [],
      };
      loadMap.set(dropIdx, group);
    }
    group.totalScu += r.leg.scu;
    group.items.push({
      legId: r.leg.id,
      contractId: r.contractId,
      commodity: r.leg.commodity,
      scu: r.leg.scu,
      pickupStopIndex: pickIdx,
      pickupLocationName: r.origin.name,
      flagged: r.leg.flagged,
    });
  }

  const loadOrder = [...loadMap.values()]
    .sort((a, b) => b.dropoffStopIndex - a.dropoffStopIndex)
    .map((g, i) => ({ ...g, loadPriority: i + 1 }));

  const surfaceWarningStops: CargoLocation[] = ship.orbitalOnly
    ? rawStops.filter((s) => !s.isJumpGate && s.location.surface).map((s) => s.location)
    : [];

  // Detect commodities carried simultaneously in the hold for 2+ different contracts or drop-off stops
  const onboardByComm = new Map<
    string,
    Array<{ legId: string; ownerKey: string; displayName: string }>
  >();
  const overlapCommSet = new Set<string>();
  const overlapLegIdSet = new Set<string>();

  for (const stop of rawStops) {
    if (stop.isJumpGate) continue;
    // Drop-offs leave the hold first
    for (const act of stop.actions) {
      if (act.kind !== 'dropoff') continue;
      const key = act.commodity.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const list = onboardByComm.get(key);
      if (list) {
        const next = list.filter((item) => item.legId !== act.legId);
        if (next.length === 0) onboardByComm.delete(key);
        else onboardByComm.set(key, next);
      }
    }
    // Pickups enter the hold
    for (const act of stop.actions) {
      if (act.kind !== 'pickup') continue;
      const key = act.commodity.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const ownerKey = `${act.contractId}:${act.dropoffStopIndex ?? 'x'}`;
      const list = onboardByComm.get(key) ?? [];
      list.push({ legId: act.legId, ownerKey, displayName: act.commodity });
      onboardByComm.set(key, list);
    }
    // Check if any commodity currently onboard belongs to 2+ distinct contract/drop-off buckets
    for (const list of onboardByComm.values()) {
      const distinctOwners = new Set(list.map((i) => i.ownerKey));
      if (distinctOwners.size >= 2) {
        overlapCommSet.add(list[0].displayName);
        for (const item of list) overlapLegIdSet.add(item.legId);
      }
    }
  }

  return {
    startLocation: startLoc,
    stops: rawStops,
    totalDistanceMm: Math.round(totalDistanceMm),
    totalEstMinutes: Number(totalEstMinutes.toFixed(1)),
    totalRewardAuec,
    totalCargoScu: roundScu(totalCargoScu),
    peakHoldScu: roundScu(peakHoldScu),
    maxRequiredBoxScu,
    overCapacity: peakHoldScu > ship.scu,
    boxTooLarge: maxRequiredBoxScu > ship.maxBoxScu,
    surfaceWarningStops,
    overlappingCommodities: [...overlapCommSet],
    overlapLegIds: [...overlapLegIdSet],
    jumpCount,
    loadOrder,
    unresolvedLegs,
  };
}

/** Formats a clean Discord-ready text manifest of the planned route & load order */
export function buildDiscordRouteBrief(route: PlannedRoute, ship: CargoShipSpec): string {
  const lines: string[] = [];
  const shipLabel = ship.callsign ? `${ship.name} ("${ship.callsign}")` : ship.name;
  lines.push(`**ORGFORGE // CARGO ROUTE MANIFEST**`);
  lines.push(
    `**Hull:** ${shipLabel} (${ship.scu} SCU · max ${ship.maxBoxScu} SCU box) | **Peak Hold:** ${route.peakHoldScu}/${ship.scu} SCU`,
  );
  lines.push(
    `**Total Payout:** ${route.totalRewardAuec.toLocaleString()} aUEC | **Cargo:** ${route.totalCargoScu} SCU | **Est. Transit:** ~${Math.round(route.totalEstMinutes)} min`,
  );
  lines.push('');
  lines.push('**FLIGHT PLAN:**');
  for (const s of route.stops) {
    if (s.isJumpGate) {
      lines.push(`> **${s.stopIndex}. [JUMP]** ${s.jumpLabel}`);
      continue;
    }
    const sysTag = s.location.system.toUpperCase();
    const parts: string[] = [];
    if (s.dropoffScu > 0) parts.push(`DROP ${s.dropoffScu} SCU`);
    if (s.pickupScu > 0) parts.push(`LOAD ${s.pickupScu} SCU`);
    lines.push(
      `**${s.stopIndex}. ${s.location.name}** (${sysTag}) — ${parts.join(' · ')} [Hold: ${s.holdAfterScu}/${ship.scu} SCU]`,
    );
    for (const a of s.actions) {
      const icon = a.kind === 'pickup' ? (a.scu < 1 ? '▲ COLLECT' : '▲ LOAD') : '▼ DROP';
      const destHint = a.kind === 'pickup' && a.dropoffStopIndex ? ` → Stop #${a.dropoffStopIndex}` : '';
      lines.push(`  • ${icon} ${a.scu} SCU ${a.flagged ? '[!] ' : ''}${a.commodity}${destHint}`);
    }
  }
  return lines.join('\n');
}

/** Tasteful Star Citizen HUD accent colors linking each contract row to its starmap halo arcs */
export const CONTRACT_COLORS = [
  '#B6C744', // Tactical Lime
  '#E58548', // Industrial Amber
  '#5CB8D1', // Orbital Cyan
  '#A688E8', // Quantum Violet
  '#49C6A8', // Refinery Teal
  '#E06B74', // Beacon Coral
] as const;

/** Builds a crisp "Origin → Destination" summary from a contract's resolved legs */
export function summarizeContractRoute(contract: CargoContract): {
  origins: string[];
  dests: string[];
} {
  const originSet = new Set<string>();
  const destSet = new Set<string>();
  for (const leg of contract.legs) {
    const o = getLocationById(leg.originId)?.name ?? leg.originRaw;
    const d = getLocationById(leg.destId)?.name ?? leg.destRaw;
    if (o) originSet.add(o);
    if (d) destSet.add(d);
  }
  return {
    origins: [...originSet],
    dests: [...destSet],
  };
}

export type OptimizeMode = 'shortest' | 'max-payout' | 'best-efficiency';

export interface OptimizationResult {
  selectedIds: string[];
  mode: OptimizeMode;
  summary: string;
}

/**
 * Evaluates subsets of the contract pool against the selected ship's SCU & max-box limits
 * and returns the best subset for the chosen optimization strategy.
 */
export function optimizeContractSelection(
  contracts: CargoContract[],
  ship: CargoShipSpec,
  mode: OptimizeMode,
  startLocationId?: string | null,
  options?: { noCargoOverlap?: boolean },
): OptimizationResult {
  const noCargoOverlap = Boolean(options?.noCargoOverlap);
  // Filter to contracts that have at least one valid leg and don't violate maxBoxScu on their own
  const eligible = contracts.filter((c) => {
    const hasValidLeg = c.legs.some(
      (l) => getLocationById(l.originId) && getLocationById(l.destId) && l.scu > 0,
    );
    if (!hasValidLeg) return false;
    if (c.maxContainerScu && c.maxContainerScu > ship.maxBoxScu) return false;
    return true;
  });

  if (eligible.length === 0) {
    return {
      selectedIds: [],
      mode,
      summary: `No contracts fit ${ship.name} (${ship.scu} SCU, max ${ship.maxBoxScu} SCU box).`,
    };
  }

  // Exact subset search when pool <= 10 (max 1023 subsets), greedy fallback for larger pools
  const candidates: CargoContract[][] = [];
  if (eligible.length <= 10) {
    const totalMasks = 1 << eligible.length;
    for (let mask = 1; mask < totalMasks; mask++) {
      const subset: CargoContract[] = [];
      for (let i = 0; i < eligible.length; i++) {
        if (mask & (1 << i)) subset.push(eligible[i]);
      }
      candidates.push(subset);
    }
  } else {
    // Sort by reward/scu and test prefixes + singletons
    const sorted = [...eligible].sort((a, b) => (b.rewardAuec ?? 0) - (a.rewardAuec ?? 0));
    for (let i = 0; i < sorted.length; i++) {
      candidates.push([sorted[i]]);
      candidates.push(sorted.slice(0, i + 1));
    }
  }

  type ScoredCandidate = {
    subset: CargoContract[];
    route: PlannedRoute;
    score: number;
  };

  let best: ScoredCandidate | null = null;
  let bestMulti: ScoredCandidate | null = null;
  let bestSingle: ScoredCandidate | null = null;

  for (const subset of candidates) {
    // In 'shortest' mode, once a feasible multi-contract (2+) stack is found, skip singletons
    if (mode === 'shortest' && bestMulti !== null && subset.length < 2) {
      continue;
    }

    const r = planCargoRoute(subset, ship, startLocationId);
    if (
      r.overCapacity ||
      r.boxTooLarge ||
      r.surfaceWarningStops.length > 0 ||
      (noCargoOverlap && r.overlappingCommodities.length > 0) ||
      r.stops.length === 0
    ) {
      continue;
    }

    const realStops = r.stops.filter((s) => !s.isJumpGate).length;
    const mins = Math.max(1, r.totalEstMinutes);
    let score = 0;

    if (mode === 'max-payout') {
      // Maximize total payout (fallback to total SCU if rewards aren't filled), tie-break by shorter transit
      const value = r.totalRewardAuec > 0 ? r.totalRewardAuec : r.totalCargoScu * 1000;
      score = value - mins * 10;
    } else if (mode === 'best-efficiency') {
      // Maximize aUEC per minute
      const value = r.totalRewardAuec > 0 ? r.totalRewardAuec : r.totalCargoScu * 1000;
      score = value / mins;
    } else {
      // 'shortest' -> Optimize Route (Corridor Efficiency & Outlier Pruning):
      // Evaluates value-per-minute * hub-sharing density * spatial compactness so contracts that
      // share hubs/corridors score high, while far-flung outlier detours get pruned automatically.
      const effectiveReward = subset.reduce(
        (sum, c) => sum + (c.rewardAuec && c.rewardAuec > 0 ? c.rewardAuec : 28000),
        0,
      );
      const valuePerMin = effectiveReward / mins;
      const contractsPerStop = subset.length / Math.max(1, realStops);
      const avgDistPerContractGm = r.totalDistanceMm / 1000 / Math.max(1, subset.length);
      const compactness = 1 / (1 + avgDistPerContractGm / 35);
      const jumpFactor = 1 / (1 + r.jumpCount * 0.45);
      score = valuePerMin * (0.55 + 0.65 * contractsPerStop) * (0.65 + 0.35 * compactness) * jumpFactor;
    }

    if (mode === 'shortest') {
      if (subset.length >= 2) {
        if (!bestMulti || score > bestMulti.score) {
          bestMulti = { subset, route: r, score };
        }
      } else if (!bestSingle || score > bestSingle.score) {
        bestSingle = { subset, route: r, score };
      }
    } else if (!best || score > best.score) {
      best = { subset, route: r, score };
    }
  }

  const winner = mode === 'shortest' ? (bestMulti ?? bestSingle) : best;
  const bestSubset = winner?.subset ?? [];
  const bestRoute = winner?.route ?? null;

  if (!bestRoute || bestSubset.length === 0) {
    return {
      selectedIds: [],
      mode,
      summary: noCargoOverlap
        ? `No overlap-free contracts fit ${ship.name} (${ship.scu} SCU).`
        : `Every contract exceeds ${ship.name}'s ${ship.scu} SCU hold.`,
    };
  }

  const labelMap: Record<OptimizeMode, string> = {
    shortest: noCargoOverlap ? 'No Mix' : 'Optimized',
    'max-payout': 'Max Payout',
    'best-efficiency': 'Best aUEC / Min',
  };

  const realStopCount = bestRoute.stops.filter((s) => !s.isJumpGate).length;

  return {
    selectedIds: bestSubset.map((c) => c.id),
    mode,
    summary: `${labelMap[mode]}: ${bestSubset.length}/${contracts.length} contracts · ${realStopCount} stops · ${bestRoute.peakHoldScu}/${ship.scu} SCU · ~${Math.round(bestRoute.totalEstMinutes)} min${bestRoute.totalRewardAuec > 0 ? ` · ¤ ${bestRoute.totalRewardAuec.toLocaleString()}` : ''}`,
  };
}


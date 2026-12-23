import { SEED_SHIP_TEMPLATES } from '../../planner/data/seedData';
import type { ShipTemplate } from '../../planner/types/planner';
import type { HangarBootstrapData, HangarShipEntry, PilotHangar } from '../types/hangar';

export const TOUR_SAMPLE_PILOT_NAME = 'Cmdr_Vex';
export const TOUR_SAMPLE_ORG_NAME = 'Wayfinder Vanguard';

const SAMPLE_TIMESTAMP = '2026-12-20T18:00:00.000Z';

const SAMPLE_MY_SHIPS: HangarShipEntry[] = [
  {
    id: 'tour-hng-vex-1',
    shipTemplateId: 'ship-polaris',
    ownership: 'pledge',
    callsign: 'UEES Vanguard',
    notes: 'Full Mil-A shields · 28x S10 torps loaded',
    erkulUrl: 'https://www.erkul.games/',
    addedAt: SAMPLE_TIMESTAMP,
  },
  {
    id: 'tour-hng-vex-2',
    shipTemplateId: 'ship-corsair',
    ownership: 'pledge',
    callsign: 'Dusk Runner',
    notes: '4x S5 Deadbolt · ERT bounty & bunker kit',
    addedAt: SAMPLE_TIMESTAMP,
  },
  {
    id: 'tour-hng-vex-3',
    shipTemplateId: 'ship-mole',
    ownership: 'auec',
    callsign: 'Halo Cracker',
    notes: 'Helix II + Rieger-C3 · Pyro quantanium rig',
    addedAt: SAMPLE_TIMESTAMP,
  },
  {
    id: 'tour-hng-vex-4',
    shipTemplateId: 'ship-hornet',
    ownership: 'pledge',
    callsign: 'Viper-1',
    notes: 'NDB-30 stealth interceptor loadout',
    addedAt: SAMPLE_TIMESTAMP,
  },
  {
    id: 'tour-hng-vex-5',
    shipTemplateId: 'ship-c8r-pisces',
    ownership: 'auec',
    callsign: 'Med-Shuttle',
    notes: 'Fits in Polaris hangar · medbed & rescue gear',
    addedAt: SAMPLE_TIMESTAMP,
  },
];

const SAMPLE_ORG_MATES: PilotHangar[] = [
  {
    discordId: 'tour-pilot-kael',
    username: 'Kael_Iron',
    updatedAt: SAMPLE_TIMESTAMP,
    ships: [
      {
        id: 'tour-hng-kael-1',
        shipTemplateId: 'ship-perseus',
        ownership: 'pledge',
        callsign: 'Aegis Hammer',
        notes: 'Anti-subcapital escort · ballistic S7 turrets',
        addedAt: SAMPLE_TIMESTAMP,
      },
      {
        id: 'tour-hng-kael-2',
        shipTemplateId: 'ship-corsair',
        ownership: 'auec',
        notes: 'Attritions PVE setup · spare tractor beam',
        addedAt: SAMPLE_TIMESTAMP,
      },
      {
        id: 'tour-hng-kael-3',
        shipTemplateId: 'ship-gladius',
        ownership: 'pledge',
        callsign: 'Talon-2',
        notes: 'CF-337 repeaters · dogfight spec',
        addedAt: SAMPLE_TIMESTAMP,
      },
    ],
  },
  {
    discordId: 'tour-pilot-nyra',
    username: 'Nyra_Sol',
    updatedAt: SAMPLE_TIMESTAMP,
    ships: [
      {
        id: 'tour-hng-nyra-1',
        shipTemplateId: 'ship-polaris',
        ownership: 'pledge',
        callsign: 'UEES Solstice',
        notes: 'Org flagship backup · spare C8R embarked',
        addedAt: SAMPLE_TIMESTAMP,
      },
      {
        id: 'tour-hng-nyra-2',
        shipTemplateId: 'ship-cutlass-red',
        ownership: 'pledge',
        callsign: 'Medevac-4',
        notes: 'Dual medbeds · bunker extraction kit',
        addedAt: SAMPLE_TIMESTAMP,
      },
      {
        id: 'tour-hng-nyra-3',
        shipTemplateId: 'ship-hornet',
        ownership: 'auec',
        callsign: 'Viper-2',
        addedAt: SAMPLE_TIMESTAMP,
      },
    ],
  },
  {
    discordId: 'tour-pilot-sora',
    username: 'Sora_Vane',
    updatedAt: SAMPLE_TIMESTAMP,
    ships: [
      {
        id: 'tour-hng-sora-1',
        shipTemplateId: 'ship-ironclad',
        ownership: 'pledge',
        callsign: 'Bulk Runner',
        notes: 'Org logistics hauler · armored cargo bay',
        addedAt: SAMPLE_TIMESTAMP,
      },
      {
        id: 'tour-hng-sora-2',
        shipTemplateId: 'ship-argo-raft',
        ownership: 'auec',
        notes: 'Fast 3x32 SCU planetary shuttle',
        addedAt: SAMPLE_TIMESTAMP,
      },
      {
        id: 'tour-hng-sora-3',
        shipTemplateId: 'ship-vulture',
        ownership: 'auec',
        notes: 'Abrade + Cinch salvage heads',
        addedAt: SAMPLE_TIMESTAMP,
      },
    ],
  },
  {
    discordId: 'tour-pilot-dax',
    username: 'Dax_Outrider',
    updatedAt: SAMPLE_TIMESTAMP,
    ships: [
      {
        id: 'tour-hng-dax-1',
        shipTemplateId: 'ship-reclaimer',
        ownership: 'pledge',
        callsign: 'Scrapyard Queen',
        notes: 'Multi-crew salvage op hull',
        addedAt: SAMPLE_TIMESTAMP,
      },
      {
        id: 'tour-hng-dax-2',
        shipTemplateId: 'ship-gladius',
        ownership: 'auec',
        callsign: 'Talon-3',
        addedAt: SAMPLE_TIMESTAMP,
      },
    ],
  },
];

/**
 * Builds an in-memory sample HangarBootstrapData for the guided tour so signed-out
 * visitors (or pilots with empty hangars/orgs) can explore every spotlight target
 * across both My Hangar and Org Fleet without touching /api/hangar or localStorage.
 */
export function buildHangarTourSampleData(
  existingTemplates?: ShipTemplate[],
): HangarBootstrapData {
  const shipTemplates =
    existingTemplates && existingTemplates.length > 0 ? existingTemplates : SEED_SHIP_TEMPLATES;
  const validIds = new Set(shipTemplates.map((t) => t.id));

  const filterValid = (ships: HangarShipEntry[]): HangarShipEntry[] =>
    ships.filter((s) => validIds.has(s.shipTemplateId));

  const myHangar: PilotHangar = {
    discordId: 'tour-pilot-vex',
    username: TOUR_SAMPLE_PILOT_NAME,
    updatedAt: SAMPLE_TIMESTAMP,
    ships: filterValid(SAMPLE_MY_SHIPS),
  };

  const orgHangars: PilotHangar[] = [
    myHangar,
    ...SAMPLE_ORG_MATES.map((pilot) => ({
      ...pilot,
      ships: filterValid(pilot.ships),
    })),
  ];

  return {
    shipTemplates,
    orgHangars,
    myHangar,
  };
}

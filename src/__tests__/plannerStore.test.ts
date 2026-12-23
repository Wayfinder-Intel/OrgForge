import { beforeEach, describe, expect, it } from 'vitest';
import {
  addShipToEvent,
  addSquadToEvent,
  claimOrLeaveSlot,
  createEvent,
  findPilotedShip,
  getAssignedUserIds,
  joinOrLeaveSquad,
  loadPlannerState,
  removeShipFromEvent,
  setAttendance,
  setShipCarrierAttachment,
  toggleSlotClosed,
} from '../planner/data/plannerStore';
import { SEED_SHIP_TEMPLATES } from '../planner/data/seedData';
import type { PlannerState, PlannerUser, ShipTemplate } from '../planner/types/planner';

const STORAGE_KEY = 'orgforge_planner_sim_v4';

const ALICE: PlannerUser = {
  id: 'u-alice',
  discordId: 'disc-alice',
  username: 'Alice',
  orgName: 'Vanguard',
  isAdmin: true,
};

const BOB: PlannerUser = {
  id: 'u-bob',
  discordId: 'disc-bob',
  username: 'Bob',
  orgName: 'Vanguard',
  isAdmin: false,
};

const CARA: PlannerUser = {
  id: 'u-cara',
  discordId: 'disc-cara',
  username: 'Cara',
  orgName: 'Vanguard',
  isAdmin: false,
};

const POLARIS: ShipTemplate = {
  id: 'tpl-polaris',
  name: 'Polaris',
  manufacturer: 'RSI',
  roleTags: ['Capital', 'Gunship'],
  wireframeUrl: '/wireframes/polaris.png',
  defaultCarrierCapacity: 2,
  verified: true,
  updatedAt: '2026-12-20T00:00:00.000Z',
  pins: [
    { id: 'pin-pilot', label: 'Pilot', x: 50, y: 20, isPilot: true },
    { id: 'pin-gunner', label: 'Top Turret', x: 50, y: 55, isPilot: false },
    { id: 'pin-torp', label: 'Torpedo Officer', x: 50, y: 75, isPilot: false },
  ],
};

const GLADIUS: ShipTemplate = {
  id: 'tpl-gladius',
  name: 'Gladius',
  manufacturer: 'Aegis',
  roleTags: ['Fighter'],
  wireframeUrl: '/wireframes/gladius.png',
  verified: true,
  updatedAt: '2026-12-20T00:00:00.000Z',
  pins: [{ id: 'pin-g-pilot', label: 'Pilot', x: 50, y: 35, isPilot: true }],
};

function makeBaseState(): { state: PlannerState; eventId: string } {
  const empty: PlannerState = {
    shipTemplates: [POLARIS, GLADIUS],
    events: [],
    notifications: [],
    webhookLogs: [],
    architectUserIds: [],
  };
  const { state, created } = createEvent(empty, ALICE, {
    title: 'Pyro Patrol',
    opType: 'PVP',
    location: 'Pyro III',
    description: 'Fleet patrol op',
    startTimeUtc: '2026-12-24T20:00:00.000Z',
    durationMinutes: 120,
    discordNotify: true,
    targets: [],
  });
  return { state, eventId: created.id };
}

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => {
        store.clear();
      },
    },
  });
});

describe('plannerStore — addShipToEvent & removeShipFromEvent', () => {
  it('auto-seats the ship owner in the pilot pin, applies callsign and carrier capacity', () => {
    const { state, eventId } = makeBaseState();
    const next = addShipToEvent(state, eventId, POLARIS, ALICE, '  UEES Dawn  ', false, {
      carrierCapacity: 3,
    });
    const evt = next.events[0];
    expect(evt.ships).toHaveLength(1);
    const ship = evt.ships[0];
    expect(ship.callsign).toBe('UEES Dawn');
    expect(ship.carrierCapacity).toBe(3);

    const pilotSlot = ship.slots.find((s) => s.isPilot);
    expect(pilotSlot?.assignees.map((a) => a.userId)).toEqual([ALICE.id]);
    expect(findPilotedShip(evt, ALICE.id)?.id).toBe(ship.id);
    expect(getAssignedUserIds(evt).has(ALICE.id)).toBe(true);
  });

  it('preserves tentative attendance when a tentative player deploys a ship', () => {
    const { state, eventId } = makeBaseState();
    const s1 = setAttendance(state, eventId, BOB, 'tentative');
    const s2 = addShipToEvent(s1, eventId, GLADIUS, BOB);
    const bobRsvp = s2.events[0].attendees.find((a) => a.userId === BOB.id);
    expect(bobRsvp?.status).toBe('tentative');
  });

  it('removes the old piloted ship and notifies displaced crew when removeOldPilotedShip is true', () => {
    const { state, eventId } = makeBaseState();
    let s = addShipToEvent(state, eventId, POLARIS, ALICE, 'Flagship');
    const polarisId = s.events[0].ships[0].id;
    const gunnerSlotId = s.events[0].ships[0].slots.find((sl) => !sl.isPilot)!.id;
    s = claimOrLeaveSlot(s, eventId, polarisId, gunnerSlotId, BOB);

    // Alice switches to a Gladius and removes her old Polaris
    s = addShipToEvent(s, eventId, GLADIUS, ALICE, 'Viper-1', true);
    const evt = s.events[0];
    expect(evt.ships).toHaveLength(1);
    expect(evt.ships[0].shipTemplateId).toBe(GLADIUS.id);
    expect(findPilotedShip(evt, ALICE.id)?.id).toBe(evt.ships[0].id);

    // Bob was displaced and received a ship_removed notification
    expect(getAssignedUserIds(evt).has(BOB.id)).toBe(false);
    expect(
      s.notifications.some((n) => n.userId === BOB.id && n.kind === 'ship_removed'),
    ).toBe(true);
  });

  it('removeShipFromEvent detaches embarked ships and generates alerts for displaced crew', () => {
    const { state, eventId } = makeBaseState();
    let s = addShipToEvent(state, eventId, POLARIS, ALICE, 'Mother');
    const carrierId = s.events[0].ships[0].id;
    s = addShipToEvent(s, eventId, GLADIUS, BOB, 'Escort', false, {
      attachedToShipId: carrierId,
    });
    const escortId = s.events[0].ships[1].id;

    s = removeShipFromEvent(s, eventId, carrierId, ALICE.username);
    const evt = s.events[0];
    expect(evt.ships).toHaveLength(1);
    expect(evt.ships[0].id).toBe(escortId);
    expect(evt.ships[0].attachedToShipId).toBeUndefined();
    expect(s.notifications.some((n) => n.userId === ALICE.id && n.kind === 'ship_removed')).toBe(
      true,
    );
    expect(s.webhookLogs[0].action).toBe('alert');
  });
});

describe('plannerStore — claimOrLeaveSlot', () => {
  it('claims an open slot, moves a player between slots, and leaves when clicked again', () => {
    const { state, eventId } = makeBaseState();
    let s = addShipToEvent(state, eventId, POLARIS, ALICE);
    const ship = s.events[0].ships[0];
    const gunnerSlot = ship.slots[1];
    const torpSlot = ship.slots[2];

    // Bob claims gunner
    s = claimOrLeaveSlot(s, eventId, ship.id, gunnerSlot.id, BOB);
    expect(s.events[0].ships[0].slots[1].assignees.map((a) => a.userId)).toEqual([BOB.id]);

    // Bob switches to torpedo officer — automatically vacated from gunner
    s = claimOrLeaveSlot(s, eventId, ship.id, torpSlot.id, BOB);
    expect(s.events[0].ships[0].slots[1].assignees).toHaveLength(0);
    expect(s.events[0].ships[0].slots[2].assignees.map((a) => a.userId)).toEqual([BOB.id]);

    // Clicking the same slot leaves it
    s = claimOrLeaveSlot(s, eventId, ship.id, torpSlot.id, BOB);
    expect(s.events[0].ships[0].slots[2].assignees).toHaveLength(0);
  });

  it('ignores claims on closed or full slots', () => {
    const { state, eventId } = makeBaseState();
    let s = addShipToEvent(state, eventId, POLARIS, ALICE);
    const ship = s.events[0].ships[0];
    const pilotSlot = ship.slots[0]; // already full (max 1, Alice)
    const gunnerSlot = ship.slots[1];

    // Full slot rejected
    s = claimOrLeaveSlot(s, eventId, ship.id, pilotSlot.id, BOB);
    expect(s.events[0].ships[0].slots[0].assignees.map((a) => a.userId)).toEqual([ALICE.id]);

    // Closed slot rejected
    s = toggleSlotClosed(s, eventId, ship.id, gunnerSlot.id);
    s = claimOrLeaveSlot(s, eventId, ship.id, gunnerSlot.id, BOB);
    expect(s.events[0].ships[0].slots[1].assignees).toHaveLength(0);
  });

  it('displaces the pilot old ship when claiming a slot on another ship with removeOldPilotedShip', () => {
    const { state, eventId } = makeBaseState();
    let s = addShipToEvent(state, eventId, POLARIS, ALICE);
    const polarisId = s.events[0].ships[0].id;
    const gunnerSlotId = s.events[0].ships[0].slots[1].id;

    s = addShipToEvent(s, eventId, GLADIUS, BOB);
    expect(s.events[0].ships).toHaveLength(2);

    // Bob leaves his Gladius (removing it) to become Polaris gunner
    s = claimOrLeaveSlot(s, eventId, polarisId, gunnerSlotId, BOB, true);
    expect(s.events[0].ships).toHaveLength(1);
    expect(s.events[0].ships[0].id).toBe(polarisId);
    expect(s.events[0].ships[0].slots[1].assignees.map((a) => a.userId)).toEqual([BOB.id]);
  });
});

describe('plannerStore — setShipCarrierAttachment', () => {
  it('attaches to a carrier, detaches with undefined, and blocks self-attachment', () => {
    const { state, eventId } = makeBaseState();
    let s = addShipToEvent(state, eventId, POLARIS, ALICE);
    s = addShipToEvent(s, eventId, GLADIUS, BOB);
    const carrierId = s.events[0].ships[0].id;
    const fighterId = s.events[0].ships[1].id;

    // Attach fighter to carrier
    s = setShipCarrierAttachment(s, eventId, fighterId, carrierId);
    expect(s.events[0].ships[1].attachedToShipId).toBe(carrierId);

    // Detach fighter
    s = setShipCarrierAttachment(s, eventId, fighterId, undefined);
    expect(s.events[0].ships[1].attachedToShipId).toBeUndefined();

    // Prevent self-attachment
    s = setShipCarrierAttachment(s, eventId, carrierId, carrierId);
    expect(s.events[0].ships[0].attachedToShipId).toBeUndefined();
  });
});

describe('plannerStore — joinOrLeaveSquad', () => {
  it('joins and leaves a squad, enforces max capacity, and clears prior ship slot assignments', () => {
    const { state, eventId } = makeBaseState();
    let s = addShipToEvent(state, eventId, POLARIS, ALICE);
    const polarisId = s.events[0].ships[0].id;
    const gunnerSlotId = s.events[0].ships[0].slots[1].id;
    s = claimOrLeaveSlot(s, eventId, polarisId, gunnerSlotId, BOB);

    s = addSquadToEvent(s, eventId, ALICE, 'Boarding Team', 1, 1, 'CQB unit', 'Assault');
    const squadId = s.events[0].squads[0].id;

    // Bob joins squad -> vacated from Polaris gunner slot
    s = joinOrLeaveSquad(s, eventId, squadId, BOB);
    expect(s.events[0].squads[0].assignees.map((a) => a.userId)).toEqual([BOB.id]);
    expect(s.events[0].ships[0].slots[1].assignees).toHaveLength(0);

    // Cara cannot join because max === 1
    s = joinOrLeaveSquad(s, eventId, squadId, CARA);
    expect(s.events[0].squads[0].assignees.map((a) => a.userId)).toEqual([BOB.id]);

    // Bob leaves squad -> Cara can now join
    s = joinOrLeaveSquad(s, eventId, squadId, BOB);
    expect(s.events[0].squads[0].assignees).toHaveLength(0);

    s = joinOrLeaveSquad(s, eventId, squadId, CARA);
    expect(s.events[0].squads[0].assignees.map((a) => a.userId)).toEqual([CARA.id]);
  });

  it('removes the old piloted ship when joining a squad with removeOldPilotedShip', () => {
    const { state, eventId } = makeBaseState();
    let s = addShipToEvent(state, eventId, GLADIUS, BOB);
    s = addSquadToEvent(s, eventId, ALICE, 'Ground Recon', 1, null, undefined, 'Recon');
    const squadId = s.events[0].squads[0].id;

    s = joinOrLeaveSquad(s, eventId, squadId, BOB, true);
    expect(s.events[0].ships).toHaveLength(0);
    expect(s.events[0].squads[0].assignees.map((a) => a.userId)).toEqual([BOB.id]);
  });
});

describe('plannerStore — loadPlannerState migrations & fallbacks', () => {
  it('falls back to seed state on corrupted JSON or non-array fields', () => {
    localStorage.setItem(STORAGE_KEY, '{not-valid-json');
    const fromCorrupt = loadPlannerState();
    expect(fromCorrupt.shipTemplates.length).toBeGreaterThan(0);
    expect(Array.isArray(fromCorrupt.events)).toBe(true);

    localStorage.setItem(STORAGE_KEY, JSON.stringify({ shipTemplates: 'bad', events: null }));
    const fromBadShape = loadPlannerState();
    expect(fromBadShape.shipTemplates.length).toBe(SEED_SHIP_TEMPLATES.length);
  });

  it('migrates Cutlass Black wireframe, backfills missing fields, and ingests new seed ships', () => {
    const legacyPayload = {
      shipTemplates: [
        {
          id: 'ship-cutlass-black',
          name: 'Drake Cutlass Black / Red',
          manufacturer: 'Drake',
          roleTags: ['Fighter'],
          wireframeUrl: '/wireframes/cutlass-black-and-red.png',
          pins: [{ id: 'p1', label: 'Pilot', x: 50, y: 30, isPilot: true }],
          updatedAt: '2026-01-01T00:00:00.000Z',
          // intentionally omit verified
        },
      ],
      events: [
        {
          id: 'evt-legacy',
          slug: 'legacy-op',
          title: 'Legacy Op',
          opType: 'PVP',
          location: 'Stanton',
          description: '',
          startTimeUtc: '2026-12-25T18:00:00.000Z',
          durationMinutes: 60,
          hostUserId: 'u-alice',
          hostUsername: 'Alice',
          targets: [],
          attendees: [],
          ships: [],
          squads: [
            {
              id: 'sq-1',
              name: 'Alpha',
              min: 1,
              max: 4,
              assignees: [],
              createdByUserId: 'u-alice',
              // intentionally omit teamType
            },
          ],
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          // intentionally omit discordNotify
        },
      ],
      // intentionally omit architectUserIds, notifications, webhookLogs
    };

    localStorage.setItem(STORAGE_KEY, JSON.stringify(legacyPayload));
    const loaded = loadPlannerState();

    const cutlass = loaded.shipTemplates.find((t) => t.id === 'ship-cutlass-black');
    expect(cutlass?.name).toBe('Cutlass Black');
    expect(cutlass?.wireframeUrl).toBe('/wireframes/cutlass-black.png');
    expect(cutlass?.sourceFile).toBe('Cutlass Black.png');
    expect(cutlass?.verified).toBe(true);

    // Newly added seed templates were auto-ingested alongside the migrated template
    expect(loaded.shipTemplates.length).toBeGreaterThan(1);

    const legacyEvt = loaded.events.find((e) => e.id === 'evt-legacy');
    expect(legacyEvt?.discordNotify).toBe(true);
    expect(legacyEvt?.squads[0].teamType).toBe('Assault');

    expect(loaded.architectUserIds).toEqual([]);
    expect(loaded.notifications).toEqual([]);
    expect(loaded.webhookLogs).toEqual([]);
  });
});

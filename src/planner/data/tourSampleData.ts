import { SEED_SHIP_TEMPLATES } from './seedData';
import type { PlannerEvent, PlannerUser, ShipTemplate } from '../types/planner';

export const TOUR_SAMPLE_EVENT_ID = 'tour-sample-op-stanton-pyro';

export const TOUR_SAMPLE_USER: PlannerUser = {
  id: 'tour-sample-guest',
  discordId: '000000000000000000',
  username: 'Guest_Pilot',
  orgName: 'Preview',
  isAdmin: false,
};

/**
 * Guaranteed templates for the in-memory tour preview (all sample hulls marked verified
 * so the Fleet Field and Add Ship picker work smoothly even when signed out).
 */
export const TOUR_SAMPLE_SHIP_TEMPLATES: ShipTemplate[] = SEED_SHIP_TEMPLATES.map((tpl) =>
  ['ship-polaris', 'ship-hornet', 'ship-corsair', 'ship-cutlass-red'].includes(tpl.id)
    ? { ...tpl, verified: true }
    : tpl,
);

/**
 * Builds a realistic, purely in-memory sample PlannerEvent for the Guided Tour.
 * Never persisted to `/api/planner` or `localStorage`.
 */
export function createTourSampleEvent(): PlannerEvent {
  const nowIso = new Date().toISOString();
  const startIso = new Date(Date.now() + 26 * 60 * 60 * 1000).toISOString();

  return {
    id: TOUR_SAMPLE_EVENT_ID,
    slug: 'pyro-jump-escort-preview',
    title: 'Pyro Jump Point Escort & Strike',
    opType: 'Mixed Ops',
    location: 'Stanton → Pyro Jump Gate (Orbit)',
    description:
      'Joint carrier strike and escort sweep through the Stanton–Pyro jump corridor. Polaris anchors fleet medbay & CAP hangar; ground team preps station breach.',
    startTimeUtc: startIso,
    durationMinutes: 150,
    hostUserId: 'tour-user-vex',
    hostUsername: 'Cmdr_Vex',
    discordNotify: true,
    targets: [
      { id: 'tour-tgt-1', label: 'Capital Ships', roleTag: 'Capital', slotMatch: 'ship_role', min: 1, max: 1 },
      { id: 'tour-tgt-2', label: 'Escort Fighters', roleTag: 'Fighter', slotMatch: 'ship_role', min: 1, max: 3 },
      { id: 'tour-tgt-3', label: 'Gunships / Support', roleTag: 'Gunship', slotMatch: 'ship_role', min: 1, max: 2 },
      { id: 'tour-tgt-4', label: 'Assault / Boarding Team', slotMatch: 'custom_team', min: 2, max: 6 },
    ],
    attendees: [
      {
        userId: 'tour-user-vex',
        discordId: '900000000000000001',
        username: 'Cmdr_Vex',
        orgName: 'Wayfinder Intel',
        status: 'attending',
        joinedAt: nowIso,
      },
      {
        userId: 'tour-user-kael',
        discordId: '900000000000000002',
        username: 'Kael_Iron',
        orgName: 'Wayfinder Intel',
        status: 'attending',
        joinedAt: nowIso,
      },
      {
        userId: 'tour-user-nyra',
        discordId: '900000000000000003',
        username: 'Nyra_Sol',
        orgName: 'Wayfinder Intel',
        status: 'attending',
        joinedAt: nowIso,
      },
      {
        userId: 'tour-user-dax',
        discordId: '900000000000000004',
        username: 'Dax_Outrider',
        orgName: 'Allied Guest',
        status: 'tentative',
        joinedAt: nowIso,
      },
      {
        userId: 'tour-user-mira',
        discordId: '900000000000000005',
        username: 'Mira_Voss',
        orgName: 'Wayfinder Intel',
        status: 'attending',
        joinedAt: nowIso,
      },
      {
        userId: 'tour-user-renn',
        discordId: '900000000000000006',
        username: 'Renn_Kestrel',
        orgName: 'Allied Guest',
        status: 'tentative',
        joinedAt: nowIso,
      },
    ],
    ships: [
      {
        id: 'tour-ship-polaris',
        shipTemplateId: 'ship-polaris',
        ownerUserId: 'tour-user-vex',
        ownerUsername: 'Cmdr_Vex',
        callsign: 'UEES Wayfinder',
        carrierCapacity: 1,
        addedAt: nowIso,
        slots: [
          {
            id: 'tour-slot-pol-pilot',
            kind: 'pin',
            pinId: 'pol-pilot',
            label: 'Pilot',
            isPilot: true,
            isClosed: false,
            min: 1,
            max: 1,
            assignees: [
              { userId: 'tour-user-vex', discordId: '900000000000000001', username: 'Cmdr_Vex' },
            ],
          },
          {
            id: 'tour-slot-pol-torp',
            kind: 'pin',
            pinId: 'pol-torp',
            label: 'Torpedo Officer',
            isClosed: false,
            min: 1,
            max: 1,
            assignees: [
              { userId: 'tour-user-kael', discordId: '900000000000000002', username: 'Kael_Iron' },
            ],
          },
          {
            id: 'tour-slot-pol-chin',
            kind: 'pin',
            pinId: 'pol-chin',
            label: 'Chin Bespoke Turret',
            isClosed: false,
            min: 1,
            max: 1,
            assignees: [],
          },
          {
            id: 'tour-slot-pol-port',
            kind: 'pin',
            pinId: 'pol-port',
            label: 'Port Dorsal Turret',
            isClosed: false,
            min: 1,
            max: 1,
            assignees: [],
          },
          {
            id: 'tour-slot-pol-stbd',
            kind: 'pin',
            pinId: 'pol-stbd',
            label: 'Starboard Dorsal Turret',
            isClosed: false,
            min: 1,
            max: 1,
            assignees: [],
          },
          {
            id: 'tour-slot-pol-aft',
            kind: 'pin',
            pinId: 'pol-aft',
            label: 'Aft Ventral Turret',
            isClosed: true,
            min: 1,
            max: 1,
            assignees: [],
          },
          {
            id: 'tour-slot-pol-eng',
            kind: 'pin',
            pinId: 'pol-eng',
            label: 'Engineering',
            isClosed: false,
            min: 1,
            max: 1,
            assignees: [],
          },
        ],
      },
      {
        id: 'tour-ship-hornet',
        shipTemplateId: 'ship-hornet',
        ownerUserId: 'tour-user-nyra',
        ownerUsername: 'Nyra_Sol',
        callsign: 'Viper-1',
        attachedToShipId: 'tour-ship-polaris',
        addedAt: nowIso,
        slots: [
          {
            id: 'tour-slot-f7-pilot',
            kind: 'pin',
            pinId: 'f7-pilot',
            label: 'Pilot',
            isPilot: true,
            isClosed: false,
            min: 1,
            max: 1,
            assignees: [
              { userId: 'tour-user-nyra', discordId: '900000000000000003', username: 'Nyra_Sol' },
            ],
          },
        ],
      },
      {
        id: 'tour-ship-corsair',
        shipTemplateId: 'ship-corsair',
        ownerUserId: 'tour-user-mira',
        ownerUsername: 'Mira_Voss',
        callsign: 'Blackfin',
        addedAt: nowIso,
        slots: [
          {
            id: 'tour-slot-cor-pilot',
            kind: 'pin',
            pinId: 'cor-pilot',
            label: 'Pilot',
            isPilot: true,
            isClosed: false,
            min: 1,
            max: 1,
            assignees: [
              { userId: 'tour-user-mira', discordId: '900000000000000005', username: 'Mira_Voss' },
            ],
          },
          {
            id: 'tour-slot-cor-copilot',
            kind: 'pin',
            pinId: 'cor-copilot',
            label: 'Co-Pilot / Remote Turret',
            isClosed: false,
            min: 1,
            max: 1,
            assignees: [],
          },
          {
            id: 'tour-slot-cor-port',
            kind: 'pin',
            pinId: 'cor-port',
            label: 'Port Manned Turret',
            isClosed: false,
            min: 1,
            max: 1,
            assignees: [],
          },
          {
            id: 'tour-slot-cor-stbd',
            kind: 'pin',
            pinId: 'cor-stbd',
            label: 'Starboard Manned Turret',
            isClosed: false,
            min: 1,
            max: 1,
            assignees: [],
          },
        ],
      },
    ],
    squads: [
      {
        id: 'tour-squad-assault',
        name: 'Assault & Boarding Squad',
        teamType: 'Assault',
        description: 'Station breach & counter-boarding team. Rides assigned at rally.',
        min: 2,
        max: 6,
        assignees: [
          { userId: 'tour-user-dax', discordId: '900000000000000004', username: 'Dax_Outrider' },
        ],
        createdByUserId: 'tour-user-vex',
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

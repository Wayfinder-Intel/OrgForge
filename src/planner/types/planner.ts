export type PlannerTab = 'events' | 'ship-editor';

export type OpType =
  | 'Mining'
  | 'Hauling'
  | 'PVP'
  | 'Mission'
  | 'Contracts'
  | 'Salvage'
  | 'Exploration'
  | 'Assault / Ground'
  | 'Mixed Ops';

export type ShipRoleTag =
  | 'Capital'
  | 'Gunship'
  | 'Miner'
  | 'Freighter'
  | 'Dropship'
  | 'Salvager'
  | 'Medical'
  | 'Support'
  | 'Fighter'
  | 'Snub'
  | 'Vehicle'
  | 'Hoverbike';

export const ALL_OP_TYPES: OpType[] = [
  'Mining',
  'Hauling',
  'PVP',
  'Mission',
  'Contracts',
  'Salvage',
  'Exploration',
  'Assault / Ground',
  'Mixed Ops',
];

export const ALL_SHIP_ROLE_TAGS: ShipRoleTag[] = [
  'Capital',
  'Gunship',
  'Miner',
  'Freighter',
  'Dropship',
  'Salvager',
  'Medical',
  'Support',
  'Fighter',
  'Snub',
  'Vehicle',
  'Hoverbike',
];

export type TeamType =
  | 'Assault'
  | 'Hangar'
  | 'Engineering'
  | 'Medical'
  | 'Recon'
  | 'Logistics';

export const ALL_TEAM_TYPES: TeamType[] = [
  'Assault',
  'Hangar',
  'Engineering',
  'Medical',
  'Recon',
  'Logistics',
];

export interface PlannerUser {
  id: string;
  discordId: string;
  username: string;
  orgName?: string;
  isAdmin: boolean;
}

export interface ShipPin {
  id: string;
  /** Free-text station label editable by admins (e.g. "Pilot", "Port S4 Turret", "Mining Laser 1") */
  label: string;
  /** Normalized 0..100 horizontal position on wireframe image */
  x: number;
  /** Normalized 0..100 vertical position on wireframe image */
  y: number;
  /** Marks the primary pilot seat (auto-filled when a player adds this ship) */
  isPilot?: boolean;
}

export interface ShipTemplate {
  id: string;
  name: string;
  manufacturer: string;
  roleTags: ShipRoleTag[];
  /** Data URL (from uploaded Nano Banana wireframe) or static/remote URL */
  wireframeUrl: string;
  /** At least 1 pin (every ship has at least a Pilot pin) */
  pins: ShipPin[];
  /** Only verified ships appear in the public Deploy Ship picker for players */
  verified: boolean;
  /** Optional realistic default ship carrying capacity (e.g. Polaris: 1, Idris: 3, Liberator: 3) */
  defaultCarrierCapacity?: number;
  /** Optional source filename from the wireframe intake folder */
  sourceFile?: string;
  updatedAt: string;
}

export interface TargetRequirement {
  id: string;
  /** Display label, e.g. "Fighters", "Capital Ships", "Miners", "FPS Players" */
  label: string;
  /** Optional ship role tag that auto-counts added ships toward this target */
  roleTag?: ShipRoleTag;
  /** Whether this target counts ships by role or squad/custom team players */
  slotMatch?: 'ship_role' | 'crew_total' | 'custom_team';
  min: number;
  /** null means "any" (e.g. "1-any miners") */
  max: number | null;
}

export type AttendanceStatus = 'attending' | 'tentative' | 'declined';

export interface EventAttendee {
  userId: string;
  discordId: string;
  username: string;
  orgName?: string;
  status: AttendanceStatus;
  joinedAt: string;
}

export interface AssignedPlayer {
  userId: string;
  discordId: string;
  username: string;
}

export interface EventShipSlot {
  id: string;
  /** 'pin' = linked to a ShipPin on the wireframe; 'custom_team' = added onboard team like Hangar Team */
  kind: 'pin' | 'custom_team';
  pinId?: string;
  label: string;
  teamType?: TeamType;
  description?: string;
  isPilot?: boolean;
  isClosed: boolean;
  min: number;
  max: number;
  assignees: AssignedPlayer[];
}

export interface EventShip {
  id: string;
  shipTemplateId: string;
  ownerUserId: string;
  ownerUsername: string;
  /** Optional callsign/nickname e.g. "UEES Ironclad" */
  callsign?: string;
  /** Total ship carrying capacity (0 = not a carrier) */
  carrierCapacity?: number;
  /** If this ship is embarked/docked inside another ship in the event */
  attachedToShipId?: string;
  addedAt: string;
  slots: EventShipSlot[];
}

/** Standalone squad / holding bucket (e.g. Assault Squad, Ground Recon) not tied to a specific ship */
export interface EventSquad {
  id: string;
  name: string;
  teamType: TeamType;
  description?: string;
  min: number;
  /** null means unlimited/open bucket */
  max: number | null;
  assignees: AssignedPlayer[];
  createdByUserId: string;
}

export interface PlannerEvent {
  id: string;
  slug: string;
  title: string;
  opType: OpType;
  location: string;
  description: string;
  /** ISO UTC timestamp */
  startTimeUtc: string;
  /** Expected duration in minutes */
  durationMinutes: number;
  hostUserId: string;
  hostUsername: string;
  /** Pulls webhook URL from Org Settings; host can toggle Discord pings on/off (default true) */
  discordNotify: boolean;
  discordMessageId?: string;
  targets: TargetRequirement[];
  attendees: EventAttendee[];
  ships: EventShip[];
  squads: EventSquad[];
  createdAt: string;
  updatedAt: string;
}

export interface PlannerNotification {
  id: string;
  userId: string;
  eventId: string;
  eventTitle: string;
  kind:
    | 'ship_removed'
    | 'slot_updated'
    | 'webhook_sent'
    | 'event_created'
    | 'event_cancelled'
    | 'role_granted'
    | 'role_revoked';
  message: string;
  createdAt: string;
  read: boolean;
}

export interface DiscordWebhookLog {
  id: string;
  eventId: string;
  action: 'created' | 'updated' | 'alert';
  summary: string;
  timestamp: string;
}

export interface PlannerState {
  shipTemplates: ShipTemplate[];
  events: PlannerEvent[];
  notifications: PlannerNotification[];
  webhookLogs: DiscordWebhookLog[];
  /** User IDs promoted by an Admin to Fleet Architect (can edit & verify ships) */
  architectUserIds: string[];
}

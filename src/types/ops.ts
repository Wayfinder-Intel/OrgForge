export type QualityBucket = 'low' | 'high';

export type MaterialType = 'ore' | 'gem';

export type MaterialUnit = 'SCU' | 'units';

export type OrderStatus = 'Queued' | 'Claimed' | 'Crafted' | 'Delivered';

export type OrderQualityPreference = 'Standard' | 'High-Q (800+q)';

export type DashboardMode = 'orders' | 'wishlist' | 'logbook' | 'claimed' | 'miners' | 'admin';

export type BlueprintCategoryGroup = 'All' | 'Components' | 'Mining' | 'Weapons' | 'FPS / Gear';

export interface CatalogSyncResult {
  totalCatalog: number;
  addedCount: number;
  updatedCount: number;
  catalog: BlueprintItem[];
}

export interface OrgSummary {
  id: string;
  name: string;
  ownerDiscordId: string;
  adminDiscordIds?: string[];
  bio?: string;
  logoUrl?: string;
  memberCount?: number;
  hasDiscordWebhook?: boolean;
  createdAt: string;
}

export interface OrgMemberInfo {
  id: string;
  discordId: string;
  username: string;
  avatarUrl?: string;
  role: 'founder' | 'admin' | 'member';
  blueprintCount: number;
  crafterScore?: number;
  createdAt: string;
}

export interface OrgDashboardStats {
  totalOrders: number;
  activeOrders: number;
  craftedOrders: number;
  deliveredOrders: number;
  wishlistCount: number;
  blueprintCoverageCount: number;
  totalCatalogCount: number;
  topCrafters: {
    username: string;
    discordId?: string;
    deliveredCount: number;
    thumbsUpCount: number;
    crafterScore: number;
  }[];
}

export interface OrgManageData {
  org: OrgSummary;
  inviteCode: string;
  discordWebhookUrl?: string;
  members: OrgMemberInfo[];
  stats: OrgDashboardStats;
  isFounder: boolean;
  canManage: boolean;
}

export type NotificationKind =
  | 'order_claimed'
  | 'order_crafted'
  | 'order_delivered'
  | 'delivery_confirmed'
  | 'wishlist_unlocked'
  | 'order_wishlisted'
  | 'member_joined'
  | 'admin_user_signup'
  | 'admin_org_created'
  | 'planner_displaced'
  | 'op_update';

export interface UserNotification {
  id: string;
  kind: NotificationKind;
  message: string;
  orgId?: string;
  orgName?: string;
  createdAt: string;
  read: boolean;
}

export interface OrgUser {
  id: string;
  discordId: string;
  username: string;
  avatarUrl?: string;
  orgIds: string[];
  activeOrgId?: string;
  banned?: boolean;
  bannedAt?: string;
  bannedReason?: string;
  crafterScore?: number;
  notifications?: UserNotification[];
  createdAt: string;
}

export interface AdminUserRow extends OrgUser {
  isLegacy: boolean;
  isAdmin: boolean;
  blueprintCount: number;
}

export interface AdminOrgRow extends OrgSummary {
  ownerName?: string;
  memberCount: number;
  orderCount: number;
  activeOrderCount: number;
  wishlistCount: number;
  members: { id: string; username: string; discordId: string; banned?: boolean }[];
}

export type AdminEventKind =
  | 'user_signup'
  | 'org_created'
  | 'order_created'
  | 'order_claimed'
  | 'order_crafted'
  | 'order_delivered'
  | 'wishlist_added'
  | 'blueprints_synced';

export interface AdminEventRow {
  id: string;
  kind: AdminEventKind;
  timestamp: string;
  actor: string;
  orgName?: string;
  summary: string;
  detail?: string;
}

export interface AdminOverviewData {
  stats: {
    totalUsers: number;
    discordUsers: number;
    bannedUsers: number;
    totalOrgs: number;
    totalOrders: number;
    activeOrders: number;
    totalWishlist: number;
    totalCrafters: number;
    catalogCount: number;
  };
  users: AdminUserRow[];
  orgs: AdminOrgRow[];
  events?: AdminEventRow[];
}

export interface AuthSession {
  user: OrgUser | null;
  isAdmin: boolean;
  memberOrgs: OrgSummary[];
  allOrgs: OrgSummary[];
}

export interface RecipeSlot {
  slotName: string;
  qualityBucket: QualityBucket;
  material: string;
  materialType: MaterialType;
  amount: number;
  unit: MaterialUnit;
  isEstimate?: boolean;
}

export interface BlueprintItem {
  id: string;
  name: string;
  aliases: string[];
  category: string;
  size: string;
  grade: string;
  description: string;
  recommendedFor: string[];
  sourceHint?: string;
  recipe: RecipeSlot[];
}

export interface MinerProfile {
  id: string;
  discordId?: string;
  name: string;
  blueprintIds: string[];
  updatedAt: string;
}

export interface CraftingOrder {
  id: string;
  orgId: string;
  blueprintId: string;
  itemName: string;
  quantity: number;
  requesterName: string;
  requesterDiscordId?: string;
  note: string;
  qualityPreference?: OrderQualityPreference;
  pickupLocation?: string;
  crafterNote?: string;
  deliveryConfirmed?: boolean;
  thumbsUpGiven?: boolean;
  status: OrderStatus;
  assignedCrafter?: string;
  assignedCrafterDiscordId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WishlistEntry {
  id: string;
  orgId: string;
  blueprintId: string;
  itemName: string;
  requesterName: string;
  requesterDiscordId?: string;
  note: string;
  createdAt: string;
}

export interface RegisterMinerInput {
  name: string;
  discordId?: string;
  blueprintIds: string[];
}

export interface CreateOrderInput {
  orgId?: string;
  blueprintId: string;
  quantity: number;
  requesterName: string;
  note: string;
  qualityPreference?: OrderQualityPreference;
}

export interface CreateWishlistInput {
  orgId?: string;
  blueprintId: string;
  requesterName: string;
  note?: string;
}

export interface MiningBillRow {
  key: string;
  material: string;
  materialType: MaterialType;
  qualityBucket: QualityBucket;
  unit: MaterialUnit;
  requiredAmount: number;
  stockpileAmount: number;
  remainingAmount: number;
  hasEstimate: boolean;
  contributingOrders: {
    orderId: string;
    itemName: string;
    quantity: number;
    amount: number;
  }[];
}

export interface RequesterFairShareStats {
  requesterName: string;
  activeOrders: number;
  deliveredOrders: number;
  totalOrders: number;
  totalUnits: number;
  tier: 'first-in-line' | 'low-volume' | 'balanced' | 'high-volume';
}

export type StockpileMap = Record<string, number>;

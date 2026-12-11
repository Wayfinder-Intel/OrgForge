import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Building2,
  CheckCheck,
  CheckCircle2,
  Hammer,
  Hand,
  LogIn,
  LogOut,
  Pickaxe,
  Plus,
  RotateCcw,
  Settings,
  ShoppingBag,
  ThumbsUp,
  Trash2,
  User,
  UserPlus,
  Users,
} from 'lucide-react';
import type { DashboardMode, OrgSummary, OrgUser, UserNotification } from '../types/ops';
import type { StoreBackendMode } from '../data/wixStore';

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 60_000) return 'Just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

interface TopNavProps {
  mode: DashboardMode;
  onChangeMode: (mode: DashboardMode) => void;
  user: OrgUser | null;
  isAdmin: boolean;
  memberOrgs: OrgSummary[];
  activeOrgId: string;
  canManageActiveOrg: boolean;
  pendingInviteCode?: string | null;
  onSwitchOrg: (orgId: string) => void;
  onOpenOrgModal: () => void;
  onOpenOrgAdminModal: () => void;
  onOpenOrgsDirectoryModal: () => void;
  onOpenSignInModal: () => void;
  onOpenAboutModal: () => void;
  onLogout: () => void;
  notifications: UserNotification[];
  onMarkNotificationsRead: (ids?: string[]) => void;
  onClearNotifications: () => void;
  onResetDemoData?: () => void;
  backendMode: StoreBackendMode;
  totalActiveCount: number;
  wishlistCount: number;
  unclaimedActiveCount: number;
  claimedActiveCount: number;
  minerCount: number;
}

export function TopNav({
  mode,
  onChangeMode,
  user,
  isAdmin,
  memberOrgs,
  activeOrgId,
  canManageActiveOrg,
  pendingInviteCode,
  onSwitchOrg,
  onOpenOrgModal,
  onOpenOrgAdminModal,
  onOpenOrgsDirectoryModal,
  onOpenSignInModal,
  onOpenAboutModal,
  onLogout,
  notifications,
  onMarkNotificationsRead,
  onClearNotifications,
  onResetDemoData,
  backendMode,
  totalActiveCount,
  wishlistCount,
  unclaimedActiveCount,
  claimedActiveCount,
  minerCount,
}: TopNavProps) {
  const tabs: {
    id: DashboardMode;
    label: string;
    badge: number;
    icon: typeof ShoppingBag;
    activeIconClass: string;
    activeTabClass: string;
  }[] = [
    {
      id: 'orders',
      label: 'Orders',
      badge: totalActiveCount,
      icon: ShoppingBag,
      activeIconClass: 'text-[#F97316]',
      activeTabClass: 'border-[#F97316] bg-[#EA580C]/12 text-[#EFE9DD]',
    },
    {
      id: 'wishlist',
      label: 'Wishlist',
      badge: wishlistCount,
      icon: Bookmark,
      activeIconClass: 'text-[#EAB308]',
      activeTabClass: 'border-[#EAB308] bg-[#EAB308]/10 text-[#EFE9DD]',
    },
    {
      id: 'logbook',
      label: 'Logbook',
      badge: unclaimedActiveCount,
      icon: BookOpen,
      activeIconClass: 'text-[#F97316]',
      activeTabClass: 'border-[#F97316] bg-[#EA580C]/12 text-[#EFE9DD]',
    },
    {
      id: 'claimed',
      label: 'Crafter Ops',
      badge: claimedActiveCount,
      icon: Pickaxe,
      activeIconClass: 'text-[#EAB308]',
      activeTabClass: 'border-[#EAB308] bg-[#EAB308]/10 text-[#EFE9DD]',
    },
    {
      id: 'miners',
      label: 'Roster & BPs',
      badge: minerCount,
      icon: Users,
      activeIconClass: 'text-[#A3E635]',
      activeTabClass: 'border-[#A3E635] bg-[#84CC16]/10 text-[#EFE9DD]',
    },
  ];

  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);
  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    if (!notifOpen) return;
    function handleOutside(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [notifOpen]);

  const discordAuthHref = pendingInviteCode
    ? `/api/auth/discord?invite=${encodeURIComponent(pendingInviteCode)}`
    : '/api/auth/discord';

  return (
    <header className="sticky top-0 z-40 border-b border-[#D6BD9E]/18 bg-[#0E0B09]/95 backdrop-blur-sm">
      <div className="belt-hazard-stripe w-full" />
      <div className="mx-auto flex max-w-6xl flex-col px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* OPA-inspired split-ring industrial mark + stencil wordmark */}
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="relative flex h-6 w-6 items-center justify-center rounded-full border-2 border-[#EA580C]"
              >
                <span className="h-[2px] w-7 -rotate-45 bg-[#EA580C]" />
              </span>
              <h1 className="font-display text-xl font-bold tracking-[0.14em] text-[#EFE9DD] uppercase sm:text-2xl">
                OrgForge
              </h1>
            </div>

            <button
              type="button"
              onClick={onOpenAboutModal}
              title="About OrgForge & Changelog"
              className="font-mono-tech rounded-[2px] border border-[#D6BD9E]/20 bg-[#171310] px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-[#9B8F80] uppercase transition hover:border-[#EA580C]/60 hover:text-[#EFE9DD]"
            >
              v1.1
            </button>

            <button
              type="button"
              onClick={onOpenOrgsDirectoryModal}
              title="Browse Orgs on OrgForge"
              className="font-mono-tech inline-flex items-center gap-1 rounded-[2px] border border-[#D6BD9E]/20 bg-[#171310] px-2 py-0.5 text-[10px] font-semibold tracking-wider text-[#C8BBA8] uppercase transition hover:border-[#EA580C]/60 hover:text-[#EFE9DD]"
            >
              <Building2 className="h-3 w-3 text-[#F97316]" />
              <span>Crews</span>
            </button>

            {backendMode === 'local' && (
              <span className="font-mono-tech inline-flex items-center gap-1.5 rounded-[2px] border border-[#EAB308]/45 bg-[#EAB308]/12 px-2 py-0.5 text-[10px] font-bold tracking-wider text-[#FDE047] uppercase">
                <span className="belt-led bg-[#EAB308]" />
                BELT-NET LOCAL
              </span>
            )}

            {/* Org Channel Selector */}
            {user && !user.banned && memberOrgs.length > 0 && (
              <div className="flex items-center gap-1.5 rounded-[2px] border border-[#EA580C]/45 bg-[#171310] px-2.5 py-1 text-xs">
                <span className="font-mono-tech text-[10px] font-bold tracking-widest text-[#F97316] uppercase">
                  CREW //
                </span>
                <select
                  aria-label="Active Org"
                  value={activeOrgId}
                  onChange={(e) => onSwitchOrg(e.target.value)}
                  className="font-display bg-transparent text-sm font-bold tracking-[0.1em] text-[#EFE9DD] uppercase focus:outline-none"
                >
                  {memberOrgs.map((org) => (
                    <option key={org.id} value={org.id} className="bg-[#0B0907] text-[#EFE9DD]">
                      {org.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={onOpenOrgModal}
                  title="Join or create another org"
                  className="ml-1 inline-flex items-center rounded-[2px] border border-[#D6BD9E]/20 bg-[#0E0B09] p-0.5 text-[#9B8F80] transition hover:border-[#EA580C]/60 hover:text-[#EFE9DD]"
                >
                  <Plus className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  disabled={!canManageActiveOrg}
                  onClick={onOpenOrgAdminModal}
                  aria-label="Org Settings"
                  title={
                    canManageActiveOrg
                      ? 'Org Settings (members, invite link, admins)'
                      : 'Only the Org Founder or Org Admins can manage this org'
                  }
                  className={`inline-flex items-center justify-center rounded-[2px] border p-0.5 transition ${
                    canManageActiveOrg
                      ? 'border-[#EA580C]/40 bg-[#EA580C]/15 text-[#FDBA74] hover:border-[#F97316]'
                      : 'cursor-not-allowed border-[#D6BD9E]/12 bg-[#0E0B09] text-[#574E44] opacity-50'
                  }`}
                >
                  <Settings className="h-3 w-3" />
                </button>
              </div>
            )}

            {user && !user.banned && memberOrgs.length === 0 && (
              <button
                type="button"
                onClick={onOpenOrgModal}
                className="belt-btn-rust font-mono-tech inline-flex items-center gap-1.5 px-3 py-1 text-[10px] tracking-wider uppercase"
              >
                <Building2 className="h-3 w-3" />
                <span>Join / Create Crew</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {user && !user.banned && (
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  aria-label={
                    unreadCount > 0
                      ? `Notifications (${unreadCount} unread)`
                      : 'Notifications'
                  }
                  title="Notifications"
                  className={`relative inline-flex items-center justify-center rounded-[2px] border p-1.5 transition ${
                    notifOpen
                      ? 'border-[#F97316] bg-[#EA580C]/20 text-[#FED7AA]'
                      : unreadCount > 0
                        ? 'border-[#EAB308]/60 bg-[#EAB308]/12 text-[#FDE047]'
                        : 'border-[#D6BD9E]/20 bg-[#171310] text-[#9B8F80] hover:border-[#D6BD9E]/45 hover:text-[#EFE9DD]'
                  }`}
                >
                  <Bell className="h-3.5 w-3.5" />
                  {unreadCount > 0 && (
                    <span className="font-mono-tech absolute -top-1.5 -right-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-[2px] bg-[#EAB308] px-1 text-[9px] font-bold text-[#0B0907]">
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="belt-panel absolute right-0 z-50 mt-2 w-80 overflow-hidden sm:w-96">
                    <div className="belt-bar">
                      <div className="flex items-center gap-2">
                        <span className="text-[#EFE9DD]">COMMS // ALERTS</span>
                        {unreadCount > 0 && (
                          <span className="rounded-[2px] bg-[#EAB308] px-1.5 py-0.5 text-[9px] font-bold text-[#0B0907]">
                            {unreadCount} NEW
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2.5 text-[10px]">
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={() => onMarkNotificationsRead()}
                            className="inline-flex items-center gap-1 text-[#FDBA74] hover:text-white"
                          >
                            <CheckCheck className="h-3 w-3" />
                            <span>READ</span>
                          </button>
                        )}
                        {notifications.length > 0 && (
                          <button
                            type="button"
                            onClick={() => onClearNotifications()}
                            title="Clear all notifications"
                            className="inline-flex items-center gap-0.5 text-[#9B8F80] hover:text-rose-300"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>CLR</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="max-h-80 divide-y divide-[#D6BD9E]/12 overflow-y-auto">
                      {notifications.length === 0 ? (
                        <div className="px-4 py-8 text-center font-mono-tech text-[11px] text-[#574E44]">
                          NO INCOMING TRANSMISSIONS.
                        </div>
                      ) : (
                        notifications.map((n) => {
                          const Icon =
                            n.kind === 'order_claimed'
                              ? Hand
                              : n.kind === 'order_crafted'
                                ? Hammer
                                : n.kind === 'order_delivered'
                                  ? CheckCircle2
                                  : n.kind === 'delivery_confirmed'
                                    ? ThumbsUp
                                    : n.kind === 'wishlist_unlocked'
                                      ? BookmarkCheck
                                      : n.kind === 'order_wishlisted'
                                        ? Bookmark
                                        : UserPlus;
                          const iconTint =
                            n.kind === 'order_claimed'
                              ? 'text-[#F97316]'
                              : n.kind === 'order_crafted'
                                ? 'text-[#EAB308]'
                                : n.kind === 'order_delivered' || n.kind === 'delivery_confirmed'
                                  ? 'text-[#A3E635]'
                                  : 'text-[#FDBA74]';
                          return (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => {
                                if (!n.read) onMarkNotificationsRead([n.id]);
                                if (n.kind === 'member_joined' && canManageActiveOrg) {
                                  setNotifOpen(false);
                                  onOpenOrgAdminModal();
                                } else if (n.kind === 'order_wishlisted') {
                                  setNotifOpen(false);
                                  onChangeMode('wishlist');
                                } else if (
                                  n.kind === 'order_claimed' ||
                                  n.kind === 'order_crafted' ||
                                  n.kind === 'order_delivered' ||
                                  n.kind === 'wishlist_unlocked'
                                ) {
                                  setNotifOpen(false);
                                  onChangeMode('orders');
                                }
                              }}
                              className={`flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition hover:bg-[#1E1914] ${
                                n.read ? 'opacity-60' : 'bg-[#EA580C]/[0.06]'
                              }`}
                            >
                              <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${iconTint}`} />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs leading-snug text-[#EFE9DD]">{n.message}</p>
                                <span className="font-mono-tech mt-0.5 block text-[10px] text-[#574E44]">
                                  {formatRelativeTime(n.createdAt)}
                                </span>
                              </div>
                              {!n.read && (
                                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-[1px] bg-[#EA580C]" />
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {user ? (
              <div className="flex items-center gap-2 rounded-[2px] border border-[#D6BD9E]/20 bg-[#171310] px-2.5 py-1 text-xs">
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.username}
                    className="h-4 w-4 rounded-[2px]"
                  />
                ) : (
                  <User className="h-3.5 w-3.5 text-[#F97316]" />
                )}
                <span className="font-mono-tech text-[11px] font-semibold text-[#EFE9DD]">
                  {user.username}
                </span>
                <button
                  type="button"
                  onClick={onLogout}
                  title="Sign out"
                  className="font-mono-tech inline-flex items-center border-l border-[#D6BD9E]/18 pl-2 text-[10px] text-[#9B8F80] hover:text-[#EFE9DD]"
                >
                  <LogOut className="h-3 w-3" />
                </button>
              </div>
            ) : backendMode === 'netlify-wix' ? (
              <a
                href={discordAuthHref}
                className="belt-btn-rust font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] tracking-wider uppercase"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Link Discord</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={onOpenSignInModal}
                className="belt-btn-rust font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] tracking-wider uppercase"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Link Discord</span>
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => onChangeMode('admin')}
                className={`font-mono-tech inline-flex items-center gap-1 rounded-[2px] border px-2 py-1 text-[10px] font-bold tracking-wider uppercase transition ${
                  mode === 'admin'
                    ? 'border-[#F97316] bg-[#EA580C]/20 text-[#FED7AA]'
                    : 'border-[#D6BD9E]/20 bg-[#171310] text-[#9B8F80] hover:text-[#EFE9DD]'
                }`}
              >
                <Settings className="h-3 w-3" />
                <span>Admin</span>
              </button>
            )}

            {backendMode === 'local' && onResetDemoData && (
              <button
                type="button"
                onClick={onResetDemoData}
                title="Reset localStorage to initial seed data"
                className="inline-flex items-center justify-center rounded-[2px] border border-[#D6BD9E]/20 bg-[#171310] p-1.5 text-[#9B8F80] transition hover:border-[#EA580C]/60 hover:text-[#EFE9DD]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Bold Industrial Condensed Nav Strip */}
        {!user?.banned && (
          <nav
            aria-label="OrgForge Sections"
            className="-mb-px flex flex-wrap items-center gap-1 border-t border-[#D6BD9E]/14"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeMode(tab.id)}
                  className={`inline-flex flex-1 items-center justify-center gap-2 border-b-[3px] px-3 py-2 text-xs transition sm:flex-none sm:px-4 ${
                    isActive
                      ? tab.activeTabClass
                      : 'border-transparent text-[#9B8F80] hover:bg-[#171310] hover:text-[#EFE9DD]'
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isActive ? tab.activeIconClass : 'text-[#574E44]'
                    }`}
                  />
                  <span className="font-display truncate text-base font-semibold tracking-[0.1em] uppercase">
                    {tab.label}
                  </span>
                  {user && memberOrgs.length > 0 && (
                    <span
                      className={`font-mono-tech rounded-[2px] px-1.5 py-0.5 text-[10px] font-bold ${
                        isActive
                          ? 'bg-[#0B0907]/70 text-[#EFE9DD]'
                          : 'bg-[#171310] text-[#786D60]'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        )}
      </div>
    </header>
  );
}

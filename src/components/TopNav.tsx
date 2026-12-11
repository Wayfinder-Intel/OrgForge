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
      activeIconClass: 'text-sky-300',
      activeTabClass: 'border-sky-300 text-[#F0F9FF] drop-shadow-[0_0_8px_rgba(125,211,252,0.5)]',
    },
    {
      id: 'wishlist',
      label: 'Wishlist',
      badge: wishlistCount,
      icon: Bookmark,
      activeIconClass: 'text-[#FF8A3D]',
      activeTabClass: 'border-[#FF8A3D] text-[#FFF3EA] drop-shadow-[0_0_8px_rgba(255,138,61,0.45)]',
    },
    {
      id: 'logbook',
      label: 'Logbook',
      badge: unclaimedActiveCount,
      icon: BookOpen,
      activeIconClass: 'text-sky-300',
      activeTabClass: 'border-sky-300 text-[#F0F9FF] drop-shadow-[0_0_8px_rgba(125,211,252,0.5)]',
    },
    {
      id: 'claimed',
      label: 'Crafter Ops',
      badge: claimedActiveCount,
      icon: Pickaxe,
      activeIconClass: 'text-[#FF8A3D]',
      activeTabClass: 'border-[#FF8A3D] text-[#FFF3EA] drop-shadow-[0_0_8px_rgba(255,138,61,0.45)]',
    },
    {
      id: 'miners',
      label: 'Roster & BPs',
      badge: minerCount,
      icon: Users,
      activeIconClass: 'text-teal-300',
      activeTabClass: 'border-teal-300 text-[#E6FFFA] drop-shadow-[0_0_8px_rgba(45,212,191,0.45)]',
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
    <header className="sticky top-0 z-40 border-b border-sky-200/10 bg-[#040911]/75 backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl flex-col px-4 sm:px-6">
        {/* Hand Terminal OS Status Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
          <div className="flex flex-wrap items-center gap-3">
            {/* Optical signal bars + Wordmark */}
            <div className="flex items-center gap-2.5">
              <div aria-hidden="true" className="flex items-end gap-[2px] opacity-85">
                <span className="h-1.5 w-[2px] rounded-full bg-sky-300/60" />
                <span className="h-2.5 w-[2px] rounded-full bg-sky-300/80" />
                <span className="h-3.5 w-[2px] rounded-full bg-sky-300" />
              </div>
              <h1 className="font-display text-lg font-medium tracking-[0.22em] text-[#F0F9FF] uppercase sm:text-xl">
                OrgForge
              </h1>
            </div>

            <button
              type="button"
              onClick={onOpenAboutModal}
              title="About OrgForge & Changelog"
              className="font-mono-tech text-[10px] tracking-[0.14em] text-sky-200/50 uppercase transition hover:text-sky-200"
            >
              v1.1
            </button>

            <span className="hidden h-3 w-px bg-sky-200/15 sm:inline-block" />

            <button
              type="button"
              onClick={onOpenOrgsDirectoryModal}
              title="Browse Orgs on OrgForge"
              className="font-mono-tech inline-flex items-center gap-1.5 text-[10px] tracking-[0.14em] text-sky-200/70 uppercase transition hover:text-sky-100"
            >
              <Building2 className="h-3 w-3 text-sky-300/80" />
              <span>Directory</span>
            </button>

            {backendMode === 'local' && (
              <span className="font-mono-tech inline-flex items-center gap-1.5 rounded-full border border-[#FF8A3D]/35 bg-[#FF8A3D]/10 px-2 py-0.5 text-[9px] tracking-[0.16em] text-[#FFB07C] uppercase">
                <span className="optical-dot bg-[#FF8A3D] text-[#FF8A3D]" />
                LOCAL LINK
              </span>
            )}

            {/* Org Channel Selector */}
            {user && !user.banned && memberOrgs.length > 0 && (
              <div className="flex items-center gap-1.5 rounded-full border border-sky-300/20 bg-sky-950/35 px-3 py-1 text-xs backdrop-blur-md">
                <span className="font-mono-tech text-[9px] tracking-[0.18em] text-sky-300/70 uppercase">
                  CH
                </span>
                <select
                  aria-label="Active Org"
                  value={activeOrgId}
                  onChange={(e) => onSwitchOrg(e.target.value)}
                  className="font-display bg-transparent text-xs font-semibold tracking-[0.12em] text-[#F0F9FF] uppercase focus:outline-none"
                >
                  {memberOrgs.map((org) => (
                    <option key={org.id} value={org.id} className="bg-[#040911] text-[#E4F2FC]">
                      {org.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={onOpenOrgModal}
                  title="Join or create another org"
                  className="ml-1 inline-flex items-center text-sky-200/60 transition hover:text-sky-100"
                >
                  <Plus className="h-3.5 w-3.5" />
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
                  className={`inline-flex items-center justify-center transition ${
                    canManageActiveOrg
                      ? 'text-sky-300/80 hover:text-sky-100'
                      : 'cursor-not-allowed text-sky-200/20'
                  }`}
                >
                  <Settings className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {user && !user.banned && memberOrgs.length === 0 && (
              <button
                type="button"
                onClick={onOpenOrgModal}
                className="exp-btn-cyan font-mono-tech inline-flex items-center gap-1.5 px-3 py-1 text-[10px] tracking-[0.14em] uppercase"
              >
                <Building2 className="h-3 w-3" />
                <span>Join / Create Org</span>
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
                  className={`relative inline-flex items-center justify-center rounded-full border p-1.5 transition ${
                    notifOpen
                      ? 'border-sky-300/60 bg-sky-400/15 text-sky-100'
                      : unreadCount > 0
                        ? 'border-[#FF8A3D]/50 bg-[#FF8A3D]/10 text-[#FFB07C]'
                        : 'border-sky-200/15 bg-sky-950/30 text-sky-200/60 hover:border-sky-200/35 hover:text-sky-100'
                  }`}
                >
                  <Bell className="h-3.5 w-3.5" />
                  {unreadCount > 0 && (
                    <span className="font-mono-tech absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FF8A3D] px-1 text-[9px] font-semibold text-[#03060B]">
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="exp-glass absolute right-0 z-50 mt-2 w-80 overflow-hidden sm:w-96">
                    <div className="exp-bar">
                      <div className="flex items-center gap-2">
                        <span className="text-sky-100">COMMS FEED</span>
                        {unreadCount > 0 && (
                          <span className="rounded-full bg-[#FF8A3D]/20 px-1.5 py-0.5 text-[9px] text-[#FFB07C]">
                            {unreadCount} NEW
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2.5 text-[10px]">
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={() => onMarkNotificationsRead()}
                            className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-100"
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
                            className="inline-flex items-center gap-0.5 text-sky-200/50 hover:text-rose-300"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>CLR</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="max-h-80 divide-y divide-sky-200/10 overflow-y-auto">
                      {notifications.length === 0 ? (
                        <div className="px-4 py-8 text-center font-mono-tech text-[11px] text-sky-200/40">
                          No incoming transmissions.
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
                              ? 'text-sky-300'
                              : n.kind === 'order_crafted'
                                ? 'text-[#FF8A3D]'
                                : n.kind === 'order_delivered' || n.kind === 'delivery_confirmed'
                                  ? 'text-teal-300'
                                  : 'text-[#FFB07C]';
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
                              className={`flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition hover:bg-sky-300/[0.06] ${
                                n.read ? 'opacity-60' : 'bg-sky-300/[0.04]'
                              }`}
                            >
                              <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${iconTint}`} />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs leading-snug text-[#E4F2FC]">{n.message}</p>
                                <span className="font-mono-tech mt-0.5 block text-[10px] text-sky-200/45">
                                  {formatRelativeTime(n.createdAt)}
                                </span>
                              </div>
                              {!n.read && (
                                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-300 shadow-[0_0_6px_#7dd3fc]" />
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
              <div className="flex items-center gap-2 rounded-full border border-sky-200/15 bg-sky-950/30 px-3 py-1 text-xs">
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.username}
                    className="h-4 w-4 rounded-full"
                  />
                ) : (
                  <User className="h-3.5 w-3.5 text-sky-300" />
                )}
                <span className="font-mono-tech text-[11px] text-[#E4F2FC]">{user.username}</span>
                <button
                  type="button"
                  onClick={onLogout}
                  title="Sign out"
                  className="font-mono-tech inline-flex items-center gap-1 border-l border-sky-200/15 pl-2 text-[10px] tracking-[0.12em] text-sky-200/55 uppercase hover:text-sky-100"
                >
                  <LogOut className="h-3 w-3" />
                </button>
              </div>
            ) : backendMode === 'netlify-wix' ? (
              <a
                href={discordAuthHref}
                className="exp-btn-cyan font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-medium tracking-[0.16em] uppercase"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Connect Discord</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={onOpenSignInModal}
                className="exp-btn-cyan font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-medium tracking-[0.16em] uppercase"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Connect Discord</span>
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => onChangeMode('admin')}
                className={`font-mono-tech inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] tracking-[0.14em] uppercase transition ${
                  mode === 'admin'
                    ? 'border-sky-300/60 bg-sky-400/15 text-sky-100'
                    : 'border-sky-200/15 bg-sky-950/30 text-sky-200/60 hover:text-sky-100'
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
                className="inline-flex items-center justify-center rounded-full border border-sky-200/15 bg-sky-950/30 p-1.5 text-sky-200/55 transition hover:border-sky-200/35 hover:text-sky-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Floating Optical Navigation Strip */}
        {!user?.banned && (
          <nav
            aria-label="OrgForge Sections"
            className="-mb-px flex flex-wrap items-center gap-1 border-t border-sky-200/10"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeMode(tab.id)}
                  className={`inline-flex flex-1 items-center justify-center gap-2 border-b-[2px] px-3 py-2.5 text-xs transition sm:flex-none sm:px-4 ${
                    isActive
                      ? tab.activeTabClass
                      : 'border-transparent text-sky-200/55 hover:text-sky-100'
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isActive ? tab.activeIconClass : 'text-sky-200/40'
                    }`}
                  />
                  <span className="font-display truncate text-sm font-medium tracking-[0.14em] uppercase">
                    {tab.label}
                  </span>
                  {user && memberOrgs.length > 0 && (
                    <span
                      className={`font-mono-tech text-[10px] ${
                        isActive ? 'text-sky-200/90' : 'text-sky-200/35'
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

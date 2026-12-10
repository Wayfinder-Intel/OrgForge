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
  Info,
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
      activeIconClass: 'text-sky-400',
      activeTabClass: 'bg-sky-500/15 text-sky-100 ring-1 ring-sky-500/30',
    },
    {
      id: 'wishlist',
      label: 'Wishlist',
      badge: wishlistCount,
      icon: Bookmark,
      activeIconClass: 'text-amber-400',
      activeTabClass: 'bg-amber-500/15 text-amber-100 ring-1 ring-amber-500/30',
    },
    {
      id: 'logbook',
      label: 'Logbook',
      badge: unclaimedActiveCount,
      icon: BookOpen,
      activeIconClass: 'text-emerald-400',
      activeTabClass: 'bg-emerald-500/15 text-emerald-100 ring-1 ring-emerald-500/30',
    },
    {
      id: 'claimed',
      label: 'Crafter Dashboard',
      badge: claimedActiveCount,
      icon: Pickaxe,
      activeIconClass: 'text-emerald-400',
      activeTabClass: 'bg-emerald-500/15 text-emerald-100 ring-1 ring-emerald-500/30',
    },
    {
      id: 'miners',
      label: 'Crafter Admin',
      badge: minerCount,
      icon: Users,
      activeIconClass: 'text-amber-400',
      activeTabClass: 'bg-amber-500/15 text-amber-100 ring-1 ring-amber-500/30',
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
    <header className="sticky top-0 z-40 border-b border-slate-800 bg-slate-950/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-lg font-bold tracking-wide text-slate-100 sm:text-xl">
              OrgForge
            </h1>
            <button
              type="button"
              onClick={onOpenAboutModal}
              title="About OrgForge & Changelog"
              className="inline-flex items-center gap-1 rounded border border-slate-800 bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-slate-400 transition hover:border-sky-500/50 hover:text-sky-200"
            >
              <Info className="h-3 w-3" />
              <span>v1.1</span>
            </button>
            <button
              type="button"
              onClick={onOpenOrgsDirectoryModal}
              title="Browse Orgs on OrgForge"
              className="inline-flex items-center gap-1 rounded border border-slate-800 bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-indigo-300 transition hover:border-indigo-500/50 hover:bg-indigo-500/10"
            >
              <Building2 className="h-3 w-3" />
              <span>Orgs</span>
            </button>
            {backendMode === 'local' && (
              <span className="rounded border border-slate-800 bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-slate-400">
                Local Preview
              </span>
            )}

            {/* Org Switcher or Join/Create Org CTA */}
            {user && !user.banned && memberOrgs.length > 0 && (
              <div className="flex items-center gap-1.5 rounded-lg border border-indigo-500/30 bg-slate-900 px-2.5 py-1 text-xs">
                <Building2 className="h-3.5 w-3.5 text-indigo-400" />
                <select
                  aria-label="Active Org"
                  value={activeOrgId}
                  onChange={(e) => onSwitchOrg(e.target.value)}
                  className="bg-transparent font-semibold text-slate-100 focus:outline-none"
                >
                  {memberOrgs.map((org) => (
                    <option key={org.id} value={org.id} className="bg-slate-950 text-slate-100">
                      {org.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={onOpenOrgModal}
                  title="Join or create another org"
                  className="ml-1 inline-flex items-center gap-0.5 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[11px] text-slate-300 hover:border-indigo-500/50 hover:text-indigo-200"
                >
                  <Plus className="h-3 w-3" />
                  <span className="hidden sm:inline">Org</span>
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
                  className={`inline-flex items-center justify-center rounded border p-1 transition ${
                    canManageActiveOrg
                      ? 'border-indigo-500/30 bg-indigo-500/10 text-indigo-300 hover:border-indigo-400 hover:bg-indigo-500/20'
                      : 'cursor-not-allowed border-slate-800 bg-slate-950/60 text-slate-600 opacity-50'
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25"
              >
                <Building2 className="h-3.5 w-3.5" />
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
                  className={`relative inline-flex items-center justify-center rounded-lg border p-1.5 transition ${
                    notifOpen
                      ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                      : unreadCount > 0
                        ? 'border-sky-500/40 bg-slate-900 text-sky-300 hover:border-sky-400'
                        : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="font-mono-tech absolute -top-1.5 -right-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white shadow">
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-xl border border-slate-800 bg-slate-900 shadow-2xl sm:w-96">
                    <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-100">Notifications</span>
                        {unreadCount > 0 && (
                          <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                            {unreadCount} new
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[11px]">
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={() => onMarkNotificationsRead()}
                            className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200"
                          >
                            <CheckCheck className="h-3 w-3" />
                            <span>Mark all read</span>
                          </button>
                        )}
                        {notifications.length > 0 && (
                          <button
                            type="button"
                            onClick={() => onClearNotifications()}
                            title="Clear all notifications"
                            className="inline-flex items-center gap-0.5 text-slate-400 hover:text-rose-300"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Clear</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="max-h-80 divide-y divide-slate-800/80 overflow-y-auto">
                      {notifications.length === 0 ? (
                        <div className="px-4 py-8 text-center text-xs text-slate-500">
                          No notifications yet. You&rsquo;ll be notified when orders are claimed or
                          delivered, or when new members join your org.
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
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : n.kind === 'order_crafted'
                                ? 'bg-amber-500/15 text-amber-300'
                                : n.kind === 'order_delivered'
                                  ? 'bg-sky-500/15 text-sky-300'
                                  : n.kind === 'delivery_confirmed'
                                    ? 'bg-emerald-500/20 text-emerald-200'
                                    : n.kind === 'wishlist_unlocked'
                                      ? 'bg-amber-500/20 text-amber-200'
                                      : n.kind === 'order_wishlisted'
                                        ? 'bg-amber-500/15 text-amber-300'
                                        : 'bg-indigo-500/15 text-indigo-300';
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
                              className={`flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition hover:bg-slate-800/60 ${
                                n.read ? 'opacity-70' : 'bg-slate-950/50'
                              }`}
                            >
                              <span
                                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${iconTint}`}
                              >
                                <Icon className="h-3.5 w-3.5" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs leading-snug text-slate-200">{n.message}</p>
                                <span className="mt-0.5 block text-[10px] text-slate-500">
                                  {formatRelativeTime(n.createdAt)}
                                </span>
                              </div>
                              {!n.read && (
                                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-sky-400" />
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
              <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs">
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.username}
                    className="h-4 w-4 rounded-full"
                  />
                ) : (
                  <User className="h-3.5 w-3.5 text-sky-400" />
                )}
                <span className="font-medium text-slate-200">{user.username}</span>
                <button
                  type="button"
                  onClick={onLogout}
                  title="Sign out"
                  className="inline-flex items-center gap-1 text-slate-400 hover:text-slate-100"
                >
                  <LogOut className="h-3 w-3" />
                  <span className="hidden sm:inline">Sign out</span>
                </button>
              </div>
            ) : backendMode === 'netlify-wix' ? (
              <a
                href={discordAuthHref}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#5865F2] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#4752C4]"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign in with Discord</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={onOpenSignInModal}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#5865F2] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#4752C4]"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign in with Discord</span>
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => onChangeMode('admin')}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  mode === 'admin'
                    ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                    : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                <Settings className="h-3.5 w-3.5" />
                <span>Admin</span>
              </button>
            )}

            {backendMode === 'local' && onResetDemoData && (
              <button
                type="button"
                onClick={onResetDemoData}
                title="Reset localStorage to initial seed data"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-400 hover:border-slate-700 hover:text-slate-200"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Reset</span>
              </button>
            )}
          </div>
        </div>

        {!user?.banned && (
          <nav
            aria-label="OrgForge Sections"
            className="grid grid-cols-2 gap-1 rounded-lg border border-slate-800 bg-slate-900 p-1 sm:grid-cols-5"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeMode(tab.id)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition sm:text-sm ${
                    isActive
                      ? tab.activeTabClass
                      : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${tab.activeIconClass}`} />
                  <span className="truncate">{tab.label}</span>
                  {user && memberOrgs.length > 0 && (
                    <span className="font-mono-tech rounded bg-slate-950/90 px-1.5 py-0.5 text-[11px] text-slate-300">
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

import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Building2,
  CalendarRange,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Hammer,
  Hand,
  LayoutGrid,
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
  onStartTour: () => void;
  onSwitchToPlanner?: () => void;
  tourSeen?: boolean;
  highlightedTab?: DashboardMode | null;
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
  onStartTour,
  onSwitchToPlanner,
  tourSeen = false,
  highlightedTab,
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
      activeIconClass: 'text-[#121316]',
      activeTabClass: 'border-[#9DA938] bg-[#9DA938] text-[#121316]',
    },
    {
      id: 'wishlist',
      label: 'Wishlist',
      badge: wishlistCount,
      icon: Bookmark,
      activeIconClass: 'text-[#121316]',
      activeTabClass: 'border-[#C86428] bg-[#C86428] text-[#121316]',
    },
    {
      id: 'logbook',
      label: 'Logbook',
      badge: unclaimedActiveCount,
      icon: BookOpen,
      activeIconClass: 'text-[#E6E8EC]',
      activeTabClass: 'border-[#525D70] bg-[#475163] text-[#FFFFFF]',
    },
    {
      id: 'claimed',
      label: 'Crafter Ops',
      badge: claimedActiveCount,
      icon: Pickaxe,
      activeIconClass: 'text-[#121316]',
      activeTabClass: 'border-[#C86428] bg-[#C86428] text-[#121316]',
    },
    {
      id: 'miners',
      label: 'Roster & BPs',
      badge: minerCount,
      icon: Users,
      activeIconClass: 'text-[#121316]',
      activeTabClass: 'border-[#9DA938] bg-[#9DA938] text-[#121316]',
    },
  ];

  const [notifOpen, setNotifOpen] = useState(false);
  const [suiteOpen, setSuiteOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);
  const suiteRef = useRef<HTMLDivElement | null>(null);
  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    if (!notifOpen && !suiteOpen) return;
    function handleOutside(e: MouseEvent) {
      if (notifOpen && notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (suiteOpen && suiteRef.current && !suiteRef.current.contains(e.target as Node)) {
        setSuiteOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [notifOpen, suiteOpen]);

  const plannerUrl =
    import.meta.env.VITE_ORGFORGE_PLANNER_URL || 'http://localhost:5175/';

  const discordAuthHref = pendingInviteCode
    ? `/api/auth/discord?invite=${encodeURIComponent(pendingInviteCode)}`
    : '/api/auth/discord';

  return (
    <header className="ref-header-bg sticky top-0 z-40 border-b border-[#3B4352]/70 backdrop-blur-md">
      <div className="flex w-full flex-col px-4 sm:px-5">
        {/* SC Refinery Top Station Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 py-2">
          <div className="flex flex-wrap items-center gap-4">
            {/* Unified OrgForge Brand + Integrated Module Switcher */}
            <div className="relative" ref={suiteRef}>
              <div className="font-mono-tech flex items-center gap-2 text-[9px] font-semibold tracking-[0.14em] text-[#D86E58] uppercase">
                <span>
                  // ORGFORGE SUITE{' '}
                  <button
                    type="button"
                    onClick={onOpenAboutModal}
                    title="About OrgForge & Changelog"
                    className="rounded-[2px] border border-[#D86E58]/40 bg-[#D86E58]/10 px-1 py-px text-[#F2A679] transition hover:border-[#9DA938] hover:bg-[#9DA938]/20 hover:text-[#DCE67A]"
                  >
                    OF-V2.0
                  </button>
                </span>
                <span className="text-[#525D70]">·</span>
                <button
                  type="button"
                  onClick={onOpenOrgsDirectoryModal}
                  title="Browse Orgs on OrgForge"
                  className="text-[#B8C0CC] underline-offset-2 hover:text-[#9DA938] hover:underline"
                >
                  ORGS
                </button>
                <span className="text-[#525D70]">·</span>
                <button
                  type="button"
                  onClick={onStartTour}
                  title="Guided Tour of OrgForge"
                  className={
                    tourSeen
                      ? 'text-[#6E7685] underline-offset-2 transition hover:text-[#B8C0CC] hover:underline'
                      : 'rounded-[2px] border border-[#9DA938]/45 bg-[#9DA938]/10 px-1.5 py-px text-[#DCE67A] transition hover:border-[#9DA938] hover:bg-[#9DA938]/25'
                  }
                >
                  TOUR
                </button>
              </div>
              <div className="flex items-baseline gap-2">
                <h1 className="font-display text-xl font-semibold tracking-[0.14em] text-[#ECEEF2] uppercase sm:text-2xl">
                  OrgForge
                </h1>
                <button
                  type="button"
                  onClick={() => setSuiteOpen((o) => !o)}
                  title="Switch OrgForge tool"
                  className="font-display inline-flex items-center gap-1 rounded-[2px] border border-transparent px-1.5 py-0.5 text-sm font-medium tracking-[0.16em] text-[#9DA938] uppercase transition hover:border-[#3B4352] hover:bg-[#17191E]/80"
                >
                  <span>PRODUCTION CENTER</span>
                  <ChevronDown className="h-3.5 w-3.5 text-[#8B929E]" />
                </button>
              </div>

              {suiteOpen && (
                <div className="ref-panel absolute top-full left-0 z-50 mt-2 w-64 overflow-hidden shadow-2xl">
                  <div className="ref-strip">
                    <span>// SWITCH ORGFORGE TOOL</span>
                  </div>
                  <div className="divide-y divide-[#262C36] bg-[#14161B]">
                    <div className="flex items-center justify-between bg-[#1D2027]/80 px-3 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <Hammer className="h-4 w-4 text-[#9DA938]" />
                        <div>
                          <div className="font-display text-xs font-semibold tracking-wider text-[#ECEEF2] uppercase">
                            Production Center
                          </div>
                          <div className="font-mono-tech text-[9px] text-[#9DA938]">
                            ACTIVE MODULE
                          </div>
                        </div>
                      </div>
                    </div>

                    {onSwitchToPlanner ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSuiteOpen(false);
                          onSwitchToPlanner();
                        }}
                        className="flex w-full items-center justify-between px-3 py-2.5 text-left transition hover:bg-[#1D2027]"
                      >
                        <div className="flex items-center gap-2.5">
                          <CalendarRange className="h-4 w-4 text-[#C86428]" />
                          <div>
                            <div className="font-display text-xs font-semibold tracking-wider text-[#E6E8EC] uppercase">
                              Ops Planner
                            </div>
                            <div className="font-mono-tech text-[9px] text-[#8B929E]">
                              Events, fleet tableau &amp; crew signups
                            </div>
                          </div>
                        </div>
                      </button>
                    ) : (
                      <a
                        href={plannerUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => setSuiteOpen(false)}
                        className="flex items-center justify-between px-3 py-2.5 transition hover:bg-[#1D2027]"
                      >
                        <div className="flex items-center gap-2.5">
                          <CalendarRange className="h-4 w-4 text-[#C86428]" />
                          <div>
                            <div className="font-display text-xs font-semibold tracking-wider text-[#E6E8EC] uppercase">
                              Ops Planner
                            </div>
                            <div className="font-mono-tech text-[9px] text-[#8B929E]">
                              Events, fleet tableau &amp; crew signups
                            </div>
                          </div>
                        </div>
                        <ExternalLink className="h-3.5 w-3.5 text-[#6E7685]" />
                      </a>
                    )}

                    <div className="flex items-center gap-2.5 px-3 py-2 opacity-50">
                      <LayoutGrid className="h-4 w-4 text-[#6E7685]" />
                      <div>
                        <div className="font-display text-xs font-semibold tracking-wider text-[#8B929E] uppercase">
                          OrgForge Hub
                        </div>
                        <div className="font-mono-tech text-[9px] text-[#6E7685]">
                          Launcher home (coming soon)
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Outlined Burnt-Orange Station / Org Selector (pixel-centered) */}
            {user && !user.banned && memberOrgs.length > 0 && (
              <div className="ref-selector flex h-9 items-center gap-1.5 px-2.5 text-xs">
                <div className="relative flex h-6 items-center">
                  <select
                    aria-label="Active Org"
                    value={activeOrgId}
                    onChange={(e) => onSwitchOrg(e.target.value)}
                    className="font-display h-6 cursor-pointer appearance-none bg-transparent pr-5 text-xs font-semibold tracking-[0.08em] text-[#E6E8EC] uppercase focus:outline-none"
                  >
                    {memberOrgs.map((org) => (
                      <option key={org.id} value={org.id} className="bg-[#121316] text-[#E6E8EC]">
                        {org.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-0.5 h-3.5 w-3.5 text-[#C86428]" />
                </div>
                <button
                  type="button"
                  onClick={onOpenOrgModal}
                  title="Join or create another org"
                  className="flex h-6 w-6 items-center justify-center rounded-[2px] border border-[#3B4352] bg-[#1C2028] text-[#B8C0CC] hover:border-[#9DA938] hover:text-[#9DA938]"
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
                  className={`flex h-6 w-6 items-center justify-center rounded-[2px] border transition ${
                    canManageActiveOrg
                      ? 'border-[#C86428]/50 bg-[#C86428]/15 text-[#F2A679] hover:border-[#C86428]'
                      : 'cursor-not-allowed border-[#2C3340] text-[#525D70] opacity-50'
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
                className="ref-btn-olive font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] tracking-wider uppercase"
              >
                <Building2 className="h-3 w-3" />
                <span>Select Org</span>
              </button>
            )}

            {/* Inline Section Tabs (mirrors Ops Planner's single cohesive header bar) */}
            {!user?.banned && (
              <nav
                aria-label="OrgForge Sections"
                className="hidden items-center gap-1.5 border-l border-[#3B4352]/60 pl-3.5 xl:flex"
              >
                {tabs.map((tab) => {
                  const Icon = tab.icon;
                  const isActive = mode === tab.id;
                  const isTourHighlighted = highlightedTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => onChangeMode(tab.id)}
                      className={`font-mono-tech inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1.5 text-[11px] font-semibold tracking-wider uppercase transition ${
                        isActive
                          ? tab.activeTabClass
                          : 'border-[#2C3340] bg-[#17191E] text-[#B8C0CC] hover:border-[#C86428]/60 hover:text-white'
                      } ${
                        isTourHighlighted
                          ? 'ring-2 ring-[#DCE67A] ring-offset-2 ring-offset-[#121316] shadow-[0_0_20px_rgba(157,169,56,0.45)]'
                          : ''
                      }`}
                    >
                      <Icon
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isActive ? tab.activeIconClass : 'text-[#7C8594]'
                        }`}
                      />
                      <span>{tab.label}</span>
                      {user && memberOrgs.length > 0 && (
                        <span
                          className={`rounded-[2px] px-1.5 py-0.5 text-[9px] font-bold ${
                            isActive
                              ? 'bg-[#121316]/20 text-current'
                              : 'bg-[#262C36] text-[#9DA938]'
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

          {/* Right Telemetry Blocks (modeled on // USER & // FUNDS + Olive corner tile) */}
          <div className="flex flex-wrap items-center gap-3">
            {backendMode === 'local' && (
              <div className="hidden text-right sm:block">
                <div className="font-mono-tech text-[9px] tracking-[0.12em] text-[#8B929E] uppercase">
                  // MODE
                </div>
                <div className="font-mono-tech text-[11px] font-semibold text-[#9DA938] uppercase">
                  LOCAL SIM
                </div>
              </div>
            )}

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
                  className={`relative inline-flex h-8 w-8 items-center justify-center rounded-[2px] border transition ${
                    notifOpen
                      ? 'border-[#9DA938] bg-[#9DA938] text-[#121316]'
                      : unreadCount > 0
                        ? 'border-[#C86428] bg-[#C86428]/20 text-[#F2A679]'
                        : 'border-[#3B4352] bg-[#1C2028] text-[#B8C0CC] hover:border-[#9DA938]'
                  }`}
                >
                  <Bell className="h-3.5 w-3.5" />
                  {unreadCount > 0 && (
                    <span className="font-mono-tech absolute -top-1.5 -right-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-[2px] bg-[#9DA938] px-1 text-[9px] font-bold text-[#121316]">
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="ref-panel absolute right-0 z-50 mt-2 w-80 overflow-hidden shadow-2xl sm:w-96">
                    <div className="ref-strip">
                      <span>// COMMS LOG</span>
                      <div className="flex items-center gap-2.5 text-[10px]">
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={() => onMarkNotificationsRead()}
                            className="inline-flex items-center gap-1 text-[#DCE67A] hover:text-white"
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
                            className="inline-flex items-center gap-0.5 text-[#B8C0CC] hover:text-rose-300"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>CLR</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="max-h-80 divide-y divide-[#2B323E] overflow-y-auto">
                      {notifications.length === 0 ? (
                        <div className="px-4 py-8 text-center font-mono-tech text-[11px] text-[#6E7685]">
                          NO ACTIVE TRANSMISSIONS.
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
                              ? 'text-[#C86428]'
                              : n.kind === 'order_crafted' ||
                                  n.kind === 'order_delivered' ||
                                  n.kind === 'delivery_confirmed'
                                ? 'text-[#9DA938]'
                                : 'text-[#F2A679]';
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
                              className={`flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition hover:bg-[#222630] ${
                                n.read ? 'opacity-60' : 'bg-[#9DA938]/[0.05]'
                              }`}
                            >
                              <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${iconTint}`} />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs leading-snug text-[#E6E8EC]">{n.message}</p>
                                <span className="font-mono-tech mt-0.5 block text-[10px] text-[#6E7685]">
                                  {formatRelativeTime(n.createdAt)}
                                </span>
                              </div>
                              {!n.read && (
                                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-[1px] bg-[#9DA938]" />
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
              <div className="flex items-center gap-2.5">
                <div className="text-right">
                  <div className="font-mono-tech text-[9px] tracking-[0.12em] text-[#8B929E] uppercase">
                    // USER
                  </div>
                  <div className="font-mono-tech flex items-center gap-1.5 text-xs font-semibold text-[#E6E8EC] uppercase">
                    {user.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt={user.username}
                        className="h-3.5 w-3.5 rounded-[2px]"
                      />
                    ) : (
                      <User className="h-3 w-3 text-[#9DA938]" />
                    )}
                    <span>{user.username}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onLogout}
                  title="Sign out"
                  className="ref-btn-olive flex h-8 w-8 items-center justify-center"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : backendMode === 'netlify-wix' ? (
              <a
                href={discordAuthHref}
                className="ref-btn-olive font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] tracking-wider uppercase"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign In</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={onOpenSignInModal}
                className="ref-btn-olive font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] tracking-wider uppercase"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign In</span>
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => onChangeMode('admin')}
                className={`font-mono-tech inline-flex h-8 items-center gap-1 rounded-[2px] border px-2 text-[10px] font-bold tracking-wider uppercase transition ${
                  mode === 'admin'
                    ? 'border-[#963830] bg-[#963830] text-white'
                    : 'border-[#3B4352] bg-[#1C2028] text-[#B8C0CC] hover:border-[#963830]'
                }`}
              >
                <Settings className="h-3 w-3" />
                <span>SYS</span>
              </button>
            )}

            {backendMode === 'local' && onResetDemoData && (
              <button
                type="button"
                onClick={onResetDemoData}
                title="Reset localStorage to initial seed data"
                className="ref-btn-steel inline-flex h-8 w-8 items-center justify-center"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Compact fallback nav row on narrower screens (<xl) */}
        {!user?.banned && (
          <nav
            aria-label="OrgForge Sections"
            className="flex flex-wrap items-center gap-1.5 border-t border-[#3B4352]/50 py-1.5 xl:hidden"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = mode === tab.id;
              const isTourHighlighted = highlightedTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeMode(tab.id)}
                  className={`font-mono-tech inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 text-[10px] font-semibold tracking-wider uppercase transition ${
                    isActive
                      ? tab.activeTabClass
                      : 'border-[#2C3340] bg-[#17191E] text-[#B8C0CC] hover:border-[#C86428]/60 hover:text-white'
                  } ${
                    isTourHighlighted
                      ? 'ring-2 ring-[#DCE67A] ring-offset-2 ring-offset-[#121316] shadow-[0_0_20px_rgba(157,169,56,0.45)]'
                      : ''
                  }`}
                >
                  <Icon
                    className={`h-3 w-3 shrink-0 ${
                      isActive ? tab.activeIconClass : 'text-[#7C8594]'
                    }`}
                  />
                  <span>{tab.label}</span>
                  {user && memberOrgs.length > 0 && (
                    <span
                      className={`rounded-[2px] px-1 py-0.5 text-[9px] font-bold ${
                        isActive ? 'bg-[#121316]/20 text-current' : 'bg-[#262C36] text-[#9DA938]'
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

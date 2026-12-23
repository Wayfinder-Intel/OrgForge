import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Building2,
  CalendarRange,
  CheckCheck,
  ChevronDown,
  LogIn,
  LogOut,
  Plus,
  RotateCcw,
  Settings,
  Shield,
  User,
  Wrench,
} from 'lucide-react';
import { APP_VERSION, GITHUB_FEEDBACK_URL } from '../../components/AboutModal';
import { renderNotifIcon } from '../../components/notifIcon';
import { SuiteSwitcherDropdown } from '../../suite/SuiteSwitcherDropdown';
import type { NotificationKind, OrgSummary, OrgUser } from '../../types/ops';
import { formatRelativeTime } from '../../utils/timeFormat';
import type { PlannerNotification, PlannerTab, PlannerUser } from '../types/planner';

function mapPlannerNotifKind(kind: PlannerNotification['kind']): NotificationKind {
  switch (kind) {
    case 'ship_removed':
    case 'event_cancelled':
      return 'planner_displaced';
    default:
      return 'op_update';
  }
}

interface TopNavProps {
  activeTab: PlannerTab;
  onChangeTab: (tab: PlannerTab) => void;
  currentUser: PlannerUser;
  authUser: OrgUser | null;
  memberOrgs: OrgSummary[];
  activeOrgId: string;
  canManageActiveOrg: boolean;
  demoUsers: PlannerUser[];
  architectUserIds: string[];
  isLiveMode?: boolean;
  onNavigate?: (path: string) => void;
  onSwitchUser: (userId: string) => void;
  onSwitchOrg: (orgId: string) => void;
  onOpenOrgModal: () => void;
  onOpenOrgAdminModal: () => void;
  onOpenOrgsDirectoryModal: () => void;
  onOpenAboutModal: () => void;
  onLogout: () => void;
  notifications: PlannerNotification[];
  onMarkAllRead: () => void;
  onClearNotifications?: () => void;
  onResetDemo: () => void;
  onStartTour: () => void;
  tourSeen?: boolean;
  eventCount: number;
  shipCount: number;
  pendingShipCount: number;
}

export function TopNav({
  activeTab,
  onChangeTab,
  currentUser,
  authUser,
  memberOrgs,
  activeOrgId,
  canManageActiveOrg,
  demoUsers,
  architectUserIds,
  isLiveMode = false,
  onNavigate,
  onSwitchUser,
  onSwitchOrg,
  onOpenOrgModal,
  onOpenOrgAdminModal,
  onOpenOrgsDirectoryModal,
  onOpenAboutModal,
  onLogout,
  notifications,
  onMarkAllRead,
  onClearNotifications,
  onResetDemo,
  onStartTour,
  tourSeen = false,
  eventCount,
  shipCount,
  pendingShipCount,
}: TopNavProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [suiteOpen, setSuiteOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);
  const suiteRef = useRef<HTMLDivElement | null>(null);

  const canEditShips = currentUser.isAdmin || architectUserIds.includes(currentUser.id);
  const userNotifications = notifications.filter((n) => n.userId === currentUser.id);
  const unreadCount = userNotifications.filter((n) => !n.read).length;

  useEffect(() => {
    if (!notifOpen && !suiteOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (notifOpen && notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (suiteOpen && suiteRef.current && !suiteRef.current.contains(e.target as Node)) {
        setSuiteOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [notifOpen, suiteOpen]);

  return (
    <header className="ref-header-bg sticky top-0 z-40 border-b border-[#3B4352]/70 backdrop-blur-md">
      <div className="flex w-full flex-col px-4 sm:px-5">
        {/* Top Station Bar — Exact parity with Production Center */}
        <div className="flex flex-wrap items-center justify-between gap-3 py-2">
          {/* Left: Unified OrgForge Brand + Org Selector + Inline Mode Tabs */}
          <div className="flex flex-wrap items-center gap-3.5">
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
                    OF-{APP_VERSION.toUpperCase()}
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
                  title="Guided Tour of OrgForge Ops Planner"
                  className={
                    tourSeen
                      ? 'text-[#6E7685] underline-offset-2 transition hover:text-[#B8C0CC] hover:underline'
                      : 'rounded-[2px] border border-[#9DA938]/45 bg-[#9DA938]/10 px-1.5 py-px text-[#DCE67A] transition hover:border-[#9DA938] hover:bg-[#9DA938]/25'
                  }
                >
                  TOUR
                </button>
                <span className="text-[#525D70]">·</span>
                <a
                  href={GITHUB_FEEDBACK_URL}
                  target="_blank"
                  rel="noreferrer"
                  title="Report a bug, request a data fix, or share an idea on GitHub"
                  className="text-[#B8C0CC] underline-offset-2 hover:text-[#9DA938] hover:underline"
                >
                  FEEDBACK
                </a>
              </div>

              <div className="flex items-baseline gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate?.('/')}
                  title="Return to OrgForge Hub"
                  className="font-display text-xl font-semibold tracking-[0.14em] text-[#ECEEF2] uppercase transition hover:text-[#DCE67A] sm:text-2xl"
                >
                  OrgForge
                </button>
                <button
                  type="button"
                  onClick={() => setSuiteOpen((o) => !o)}
                  title="Switch OrgForge tool"
                  className="font-display inline-flex items-center gap-1 rounded-[2px] border border-transparent px-1.5 py-0.5 text-sm font-medium tracking-[0.16em] text-[#9DA938] uppercase transition hover:border-[#3B4352] hover:bg-[#17191E]/80"
                >
                  <span>OPS PLANNER</span>
                  <ChevronDown className="h-3.5 w-3.5 text-[#8B929E]" />
                </button>
              </div>

              {suiteOpen && (
                <SuiteSwitcherDropdown
                  activeToolId="planner"
                  onNavigate={(path) => {
                    if (onNavigate) {
                      onNavigate(path);
                    } else {
                      window.location.href = path;
                    }
                  }}
                  onClose={() => setSuiteOpen(false)}
                />
              )}
            </div>

            {/* Inline Primary Mode Tabs (on wide screens; drops below banner on narrower windows) */}
            <nav className="hidden items-center gap-1.5 border-l border-[#3B4352]/60 pl-3.5 xl:flex">
              <button
                type="button"
                onClick={() => onChangeTab('events')}
                className={`font-mono-tech inline-flex items-center gap-2 rounded-[2px] border px-3 py-1.5 text-[11px] font-semibold tracking-wider uppercase transition ${
                  activeTab === 'events'
                    ? 'border-[#9DA938] bg-[#9DA938] text-[#121316]'
                    : 'border-[#2C3340] bg-[#17191E] text-[#B8C0CC] hover:border-[#C86428]/60 hover:text-white'
                }`}
              >
                <CalendarRange className="h-3.5 w-3.5" />
                <span>Operations</span>
                <span
                  className={`rounded-[2px] px-1.5 py-0.5 text-[9px] ${
                    activeTab === 'events'
                      ? 'bg-[#121316]/20 text-[#121316]'
                      : 'bg-[#262C36] text-[#9DA938]'
                  }`}
                >
                  {eventCount}
                </span>
              </button>

              {canEditShips && (
                <button
                  type="button"
                  onClick={() => onChangeTab('ship-editor')}
                  className={`font-mono-tech inline-flex items-center gap-2 rounded-[2px] border px-3 py-1.5 text-[11px] font-semibold tracking-wider uppercase transition ${
                    activeTab === 'ship-editor'
                      ? 'border-[#C86428] bg-[#C86428] text-[#121316]'
                      : 'border-[#2C3340] bg-[#17191E] text-[#B8C0CC] hover:border-[#C86428]/60 hover:text-white'
                  }`}
                >
                  <Wrench className="h-3.5 w-3.5" />
                  <span>{currentUser.isAdmin ? 'Ship Editor' : 'Architect Editor'}</span>
                  <span
                    className={`rounded-[2px] px-1.5 py-0.5 text-[9px] ${
                      activeTab === 'ship-editor'
                        ? 'bg-[#121316]/20 text-[#121316]'
                        : 'bg-[#262C36] text-[#F2A679]'
                    }`}
                  >
                    {shipCount}
                  </span>
                  {pendingShipCount > 0 && (
                    <span
                      className={`rounded-[2px] px-1.5 py-0.5 text-[9px] font-bold ${
                        activeTab === 'ship-editor'
                          ? 'bg-[#121316] text-[#FFD4B8]'
                          : 'bg-[#C86428] text-[#121316]'
                      }`}
                    >
                      {pendingShipCount} PENDING
                    </span>
                  )}
                </button>
              )}
            </nav>
          </div>

          {/* Right: Notifications + Discord Avatar/User + Sign Out (or Local Sim Persona Switcher) */}
          <div className="flex flex-wrap items-center gap-2.5">
            {!isLiveMode && (
              <>
                <div className="hidden text-right lg:block">
                  <div className="font-mono-tech text-[9px] tracking-[0.12em] text-[#8B929E] uppercase">
                    // MODE
                  </div>
                  <div className="font-mono-tech text-[10px] font-semibold text-[#9DA938] uppercase">
                    LOCAL SIM
                  </div>
                </div>

                <div className="ref-selector flex items-center gap-1.5 px-2 py-1">
                  <span className="font-mono-tech text-[9px] text-[#8B929E] uppercase">PILOT:</span>
                  <select
                    aria-label="Simulate signed-in user"
                    value={currentUser.id}
                    onChange={(e) => onSwitchUser(e.target.value)}
                    className="font-mono-tech cursor-pointer bg-transparent text-xs font-semibold text-[#E6E8EC] focus:outline-none"
                  >
                    {demoUsers.map((u) => {
                      const isArch = architectUserIds.includes(u.id);
                      const roleTag = u.isAdmin
                        ? '[ADMIN]'
                        : isArch
                          ? '[ARCHITECT]'
                          : `[${u.orgName ?? 'Guest'}]`;
                      return (
                        <option key={u.id} value={u.id} className="bg-[#121316] text-[#E6E8EC]">
                          {u.username} {roleTag}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </>
            )}

            {/* Outlined Burnt-Orange Org Selector (to the left of notifications) */}
            {authUser && !authUser.banned && memberOrgs.length > 0 && (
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
                  <ChevronDown className="pointer-events-none absolute right-0.5 h-3.5 w-3.5 text-[#8B929E]" />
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
                      ? 'Org Settings (members, invite link, Discord webhook)'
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

            {authUser && !authUser.banned && memberOrgs.length === 0 && (
              <button
                type="button"
                onClick={onOpenOrgModal}
                className="ref-btn-olive font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] tracking-wider uppercase"
              >
                <Building2 className="h-3 w-3" />
                <span>Select Org</span>
              </button>
            )}

            {/* Notifications Bell */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifications"
                className="ref-btn-steel relative flex h-8 w-8 items-center justify-center"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="font-mono-tech absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#C86428] px-1 text-[9px] font-bold text-[#121316]">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="ref-panel absolute right-0 mt-2 w-80 overflow-hidden shadow-2xl">
                  <div className="ref-strip">
                    <span>// ALERTS ({userNotifications.length})</span>
                    <div className="flex items-center gap-2">
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={onMarkAllRead}
                          className="inline-flex items-center gap-1 text-[#9DA938] hover:underline"
                        >
                          <CheckCheck className="h-3 w-3" />
                          READ
                        </button>
                      )}
                      {userNotifications.length > 0 && onClearNotifications && (
                        <button
                          type="button"
                          onClick={onClearNotifications}
                          className="text-[#8B929E] hover:text-white"
                        >
                          CLEAR
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="max-h-72 divide-y divide-[#262C36] overflow-y-auto bg-[#14161B]">
                    {userNotifications.length === 0 ? (
                      <div className="p-4 text-center text-xs text-[#6E7685]">
                        No alerts for {currentUser.username}.
                      </div>
                    ) : (
                      userNotifications.map((n) => (
                        <div
                          key={n.id}
                          className={`flex items-start gap-2.5 p-3 text-xs ${n.read ? 'opacity-65' : 'bg-[#1D2027]/70'}`}
                        >
                          {renderNotifIcon(mapPlannerNotifKind(n.kind), 'mt-0.5 shrink-0')}
                          <div className="min-w-0 flex-1">
                            <div className="font-mono-tech mb-0.5 text-[10px] font-semibold text-[#F2A679] uppercase">
                              {n.eventTitle}
                            </div>
                            <p className="text-[#D3D8E0]">{n.message}</p>
                            <span className="font-mono-tech mt-0.5 block text-[10px] text-[#6E7685]">
                              {formatRelativeTime(n.createdAt)}
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Live Discord User Avatar + Sign Out (identical to Production Center) */}
            {isLiveMode &&
              (authUser ? (
                <div className="flex items-center gap-2.5">
                  <div className="text-right">
                    <div className="font-mono-tech text-[9px] tracking-[0.12em] text-[#8B929E] uppercase">
                      // USER
                    </div>
                    <div className="font-mono-tech flex items-center gap-1.5 text-xs font-semibold text-[#E6E8EC] uppercase">
                      {authUser.avatarUrl ? (
                        <img
                          src={authUser.avatarUrl}
                          alt={authUser.username}
                          className="h-4 w-4 rounded-[2px]"
                        />
                      ) : (
                        <User className="h-3.5 w-3.5 text-[#9DA938]" />
                      )}
                      <span>{authUser.username}</span>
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
              ) : (
                <a
                  href="/api/auth/discord"
                  className="ref-btn-olive font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] tracking-wider uppercase"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Sign In</span>
                </a>
              ))}

            {currentUser.isAdmin && (
              <button
                type="button"
                onClick={() => {
                  if (onNavigate) onNavigate('/production?tab=admin');
                  else window.location.href = '/production?tab=admin';
                }}
                title="System Administrator Console"
                className="font-mono-tech inline-flex h-8 items-center gap-1 rounded-[2px] border border-[#3B4352] bg-[#1C2028] px-2 text-[10px] font-bold tracking-wider text-[#B8C0CC] uppercase transition hover:border-[#963830] hover:text-white"
              >
                <Settings className="h-3 w-3" />
                <span>SYS</span>
              </button>
            )}

            {!isLiveMode && (
              <button
                type="button"
                onClick={onResetDemo}
                title="Reset local sim data"
                className="ref-btn-steel flex h-8 w-8 items-center justify-center"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Compact nav row below the header bar on narrower windows */}
        <nav className="flex items-center gap-1.5 border-t border-[#2A303B]/80 py-1.5 xl:hidden">
          <button
            type="button"
            onClick={() => onChangeTab('events')}
            className={`font-mono-tech inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 text-[10px] font-semibold uppercase ${
              activeTab === 'events'
                ? 'border-[#9DA938] bg-[#9DA938] text-[#121316]'
                : 'border-[#2C3340] bg-[#17191E] text-[#B8C0CC]'
            }`}
          >
            <CalendarRange className="h-3 w-3" />
            Operations ({eventCount})
          </button>
          {canEditShips ? (
            <button
              type="button"
              onClick={() => onChangeTab('ship-editor')}
              className={`font-mono-tech inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 text-[10px] font-semibold uppercase ${
                activeTab === 'ship-editor'
                  ? 'border-[#C86428] bg-[#C86428] text-[#121316]'
                  : 'border-[#2C3340] bg-[#17191E] text-[#B8C0CC]'
              }`}
            >
              <Wrench className="h-3 w-3" />
              Ship Editor ({pendingShipCount} pending)
            </button>
          ) : (
            <span className="font-mono-tech ml-1 inline-flex items-center gap-1 text-[9px] text-[#6E7685]">
              <Shield className="h-3 w-3" />
              Ops Member
            </span>
          )}
        </nav>
      </div>
    </header>
  );
}

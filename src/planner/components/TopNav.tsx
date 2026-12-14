import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  CalendarRange,
  CheckCheck,
  ChevronDown,
  ExternalLink,
  Hammer,
  LayoutGrid,
  RotateCcw,
  Shield,
  Wrench,
} from 'lucide-react';
import type { PlannerNotification, PlannerTab, PlannerUser } from '../types/planner';

interface TopNavProps {
  activeTab: PlannerTab;
  onChangeTab: (tab: PlannerTab) => void;
  currentUser: PlannerUser;
  demoUsers: PlannerUser[];
  architectUserIds: string[];
  isLiveMode?: boolean;
  onSwitchToProduction?: () => void;
  onSwitchUser: (userId: string) => void;
  notifications: PlannerNotification[];
  onMarkAllRead: () => void;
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
  demoUsers,
  architectUserIds,
  isLiveMode = false,
  onSwitchToProduction,
  onSwitchUser,
  notifications,
  onMarkAllRead,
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

  const prodUrl =
    import.meta.env.VITE_ORGFORGE_PRODUCTION_URL ||
    (import.meta.env.DEV ? 'http://localhost:5176/' : 'https://zingy-baklava-9d0342.netlify.app/');

  return (
    <header className="ref-header-bg sticky top-0 z-40 border-b border-[#3B4352]/70 backdrop-blur-md">
      <div className="flex w-full flex-col px-4 sm:px-5">
        {/* Top Station Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 py-2">
          {/* Left: Unified OrgForge Brand + Integrated Module Switcher */}
          <div className="flex items-center gap-4">
            <div className="relative" ref={suiteRef}>
              <div className="font-mono-tech flex items-center gap-2 text-[9px] font-semibold tracking-[0.14em] text-[#D86E58] uppercase">
                <span>// ORGFORGE SUITE</span>
                <span className="rounded-[2px] border border-[#D86E58]/40 bg-[#D86E58]/10 px-1 py-px text-[#F2A679]">
                  OF-V2.0
                </span>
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
                  <span>OPS PLANNER</span>
                  <ChevronDown className="h-3.5 w-3.5 text-[#8B929E]" />
                </button>
              </div>

              {/* Coherent Suite Switcher Dropdown (mirrorable on OrgForge Production) */}
              {suiteOpen && (
                <div className="ref-panel absolute top-full left-0 z-50 mt-2 w-64 overflow-hidden shadow-2xl">
                  <div className="ref-strip">
                    <span>// SWITCH ORGFORGE TOOL</span>
                  </div>
                  <div className="divide-y divide-[#262C36] bg-[#14161B]">
                    <div className="flex items-center justify-between bg-[#1D2027]/80 px-3 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <CalendarRange className="h-4 w-4 text-[#9DA938]" />
                        <div>
                          <div className="font-display text-xs font-semibold tracking-wider text-[#ECEEF2] uppercase">
                            Ops Planner
                          </div>
                          <div className="font-mono-tech text-[9px] text-[#9DA938]">
                            ACTIVE MODULE
                          </div>
                        </div>
                      </div>
                    </div>

                    {onSwitchToProduction ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSuiteOpen(false);
                          onSwitchToProduction();
                        }}
                        className="flex w-full items-center justify-between px-3 py-2.5 text-left transition hover:bg-[#1D2027]"
                      >
                        <div className="flex items-center gap-2.5">
                          <Hammer className="h-4 w-4 text-[#C86428]" />
                          <div>
                            <div className="font-display text-xs font-semibold tracking-wider text-[#E6E8EC] uppercase">
                              Production Center
                            </div>
                            <div className="font-mono-tech text-[9px] text-[#8B929E]">
                              Blueprints, orders &amp; mining bills
                            </div>
                          </div>
                        </div>
                      </button>
                    ) : (
                      <a
                        href={prodUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => setSuiteOpen(false)}
                        className="flex items-center justify-between px-3 py-2.5 transition hover:bg-[#1D2027]"
                      >
                        <div className="flex items-center gap-2.5">
                          <Hammer className="h-4 w-4 text-[#C86428]" />
                          <div>
                            <div className="font-display text-xs font-semibold tracking-wider text-[#E6E8EC] uppercase">
                              Production Center
                            </div>
                            <div className="font-mono-tech text-[9px] text-[#8B929E]">
                              Blueprints, orders &amp; mining bills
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

            {/* Inline Primary Mode Tabs (cleaner, single cohesive bar) */}
            <nav className="ml-2 hidden items-center gap-1.5 border-l border-[#3B4352]/60 pl-4 md:flex">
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

          {/* Right: User Identity (Live Discord or Local Sim Persona Switcher) + Notifications */}
          <div className="flex flex-wrap items-center gap-2">
            {isLiveMode ? (
              <div className="text-right">
                <div className="font-mono-tech text-[9px] tracking-[0.12em] text-[#8B929E] uppercase">
                  // PILOT
                </div>
                <div className="font-mono-tech text-xs font-semibold text-[#E6E8EC] uppercase">
                  {currentUser.username}
                </div>
              </div>
            ) : (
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
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={onMarkAllRead}
                        className="inline-flex items-center gap-1 text-[#9DA938] hover:underline"
                      >
                        <CheckCheck className="h-3 w-3" />
                        MARK READ
                      </button>
                    )}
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
                          className={`p-3 text-xs ${n.read ? 'opacity-65' : 'bg-[#1D2027]/70'}`}
                        >
                          <div className="font-mono-tech mb-0.5 text-[10px] font-semibold text-[#F2A679] uppercase">
                            {n.eventTitle}
                          </div>
                          <p className="text-[#D3D8E0]">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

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

        {/* Mobile-only compact nav bar */}
        <nav className="flex items-center gap-1.5 border-t border-[#2A303B]/80 py-1.5 md:hidden">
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

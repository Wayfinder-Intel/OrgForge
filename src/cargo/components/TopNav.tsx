import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BookmarkCheck,
  Building2,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  Copy,
  Hammer,
  Hand,
  LogIn,
  LogOut,
  Plus,
  Settings,
  Trash2,
  User,
  UserPlus,
} from 'lucide-react';
import type { OrgSummary, OrgUser, UserNotification } from '../../types/ops';
import type { StoreBackendMode } from '../../data/wixStore';
import { APP_VERSION, GITHUB_FEEDBACK_URL } from '../../components/AboutModal';
import { SuiteSwitcherDropdown } from '../../suite/SuiteSwitcherDropdown';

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

function renderNotifIcon(kind: UserNotification['kind']) {
  switch (kind) {
    case 'order_claimed':
      return <Hand className="h-3.5 w-3.5 text-[#9DA938]" />;
    case 'order_crafted':
      return <Hammer className="h-3.5 w-3.5 text-[#F2A679]" />;
    case 'order_delivered':
      return <CheckCircle2 className="h-3.5 w-3.5 text-[#DCE67A]" />;
    case 'wishlist_unlocked':
      return <BookmarkCheck className="h-3.5 w-3.5 text-[#DCE67A]" />;
    default:
      return <Bell className="h-3.5 w-3.5 text-[#8B929E]" />;
  }
}

interface CargoTopNavProps {
  user: OrgUser | null;
  isAdmin?: boolean;
  memberOrgs: OrgSummary[];
  activeOrgId: string;
  canManageActiveOrg: boolean;
  backendMode: StoreBackendMode;
  notifications: UserNotification[];
  contractCount: number;
  copiedBrief: boolean;
  tourSeen?: boolean;
  onStartTour: () => void;
  onCopyBrief: () => void;
  onClearAll: () => void;
  onNavigate: (path: string) => void;
  onSwitchOrg: (orgId: string) => void;
  onOpenOrgModal: () => void;
  onOpenOrgAdminModal: () => void;
  onOpenOrgsDirectoryModal: () => void;
  onOpenSignInModal: () => void;
  onOpenAboutModal: () => void;
  onLogout: () => void;
  onMarkNotificationsRead: () => void;
  onClearNotifications: () => void;
}

export function CargoTopNav({
  user,
  isAdmin = false,
  memberOrgs,
  activeOrgId,
  canManageActiveOrg,
  backendMode,
  notifications,
  contractCount,
  copiedBrief,
  tourSeen = false,
  onStartTour,
  onCopyBrief,
  onClearAll,
  onNavigate,
  onSwitchOrg,
  onOpenOrgModal,
  onOpenOrgAdminModal,
  onOpenOrgsDirectoryModal,
  onOpenSignInModal,
  onOpenAboutModal,
  onLogout,
  onMarkNotificationsRead,
  onClearNotifications,
}: CargoTopNavProps) {
  const [suiteOpen, setSuiteOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const suiteRef = useRef<HTMLDivElement | null>(null);
  const notifRef = useRef<HTMLDivElement | null>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const discordLoginHref = `/api/auth/discord?returnTo=${encodeURIComponent(
    `${window.location.pathname}${window.location.search}`,
  )}`;

  useEffect(() => {
    if (!suiteOpen && !notifOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (suiteOpen && suiteRef.current && !suiteRef.current.contains(e.target as Node)) {
        setSuiteOpen(false);
      }
      if (notifOpen && notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [suiteOpen, notifOpen]);

  return (
    <header className="ref-header-bg sticky top-0 z-40 border-b border-[#3B4352]/70 backdrop-blur-md">
      <div className="flex w-full flex-col px-4 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3 py-2">
          {/* Left: Unified OrgForge Brand + Module Switcher + Inline Cargo Actions */}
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
                  title="Guided Tour of Cargo Route Planner"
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
                  onClick={() => onNavigate('/')}
                  title="Back to OrgForge Suite Hub"
                  className="font-display text-xl font-semibold tracking-[0.14em] text-[#ECEEF2] uppercase transition hover:text-[#DCE67A] sm:text-2xl"
                >
                  OrgForge
                </button>
                <button
                  type="button"
                  onClick={() => setSuiteOpen((o) => !o)}
                  title="Switch OrgForge module"
                  className="font-display inline-flex items-center gap-1 rounded-[2px] border border-transparent px-1.5 py-0.5 text-sm font-medium tracking-[0.16em] text-[#DCE67A] uppercase transition hover:border-[#3B4352] hover:bg-[#17191E]/80"
                >
                  <span>CARGO</span>
                  <ChevronDown className="h-3.5 w-3.5 text-[#8B929E]" />
                </button>
              </div>

              {suiteOpen && (
                <SuiteSwitcherDropdown
                  activeToolId="cargo"
                  onNavigate={onNavigate}
                  onClose={() => setSuiteOpen(false)}
                />
              )}
            </div>

            {/* Inline Cargo Toolbar */}
            {contractCount > 0 && (
              <div className="hidden items-center gap-1.5 border-l border-[#3B4352]/60 pl-3.5 lg:flex">
                <button
                  type="button"
                  onClick={onCopyBrief}
                  className="ref-btn-steel font-display inline-flex items-center gap-1.5 px-3 py-1.5 text-xs tracking-[0.09em] uppercase"
                >
                  {copiedBrief ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#DCE67A]" />
                      <span>Copied Brief</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Discord Brief</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onClearAll}
                  className="ref-btn-crimson font-display inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs tracking-[0.09em] uppercase"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear</span>
                </button>
              </div>
            )}
          </div>

          {/* Right: Org Selector + Comms Bell + User Chip */}
          <div className="flex flex-wrap items-center gap-2">
            {user && !user.banned && memberOrgs.length > 0 && (
              <div className="ref-selector flex h-9 items-center gap-1.5 px-2.5 text-xs">
                <Building2 className="h-3.5 w-3.5 shrink-0 text-[#8B929E]" />
                <div className="relative flex h-6 items-center">
                  <select
                    aria-label="Active Org"
                    value={activeOrgId}
                    onChange={(e) => onSwitchOrg(e.target.value)}
                    className="font-display h-6 cursor-pointer appearance-none bg-transparent pr-5 text-xs font-semibold tracking-[0.08em] text-[#E6E8EC] uppercase focus:outline-none"
                  >
                    {memberOrgs.map((org) => (
                      <option key={org.id} value={org.id} className="bg-[#17191E] text-[#E6E8EC]">
                        {org.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-0.5 h-3.5 w-3.5 text-[#8B929E]" />
                </div>
                <button
                  type="button"
                  onClick={onOpenOrgModal}
                  title="Join or Create Org"
                  className="ml-0.5 rounded-[2px] border border-[#3B4352] bg-[#1E222B] p-1 text-[#B8C0CC] transition hover:border-[#9DA938] hover:text-[#DCE67A]"
                >
                  <Plus className="h-3 w-3" />
                </button>
                {canManageActiveOrg && (
                  <button
                    type="button"
                    onClick={onOpenOrgAdminModal}
                    title="Org Admin Settings"
                    className="rounded-[2px] border border-[#3B4352] bg-[#1E222B] p-1 text-[#B8C0CC] transition hover:border-[#C86428] hover:text-[#F2A679]"
                  >
                    <Settings className="h-3 w-3" />
                  </button>
                )}
              </div>
            )}

            {user && !user.banned && memberOrgs.length === 0 && (
              <button
                type="button"
                onClick={onOpenOrgModal}
                className="ref-btn-olive font-mono-tech inline-flex h-9 items-center gap-1.5 px-3 text-[11px] uppercase"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Join / Create Org
              </button>
            )}

            {/* Comms Bell */}
            {user && !user.banned && (
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => setNotifOpen((o) => !o)}
                  aria-label="Comms Log Notifications"
                  className="relative flex h-9 w-9 items-center justify-center rounded-[2px] border border-[#3B4352] bg-[#17191E] text-[#B8C0CC] transition hover:border-[#89A7C7] hover:text-white"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="font-mono-tech absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-[2px] bg-[#C86428] px-1 text-[9px] font-bold text-[#121316]">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="ref-panel absolute top-full right-0 z-50 mt-2 w-80 overflow-hidden shadow-2xl sm:w-96">
                    <div className="ref-strip">
                      <span>// COMMS LOG ({notifications.length})</span>
                      <div className="flex items-center gap-2">
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={onMarkNotificationsRead}
                            className="inline-flex items-center gap-1 text-[9px] text-[#DCE67A] hover:underline"
                          >
                            <CheckCheck className="h-3 w-3" />
                            READ
                          </button>
                        )}
                        {notifications.length > 0 && (
                          <button
                            type="button"
                            onClick={onClearNotifications}
                            className="inline-flex items-center gap-1 text-[9px] text-[#F09A93] hover:underline"
                          >
                            <Trash2 className="h-3 w-3" />
                            CLR
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="max-h-80 divide-y divide-[#242934] overflow-y-auto bg-[#14161B]">
                      {notifications.length === 0 ? (
                        <div className="font-mono-tech p-5 text-center text-[11px] text-[#6E7685]">
                          No comms transmissions yet.
                        </div>
                      ) : (
                        notifications.slice(0, 20).map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              setNotifOpen(false);
                              if (
                                (n.kind === 'admin_user_signup' || n.kind === 'admin_org_created') &&
                                isAdmin
                              ) {
                                onNavigate('/production?tab=admin');
                              }
                            }}
                            className={`flex w-full items-start gap-2.5 px-3 py-2.5 text-left text-xs transition hover:bg-[#222630] ${
                              n.read ? 'opacity-65' : 'bg-[#1A1D24]'
                            }`}
                          >
                            <div className="mt-0.5 shrink-0">{renderNotifIcon(n.kind)}</div>
                            <div className="min-w-0 flex-1">
                              <p className="leading-snug text-[#E6E8EC]">{n.message}</p>
                              <span className="font-mono-tech mt-0.5 block text-[10px] text-[#6E7685]">
                                {formatRelativeTime(n.createdAt)}
                              </span>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* User Chip or Sign In */}
            {user ? (
              <div className="flex items-center gap-1.5">
                <div className="flex h-9 items-center gap-2 rounded-[2px] border border-[#3B4352]/80 bg-[#14161B]/90 px-2.5">
                  {user.avatarUrl ? (
                    <img
                      src={user.avatarUrl}
                      alt={user.username}
                      className="h-5 w-5 rounded-full object-cover"
                    />
                  ) : (
                    <User className="h-3.5 w-3.5 text-[#9DA938]" />
                  )}
                  <span className="font-mono-tech max-w-[115px] truncate text-[11px] font-medium text-[#E6E8EC]">
                    {user.username}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onLogout}
                  title="Sign Out"
                  className="ref-btn-steel inline-flex h-9 items-center justify-center px-2.5 text-xs"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : backendMode === 'netlify-wix' ? (
              <a
                href={discordLoginHref}
                className="ref-btn-olive font-display inline-flex h-9 items-center gap-1.5 px-3.5 text-xs tracking-[0.12em] uppercase"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign In with Discord
              </a>
            ) : (
              <button
                type="button"
                onClick={onOpenSignInModal}
                className="ref-btn-olive font-display inline-flex h-9 items-center gap-1.5 px-3.5 text-xs tracking-[0.12em] uppercase"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign In
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => onNavigate('/production?tab=admin')}
                title="System Administrator Console"
                className="font-mono-tech inline-flex h-9 items-center gap-1 rounded-[2px] border border-[#3B4352] bg-[#1C2028] px-2.5 text-[10px] font-bold tracking-wider text-[#B8C0CC] uppercase transition hover:border-[#963830] hover:text-white"
              >
                <Settings className="h-3 w-3" />
                <span>SYS</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile / Compact Action Row */}
        {contractCount > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-[#3B4352]/40 py-2 lg:hidden">
            <button
              type="button"
              onClick={onCopyBrief}
              className="ref-btn-steel font-display inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] tracking-[0.09em] uppercase"
            >
              {copiedBrief ? <Check className="h-3 w-3 text-[#DCE67A]" /> : <Copy className="h-3 w-3" />}
              {copiedBrief ? 'Copied' : 'Discord Brief'}
            </button>
            <button
              type="button"
              onClick={onClearAll}
              className="ref-btn-crimson font-display inline-flex items-center gap-1 px-2 py-1 text-[11px] tracking-[0.09em] uppercase"
            >
              <Trash2 className="h-3 w-3" />
              Clear
            </button>
          </div>
        )}
      </div>
    </header>
  );
}

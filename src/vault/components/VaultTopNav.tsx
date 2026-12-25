import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Building2,
  CheckCheck,
  ChevronDown,
  LogIn,
  LogOut,
  Plus,
  Settings,
  Trash2,
  User,
  UserPlus,
} from 'lucide-react';
import { APP_VERSION, GITHUB_FEEDBACK_URL } from '../../components/AboutModal';
import { renderNotifIcon } from '../../components/notifIcon';
import type { StoreBackendMode } from '../../data/wixStore';
import { SuiteSwitcherDropdown } from '../../suite/SuiteSwitcherDropdown';
import type { OrgSummary, OrgUser, UserNotification } from '../../types/ops';
import { formatRelativeTime } from '../../utils/timeFormat';

interface VaultTopNavProps {
  user: OrgUser | null;
  isAdmin?: boolean;
  memberOrgs: OrgSummary[];
  activeOrgId: string;
  canManageActiveOrg: boolean;
  backendMode: StoreBackendMode;
  notifications: UserNotification[];
  lotCount: number;
  syncedToCloud: boolean;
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

export function VaultTopNav({
  user,
  isAdmin = false,
  memberOrgs,
  activeOrgId,
  canManageActiveOrg,
  backendMode,
  notifications,
  lotCount,
  syncedToCloud,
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
}: VaultTopNavProps) {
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
    <header className="ref-header-bar sticky top-0 z-40">
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6">
        {/* Left: Brand & Suite Switcher */}
        <div className="flex items-center gap-3">
          <div className="relative" ref={suiteRef}>
            <div className="flex flex-col">
              <div className="font-mono-tech flex items-center gap-1.5 text-[9px] tracking-[0.14em] text-[#B8C0CC] uppercase">
                <button
                  type="button"
                  onClick={() => onNavigate('/')}
                  className="text-[#C86428] transition hover:text-[#F2A679]"
                >
                  // ORGFORGE SUITE
                </button>
                <button
                  type="button"
                  onClick={onOpenAboutModal}
                  className="rounded-[2px] border border-[#525D70] bg-[#1C2028] px-1 py-px text-[8px] font-bold text-[#DCE67A] transition hover:border-[#9DA938]"
                  title="About OrgForge & Release Notes"
                >
                  {APP_VERSION}
                </button>
                <span>·</span>
                <button
                  type="button"
                  onClick={onOpenOrgsDirectoryModal}
                  className="transition hover:text-white"
                >
                  ORGS
                </button>
                <span>·</span>
                <a
                  href={GITHUB_FEEDBACK_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="transition hover:text-white"
                  title="Report a bug or suggest a feature on GitHub"
                >
                  FEEDBACK
                </a>
              </div>

              <button
                type="button"
                onClick={() => setSuiteOpen((v) => !v)}
                className="group mt-0.5 flex items-baseline gap-2 text-left"
                title="Switch OrgForge module"
              >
                <span className="font-display text-lg font-semibold tracking-[0.16em] text-[#F0F2F5] uppercase">
                  ORGFORGE
                </span>
                <span className="font-mono-tech flex items-center gap-1 text-[11px] font-semibold tracking-[0.14em] text-[#F2A679] uppercase">
                  MATERIAL VAULT
                  <ChevronDown
                    className={`h-3 w-3 transition-transform ${suiteOpen ? 'rotate-180' : ''}`}
                  />
                </span>
              </button>
            </div>

            {suiteOpen && (
              <SuiteSwitcherDropdown
                activeToolId="vault"
                onNavigate={onNavigate}
                onClose={() => setSuiteOpen(false)}
              />
            )}
          </div>

          <div className="hidden h-7 w-px bg-[#2B323E] md:block" />

          <div className="hidden items-center gap-2 md:flex">
            <span className="font-mono-tech rounded-[2px] border border-[#3B4352] bg-[#17191E] px-2 py-1 text-[10px] tracking-wider text-[#B8C0CC] uppercase">
              {lotCount} {lotCount === 1 ? 'LOT' : 'LOTS'}
            </span>
            <span
              className={`font-mono-tech rounded-[2px] border px-2 py-1 text-[10px] tracking-wider uppercase ${
                syncedToCloud
                  ? 'border-[#9DA938]/50 bg-[#9DA938]/12 text-[#DCE67A]'
                  : 'border-[#3B4352] bg-[#17191E] text-[#8B929E]'
              }`}
              title={
                syncedToCloud
                  ? 'Personal vault synced to your OrgForge account'
                  : 'Saved locally in your browser (sign in to sync across devices)'
              }
            >
              {syncedToCloud ? 'CLOUD SYNCED' : 'LOCAL VAULT'}
            </span>
          </div>
        </div>

        {/* Right: Org switcher, Bell, User & SYS */}
        <div className="flex flex-wrap items-center gap-2">
          {user && (
            <div className="flex items-center rounded-[2px] border border-[#3B4352] bg-[#17191E]">
              <div className="flex items-center gap-1.5 px-2 py-1.5">
                <Building2 className="h-3.5 w-3.5 text-[#8B929E]" />
                {memberOrgs.length > 0 ? (
                  <select
                    aria-label="Active organization"
                    value={activeOrgId}
                    onChange={(e) => onSwitchOrg(e.target.value)}
                    className="font-mono-tech bg-transparent pr-1 text-[10px] font-bold tracking-wider text-[#E6E8EC] uppercase focus:outline-none"
                  >
                    {memberOrgs.map((org) => (
                      <option key={org.id} value={org.id} className="bg-[#17191E] text-[#E6E8EC]">
                        {org.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="font-mono-tech text-[10px] text-[#8B929E] uppercase">
                    NO ORG
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onOpenOrgModal}
                title="Join or create an organization"
                className="border-l border-[#2B323E] p-1.5 text-[#8B929E] transition hover:bg-[#1E222B] hover:text-white"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              {canManageActiveOrg && (
                <button
                  type="button"
                  onClick={onOpenOrgAdminModal}
                  title="Manage active organization"
                  className="border-l border-[#2B323E] p-1.5 text-[#8B929E] transition hover:bg-[#1E222B] hover:text-white"
                >
                  <Settings className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Notifications Bell */}
          {user && (
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => {
                  const next = !notifOpen;
                  setNotifOpen(next);
                  if (next && unreadCount > 0) onMarkNotificationsRead();
                }}
                aria-label="Comms log notifications"
                className="relative flex h-8 w-8 items-center justify-center rounded-[2px] border border-[#3B4352] bg-[#17191E] text-[#B8C0CC] transition hover:border-[#525D70] hover:text-white"
              >
                <Bell className="h-3.5 w-3.5" />
                {unreadCount > 0 && (
                  <span className="font-mono-tech absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#C86428] px-1 text-[9px] font-bold text-[#121316]">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="ref-panel absolute top-full right-0 z-50 mt-2 w-80 overflow-hidden shadow-2xl">
                  <div className="ref-strip">
                    <span>// COMMS LOG</span>
                    <div className="flex items-center gap-2">
                      {notifications.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={onMarkNotificationsRead}
                            title="Mark all read"
                            className="text-[#8B929E] hover:text-white"
                          >
                            <CheckCheck className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={onClearNotifications}
                            title="Clear all notifications"
                            className="text-[#8B929E] hover:text-[#FF8A80]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="max-h-80 divide-y divide-[#242A34] overflow-y-auto bg-[#14161B]">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-center font-mono-tech text-[10px] tracking-wider text-[#6E7685] uppercase">
                        No recent alerts.
                      </div>
                    ) : (
                      notifications.map((n) => {
                        const isSysNotif =
                          n.kind === 'admin_user_signup' || n.kind === 'admin_org_created';
                        return (
                          <div
                            key={n.id}
                            onClick={() => {
                              if (isSysNotif) {
                                setNotifOpen(false);
                                onNavigate('/production?tab=admin');
                              }
                            }}
                            className={`flex items-start gap-2.5 px-3 py-2.5 text-xs ${
                              isSysNotif ? 'cursor-pointer hover:bg-[#1E222B]' : ''
                            } ${n.read ? 'text-[#8B929E]' : 'bg-[#1A1E26] text-[#E6E8EC]'}`}
                          >
                            <span className="mt-0.5 shrink-0">{renderNotifIcon(n.kind)}</span>
                            <div className="min-w-0 flex-1">
                              <p className="leading-snug">{n.message}</p>
                              <p className="font-mono-tech mt-0.5 text-[9px] text-[#6E7685]">
                                {formatRelativeTime(n.createdAt)}
                              </p>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Sign In / User Chip */}
          {user ? (
            <div className="flex items-center rounded-[2px] border border-[#3B4352] bg-[#17191E]">
              <div className="flex items-center gap-1.5 px-2.5 py-1.5">
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.username}
                    className="h-4 w-4 rounded-full border border-[#525D70] object-cover"
                  />
                ) : (
                  <User className="h-3.5 w-3.5 text-[#9DA938]" />
                )}
                <span className="font-mono-tech max-w-[110px] truncate text-[10px] font-bold tracking-wider text-[#E6E8EC]">
                  {user.username}
                </span>
              </div>
              <button
                type="button"
                onClick={onLogout}
                title="Sign out"
                className="border-l border-[#2B323E] p-1.5 text-[#8B929E] transition hover:bg-[#1E222B] hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : backendMode === 'netlify-wix' ? (
            <a
              href={discordLoginHref}
              className="ref-btn-olive font-mono-tech inline-flex h-8 items-center gap-1.5 px-3 text-[10px] tracking-wider uppercase"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Sign In</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={onOpenSignInModal}
              className="ref-btn-olive font-mono-tech inline-flex h-8 items-center gap-1.5 px-3 text-[10px] tracking-wider uppercase"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Sign In</span>
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={() => onNavigate('/production?tab=admin')}
              title="System Administrator Console"
              className="font-mono-tech inline-flex h-8 items-center gap-1 rounded-[2px] border border-[#3B4352] bg-[#1C2028] px-2 text-[10px] font-bold tracking-wider text-[#B8C0CC] uppercase transition hover:border-[#963830] hover:text-white"
            >
              <Settings className="h-3 w-3" />
              <span>SYS</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bell,
  Bookmark,
  BookmarkCheck,
  Building2,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  Hammer,
  Hand,
  Link2,
  Loader2,
  LogIn,
  LogOut,
  Plus,
  Settings,
  ShieldBan,
  ThumbsUp,
  Trash2,
  User,
  UserPlus,
  Users,
} from 'lucide-react';
import { AboutModal, APP_VERSION, GITHUB_FEEDBACK_URL } from '../components/AboutModal';
import { AuthOrgGate } from '../components/AuthOrgGate';
import { OrgAdminModal } from '../components/OrgAdminModal';
import { OrgsDirectoryModal } from '../components/OrgsDirectoryModal';
import {
  clearNotifications,
  createOrg,
  getAuthSession,
  getStoreMode,
  joinOrg,
  joinOrgByInvite,
  logoutSession,
  markNotificationsRead,
  registerUser,
  setLocalIsAdmin,
  switchOrg,
} from '../data/wixStore';
import type { AuthSession } from '../types/ops';
import { fetchHubTelemetry } from './hubTelemetry';
import { SuiteSwitcherDropdown, ToolIcon } from './SuiteSwitcherDropdown';
import { ORGFORGE_TOOLS, TOOL_ACCENT_STYLES, type OrgForgeTool, type ToolTelemetry } from './tools';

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

interface HubPageProps {
  onNavigate: (path: string) => void;
}

function ToolLauncherCard({
  tool,
  telemetry,
  loadingTelemetry,
  showTelemetry,
  onLaunch,
}: {
  tool: OrgForgeTool;
  telemetry: ToolTelemetry | null;
  loadingTelemetry: boolean;
  showTelemetry: boolean;
  onLaunch: () => void;
}) {
  const styles = TOOL_ACCENT_STYLES[tool.accent];

  return (
    <article
      onClick={onLaunch}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onLaunch();
        }
      }}
      role="button"
      tabIndex={0}
      className={`ref-panel group relative flex cursor-pointer flex-col overflow-hidden transition duration-150 ${styles.borderHoverClass} hover:bg-[#1A1D24] focus:outline-none focus-visible:ring-1 focus-visible:ring-[#9DA938]`}
    >
      {/* Signature Refinery Section Strip */}
      <div className="ref-strip">
        <span className="flex items-center gap-2">
          <span>
            // {tool.code} · {tool.moduleTag}
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5 text-[9px] text-[#DCE67A]">
          <span className={`h-1.5 w-1.5 rounded-full ${styles.dotClass}`} />
          ONLINE
        </span>
      </div>

      {/* Diagonal Hatch Accent Bar */}
      <div className={`${styles.hatchClass} h-1.5 w-full opacity-90`} />

      {/* Wireframe Schematic Banner */}
      <div
        className="relative flex h-44 items-center justify-center overflow-hidden border-b border-[#262C36] bg-[#101216] px-3 sm:h-52"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(139,146,158,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(139,146,158,0.06) 1px, transparent 1px)',
          backgroundSize: '18px 18px',
        }}
      >
        {tool.id === 'hangar' ? (
          <div className="relative flex h-full w-full items-center justify-center transition duration-300 group-hover:scale-[1.03]">
            {/* Left smaller escort ship */}
            <img
              src="/wireframes/f8c-lightning.png"
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
              className="absolute bottom-1 left-1 h-28 w-auto max-w-[44%] object-contain opacity-80 transition duration-300 group-hover:opacity-100 sm:left-2 sm:h-32"
            />
            {/* Center large flagship */}
            <img
              src={tool.wireframeSrc}
              alt={tool.wireframeAlt}
              loading="lazy"
              decoding="async"
              className="relative z-10 -mt-7 max-h-44 w-auto max-w-[88%] scale-[1.15] object-contain opacity-95 transition duration-300 group-hover:opacity-100"
            />
            {/* Right smaller escort ship */}
            <img
              src="/wireframes/gladius.png"
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
              className="absolute right-1 bottom-1 h-28 w-auto max-w-[42%] object-contain opacity-80 transition duration-300 group-hover:opacity-100 sm:right-2 sm:h-32"
            />
          </div>
        ) : (
          <img
            src={tool.wireframeSrc}
            alt={tool.wireframeAlt}
            loading="lazy"
            decoding="async"
            className={`w-auto object-contain opacity-85 transition duration-300 group-hover:opacity-100 ${
              tool.id === 'production'
                ? 'max-h-48 max-w-[96%] scale-[1.26] group-hover:scale-[1.3]'
                : tool.id === 'planner'
                  ? 'max-h-48 max-w-[96%] scale-[1.32] group-hover:scale-[1.36]'
                  : 'max-h-36 max-w-[82%] group-hover:scale-[1.04]'
            }`}
          />
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#101216] to-transparent" />
        <div className="pointer-events-none absolute top-2.5 left-3 flex items-center gap-1.5">
          <span
            className={`font-mono-tech rounded-[2px] border px-1.5 py-0.5 text-[9px] font-semibold tracking-[0.12em] uppercase ${styles.badgeClass}`}
          >
            {tool.path}
          </span>
        </div>
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col justify-between gap-4 p-4 sm:p-5">
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] border border-[#3B4352]/80 bg-[#121418]">
                <ToolIcon icon={tool.icon} className={`h-4.5 w-4.5 ${styles.iconTextClass}`} />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-lg font-semibold tracking-[0.09em] text-[#ECEEF2] uppercase sm:text-xl">
                  {tool.name}
                </h2>
                <p className="font-mono-tech text-[10px] tracking-[0.08em] text-[#8B929E] uppercase">
                  {tool.shortDescription}
                </p>
              </div>
            </div>
          </div>

          <p className="text-sm leading-relaxed text-[#C4CBD6]">{tool.tagline}</p>

          <ul className="space-y-1.5 pt-0.5 text-xs text-[#9AA3B2]">
            {tool.highlights.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-[1px] ${styles.dotClass}`} />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-3.5">
          {/* Live Org Activity Strip (Option B) — shown when signed in with an active org */}
          {showTelemetry && (
            <div className="rounded-[2px] border border-[#2B323E] bg-[#121419] px-3.5 py-3">
              <div className="font-mono-tech mb-2 flex items-center justify-between gap-2 text-[9px] font-semibold tracking-[0.12em] text-[#8B929E] uppercase">
                <span className="inline-flex items-center gap-1.5">
                  <Activity className={`h-3 w-3 ${styles.iconTextClass}`} />
                  LIVE ORG ACTIVITY
                </span>
                {telemetry?.headline && !loadingTelemetry && (
                  <span className="truncate text-[#C4CBD6] normal-case tracking-normal">
                    {telemetry.headline}
                  </span>
                )}
              </div>

              {loadingTelemetry ? (
                <div className="grid grid-cols-3 gap-2">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-11 animate-pulse rounded-[2px] border border-[#262C36] bg-[#181B22]"
                    />
                  ))}
                </div>
              ) : telemetry && telemetry.stats.length > 0 ? (
                <div className="grid grid-cols-3 gap-2">
                  {telemetry.stats.map((stat) => {
                    const valueColor =
                      stat.tone === 'olive'
                        ? 'text-[#DCE67A]'
                        : stat.tone === 'orange'
                          ? 'text-[#F2A679]'
                          : 'text-[#ECEEF2]';
                    return (
                      <div
                        key={stat.label}
                        className="rounded-[2px] border border-[#262C36] bg-[#161920] px-2.5 py-1.5"
                      >
                        <div className={`font-mono-tech text-base font-bold leading-tight ${valueColor}`}>
                          {stat.value}
                        </div>
                        <div className="font-mono-tech mt-0.5 truncate text-[9px] tracking-[0.06em] text-[#8B929E] uppercase">
                          {stat.label}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="font-mono-tech text-[10px] text-[#6E7685]">
                  Live metrics unavailable — launch module to view.
                </div>
              )}
            </div>
          )}

          {/* Launch CTA */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <span
              className={`${styles.buttonClass} font-display inline-flex w-full items-center justify-center gap-2 px-4 py-2.5 text-xs tracking-[0.14em] uppercase`}
            >
              <span>{tool.ctaLabel}</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}

export function HubPage({ onNavigate }: HubPageProps) {
  const [session, setSession] = useState<AuthSession>({
    user: null,
    isAdmin: false,
    memberOrgs: [],
    allOrgs: [],
  });
  const [loadingSession, setLoadingSession] = useState(true);
  const [telemetryByTool, setTelemetryByTool] = useState<Record<string, ToolTelemetry | null>>({});
  const [loadingTelemetry, setLoadingTelemetry] = useState(false);

  const [suiteOpen, setSuiteOpen] = useState(false);
  const suiteRef = useRef<HTMLDivElement | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);

  const [orgModalOpen, setOrgModalOpen] = useState(false);
  const [orgAdminModalOpen, setOrgAdminModalOpen] = useState(false);
  const [orgsDirectoryOpen, setOrgsDirectoryOpen] = useState(false);
  const [signInModalOpen, setSignInModalOpen] = useState(false);
  const [aboutModalOpen, setAboutModalOpen] = useState(false);

  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get('invite')?.trim();
      if (fromUrl) {
        window.sessionStorage.setItem('orgforge_pending_invite', fromUrl);
        return fromUrl;
      }
      return window.sessionStorage.getItem('orgforge_pending_invite');
    } catch {
      return null;
    }
  });
  const [joiningInvite, setJoiningInvite] = useState(false);
  const [inviteNotice, setInviteNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(
    () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const joinedOrg = params.get('joinedOrg')?.trim();
        if (joinedOrg) {
          params.delete('joinedOrg');
          const nextSearch = params.toString();
          window.history.replaceState(
            {},
            '',
            window.location.pathname + (nextSearch ? `?${nextSearch}` : '') + window.location.hash,
          );
          return { type: 'success', text: `Joined ${joinedOrg} via invite link!` };
        }
      } catch {
        // Ignore URL cleanup errors
      }
      return null;
    },
  );

  const backendMode = getStoreMode();
  const activeOrg =
    session.memberOrgs.find((o) => o.id === session.user?.activeOrgId) ??
    session.memberOrgs[0] ??
    null;
  const activeOrgId = activeOrg?.id ?? '';
  const canManageActiveOrg = Boolean(
    session.user &&
      !session.user.banned &&
      activeOrg &&
      (session.isAdmin ||
        activeOrg.ownerDiscordId === session.user.discordId ||
        (activeOrg.adminDiscordIds ?? []).includes(session.user.discordId)),
  );

  const refreshSession = useCallback(async () => {
    try {
      const s = await getAuthSession();
      setSession(s);
    } catch {
      // Keep default signed-out state
    } finally {
      setLoadingSession(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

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

  // Fetch live org telemetry for each tool when signed in with an active org
  useEffect(() => {
    if (loadingSession || !session.user || session.user.banned || !activeOrgId) {
      setTelemetryByTool({});
      setLoadingTelemetry(false);
      return;
    }
    let cancelled = false;
    setLoadingTelemetry(true);
    fetchHubTelemetry(activeOrgId)
      .then((result) => {
        if (!cancelled) setTelemetryByTool(result);
      })
      .finally(() => {
        if (!cancelled) setLoadingTelemetry(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadingSession, session.user, activeOrgId]);

  // Automatically accept ?invite=<code> once signed in
  useEffect(() => {
    if (loadingSession || !pendingInviteCode || !session.user || session.user.banned) return;
    let cancelled = false;
    const code = pendingInviteCode;
    setPendingInviteCode(null);
    setJoiningInvite(true);
    try {
      window.sessionStorage.removeItem('orgforge_pending_invite');
      const url = new URL(window.location.href);
      if (url.searchParams.has('invite')) {
        url.searchParams.delete('invite');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    } catch {
      // Ignore URL cleanup errors
    }

    joinOrgByInvite(code)
      .then(async (res) => {
        if (cancelled) return;
        setInviteNotice({
          type: 'success',
          text: `Joined ${res.org.name} via invite link!`,
        });
        await refreshSession();
      })
      .catch((err) => {
        if (cancelled) return;
        setInviteNotice({
          type: 'error',
          text: err instanceof Error ? err.message : 'Invite link is invalid or expired.',
        });
      })
      .finally(() => {
        if (!cancelled) setJoiningInvite(false);
      });

    return () => {
      cancelled = true;
    };
  }, [loadingSession, pendingInviteCode, session.user, refreshSession]);

  async function handleLocalSignIn(username: string, asAdmin?: boolean) {
    setLocalIsAdmin(Boolean(asAdmin));
    await registerUser(username);
    await refreshSession();
  }

  async function handleJoinOrg(orgId: string, password: string) {
    await joinOrg(orgId, password);
    await refreshSession();
  }

  async function handleCreateOrg(name: string, password: string) {
    await createOrg(name, password);
    await refreshSession();
  }

  async function handleSwitchOrg(orgId: string) {
    await switchOrg(orgId);
    await refreshSession();
  }

  async function handleLogout() {
    await logoutSession();
    setTelemetryByTool({});
    setNotifOpen(false);
    await refreshSession();
  }

  async function handleMarkNotificationsRead(ids?: string[]) {
    const updated = await markNotificationsRead(ids);
    setSession((prev) =>
      prev.user ? { ...prev, user: { ...prev.user, notifications: updated } } : prev,
    );
  }

  async function handleClearNotifications() {
    await clearNotifications();
    setSession((prev) =>
      prev.user ? { ...prev, user: { ...prev.user, notifications: [] } } : prev,
    );
  }

  const notifications = session.user?.notifications ?? [];
  const unreadCount = notifications.filter((n) => !n.read).length;

  const discordLoginHref = pendingInviteCode
    ? `/api/auth/discord?invite=${encodeURIComponent(pendingInviteCode)}`
    : '/api/auth/discord';

  const showTelemetry = Boolean(session.user && !session.user.banned && activeOrgId);
  const gridColsClass =
    ORGFORGE_TOOLS.length >= 5
      ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5'
      : ORGFORGE_TOOLS.length >= 4
        ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4'
        : ORGFORGE_TOOLS.length === 3
          ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
          : 'grid-cols-1 lg:grid-cols-2';

  return (
    <div className="flex min-h-screen flex-col text-[#E6E8EC]">
      {/* Unified Top Station Bar */}
      <header className="ref-header-bg sticky top-0 z-40 border-b border-[#3B4352]/70 backdrop-blur-md">
        <div className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-5">
          {/* Left: Brand + Suite Switcher + Active Org */}
          <div className="flex flex-wrap items-center gap-3.5">
            <div className="relative" ref={suiteRef}>
              <div className="font-mono-tech flex items-center gap-2 text-[9px] font-semibold tracking-[0.14em] text-[#D86E58] uppercase">
                <span>
                  // ORGFORGE SUITE{' '}
                  <button
                    type="button"
                    onClick={() => setAboutModalOpen(true)}
                    title="About OrgForge & Changelog"
                    className="rounded-[2px] border border-[#D86E58]/40 bg-[#D86E58]/10 px-1 py-px text-[#F2A679] transition hover:border-[#9DA938] hover:bg-[#9DA938]/20 hover:text-[#DCE67A]"
                  >
                    OF-{APP_VERSION.toUpperCase()}
                  </button>
                </span>
                <span className="text-[#525D70]">·</span>
                <button
                  type="button"
                  onClick={() => setOrgsDirectoryOpen(true)}
                  title="Browse Orgs on OrgForge"
                  className="text-[#B8C0CC] underline-offset-2 hover:text-[#9DA938] hover:underline"
                >
                  ORGS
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
                <h1 className="font-display text-xl font-semibold tracking-[0.14em] text-[#ECEEF2] uppercase sm:text-2xl">
                  OrgForge
                </h1>
                <button
                  type="button"
                  onClick={() => setSuiteOpen((o) => !o)}
                  title="Switch OrgForge tool"
                  className="font-display inline-flex items-center gap-1 rounded-[2px] border border-transparent px-1.5 py-0.5 text-sm font-medium tracking-[0.16em] text-[#9DA938] uppercase transition hover:border-[#3B4352] hover:bg-[#17191E]/80"
                >
                  <span>SUITE HUB</span>
                  <ChevronDown className="h-3.5 w-3.5 text-[#8B929E]" />
                </button>
              </div>

              {suiteOpen && (
                <SuiteSwitcherDropdown
                  activeToolId="hub"
                  onNavigate={onNavigate}
                  onClose={() => setSuiteOpen(false)}
                />
              )}
            </div>
          </div>

          {/* Right: Org Selector + User Identity / Sign In */}
          <div className="flex flex-wrap items-center gap-2.5">
            {session.user && !session.user.banned && session.memberOrgs.length > 0 && (
              <div className="ref-selector flex h-9 items-center gap-1.5 px-2.5 text-xs">
                <div className="relative flex h-6 items-center">
                  <select
                    aria-label="Active Org"
                    value={activeOrgId}
                    onChange={(e) => void handleSwitchOrg(e.target.value)}
                    className="font-display h-6 cursor-pointer appearance-none bg-transparent pr-5 text-xs font-semibold tracking-[0.08em] text-[#E6E8EC] uppercase focus:outline-none"
                  >
                    {session.memberOrgs.map((org) => (
                      <option key={org.id} value={org.id} className="bg-[#121316] text-[#E6E8EC]">
                        {org.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-0.5 h-3.5 w-3.5 text-[#8B929E]" />
                </div>
                <button
                  type="button"
                  onClick={() => setOrgModalOpen(true)}
                  title="Join or create another org"
                  className="flex h-6 w-6 items-center justify-center rounded-[2px] border border-[#3B4352] bg-[#1C2028] text-[#B8C0CC] hover:border-[#9DA938] hover:text-[#9DA938]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!canManageActiveOrg}
                  onClick={() => setOrgAdminModalOpen(true)}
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

            {session.user && !session.user.banned && session.memberOrgs.length === 0 && (
              <button
                type="button"
                onClick={() => setOrgModalOpen(true)}
                className="ref-btn-olive font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] tracking-wider uppercase"
              >
                <Building2 className="h-3 w-3" />
                <span>Select Org</span>
              </button>
            )}

            {/* Notifications Bell */}
            {session.user && !session.user.banned && (
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  aria-label={
                    unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'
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
                            onClick={() => void handleMarkNotificationsRead()}
                            className="inline-flex items-center gap-1 text-[#DCE67A] hover:text-white"
                          >
                            <CheckCheck className="h-3 w-3" />
                            <span>READ</span>
                          </button>
                        )}
                        {notifications.length > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleClearNotifications()}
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
                        <div className="font-mono-tech px-4 py-8 text-center text-[11px] text-[#6E7685]">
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
                                if (!n.read) void handleMarkNotificationsRead([n.id]);
                                setNotifOpen(false);
                                if (
                                  (n.kind === 'admin_user_signup' || n.kind === 'admin_org_created') &&
                                  session.isAdmin
                                ) {
                                  onNavigate('/production?tab=admin');
                                } else if (n.kind === 'member_joined' && canManageActiveOrg) {
                                  setOrgAdminModalOpen(true);
                                } else if (
                                  n.kind === 'order_claimed' ||
                                  n.kind === 'order_crafted' ||
                                  n.kind === 'order_delivered' ||
                                  n.kind === 'delivery_confirmed' ||
                                  n.kind === 'wishlist_unlocked' ||
                                  n.kind === 'order_wishlisted'
                                ) {
                                  onNavigate('/production');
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
            {loadingSession ? (
              <span className="font-mono-tech inline-flex items-center gap-1.5 text-[10px] tracking-[0.12em] text-[#8B929E] uppercase">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#C86428]" />
                Syncing…
              </span>
            ) : session.user ? (
              <div className="flex items-center gap-2">
                <div className="flex h-9 items-center gap-2 rounded-[2px] border border-[#3B4352]/70 bg-[#14161B]/90 px-2.5">
                  {session.user.avatarUrl ? (
                    <img
                      src={session.user.avatarUrl}
                      alt={session.user.username}
                      loading="lazy"
                      decoding="async"
                      className="h-5 w-5 rounded-full object-cover"
                    />
                  ) : (
                    <User className="h-3.5 w-3.5 text-[#9DA938]" />
                  )}
                  <span className="font-mono-tech max-w-[130px] truncate text-[11px] font-medium text-[#E6E8EC]">
                    {session.user.username}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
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
                onClick={() => setSignInModalOpen(true)}
                className="ref-btn-olive font-display inline-flex h-9 items-center gap-1.5 px-3.5 text-xs tracking-[0.12em] uppercase"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign In
              </button>
            )}

            {session.isAdmin && (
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
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
        {/* Pending Invite / Welcome Notice Banners */}
        {pendingInviteCode && !session.user && (
          <div className="ref-panel flex flex-wrap items-center justify-between gap-3 border-[#9DA938]/50 bg-[#9DA938]/10 px-4 py-3 text-xs text-[#DCE67A]">
            <div className="flex items-center gap-2">
              <Link2 className="h-4 w-4 shrink-0 text-[#9DA938]" />
              <span>
                You opened an <strong>OrgForge Org Invite Link</strong>. Sign in to automatically join
                this org.
              </span>
            </div>
            {backendMode === 'netlify-wix' ? (
              <a
                href={discordLoginHref}
                className="ref-btn-olive font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] tracking-[0.12em] uppercase"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign In with Discord
              </a>
            ) : (
              <button
                type="button"
                onClick={() => setSignInModalOpen(true)}
                className="ref-btn-olive font-mono-tech inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] tracking-[0.12em] uppercase"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign In
              </button>
            )}
          </div>
        )}

        {joiningInvite && (
          <div className="ref-panel flex items-center gap-2 border-[#C86428]/40 bg-[#C86428]/10 px-4 py-3 text-xs text-[#F2A679]">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Joining organization via invite link…</span>
          </div>
        )}

        {inviteNotice && (
          <div
            className={`ref-panel flex items-center justify-between gap-3 px-4 py-3 text-xs ${
              inviteNotice.type === 'success'
                ? 'border-[#9DA938]/50 bg-[#9DA938]/10 text-[#DCE67A]'
                : 'border-[#963830]/60 bg-[#963830]/15 text-[#F29F97]'
            }`}
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{inviteNotice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setInviteNotice(null)}
              className="font-mono-tech text-[10px] tracking-[0.1em] uppercase opacity-75 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {session.user?.banned && (
          <div className="ref-panel flex items-center gap-3 border-[#963830]/70 bg-[#963830]/15 px-4 py-3 text-xs text-[#F29F97]">
            <ShieldBan className="h-4 w-4 shrink-0" />
            <span>
              Your account is currently suspended from OrgForge. Contact a system administrator if
              you believe this is an error.
            </span>
          </div>
        )}

        {/* Command Hero Strip */}
        <section className="ref-panel overflow-hidden">
          <div className="ref-strip">
            <span>// OPERATIONS CONSOLE · SUITE LAUNCHER</span>
            <span className="text-[#DCE67A]">
              {String(ORGFORGE_TOOLS.length).padStart(2, '0')} MODULES ONLINE
            </span>
          </div>

          <div className="flex flex-col justify-between gap-5 p-5 sm:p-6 md:flex-row md:items-center">
            <div className="max-w-2xl space-y-2">
              <h2 className="font-display text-2xl font-semibold tracking-[0.12em] text-[#ECEEF2] uppercase sm:text-3xl">
                OrgForge Operations Suite
              </h2>
              <p className="text-sm leading-relaxed text-[#B4BCC9]">
                Unified Star Citizen org tooling — shared Discord login, multi-org workspaces, and
                Discord webhooks across every module. Select a tool below to get started.
              </p>
            </div>

            {/* Active Org Badge or Visitor Quick Actions */}
            <div className="flex shrink-0 flex-wrap items-center gap-2.5">
              {activeOrg && session.user && !session.user.banned ? (
                <div className="flex items-center gap-3 rounded-[2px] border border-[#3B4352]/80 bg-[#121419] px-3.5 py-2.5">
                  {activeOrg.logoUrl ? (
                    <img
                      src={activeOrg.logoUrl}
                      alt={activeOrg.name}
                      loading="lazy"
                      decoding="async"
                      className="h-9 w-9 rounded-[2px] border border-[#3B4352] object-cover"
                    />
                  ) : (
                    <div className="flex h-9 w-9 items-center justify-center rounded-[2px] border border-[#3B4352] bg-[#1A1D24] text-[#C86428]">
                      <Building2 className="h-4.5 w-4.5" />
                    </div>
                  )}
                  <div>
                    <div className="font-mono-tech text-[9px] tracking-[0.12em] text-[#8B929E] uppercase">
                      ACTIVE ORG
                    </div>
                    <div className="font-display text-sm font-semibold tracking-[0.08em] text-[#ECEEF2] uppercase">
                      {activeOrg.name}
                    </div>
                    {typeof activeOrg.memberCount === 'number' && (
                      <div className="font-mono-tech text-[10px] text-[#9DA938]">
                        {activeOrg.memberCount} member{activeOrg.memberCount === 1 ? '' : 's'}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {!session.user &&
                    (backendMode === 'netlify-wix' ? (
                      <a
                        href={discordLoginHref}
                        className="ref-btn-olive font-display inline-flex items-center gap-2 px-4 py-2.5 text-xs tracking-[0.12em] uppercase"
                      >
                        <LogIn className="h-3.5 w-3.5" />
                        Sign In with Discord
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setSignInModalOpen(true)}
                        className="ref-btn-olive font-display inline-flex items-center gap-2 px-4 py-2.5 text-xs tracking-[0.12em] uppercase"
                      >
                        <LogIn className="h-3.5 w-3.5" />
                        Sign In
                      </button>
                    ))}
                  <button
                    type="button"
                    onClick={() => setOrgsDirectoryOpen(true)}
                    className="ref-btn-steel font-display inline-flex items-center gap-2 px-4 py-2.5 text-xs tracking-[0.12em] uppercase"
                  >
                    <Users className="h-3.5 w-3.5" />
                    Browse Orgs ({session.allOrgs.length})
                  </button>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Scalable Tool Launcher Grid */}
        <section aria-label="OrgForge Tools" className={`grid gap-4 xl:gap-5 ${gridColsClass}`}>
          {ORGFORGE_TOOLS.map((tool) => (
            <ToolLauncherCard
              key={tool.id}
              tool={tool}
              telemetry={telemetryByTool[tool.id] ?? null}
              loadingTelemetry={loadingTelemetry}
              showTelemetry={showTelemetry}
              onLaunch={() => onNavigate(tool.path)}
            />
          ))}
        </section>
      </main>

      {/* Subtle Console Footer */}
      <footer className="border-t border-[#262C36] bg-[#121316]/80 px-4 py-3.5 text-center">
        <div className="font-mono-tech mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 text-[10px] tracking-[0.1em] text-[#6E7685] uppercase">
          <span>ORGFORGE SUITE · {APP_VERSION.toUpperCase()}</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setOrgsDirectoryOpen(true)}
              className="transition hover:text-[#B8C0CC]"
            >
              Orgs Directory
            </button>
            <button
              type="button"
              onClick={() => setAboutModalOpen(true)}
              className="transition hover:text-[#B8C0CC]"
            >
              About &amp; Changelog
            </button>
          </div>
        </div>
      </footer>

      {/* Shared Modals */}
      {signInModalOpen && (
        <AuthOrgGate
          backendMode={backendMode}
          signedInUsername={session.user?.username ?? null}
          allOrgs={session.allOrgs}
          memberOrgIds={session.memberOrgs.map((o) => o.id)}
          isModal
          onClose={() => setSignInModalOpen(false)}
          onLocalSignIn={handleLocalSignIn}
          onJoinOrg={handleJoinOrg}
          onCreateOrg={handleCreateOrg}
        />
      )}

      {orgModalOpen && session.user && (
        <AuthOrgGate
          backendMode={backendMode}
          signedInUsername={session.user.username}
          allOrgs={session.allOrgs}
          memberOrgIds={session.memberOrgs.map((o) => o.id)}
          isModal
          onClose={() => setOrgModalOpen(false)}
          onLocalSignIn={handleLocalSignIn}
          onJoinOrg={handleJoinOrg}
          onCreateOrg={handleCreateOrg}
        />
      )}

      {orgAdminModalOpen && activeOrg && session.user && (
        <OrgAdminModal
          orgId={activeOrg.id}
          orgName={activeOrg.name}
          currentDiscordId={session.user.discordId}
          onClose={() => setOrgAdminModalOpen(false)}
          onOrgUpdated={() => void refreshSession()}
        />
      )}

      {orgsDirectoryOpen && (
        <OrgsDirectoryModal
          orgs={session.allOrgs}
          memberOrgIds={session.memberOrgs.map((o) => o.id)}
          isSignedIn={Boolean(session.user)}
          onClose={() => setOrgsDirectoryOpen(false)}
          onSelectJoinOrg={() => {
            setOrgsDirectoryOpen(false);
            if (session.user) {
              setOrgModalOpen(true);
            } else {
              setSignInModalOpen(true);
            }
          }}
        />
      )}

      {aboutModalOpen && <AboutModal onClose={() => setAboutModalOpen(false)} />}
    </div>
  );
}

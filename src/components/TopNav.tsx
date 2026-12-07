import {
  Bookmark,
  BookOpen,
  Building2,
  LogIn,
  LogOut,
  Pickaxe,
  Plus,
  RotateCcw,
  Settings,
  ShoppingBag,
  User,
  Users,
} from 'lucide-react';
import type { DashboardMode, OrgSummary, OrgUser } from '../types/ops';
import type { StoreBackendMode } from '../data/wixStore';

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
  onOpenSignInModal: () => void;
  onLogout: () => void;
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
  onOpenSignInModal,
  onLogout,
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

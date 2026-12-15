import { useState, type FormEvent } from 'react';
import { Building2, Eye, EyeOff, KeyRound, LogIn, Plus, ShieldCheck, X } from 'lucide-react';
import type { OrgSummary } from '../types/ops';
import type { StoreBackendMode } from '../data/wixStore';

interface AuthOrgGateProps {
  backendMode: StoreBackendMode;
  signedInUsername: string | null;
  allOrgs: OrgSummary[];
  memberOrgIds: string[];
  isModal?: boolean;
  onClose?: () => void;
  onLocalSignIn: (username: string, asAdmin?: boolean) => Promise<void>;
  onJoinOrg: (orgId: string, password: string) => Promise<void>;
  onCreateOrg: (name: string, password: string) => Promise<void>;
}

export function AuthOrgGate({
  backendMode,
  signedInUsername,
  allOrgs,
  memberOrgIds,
  isModal = false,
  onClose,
  onLocalSignIn,
  onJoinOrg,
  onCreateOrg,
}: AuthOrgGateProps) {
  const [localName, setLocalName] = useState('');
  const [localAdmin, setLocalAdmin] = useState(false);

  const joinableOrgs = allOrgs.filter((o) => !memberOrgIds.includes(o.id));
  const [selectedOrgId, setSelectedOrgId] = useState<string>(joinableOrgs[0]?.id ?? '');
  const [joinPassword, setJoinPassword] = useState('');
  const [showJoinPassword, setShowJoinPassword] = useState(false);

  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgPassword, setNewOrgPassword] = useState('');
  const [showCreatePassword, setShowCreatePassword] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveSelectedOrgId = joinableOrgs.some((o) => o.id === selectedOrgId)
    ? selectedOrgId
    : joinableOrgs[0]?.id ?? '';

  async function handleLocalLoginSubmit(e: FormEvent) {
    e.preventDefault();
    if (!localName.trim()) return;
    setError(null);
    setBusy(true);
    try {
      await onLocalSignIn(localName.trim(), localAdmin);
      onClose?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleJoinSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!effectiveSelectedOrgId) {
      setError('Select an org to join.');
      return;
    }
    setBusy(true);
    try {
      await onJoinOrg(effectiveSelectedOrgId, joinPassword);
      setJoinPassword('');
      onClose?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join org.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await onCreateOrg(newOrgName, newOrgPassword);
      setNewOrgName('');
      setNewOrgPassword('');
      onClose?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create org.');
    } finally {
      setBusy(false);
    }
  }

  const content = !signedInUsername ? (
    <div className="ref-panel relative w-full max-w-md overflow-hidden shadow-2xl">
      <div className="ref-strip">
        <span>// USER AUTHENTICATION</span>
        {isModal && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="ref-btn-steel p-1"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      <div className="p-6">
        <div className="flex flex-col items-center text-center">
          <div
            className="relative mb-3 flex h-24 w-24 items-center justify-center overflow-hidden rounded-[2px] border border-[#3B4352]/80 bg-[#101216]"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(139,146,158,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(139,146,158,0.07) 1px, transparent 1px)',
              backgroundSize: '14px 14px',
            }}
          >
            <span className="pointer-events-none absolute top-1 left-1 h-1.5 w-1.5 border-t border-l border-[#9DA938]/80" />
            <span className="pointer-events-none absolute top-1 right-1 h-1.5 w-1.5 border-t border-r border-[#9DA938]/80" />
            <span className="pointer-events-none absolute bottom-1 left-1 h-1.5 w-1.5 border-b border-l border-[#9DA938]/80" />
            <span className="pointer-events-none absolute right-1 bottom-1 h-1.5 w-1.5 border-r border-b border-[#9DA938]/80" />
            <img
              src="/wireframes/fabricator.png"
              alt="OrgForge Fabricator"
              className="h-[88%] w-[88%] object-contain drop-shadow-[0_0_6px_rgba(34,211,238,0.28)]"
            />
          </div>
          <h1 className="font-display text-2xl font-semibold tracking-[0.16em] text-[#E6E8EC] uppercase">
            OrgForge
          </h1>
          <p className="mt-1.5 text-xs text-[#8B929E]">
            Star Citizen Production, Blueprint Logbook &amp; Mining Ops
          </p>
        </div>

      {backendMode === 'netlify-wix' ? (
        <div className="mt-6 space-y-3">
          <a
            href={(() => {
              try {
                const params = new URLSearchParams(window.location.search);
                const code =
                  params.get('invite')?.trim() ||
                  window.sessionStorage.getItem('orgforge_pending_invite')?.trim();
                return code
                  ? `/api/auth/discord?invite=${encodeURIComponent(code)}`
                  : '/api/auth/discord';
              } catch {
                return '/api/auth/discord';
              }
            })()}
            className="ref-btn-olive font-mono-tech flex w-full items-center justify-center gap-2 px-4 py-2.5 text-xs tracking-wider uppercase"
          >
            <LogIn className="h-4 w-4" />
            <span>Sign in with Discord</span>
          </a>
          <p className="text-center text-xs text-[#8B929E]">
            Uses Discord basic identity only (username &amp; ID). No email or server permissions
            requested.
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            Local Preview Mode — pick a demo Discord account or enter any username below.
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { name: 'Alice', label: 'Alice (Admin · Vanguard)', admin: true },
              { name: 'Sora', label: 'Sora (2 Orgs)', admin: false },
              { name: 'Kaelen', label: 'Kaelen (Vanguard)', admin: false },
            ].map((demo) => (
              <button
                key={demo.name}
                type="button"
                disabled={busy}
                onClick={async () => {
                  await onLocalSignIn(demo.name, demo.admin);
                  onClose?.();
                }}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500/60"
              >
                {demo.label}
              </button>
            ))}
          </div>

          <form onSubmit={(e) => void handleLocalLoginSubmit(e)} className="space-y-3 border-t border-slate-800 pt-3">
            <div>
              <label
                htmlFor="local-discord-name"
                className="mb-1 block text-xs font-medium text-slate-300"
              >
                Or sign in as a new pilot
              </label>
              <input
                id="local-discord-name"
                type="text"
                required
                value={localName}
                onChange={(e) => setLocalName(e.target.value)}
                placeholder="e.g. TinyPirate"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-400">
              <input
                type="checkbox"
                checked={localAdmin}
                onChange={(e) => setLocalAdmin(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950 text-sky-500"
              />
              <ShieldCheck className="h-3.5 w-3.5 text-sky-400" />
              <span>Preview with Admin access</span>
            </label>

            {error && <p className="text-xs text-rose-300">{error}</p>}

            <button
              type="submit"
              disabled={busy}
              className="ref-btn-olive font-mono-tech w-full px-4 py-2.5 text-[11px] tracking-wider uppercase disabled:opacity-60"
            >
              {busy ? 'PROCESSING...' : 'CONTINUE (LOCAL PREVIEW)'}
            </button>
          </form>
        </div>
      )}
      </div>
    </div>
  ) : (
    <div className="w-full max-w-2xl rounded-xl border border-slate-800 bg-slate-900 p-5 shadow-xl sm:p-6">
      <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            {memberOrgIds.length === 0
              ? `Welcome, ${signedInUsername} — Join or Create an Org`
              : 'Join Another Org or Create a New One'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Orders, logbooks, and wishlists stay isolated inside each org. Your synced blueprints
            follow you across any org you belong to.
          </p>
        </div>
        {isModal && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg border border-slate-800 bg-slate-950 p-1.5 text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {/* Join an Existing Org */}
        <form
          onSubmit={(e) => void handleJoinSubmit(e)}
          className="flex flex-col justify-between space-y-3 rounded-lg border border-slate-800 bg-slate-950/70 p-4"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Building2 className="h-4 w-4 text-sky-400" />
              <span>Join an Existing Org</span>
            </div>

            {joinableOrgs.length === 0 ? (
              <p className="text-xs text-slate-400">
                {allOrgs.length === 0
                  ? 'No orgs exist yet — create the first one on the right!'
                  : 'You are already a member of every listed org.'}
              </p>
            ) : (
              <>
                <div>
                  <label
                    htmlFor="join-org-select"
                    className="mb-1 block text-xs font-medium text-slate-300"
                  >
                    Select Org
                  </label>
                  <select
                    id="join-org-select"
                    value={effectiveSelectedOrgId}
                    onChange={(e) => setSelectedOrgId(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
                  >
                    {joinableOrgs.map((org) => (
                      <option key={org.id} value={org.id}>
                        {org.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="join-org-password"
                    className="mb-1 block text-xs font-medium text-slate-300"
                  >
                    Org Join Password
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                    <input
                      id="join-org-password"
                      type={showJoinPassword ? 'text' : 'password'}
                      required
                      value={joinPassword}
                      onChange={(e) => setJoinPassword(e.target.value)}
                      placeholder="Enter org password"
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pr-9 pl-8 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowJoinPassword((v) => !v)}
                      aria-label={showJoinPassword ? 'Hide password' : 'Show password'}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                    >
                      {showJoinPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Passwords are case-sensitive. Click the eye icon to double-check.
                  </p>
                </div>
              </>
            )}
          </div>

          <button
            type="submit"
            disabled={busy || joinableOrgs.length === 0}
            className="w-full rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? 'Joining...' : 'Join Org'}
          </button>
        </form>

        {/* Create a New Org */}
        <form
          onSubmit={(e) => void handleCreateSubmit(e)}
          className="flex flex-col justify-between space-y-3 rounded-lg border border-slate-800 bg-slate-950/70 p-4"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Plus className="h-4 w-4 text-emerald-400" />
              <span>Create a New Org</span>
            </div>

            <div>
              <label
                htmlFor="create-org-name"
                className="mb-1 block text-xs font-medium text-slate-300"
              >
                Org Name
              </label>
              <input
                id="create-org-name"
                type="text"
                required
                minLength={2}
                value={newOrgName}
                onChange={(e) => setNewOrgName(e.target.value)}
                placeholder="e.g. Black Flag Syndicate"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="create-org-password"
                className="mb-1 block text-xs font-medium text-slate-300"
              >
                Set Join Password <span className="text-slate-500">(share with your team)</span>
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  id="create-org-password"
                  type={showCreatePassword ? 'text' : 'password'}
                  required
                  minLength={4}
                  value={newOrgPassword}
                  onChange={(e) => setNewOrgPassword(e.target.value)}
                  placeholder="Min 4 characters"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pr-9 pl-8 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowCreatePassword((v) => !v)}
                  aria-label={showCreatePassword ? 'Hide password' : 'Show password'}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                >
                  {showCreatePassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {busy ? 'Creating...' : 'Create Org'}
          </button>
        </form>
      </div>
    </div>
  );

  if (isModal) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
      >
        {content}
      </div>
    );
  }

  return (
    <div className="flex min-h-[75vh] items-center justify-center px-4 py-8">
      {content}
    </div>
  );
}

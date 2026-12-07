import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  Building2,
  Check,
  Copy,
  Crown,
  Link2,
  Loader2,
  RefreshCw,
  Shield,
  ShieldOff,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import {
  getOrgManageData,
  kickOrgMember,
  regenerateOrgInvite,
  setOrgMemberAdmin,
  transferOrgOwnership,
} from '../data/wixStore';
import type { OrgManageData, OrgMemberInfo } from '../types/ops';

interface OrgAdminModalProps {
  orgId: string;
  orgName: string;
  currentDiscordId: string;
  onClose: () => void;
  onOrgUpdated: () => void;
}

export function OrgAdminModal({
  orgId,
  orgName,
  currentDiscordId,
  onClose,
  onOrgUpdated,
}: OrgAdminModalProps) {
  const [data, setData] = useState<OrgManageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmTransferId, setConfirmTransferId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getOrgManageData(orgId);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load org management data.');
    } finally {
      setLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const inviteUrl = data?.inviteCode
    ? `${window.location.origin}/?invite=${encodeURIComponent(data.inviteCode)}`
    : '';

  async function handleCopyInvite() {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy automatically — select and copy the link manually.');
    }
  }

  async function runAction(fn: () => Promise<OrgManageData>, successMsg: string) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const updated = await fn();
      setData(updated);
      setMessage(successMsg);
      setConfirmTransferId(null);
      onOrgUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Org action failed.');
    } finally {
      setBusy(false);
    }
  }

  function renderRoleBadge(member: OrgMemberInfo) {
    if (member.role === 'founder') {
      return (
        <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300 ring-1 ring-amber-500/30">
          <Crown className="h-3 w-3" />
          Founder
        </span>
      );
    }
    if (member.role === 'admin') {
      return (
        <span className="inline-flex items-center gap-1 rounded bg-indigo-500/15 px-2 py-0.5 text-[11px] font-medium text-indigo-300 ring-1 ring-indigo-500/30">
          <Shield className="h-3 w-3" />
          Org Admin
        </span>
      );
    }
    return (
      <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-400">Member</span>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`${orgName} Org Admin`}
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-800 bg-slate-900 p-5 shadow-2xl sm:p-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-500/30">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-100 sm:text-lg">
                {data?.org.name ?? orgName} — Org Admin
              </h2>
              <p className="text-xs text-slate-400">
                Share a passwordless invite link, manage members, and delegate org admin rights.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg border border-slate-800 bg-slate-950 p-1.5 text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
        {message && (
          <div className="mt-4 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            {message}
          </div>
        )}

        {loading && !data ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
            <span>Loading org settings...</span>
          </div>
        ) : data ? (
          <div className="mt-5 space-y-5">
            {/* Shareable Invite Link */}
            <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/5 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                  <Link2 className="h-4 w-4 text-indigo-300" />
                  <span>Direct Invite Link (No Password Needed)</span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runAction(
                      () => regenerateOrgInvite(orgId),
                      'Generated a new invite link. The previous link is now disabled.',
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:border-indigo-500/50 hover:text-indigo-200 disabled:opacity-50"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Reset Link</span>
                </button>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Share this link in your Discord server — anyone who clicks it will sign in with
                Discord and join <span className="text-slate-200">{data.org.name}</span>{' '}
                automatically without entering a password.
              </p>

              <div className="mt-3 flex flex-wrap gap-2">
                <input
                  type="text"
                  readOnly
                  value={inviteUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label="Org invite link"
                  className="font-mono-tech min-w-[220px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleCopyInvite()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-400"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'Copied!' : 'Copy Invite Link'}</span>
                </button>
              </div>
            </div>

            {/* Members Roster */}
            <div>
              <div className="mb-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                  <Users className="h-4 w-4 text-sky-400" />
                  <span>Org Members ({data.members.length})</span>
                </div>
                <span className="text-[11px] text-slate-500">
                  {data.isFounder
                    ? 'You can boot members, assign Org Admins, or transfer Founder ownership.'
                    : 'Org Admins can invite players and boot regular members.'}
                </span>
              </div>

              <div className="divide-y divide-slate-800/80 rounded-xl border border-slate-800 bg-slate-950/60">
                {data.members.map((member) => {
                  const isSelf = member.discordId === currentDiscordId;
                  const canBoot =
                    !isSelf &&
                    member.role !== 'founder' &&
                    (data.isFounder || member.role === 'member');
                  const canToggleAdmin = data.isFounder && member.role !== 'founder';
                  const canTransfer = data.isFounder && !isSelf && member.role !== 'founder';

                  return (
                    <div
                      key={member.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="flex items-center gap-2.5">
                        {member.avatarUrl ? (
                          <img
                            src={member.avatarUrl}
                            alt={member.username}
                            className="h-7 w-7 rounded-full"
                          />
                        ) : (
                          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-800 text-xs font-bold text-slate-300">
                            {member.username.slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-slate-100">
                              {member.username}
                            </span>
                            {isSelf && (
                              <span className="text-[10px] font-medium text-slate-500">(you)</span>
                            )}
                            {renderRoleBadge(member)}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {member.blueprintCount} synced blueprint
                            {member.blueprintCount === 1 ? '' : 's'}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {canToggleAdmin && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction(
                                () =>
                                  setOrgMemberAdmin(
                                    orgId,
                                    member.discordId,
                                    member.role !== 'admin',
                                  ),
                                member.role === 'admin'
                                  ? `Removed Org Admin rights from ${member.username}.`
                                  : `Granted Org Admin rights to ${member.username}.`,
                              )
                            }
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium disabled:opacity-50 ${
                              member.role === 'admin'
                                ? 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                                : 'border-indigo-500/30 bg-indigo-500/10 text-indigo-200 hover:bg-indigo-500/20'
                            }`}
                          >
                            {member.role === 'admin' ? (
                              <>
                                <ShieldOff className="h-3 w-3" />
                                <span>Revoke Admin</span>
                              </>
                            ) : (
                              <>
                                <Shield className="h-3 w-3" />
                                <span>Make Admin</span>
                              </>
                            )}
                          </button>
                        )}

                        {canTransfer &&
                          (confirmTransferId === member.discordId ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void runAction(
                                    () => transferOrgOwnership(orgId, member.discordId),
                                    `Transferred Founder ownership of ${data.org.name} to ${member.username}. You remain an Org Admin.`,
                                  )
                                }
                                className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                              >
                                Confirm Transfer
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmTransferId(null)}
                                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmTransferId(member.discordId)}
                              title="Transfer Founder ownership to this member"
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-50"
                            >
                              <ArrowRightLeft className="h-3 w-3" />
                              <span>Transfer</span>
                            </button>
                          ))}

                        {canBoot && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction(
                                () => kickOrgMember(orgId, member.id),
                                `Booted ${member.username} from ${data.org.name}.`,
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                          >
                            <UserMinus className="h-3 w-3" />
                            <span>Boot</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

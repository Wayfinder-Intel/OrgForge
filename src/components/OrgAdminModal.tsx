import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRightLeft,
  BarChart3,
  Building2,
  Check,
  Copy,
  Crown,
  Eye,
  EyeOff,
  Image,
  KeyRound,
  Link2,
  Loader2,
  MessageSquare,
  RefreshCw,
  Send,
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
  testOrgWebhook,
  transferOrgOwnership,
  updateOrgSettings,
} from '../data/wixStore';
import type { OrgManageData, OrgMemberInfo } from '../types/ops';
import { CrafterRankBadge } from './CrafterRankBadge';

interface OrgAdminModalProps {
  orgId: string;
  orgName: string;
  currentDiscordId: string;
  onClose: () => void;
  onOrgUpdated: () => void;
}

type OrgAdminTab = 'dashboard' | 'profile' | 'discord';

export function OrgAdminModal({
  orgId,
  orgName,
  currentDiscordId,
  onClose,
  onOrgUpdated,
}: OrgAdminModalProps) {
  const [tab, setTab] = useState<OrgAdminTab>('dashboard');
  const [data, setData] = useState<OrgManageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmTransferId, setConfirmTransferId] = useState<string | null>(null);

  // Profile & password form state
  const [bioInput, setBioInput] = useState('');
  const [logoInput, setLogoInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  // Discord webhook state
  const [webhookInput, setWebhookInput] = useState('');
  const [testingWebhook, setTestingWebhook] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getOrgManageData(orgId);
      setData(res);
      setBioInput(res.org.bio ?? '');
      setLogoInput(res.org.logoUrl ?? '');
      setWebhookInput(res.discordWebhookUrl ?? '');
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
      setBioInput(updated.org.bio ?? '');
      setLogoInput(updated.org.logoUrl ?? '');
      setWebhookInput(updated.discordWebhookUrl ?? '');
      setMessage(successMsg);
      setConfirmTransferId(null);
      onOrgUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Org action failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    await runAction(
      () =>
        updateOrgSettings(orgId, {
          bio: bioInput,
          logoUrl: logoInput,
          newPassword: newPasswordInput.trim() || undefined,
        }),
      newPasswordInput.trim()
        ? 'Updated org profile and join password.'
        : 'Saved org profile settings.',
    );
    setNewPasswordInput('');
  }

  async function handleSaveWebhook(e: FormEvent) {
    e.preventDefault();
    await runAction(
      () => updateOrgSettings(orgId, { discordWebhookUrl: webhookInput }),
      webhookInput.trim()
        ? 'Saved #OrgForge Discord webhook URL! Click "Send Test Message" below to verify.'
        : 'Cleared Discord webhook URL.',
    );
  }

  async function handleTestWebhook() {
    setTestingWebhook(true);
    setError(null);
    setMessage(null);
    try {
      await testOrgWebhook(orgId);
      setMessage('Test message posted to your #OrgForge Discord channel!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send test webhook.');
    } finally {
      setTestingWebhook(false);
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
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-800 bg-slate-900 p-5 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            {data?.org.logoUrl ? (
              <img
                src={data.org.logoUrl}
                alt={data.org.name}
                className="h-10 w-10 rounded-lg border border-slate-700 object-cover"
              />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-500/30">
                <Building2 className="h-5 w-5" />
              </div>
            )}
            <div>
              <h2 className="text-base font-semibold text-slate-100 sm:text-lg">
                {data?.org.name ?? orgName} — Org Admin
              </h2>
              <p className="text-xs text-slate-400">
                Dashboard, members, invite link, org profile, and #OrgForge Discord alerts.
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

        {/* Sub-tabs */}
        <div className="mt-4 grid grid-cols-3 gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1 text-xs">
          {(
            [
              { id: 'dashboard', label: 'Dashboard & Members', icon: BarChart3 },
              { id: 'profile', label: 'Profile & Password', icon: Image },
              { id: 'discord', label: 'Discord #OrgForge', icon: MessageSquare },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setError(null);
                  setMessage(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-2 font-medium transition ${
                  active
                    ? 'bg-indigo-500/20 text-indigo-100 ring-1 ring-indigo-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{t.label}</span>
              </button>
            );
          })}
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
        ) : data && tab === 'dashboard' ? (
          <div className="mt-5 space-y-5">
            {/* Org Activity Dashboard */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                { label: 'Active Orders', value: data.stats.activeOrders, tint: 'text-sky-300' },
                { label: 'Crafted Ready', value: data.stats.craftedOrders, tint: 'text-amber-300' },
                { label: 'Delivered', value: data.stats.deliveredOrders, tint: 'text-emerald-300' },
                {
                  label: 'BP Coverage',
                  value: `${data.stats.blueprintCoverageCount}/${data.stats.totalCatalogCount}`,
                  tint: 'text-indigo-300',
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2.5"
                >
                  <div className="text-[11px] text-slate-400">{stat.label}</div>
                  <div className={`font-mono-tech mt-0.5 text-base font-bold ${stat.tint}`}>
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>

            {data.stats.topCrafters.length > 0 && (
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
                <div className="mb-2 text-xs font-semibold text-slate-200">
                  Top Org Crafters
                </div>
                <div className="flex flex-wrap gap-2">
                  {data.stats.topCrafters.map((c) => (
                    <div
                      key={c.username}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs"
                    >
                      <span className="font-medium text-slate-100">{c.username}</span>
                      <CrafterRankBadge score={c.crafterScore} />
                      <span className="text-[11px] text-slate-400">
                        · {c.deliveredCount} delivered
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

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
                Share this link in Discord — anyone who clicks it signs in with Discord and joins{' '}
                <span className="text-slate-200">{data.org.name}</span> automatically.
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
                    ? 'Boot members, assign Org Admins, or transfer Founder ownership.'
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
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-medium text-slate-100">
                              {member.username}
                            </span>
                            {isSelf && (
                              <span className="text-[10px] font-medium text-slate-500">(you)</span>
                            )}
                            {renderRoleBadge(member)}
                            <CrafterRankBadge score={member.crafterScore} />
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
        ) : data && tab === 'profile' ? (
          <form onSubmit={(e) => void handleSaveProfile(e)} className="mt-5 space-y-4">
            <div>
              <label htmlFor="org-logo-url" className="mb-1 block text-xs font-medium text-slate-300">
                Org Logo URL <span className="text-slate-500">(optional — shown in Orgs Directory)</span>
              </label>
              <div className="flex items-center gap-3">
                <input
                  id="org-logo-url"
                  type="url"
                  value={logoInput}
                  onChange={(e) => setLogoInput(e.target.value)}
                  placeholder="https://example.com/my-org-logo.png"
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
                {logoInput.trim() && /^https?:\/\//i.test(logoInput.trim()) && (
                  <img
                    src={logoInput.trim()}
                    alt="Logo preview"
                    className="h-9 w-9 rounded-lg border border-slate-700 object-cover"
                  />
                )}
              </div>
            </div>

            <div>
              <label htmlFor="org-bio-input" className="mb-1 block text-xs font-medium text-slate-300">
                Short Org Bio <span className="text-slate-500">(max 280 chars — shown in Orgs Directory)</span>
              </label>
              <textarea
                id="org-bio-input"
                rows={3}
                maxLength={280}
                value={bioInput}
                onChange={(e) => setBioInput(e.target.value)}
                placeholder="Tell fellow pilots what your org focuses on (mining, combat logistics, Pyro ops, timezone...)"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {data.isFounder && (
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5">
                <label
                  htmlFor="org-change-password"
                  className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-200"
                >
                  <KeyRound className="h-3.5 w-3.5 text-amber-300" />
                  <span>Change Org Join Password</span>
                  <span className="font-normal text-slate-500">(Founder only · leave blank to keep current)</span>
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="org-change-password"
                    type={showNewPassword ? 'text' : 'password'}
                    minLength={4}
                    value={newPasswordInput}
                    onChange={(e) => setNewPasswordInput(e.target.value)}
                    placeholder="Enter new join password (min 4 characters)"
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pr-9 pl-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((v) => !v)}
                    aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                  >
                    {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
              >
                {busy ? 'Saving...' : 'Save Profile Settings'}
              </button>
            </div>
          </form>
        ) : data && tab === 'discord' ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-4 text-xs text-slate-300">
              <h3 className="text-sm font-semibold text-indigo-200">
                Connect Your Discord #OrgForge Channel (2 Minutes, No Bot Needed!)
              </h3>
              <p className="mt-1 text-slate-400">
                OrgForge can automatically post clean alert cards straight into your org&rsquo;s
                Discord server whenever:
              </p>
              <ul className="mt-2 space-y-1 text-slate-300">
                <li>• A player submits a new crafting order (including their quality target &amp; note)</li>
                <li>• A crafter marks an order <strong>Crafted</strong> (including pickup station &amp; crafter note)</li>
                <li>• A wishlisted blueprint is unlocked and auto-converted into a Logbook order</li>
                <li>• A new member joins {data.org.name}</li>
              </ul>

              <div className="mt-3.5 border-t border-indigo-500/20 pt-3">
                <div className="font-semibold text-slate-100">How to set it up in Discord:</div>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-slate-300">
                  <li>
                    In your Discord server, create a text channel called{' '}
                    <code className="rounded bg-slate-950 px-1.5 py-0.5 text-indigo-300">
                      #orgforge
                    </code>{' '}
                    (or pick any existing crafting/ops channel).
                  </li>
                  <li>
                    Hover over the channel and click the <strong>Edit Channel</strong> gear icon.
                  </li>
                  <li>
                    In the left menu, click <strong>Integrations</strong> →{' '}
                    <strong>Webhooks</strong> → <strong>New Webhook</strong>.
                  </li>
                  <li>
                    Name it <strong>OrgForge</strong> (optional), click{' '}
                    <strong>Copy Webhook URL</strong>, and paste it into the box below.
                  </li>
                  <li>
                    Click <strong>Save Webhook</strong>, then click{' '}
                    <strong>Send Test Message</strong> to confirm it posts in{' '}
                    <code className="text-indigo-300">#orgforge</code>!
                  </li>
                </ol>
              </div>
            </div>

            <form onSubmit={(e) => void handleSaveWebhook(e)} className="space-y-3">
              <div>
                <label
                  htmlFor="org-discord-webhook"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Discord Webhook URL
                </label>
                <input
                  id="org-discord-webhook"
                  type="url"
                  value={webhookInput}
                  onChange={(e) => setWebhookInput(e.target.value)}
                  placeholder="https://discord.com/api/webhooks/..."
                  className="font-mono-tech w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Keep this URL private — it is only visible to Org Founders and Org Admins. Clear
                  the box and save to disable Discord alerts.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={testingWebhook || !data.discordWebhookUrl}
                  onClick={() => void handleTestWebhook()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{testingWebhook ? 'Sending...' : 'Send Test Message to #OrgForge'}</span>
                </button>

                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
                >
                  {busy ? 'Saving...' : 'Save Webhook'}
                </button>
              </div>
            </form>
          </div>
        ) : null}
      </div>
    </div>
  );
}

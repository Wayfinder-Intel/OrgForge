import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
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

  const loadReqIdRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadData = useCallback(async () => {
    const reqId = ++loadReqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await getOrgManageData(orgId);
      if (!mountedRef.current || reqId !== loadReqIdRef.current) return;
      setData(res);
      setBioInput(res.org.bio ?? '');
      setLogoInput(res.org.logoUrl ?? '');
      setWebhookInput(res.discordWebhookUrl ?? '');
    } catch (err) {
      if (!mountedRef.current || reqId !== loadReqIdRef.current) return;
      setError(err instanceof Error ? err.message : 'Failed to load org management data.');
    } finally {
      if (mountedRef.current && reqId === loadReqIdRef.current) {
        setLoading(false);
      }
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

  async function runAction(
    fn: () => Promise<OrgManageData>,
    successMsg: string,
    syncFields: 'profile' | 'webhook' | 'none' = 'none',
  ) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const updated = await fn();
      if (!mountedRef.current) return;
      setData(updated);
      if (syncFields === 'profile') {
        setBioInput(updated.org.bio ?? '');
        setLogoInput(updated.org.logoUrl ?? '');
      } else if (syncFields === 'webhook') {
        setWebhookInput(updated.discordWebhookUrl ?? '');
      }
      setMessage(successMsg);
      setConfirmTransferId(null);
      onOrgUpdated();
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err instanceof Error ? err.message : 'Org action failed.');
    } finally {
      if (mountedRef.current) {
        setBusy(false);
      }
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
      'profile',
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
      'webhook',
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
        <span className="font-mono-tech inline-flex items-center gap-1 rounded-[2px] border border-[#C86428]/50 bg-[#C86428]/15 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-[#F09A64] uppercase">
          <Crown className="h-3 w-3" />
          Founder
        </span>
      );
    }
    if (member.role === 'admin') {
      return (
        <span className="font-mono-tech inline-flex items-center gap-1 rounded-[2px] border border-[#9DA938]/50 bg-[#9DA938]/15 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-[#C8D45A] uppercase">
          <Shield className="h-3 w-3" />
          Org Admin
        </span>
      );
    }
    return (
      <span className="font-mono-tech rounded-[2px] border border-[#2A2F3A] bg-[#1D2027] px-1.5 py-0.5 text-[10px] tracking-wider text-[#8B929E] uppercase">
        Member
      </span>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`${orgName} Org Admin`}
      onClick={onClose}
    >
      <div
        className="ref-panel max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-[2px] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Steel Strip */}
        <div className="ref-strip flex items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            {data?.org.logoUrl ? (
              <img
                src={data.org.logoUrl}
                alt={data.org.name}
                className="h-7 w-7 shrink-0 rounded-[2px] border border-[#4A5364] object-cover"
              />
            ) : (
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[2px] border border-[#9DA938]/50 bg-[#9DA938]/15 text-[#C8D45A]">
                <Building2 className="h-4 w-4" />
              </div>
            )}
            <div className="min-w-0">
              <h2 className="font-display truncate text-sm font-bold tracking-[0.12em] text-[#E6E8EC] uppercase">
                // {data?.org.name ?? orgName} — ORG ADMIN
              </h2>
              <p className="font-mono-tech truncate text-[10px] tracking-wider text-[#B6BCC8]">
                ROSTER · PASSWORDLESS INVITES · PROFILE · #ORGFORGE DISCORD
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-[2px] border border-[#4A5364] bg-[#17191E] p-1 text-[#B6BCC8] hover:border-[#E6E8EC] hover:text-[#E6E8EC]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="grid grid-cols-3 gap-1 border-b border-[#2A2F3A] bg-[#121316] p-1.5 text-xs">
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
                className={`font-display inline-flex items-center justify-center gap-1.5 rounded-[2px] px-2.5 py-2 text-xs font-bold tracking-[0.08em] uppercase transition ${
                  active
                    ? 'bg-[#9DA938] text-[#11130C]'
                    : 'border border-transparent text-[#8B929E] hover:border-[#2A2F3A] hover:bg-[#1D2027] hover:text-[#E6E8EC]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="p-5">
          {error && (
            <div className="mb-4 rounded-[2px] border border-[#963830] bg-[#963830]/15 px-3 py-2 text-xs text-[#F2B8B5]">
              {error}
            </div>
          )}
          {message && (
            <div className="mb-4 rounded-[2px] border border-[#9DA938]/50 bg-[#9DA938]/12 px-3 py-2 text-xs text-[#D6E07B]">
              {message}
            </div>
          )}

          {loading && !data ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-[#8B929E]">
              <Loader2 className="h-5 w-5 animate-spin text-[#9DA938]" />
              <span className="font-mono-tech uppercase tracking-wider">Loading org settings...</span>
            </div>
          ) : data && tab === 'dashboard' ? (
            <div className="space-y-5">
              {/* Org Activity Dashboard */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  { label: 'Active Orders', value: data.stats.activeOrders, tint: 'text-[#67D5FF]' },
                  { label: 'Crafted Ready', value: data.stats.craftedOrders, tint: 'text-[#F09A64]' },
                  { label: 'Delivered', value: data.stats.deliveredOrders, tint: 'text-[#C8D45A]' },
                  {
                    label: 'BP Coverage',
                    value: `${data.stats.blueprintCoverageCount}/${data.stats.totalCatalogCount}`,
                    tint: 'text-[#E6E8EC]',
                  },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-[2px] border border-[#2A2F3A] bg-[#121316] px-3 py-2.5"
                  >
                    <div className="font-mono-tech text-[10px] tracking-wider text-[#8B929E] uppercase">
                      {stat.label}
                    </div>
                    <div className={`font-mono-tech mt-0.5 text-base font-bold ${stat.tint}`}>
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>

              {data.stats.topCrafters.length > 0 && (
                <div className="rounded-[2px] border border-[#2A2F3A] bg-[#121316] overflow-hidden">
                  <div className="ref-strip-dark px-3 py-1.5 text-[10px] font-mono-tech font-bold tracking-[0.14em] text-[#B6BCC8] uppercase">
                    // TOP ORG CRAFTERS
                  </div>
                  <div className="flex flex-wrap gap-2 p-3">
                    {data.stats.topCrafters.map((c) => (
                      <div
                        key={c.username}
                        className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#2A2F3A] bg-[#17191E] px-2.5 py-1.5 text-xs"
                      >
                        <span className="font-semibold text-[#E6E8EC]">{c.username}</span>
                        <CrafterRankBadge score={c.crafterScore} />
                        <span className="font-mono-tech text-[11px] text-[#8B929E]">
                          · {c.deliveredCount} delivered
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Shareable Invite Link */}
              <div className="rounded-[2px] border border-[#9DA938]/40 bg-[#121316] overflow-hidden">
                <div className="ref-strip-dark flex flex-wrap items-center justify-between gap-2 px-3.5 py-2">
                  <div className="flex items-center gap-2 font-mono-tech text-[11px] font-bold tracking-[0.12em] text-[#C8D45A] uppercase">
                    <Link2 className="h-3.5 w-3.5" />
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
                    className="ref-btn-steel inline-flex items-center gap-1 rounded-[2px] px-2.5 py-1 text-[10px] font-bold tracking-wider uppercase disabled:opacity-50"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Reset Link</span>
                  </button>
                </div>
                <div className="p-3.5">
                  <p className="text-xs text-[#8B929E]">
                    Share this link in Discord — anyone who clicks it signs in with Discord and
                    joins <span className="font-semibold text-[#E6E8EC]">{data.org.name}</span>{' '}
                    automatically without entering a password.
                  </p>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <input
                      type="text"
                      readOnly
                      value={inviteUrl}
                      onFocus={(e) => e.currentTarget.select()}
                      aria-label="Org invite link"
                      className="ref-input font-mono-tech min-w-[220px] flex-1 rounded-[2px] px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopyInvite()}
                      className="ref-btn-olive inline-flex items-center gap-1.5 rounded-[2px] px-3.5 py-2 text-xs font-bold tracking-wider uppercase"
                    >
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copied ? 'Copied!' : 'Copy Invite Link'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Members Roster */}
              <div className="rounded-[2px] border border-[#2A2F3A] bg-[#121316] overflow-hidden">
                <div className="ref-strip-dark flex flex-wrap items-center justify-between gap-2 px-3.5 py-2">
                  <div className="flex items-center gap-2 font-mono-tech text-[11px] font-bold tracking-[0.12em] text-[#E6E8EC] uppercase">
                    <Users className="h-3.5 w-3.5 text-[#9DA938]" />
                    <span>Org Members ({data.members.length})</span>
                  </div>
                  <span className="font-mono-tech text-[10px] text-[#8B929E]">
                    {data.isFounder
                      ? 'Boot members, assign Org Admins, or transfer Founder.'
                      : 'Org Admins can invite players and boot regular members.'}
                  </span>
                </div>

                <div className="divide-y divide-[#232731]">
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
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-[#17191E]/70"
                      >
                        <div className="flex items-center gap-2.5">
                          {member.avatarUrl ? (
                            <img
                              src={member.avatarUrl}
                              alt={member.username}
                              className="h-7 w-7 rounded-[2px] border border-[#2A2F3A] object-cover"
                            />
                          ) : (
                            <div className="flex h-7 w-7 items-center justify-center rounded-[2px] border border-[#2A2F3A] bg-[#1D2027] font-mono-tech text-xs font-bold text-[#B6BCC8]">
                              {member.username.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-semibold text-[#E6E8EC]">
                                {member.username}
                              </span>
                              {isSelf && (
                                <span className="font-mono-tech text-[10px] text-[#8B929E]">
                                  (YOU)
                                </span>
                              )}
                              {renderRoleBadge(member)}
                              <CrafterRankBadge score={member.crafterScore} />
                            </div>
                            <div className="font-mono-tech text-[10px] text-[#8B929E]">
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
                              className={`inline-flex items-center gap-1 rounded-[2px] border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider disabled:opacity-50 ${
                                member.role === 'admin'
                                  ? 'border-[#3B4352] bg-[#1D2027] text-[#B6BCC8] hover:border-[#8B929E] hover:text-[#E6E8EC]'
                                  : 'border-[#9DA938]/50 bg-[#9DA938]/12 text-[#C8D45A] hover:bg-[#9DA938]/25'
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
                                  className="ref-btn-orange rounded-[2px] px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider disabled:opacity-50"
                                >
                                  Confirm Transfer
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmTransferId(null)}
                                  className="ref-btn-steel rounded-[2px] px-2 py-1 text-[11px]"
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
                                className="inline-flex items-center gap-1 rounded-[2px] border border-[#C86428]/50 bg-[#C86428]/12 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#F09A64] hover:bg-[#C86428]/25 disabled:opacity-50"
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
                              className="inline-flex items-center gap-1 rounded-[2px] border border-[#963830]/60 bg-[#963830]/15 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#F2B8B5] hover:bg-[#963830]/30 disabled:opacity-50"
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
            <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
              <div>
                <label
                  htmlFor="org-logo-url"
                  className="font-mono-tech mb-1 block text-[11px] font-bold tracking-wider text-[#B6BCC8] uppercase"
                >
                  Org Logo URL{' '}
                  <span className="font-normal text-[#8B929E] normal-case">
                    (optional — shown in Orgs Directory)
                  </span>
                </label>
                <div className="flex items-center gap-3">
                  <input
                    id="org-logo-url"
                    type="url"
                    value={logoInput}
                    onChange={(e) => setLogoInput(e.target.value)}
                    placeholder="https://example.com/my-org-logo.png"
                    className="ref-input flex-1 rounded-[2px] px-3 py-2 text-xs"
                  />
                  {logoInput.trim() && /^https?:\/\//i.test(logoInput.trim()) && (
                    <img
                      src={logoInput.trim()}
                      alt="Logo preview"
                      className="h-9 w-9 rounded-[2px] border border-[#2A2F3A] object-cover"
                    />
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="org-bio-input"
                  className="font-mono-tech mb-1 block text-[11px] font-bold tracking-wider text-[#B6BCC8] uppercase"
                >
                  Short Org Bio{' '}
                  <span className="font-normal text-[#8B929E] normal-case">
                    (max 280 chars — shown in Orgs Directory)
                  </span>
                </label>
                <textarea
                  id="org-bio-input"
                  rows={3}
                  maxLength={280}
                  value={bioInput}
                  onChange={(e) => setBioInput(e.target.value)}
                  placeholder="Tell fellow pilots what your org focuses on (mining, combat logistics, Pyro ops, timezone...)"
                  className="ref-input w-full rounded-[2px] px-3 py-2 text-xs"
                />
              </div>

              {data.isFounder && (
                <div className="rounded-[2px] border border-[#C86428]/40 bg-[#121316] p-3.5">
                  <label
                    htmlFor="org-change-password"
                    className="font-mono-tech mb-1 flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-[#F09A64] uppercase"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>Change Org Join Password</span>
                    <span className="font-normal text-[#8B929E] normal-case">
                      (Founder only · leave blank to keep current)
                    </span>
                  </label>
                  <div className="relative mt-2">
                    <input
                      id="org-change-password"
                      type={showNewPassword ? 'text' : 'password'}
                      minLength={4}
                      value={newPasswordInput}
                      onChange={(e) => setNewPasswordInput(e.target.value)}
                      placeholder="Enter new join password (min 4 characters)"
                      className="ref-input w-full rounded-[2px] py-2 pr-9 pl-3 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((v) => !v)}
                      aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[#8B929E] hover:text-[#E6E8EC]"
                    >
                      {showNewPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={busy}
                  className="ref-btn-olive rounded-[2px] px-4 py-2 text-xs font-bold tracking-wider uppercase disabled:opacity-50"
                >
                  {busy ? 'Saving...' : 'Save Profile Settings'}
                </button>
              </div>
            </form>
          ) : data && tab === 'discord' ? (
            <div className="space-y-4">
              <div className="rounded-[2px] border border-[#2A2F3A] bg-[#121316] overflow-hidden text-xs text-[#B6BCC8]">
                <div className="ref-strip-dark px-3.5 py-2 font-mono-tech text-[11px] font-bold tracking-[0.12em] text-[#C8D45A] uppercase">
                  // CONNECT YOUR DISCORD #ORGFORGE CHANNEL (NO BOT NEEDED)
                </div>
                <div className="p-4">
                  <p className="text-[#8B929E]">
                    OrgForge automatically posts alert cards into your org&rsquo;s Discord channel
                    whenever:
                  </p>
                  <ul className="mt-2 space-y-1 text-[#E6E8EC]">
                    <li>• A player submits a new crafting order or a crafter marks it Crafted</li>
                    <li>• A wishlisted blueprint is unlocked and auto-converted into an order</li>
                    <li>• A new Fleet Operation is scheduled (with @mention of the host), 15m before launch, or cancelled</li>
                    <li>• A new member joins {data.org.name}</li>
                  </ul>

                  <div className="mt-3.5 border-t border-[#232731] pt-3">
                    <div className="font-mono-tech text-[11px] font-bold tracking-wider text-[#E6E8EC] uppercase">
                      How to set it up in Discord:
                    </div>
                    <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[#B6BCC8]">
                      <li>
                        In your Discord server, create or pick a text channel like{' '}
                        <code className="rounded-[2px] border border-[#2A2F3A] bg-[#17191E] px-1.5 py-0.5 text-[#C8D45A]">
                          #orgforge
                        </code>
                        .
                      </li>
                      <li>
                        Hover over the channel and click the <strong>Edit Channel</strong> gear icon.
                      </li>
                      <li>
                        Go to <strong>Integrations</strong> → <strong>Webhooks</strong> →{' '}
                        <strong>New Webhook</strong>.
                      </li>
                      <li>
                        Name it <strong>OrgForge</strong>, click <strong>Copy Webhook URL</strong>,
                        and paste it below.
                      </li>
                      <li>
                        Click <strong>Save Webhook</strong>, then{' '}
                        <strong>Send Test Message</strong> to confirm delivery.
                      </li>
                    </ol>
                  </div>
                </div>
              </div>

              <form onSubmit={(e) => void handleSaveWebhook(e)} className="space-y-3">
                <div>
                  <label
                    htmlFor="org-discord-webhook"
                    className="font-mono-tech mb-1 block text-[11px] font-bold tracking-wider text-[#B6BCC8] uppercase"
                  >
                    Discord Webhook URL
                  </label>
                  <input
                    id="org-discord-webhook"
                    type="url"
                    value={webhookInput}
                    onChange={(e) => setWebhookInput(e.target.value)}
                    placeholder="https://discord.com/api/webhooks/..."
                    className="ref-input font-mono-tech w-full rounded-[2px] px-3 py-2 text-xs"
                  />
                  <p className="mt-1 text-[11px] text-[#8B929E]">
                    Private to Org Founders and Org Admins. Clear the box and save to disable
                    Discord alerts.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={testingWebhook || !data.discordWebhookUrl}
                    onClick={() => void handleTestWebhook()}
                    className="ref-btn-steel inline-flex items-center gap-1.5 rounded-[2px] px-3.5 py-2 text-xs font-bold tracking-wider uppercase disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Send className="h-3.5 w-3.5 text-[#9DA938]" />
                    <span>{testingWebhook ? 'Sending...' : 'Send Test Message'}</span>
                  </button>

                  <button
                    type="submit"
                    disabled={busy}
                    className="ref-btn-olive rounded-[2px] px-4 py-2 text-xs font-bold tracking-wider uppercase disabled:opacity-50"
                  >
                    {busy ? 'Saving...' : 'Save Webhook'}
                  </button>
                </div>
              </form>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

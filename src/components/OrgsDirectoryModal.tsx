import { Check, Search, Users, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { OrgSummary } from '../types/ops';

interface OrgsDirectoryModalProps {
  orgs: OrgSummary[];
  memberOrgIds: string[];
  isSignedIn: boolean;
  onClose: () => void;
  onSelectJoinOrg: () => void;
}

export function OrgsDirectoryModal({
  orgs,
  memberOrgIds,
  isSignedIn,
  onClose,
  onSelectJoinOrg,
}: OrgsDirectoryModalProps) {
  const [search, setSearch] = useState('');
  const memberSet = useMemo(() => new Set(memberOrgIds), [memberOrgIds]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return orgs;
    return orgs.filter(
      (o) =>
        o.name.toLowerCase().includes(q) || (o.bio ?? '').toLowerCase().includes(q),
    );
  }, [orgs, search]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#121316]/85 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Orgs Directory"
      onClick={onClose}
    >
      <div
        className="ref-panel max-h-[88vh] w-full max-w-2xl overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ref-strip">
          <span>// STATION &amp; ORG DIRECTORY · {orgs.length} REGISTERED</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="ref-btn-steel p-1"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="p-5 sm:p-6">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#6E7685]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search orgs by name or bio..."
              className="ref-input w-full py-2 pr-3 pl-9 text-xs placeholder:text-[#5F6673]"
            />
          </div>

          <div className="mt-4 divide-y divide-[#2B323E]">
            {filtered.length === 0 ? (
              <p className="py-8 text-center font-mono-tech text-xs text-[#6E7685] uppercase">
                NO ORGANIZATIONS MATCH QUERY.
              </p>
            ) : (
              filtered.map((org) => {
                const isMember = memberSet.has(org.id);
                return (
                  <div
                    key={org.id}
                    className="flex flex-wrap items-start justify-between gap-3 py-3.5"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      {org.logoUrl ? (
                        <img
                          src={org.logoUrl}
                          alt={org.name}
                          className="h-10 w-10 shrink-0 rounded-[2px] border border-[#3B4352] object-cover"
                        />
                      ) : (
                        <div className="font-display flex h-10 w-10 shrink-0 items-center justify-center rounded-[2px] border border-[#9DA938]/50 bg-[#9DA938]/15 text-sm font-bold text-[#DCE67A]">
                          {org.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-base font-semibold tracking-[0.06em] text-[#E6E8EC] uppercase">
                            {org.name}
                          </h3>
                          {typeof org.memberCount === 'number' && (
                            <span className="font-mono-tech inline-flex items-center gap-1 rounded-[2px] border border-[#3B4352] px-2 py-0.5 text-[10px] text-[#8B929E]">
                              <Users className="h-3 w-3 text-[#9DA938]" />
                              <span>{org.memberCount}</span>
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[#8B929E]">
                          {org.bio || 'No org description added yet.'}
                        </p>
                    </div>
                  </div>

                  <div className="shrink-0">
                    {isMember ? (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300">
                        <Check className="h-3.5 w-3.5" />
                        <span>Joined</span>
                      </span>
                    ) : isSignedIn ? (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectJoinOrg();
                        }}
                        className="rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400"
                      >
                        Join Org
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-500">Sign in to join</span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
        </div>
      </div>
    </div>
  );
}

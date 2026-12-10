import { Building2, Check, Search, Users, X } from 'lucide-react';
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Orgs Directory"
      onClick={onClose}
    >
      <div
        className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-800 bg-slate-900 p-5 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-500/30">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-100 sm:text-lg">
                Orgs on OrgForge ({orgs.length})
              </h2>
              <p className="text-xs text-slate-400">
                Browse active Star Citizen organizations using OrgForge. Join with an org password
                or direct invite link.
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

        <div className="relative mt-4">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search orgs by name or bio..."
            className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pr-3 pl-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <div className="mt-4 space-y-3">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              No organizations match your search.
            </p>
          ) : (
            filtered.map((org) => {
              const isMember = memberSet.has(org.id);
              return (
                <div
                  key={org.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    {org.logoUrl ? (
                      <img
                        src={org.logoUrl}
                        alt={org.name}
                        className="h-11 w-11 shrink-0 rounded-lg border border-slate-700 object-cover"
                      />
                    ) : (
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-indigo-500/15 text-sm font-bold text-indigo-300 ring-1 ring-indigo-500/30">
                        {org.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-100">{org.name}</h3>
                        {typeof org.memberCount === 'number' && (
                          <span className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                            <Users className="h-3 w-3 text-slate-400" />
                            <span>
                              {org.memberCount} member{org.memberCount === 1 ? '' : 's'}
                            </span>
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-400">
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
  );
}

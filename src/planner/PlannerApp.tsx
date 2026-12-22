import { useCallback, useEffect, useState } from 'react';
import { Loader2, LogIn, Shield } from 'lucide-react';
import type { AuthSession } from '../types/ops';
import {
  clearNotifications,
  createOrg,
  getAuthSession,
  getStoreMode,
  joinOrg,
  logoutSession,
  markNotificationsRead,
  registerUser,
  switchOrg,
} from '../data/wixStore';
import { AboutModal } from '../components/AboutModal';
import { AuthOrgGate } from '../components/AuthOrgGate';
import { OrgAdminModal } from '../components/OrgAdminModal';
import { OrgsDirectoryModal } from '../components/OrgsDirectoryModal';
import { buildOrgOwnershipCounts, getHangarBootstrap } from '../hangar/data/hangarStore';
import type { HangarShipEntry } from '../hangar/types/hangar';
import type { PlannerEvent, PlannerState, PlannerTab, PlannerUser, ShipTemplate } from './types/planner';
import { DEMO_USERS } from './data/seedData';
import {
  addCustomTeamSlot,
  addShipToEvent,
  addSquadToEvent,
  claimOrLeaveSlot,
  createEvent,
  deleteEvent,
  deleteShipTemplate,
  grantArchitectRole,
  joinOrLeaveSquad,
  loadPlannerState,
  removeCustomTeamSlot,
  removeShipFromEvent,
  removeSquadFromEvent,
  resetPlannerState,
  revokeArchitectRole,
  savePlannerState,
  setAllShipSlotsClosed,
  setAttendance,
  setShipCarrierAttachment,
  toggleSlotClosed,
  updateEventDetails,
  upsertShipTemplate,
} from './data/plannerStore';
import { TopNav } from './components/TopNav';
import { EventsTab } from './components/EventsTab';
import { AdminShipEditorTab } from './components/AdminShipEditorTab';
import { EventCreateModal } from './components/EventCreateModal';
import { PastOpCleanupModal } from './components/PastOpCleanupModal';
import { TourOverlay } from './components/TourOverlay';
import { getHostOverdueOps } from './utils/opTiming';

const TOUR_SEEN_KEY = 'orgforge_planner_tour_seen_v1';
const CLEANUP_DISMISSED_KEY = 'orgforge_planner_cleanup_dismissed_v1';
const USE_LIVE_API = import.meta.env.VITE_USE_NETLIFY_API === 'true';

interface PlannerAppProps {
  onNavigate: (path: string) => void;
}

export function PlannerApp({ onNavigate }: PlannerAppProps) {
  const [state, setState] = useState<PlannerState>(() => loadPlannerState());
  const [activeTab, setActiveTab] = useState<PlannerTab>('events');
  const [currentUserId, setCurrentUserId] = useState<string>(DEMO_USERS[0].id);
  const [liveUser, setLiveUser] = useState<PlannerUser | null>(null);
  const [liveAllUsers, setLiveAllUsers] = useState<PlannerUser[]>([]);
  const [loadingLive, setLoadingLive] = useState<boolean>(USE_LIVE_API);
  const [authRequired, setAuthRequired] = useState<boolean>(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [authSession, setAuthSession] = useState<AuthSession>({
    user: null,
    isAdmin: false,
    memberOrgs: [],
    allOrgs: [],
  });
  const [orgModalOpen, setOrgModalOpen] = useState(false);
  const [orgAdminModalOpen, setOrgAdminModalOpen] = useState(false);
  const [orgsDirectoryOpen, setOrgsDirectoryOpen] = useState(false);
  const [aboutModalOpen, setAboutModalOpen] = useState(false);
  const [myHangarShips, setMyHangarShips] = useState<HangarShipEntry[]>([]);
  const [orgShipCounts, setOrgShipCounts] = useState<Record<string, number>>({});
  const backendMode = getStoreMode();

  const [prefillDraft, setPrefillDraft] = useState<Partial<import('./data/plannerStore').EventFormInput> | null>(() => {
    try {
      const raw = window.sessionStorage.getItem('orgforge_planner_prefill_op_v1');
      if (!raw) return null;
      window.sessionStorage.removeItem('orgforge_planner_prefill_op_v1');
      return JSON.parse(raw) as Partial<import('./data/plannerStore').EventFormInput>;
    } catch {
      return null;
    }
  });
  const [createModalOpen, setCreateModalOpen] = useState(() => Boolean(prefillDraft));
  const [editingEvent, setEditingEvent] = useState<PlannerEvent | null>(null);
  const [dismissedCleanupIds, setDismissedCleanupIds] = useState<string[]>(() => {
    try {
      const raw = window.sessionStorage.getItem(CLEANUP_DISMISSED_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const [tourStepIndex, setTourStepIndex] = useState<number | null>(null);
  const [tourSeen, setTourSeen] = useState<boolean>(() => {
    try {
      return localStorage.getItem(TOUR_SEEN_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [selectedEventId, setSelectedEventId] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    const slug = params.get('event');
    const initial = loadPlannerState();
    if (slug) {
      const matched = initial.events.find((e) => e.slug === slug);
      if (matched) return matched.id;
    }
    return initial.events[0]?.id ?? '';
  });

  const refreshLive = useCallback(async (silent = false) => {
    if (!USE_LIVE_API) return;
    if (!silent) setLoadingLive(true);
    try {
      const params = new URLSearchParams(window.location.search);
      const slug = params.get('event');
      const url = slug ? `/api/planner?event=${encodeURIComponent(slug)}` : '/api/planner';
      const res = await fetch(url, { credentials: 'include' });
      if (res.status === 401) {
        setAuthRequired(true);
        setLiveUser(null);
        return;
      }
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || `Failed to load Ops Planner (${res.status})`);
      }
      const data = (await res.json()) as {
        currentUser: PlannerUser;
        allUsers: PlannerUser[];
        shipTemplates: ShipTemplate[];
        events: PlannerEvent[];
        architectUserIds: string[];
      };
      setAuthRequired(false);
      setApiError(null);
      setLiveUser(data.currentUser);
      setLiveAllUsers(data.allUsers);
      setState((prev) => ({
        ...prev,
        shipTemplates: data.shipTemplates,
        events: data.events,
        architectUserIds: data.architectUserIds,
      }));
      setSelectedEventId((prevId) => {
        if (slug) {
          const matched = data.events.find((e) => e.slug === slug);
          if (matched) return matched.id;
        }
        if (prevId && data.events.some((e) => e.id === prevId)) return prevId;
        return data.events[0]?.id ?? '';
      });
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Unable to reach Ops Planner API.');
    } finally {
      if (!silent) setLoadingLive(false);
    }
  }, []);

  useEffect(() => {
    if (!USE_LIVE_API) return;
    void refreshLive(false);
    const interval = window.setInterval(() => void refreshLive(true), 30_000);
    return () => window.clearInterval(interval);
  }, [refreshLive]);

  useEffect(() => {
    if (!USE_LIVE_API) {
      savePlannerState(state);
    }
  }, [state]);

  const refreshAuth = useCallback(async () => {
    try {
      const s = await getAuthSession();
      setAuthSession(s);
    } catch {
      // Ignore auth refresh errors in local sim
    }
  }, []);

  useEffect(() => {
    void refreshAuth();
    if (!USE_LIVE_API) return;
    const interval = window.setInterval(() => void refreshAuth(), 30_000);
    return () => window.clearInterval(interval);
  }, [refreshAuth]);

  useEffect(() => {
    const activeOrgForHangar =
      authSession.user?.activeOrgId || authSession.memberOrgs[0]?.id || '';
    if (!authSession.user || authSession.user.banned) {
      setMyHangarShips([]);
      setOrgShipCounts({});
      return;
    }
    let cancelled = false;
    void getHangarBootstrap(activeOrgForHangar, authSession.user)
      .then((data) => {
        if (cancelled) return;
        setMyHangarShips(data.myHangar?.ships ?? []);
        setOrgShipCounts(buildOrgOwnershipCounts(data.orgHangars));
      })
      .catch(() => {
        // Non-critical enhancement for Add Ship picker
      });
    return () => {
      cancelled = true;
    };
  }, [authSession.user, authSession.memberOrgs]);

  const activeOrgId =
    authSession.user?.activeOrgId || authSession.memberOrgs[0]?.id || '';
  const activeOrg = authSession.memberOrgs.find((o) => o.id === activeOrgId) ?? null;
  const canManageActiveOrg = Boolean(
    authSession.user &&
      activeOrg &&
      (authSession.isAdmin ||
        activeOrg.ownerDiscordId === authSession.user.discordId ||
        Boolean(activeOrg.adminDiscordIds?.includes(authSession.user.discordId))),
  );

  const handleSwitchOrg = async (orgId: string) => {
    await switchOrg(orgId);
    await refreshAuth();
    if (USE_LIVE_API) void refreshLive(true);
  };

  const handleJoinOrg = async (orgId: string, password: string) => {
    await joinOrg(orgId, password);
    await refreshAuth();
    if (USE_LIVE_API) void refreshLive(true);
  };

  const handleCreateOrg = async (name: string, password: string) => {
    await createOrg(name, password);
    await refreshAuth();
    if (USE_LIVE_API) void refreshLive(true);
  };

  const handleLogout = async () => {
    await logoutSession();
    setOrgModalOpen(false);
    setOrgAdminModalOpen(false);
    setLiveUser(null);
    setAuthRequired(true);
    await refreshAuth();
  };

  const handleLocalSignIn = async (username: string) => {
    await registerUser(username);
    await refreshAuth();
  };

  const postPlannerAction = async (payload: Record<string, unknown>) => {
    if (!USE_LIVE_API) return null;
    try {
      const res = await fetch('/api/planner', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Action failed');
      }
      return (await res.json()) as Record<string, unknown>;
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to sync change.');
      void refreshLive(true);
      return null;
    }
  };

  const currentUser = USE_LIVE_API
    ? (liveUser ?? DEMO_USERS[0])
    : (DEMO_USERS.find((u) => u.id === currentUserId) ?? DEMO_USERS[0]);
  const allUsers = USE_LIVE_API ? liveAllUsers : DEMO_USERS;
  const canEditShips =
    currentUser.isAdmin || state.architectUserIds.includes(currentUser.id);

  const markTourSeen = () => {
    setTourSeen(true);
    try {
      localStorage.setItem(TOUR_SEEN_KEY, 'true');
    } catch {
      // Ignore
    }
  };

  const handleSwitchUser = (userId: string) => {
    setCurrentUserId(userId);
    const nextUser = DEMO_USERS.find((u) => u.id === userId);
    const nextCanEdit =
      Boolean(nextUser?.isAdmin) ||
      (nextUser ? state.architectUserIds.includes(nextUser.id) : false);
    if (!nextCanEdit && activeTab === 'ship-editor') {
      setActiveTab('events');
    }
  };

  const handleMarkAllRead = async () => {
    if (USE_LIVE_API) {
      try {
        await markNotificationsRead();
        await refreshAuth();
      } catch {
        // Ignore
      }
      return;
    }
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.userId === currentUser.id ? { ...n, read: true } : n,
      ),
    }));
  };

  const handleClearNotifications = async () => {
    if (USE_LIVE_API) {
      try {
        await clearNotifications();
        await refreshAuth();
      } catch {
        // Ignore
      }
      return;
    }
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.filter((n) => n.userId !== currentUser.id),
    }));
  };

  // Universal notifications: in live mode, merge OrgUsers.notifications so Production + Planner share one Bell
  const universalNotifications = USE_LIVE_API
    ? (authSession.user?.notifications ?? []).map((n) => ({
        id: n.id,
        userId: currentUser.id,
        eventId: 'universal',
        eventTitle: 'OrgForge // Notification',
        kind: 'slot_updated' as const,
        message: n.message,
        createdAt: n.createdAt,
        read: n.read,
      }))
    : state.notifications;

  const handleResetDemo = () => {
    const fresh = resetPlannerState();
    setState(fresh);
    setSelectedEventId(fresh.events[0]?.id ?? '');
  };

  const handleImportShips = (templates: ShipTemplate[]) => {
    setState((prev) => {
      let next = prev;
      for (const tpl of templates) {
        next = upsertShipTemplate(next, tpl);
        if (USE_LIVE_API) void postPlannerAction({ action: 'saveShip', template: tpl });
      }
      return next;
    });
  };

  const syncUpdatedEvent = (
    nextState: PlannerState,
    eventId: string,
    displacedCrew?: { discordId: string; message: string }[],
  ) => {
    if (!USE_LIVE_API) return;
    const updated = nextState.events.find((e) => e.id === eventId);
    if (updated) {
      void postPlannerAction({ action: 'saveEvent', event: updated, displacedCrew });
    }
  };

  // Loading / Auth Gate in Live Netlify Mode
  if (USE_LIVE_API && loadingLive) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#121316] text-[#8B929E]">
        <Loader2 className="h-7 w-7 animate-spin text-[#9DA938]" />
        <p className="font-mono-tech text-xs tracking-wider uppercase">
          Loading OrgForge Ops Planner...
        </p>
      </div>
    );
  }

  if (USE_LIVE_API && authRequired) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center p-4">
        <div className="ref-panel w-full max-w-md overflow-hidden shadow-2xl">
          <div className="ref-strip">
            <span>// ORGFORGE OPS PLANNER</span>
            <span className="text-[#9DA938]">AUTH REQUIRED</span>
          </div>
          <div className="space-y-4 p-6 text-center">
            <Shield className="mx-auto h-10 w-10 text-[#9DA938]" />
            <h1 className="font-display text-xl font-semibold tracking-[0.12em] text-[#ECEEF2] uppercase">
              Sign In to Join Operations
            </h1>
            <p className="text-xs leading-relaxed text-[#9BA3B0]">
              Sign in with your Discord account to view scheduled fleet ops, deploy ships, and
              claim crew positions. Allies with an invite link do not need to be in the same org.
            </p>
            <div className="flex flex-col gap-2 pt-2">
              <a
                href={`/api/auth/discord?returnTo=${encodeURIComponent(window.location.pathname + window.location.search)}`}
                className="ref-btn-olive font-mono-tech inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs uppercase"
              >
                <LogIn className="h-4 w-4" />
                Sign In with Discord
              </a>
              <button
                type="button"
                onClick={() => onNavigate('/')}
                className="ref-btn-steel font-mono-tech px-4 py-2 text-[10px] uppercase"
              >
                Back to OrgForge Hub
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      <TopNav
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        currentUser={currentUser}
        authUser={authSession.user}
        memberOrgs={authSession.memberOrgs}
        activeOrgId={activeOrgId}
        canManageActiveOrg={canManageActiveOrg}
        demoUsers={allUsers}
        architectUserIds={state.architectUserIds}
        isLiveMode={USE_LIVE_API}
        onNavigate={onNavigate}
        onSwitchUser={handleSwitchUser}
        onSwitchOrg={(id) => void handleSwitchOrg(id)}
        onOpenOrgModal={() => setOrgModalOpen(true)}
        onOpenOrgAdminModal={() => setOrgAdminModalOpen(true)}
        onOpenOrgsDirectoryModal={() => setOrgsDirectoryOpen(true)}
        onOpenAboutModal={() => setAboutModalOpen(true)}
        onLogout={() => void handleLogout()}
        notifications={universalNotifications}
        onMarkAllRead={() => void handleMarkAllRead()}
        onClearNotifications={() => void handleClearNotifications()}
        onResetDemo={handleResetDemo}
        onStartTour={() => {
          setActiveTab('events');
          setTourStepIndex(0);
        }}
        tourSeen={tourSeen}
        eventCount={state.events.length}
        shipCount={state.shipTemplates.length}
        pendingShipCount={state.shipTemplates.filter((s) => !s.verified).length}
      />

      {apiError && (
        <div className="mx-4 mt-2 flex items-center justify-between rounded-[2px] border border-[#963830] bg-[#963830]/20 px-3 py-2 text-xs text-[#FFD5D1]">
          <span>{apiError}</span>
          <button
            type="button"
            onClick={() => setApiError(null)}
            className="font-mono-tech text-[10px] underline uppercase"
          >
            Dismiss
          </button>
        </div>
      )}

      <main className="flex-1">
        {activeTab === 'ship-editor' && canEditShips ? (
          <AdminShipEditorTab
            shipTemplates={state.shipTemplates}
            currentUser={currentUser}
            allUsers={allUsers}
            architectUserIds={state.architectUserIds}
            onGrantArchitect={(u) => {
              setState((prev) => grantArchitectRole(prev, u, currentUser.username));
              void postPlannerAction({ action: 'grantArchitect', targetUserId: u.id });
            }}
            onRevokeArchitect={(u) => {
              setState((prev) => revokeArchitectRole(prev, u, currentUser.username));
              void postPlannerAction({ action: 'revokeArchitect', targetUserId: u.id });
            }}
            onSaveShip={(tpl) => {
              setState((prev) => upsertShipTemplate(prev, tpl));
              void postPlannerAction({ action: 'saveShip', template: tpl });
            }}
            onDeleteShip={(id) => {
              setState((prev) => deleteShipTemplate(prev, id));
              void postPlannerAction({ action: 'deleteShip', shipId: id });
            }}
            onImportShips={handleImportShips}
          />
        ) : (
          <EventsTab
            events={state.events}
            selectedEventId={selectedEventId}
            onSelectEvent={setSelectedEventId}
            shipTemplates={state.shipTemplates}
            currentUser={currentUser}
            webhookLogs={state.webhookLogs}
            onOpenCreateEvent={() => setCreateModalOpen(true)}
            onOpenEditEvent={(evt) => setEditingEvent(evt)}
            onSetAttendance={(eventId, status) =>
              setState((prev) => {
                const next = setAttendance(prev, eventId, currentUser, status);
                syncUpdatedEvent(next, eventId);
                return next;
              })
            }
            myHangarShips={myHangarShips}
            orgShipCounts={orgShipCounts}
            onAddShip={(eventId, tpl, callsign, removeOld, options) =>
              setState((prev) => {
                const next = addShipToEvent(
                  prev,
                  eventId,
                  tpl,
                  currentUser,
                  callsign,
                  removeOld,
                  options,
                );
                syncUpdatedEvent(next, eventId);
                return next;
              })
            }
            onClaimOrLeaveSlot={(eventId, shipId, slotId, removeOld) =>
              setState((prev) => {
                const next = claimOrLeaveSlot(
                  prev,
                  eventId,
                  shipId,
                  slotId,
                  currentUser,
                  removeOld,
                );
                syncUpdatedEvent(next, eventId);
                return next;
              })
            }
            onToggleSlotClosed={(eventId, shipId, slotId) =>
              setState((prev) => {
                const next = toggleSlotClosed(prev, eventId, shipId, slotId);
                syncUpdatedEvent(next, eventId);
                return next;
              })
            }
            onSetAllSlotsClosed={(eventId, shipId, closeAll) =>
              setState((prev) => {
                const next = setAllShipSlotsClosed(prev, eventId, shipId, closeAll);
                syncUpdatedEvent(next, eventId);
                return next;
              })
            }
            onAddCustomTeam={(eventId, shipId, label, min, max, teamType, description) =>
              setState((prev) => {
                const next = addCustomTeamSlot(
                  prev,
                  eventId,
                  shipId,
                  label,
                  min,
                  max,
                  teamType,
                  description,
                );
                syncUpdatedEvent(next, eventId);
                return next;
              })
            }
            onRemoveCustomTeam={(eventId, shipId, slotId) =>
              setState((prev) => {
                const next = removeCustomTeamSlot(prev, eventId, shipId, slotId);
                syncUpdatedEvent(next, eventId);
                return next;
              })
            }
            onRemoveShip={(eventId, shipId) =>
              setState((prev) => {
                const next = removeShipFromEvent(prev, eventId, shipId, currentUser.username);
                const oldEvt = prev.events.find((e) => e.id === eventId);
                const oldShip = oldEvt?.ships.find((s) => s.id === shipId);
                const tpl = prev.shipTemplates.find((t) => t.id === oldShip?.shipTemplateId);
                const shipLabel = oldShip?.callsign
                  ? `${tpl?.name ?? 'Ship'} "${oldShip.callsign}"`
                  : tpl?.name ?? 'Ship';
                const displacedMap = new Map<string, string>();
                for (const sl of oldShip?.slots ?? []) {
                  for (const a of sl.assignees) {
                    if (a.discordId) displacedMap.set(a.discordId, a.username);
                  }
                }
                const displacedCrew = Array.from(displacedMap.keys()).map((discordId) => ({
                  discordId,
                  message: `${shipLabel} was removed from "${oldEvt?.title ?? 'Op'}" by ${currentUser.username}. You were moved back to Attending (Unassigned).`,
                }));
                syncUpdatedEvent(next, eventId, displacedCrew);
                return next;
              })
            }
            onSetCarrierAttachment={(eventId, shipId, carrierId) =>
              setState((prev) => {
                const next = setShipCarrierAttachment(prev, eventId, shipId, carrierId);
                syncUpdatedEvent(next, eventId);
                return next;
              })
            }
            onAddSquad={(eventId, name, min, max, desc, teamType) =>
              setState((prev) => {
                const next = addSquadToEvent(
                  prev,
                  eventId,
                  currentUser,
                  name,
                  min,
                  max,
                  desc,
                  teamType,
                );
                syncUpdatedEvent(next, eventId);
                return next;
              })
            }
            onRemoveSquad={(eventId, squadId) =>
              setState((prev) => {
                const next = removeSquadFromEvent(prev, eventId, squadId);
                syncUpdatedEvent(next, eventId);
                return next;
              })
            }
            onJoinOrLeaveSquad={(eventId, squadId, removeOld) =>
              setState((prev) => {
                const next = joinOrLeaveSquad(prev, eventId, squadId, currentUser, removeOld);
                syncUpdatedEvent(next, eventId);
                return next;
              })
            }
          />
        )}
      </main>

      {createModalOpen && (
        <EventCreateModal
          prefillDraft={prefillDraft ?? undefined}
          onClose={() => {
            setCreateModalOpen(false);
            setPrefillDraft(null);
          }}
          onSubmit={(input) => {
            const res = createEvent(state, currentUser, input);
            setState(res.state);
            setSelectedEventId(res.created.id);
            setCreateModalOpen(false);
            setPrefillDraft(null);
            if (USE_LIVE_API) {
              void postPlannerAction({ action: 'createEvent', event: res.created }).then(
                (resp) => {
                  const saved = resp?.event as PlannerEvent | undefined;
                  if (saved?.id) {
                    setState((prev) => ({
                      ...prev,
                      events: prev.events.map((e) => (e.id === res.created.id ? saved : e)),
                    }));
                    setSelectedEventId(saved.id);
                  }
                },
              );
            }
          }}
        />
      )}

      {editingEvent && (
        <EventCreateModal
          initialEvent={editingEvent}
          onClose={() => setEditingEvent(null)}
          onSubmit={(input) => {
            setState((prev) => {
              const next = updateEventDetails(prev, editingEvent.id, input);
              syncUpdatedEvent(next, editingEvent.id);
              return next;
            });
            setEditingEvent(null);
          }}
          onDelete={(notifyAll) => {
            const deletedId = editingEvent.id;
            setState((prev) => {
              const next = deleteEvent(prev, deletedId, currentUser.username, notifyAll);
              if (selectedEventId === deletedId) {
                setSelectedEventId(next.events[0]?.id ?? '');
              }
              return next;
            });
            void postPlannerAction({ action: 'deleteEvent', eventId: deletedId, notifyAll });
            setEditingEvent(null);
          }}
        />
      )}

      {!loadingLive &&
        !authRequired &&
        !createModalOpen &&
        !editingEvent &&
        tourStepIndex === null && (() => {
          const overdueHostOps = getHostOverdueOps(
            state.events,
            currentUser,
            new Set(dismissedCleanupIds),
          );
          if (overdueHostOps.length === 0) return null;
          const persistDismissed = (idsToAdd: string[]) => {
            setDismissedCleanupIds((prev) => {
              const next = Array.from(new Set([...prev, ...idsToAdd]));
              try {
                window.sessionStorage.setItem(CLEANUP_DISMISSED_KEY, JSON.stringify(next));
              } catch {
                // Ignore sessionStorage unavailability
              }
              return next;
            });
          };
          return (
            <PastOpCleanupModal
              events={overdueHostOps}
              onDelete={(deletedId, notifyAll) => {
                setState((prev) => {
                  const next = deleteEvent(prev, deletedId, currentUser.username, notifyAll);
                  if (selectedEventId === deletedId) {
                    setSelectedEventId(next.events[0]?.id ?? '');
                  }
                  return next;
                });
                void postPlannerAction({ action: 'deleteEvent', eventId: deletedId, notifyAll });
              }}
              onKeep={(eventId) => persistDismissed([eventId])}
              onDismissAll={() => persistDismissed(overdueHostOps.map((e) => e.id))}
            />
          );
        })()}

      {tourStepIndex !== null && (
        <TourOverlay
          stepIndex={tourStepIndex}
          onChangeStep={setTourStepIndex}
          onClose={() => {
            if (tourStepIndex > 0) markTourSeen();
            setTourStepIndex(null);
          }}
        />
      )}

      {/* Shared OrgForge Modals (full parity with Production Center) */}
      {orgModalOpen && authSession.user && !authSession.user.banned && (
        <AuthOrgGate
          backendMode={backendMode}
          signedInUsername={authSession.user.username}
          allOrgs={authSession.allOrgs}
          memberOrgIds={authSession.user.orgIds}
          isModal
          onClose={() => setOrgModalOpen(false)}
          onLocalSignIn={handleLocalSignIn}
          onJoinOrg={handleJoinOrg}
          onCreateOrg={handleCreateOrg}
        />
      )}

      {orgAdminModalOpen && authSession.user && activeOrg && canManageActiveOrg && (
        <OrgAdminModal
          orgId={activeOrg.id}
          orgName={activeOrg.name}
          currentDiscordId={authSession.user.discordId}
          onClose={() => setOrgAdminModalOpen(false)}
          onOrgUpdated={() => {
            void refreshAuth();
            if (USE_LIVE_API) void refreshLive(true);
          }}
        />
      )}

      {orgsDirectoryOpen && (
        <OrgsDirectoryModal
          orgs={authSession.allOrgs}
          memberOrgIds={authSession.user?.orgIds ?? []}
          isSignedIn={Boolean(authSession.user)}
          onClose={() => setOrgsDirectoryOpen(false)}
          onSelectJoinOrg={() => setOrgModalOpen(true)}
        />
      )}

      {aboutModalOpen && <AboutModal onClose={() => setAboutModalOpen(false)} />}
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Compass, Loader2, LogIn, ShieldBan, UserPlus, Warehouse } from 'lucide-react';
import { AboutModal } from '../components/AboutModal';
import { AuthOrgGate } from '../components/AuthOrgGate';
import { OrgAdminModal } from '../components/OrgAdminModal';
import { OrgsDirectoryModal } from '../components/OrgsDirectoryModal';
import {
  clearNotifications,
  createOrg,
  getAuthSession,
  getStoreMode,
  joinOrg,
  logoutSession,
  markNotificationsRead,
  registerUser,
  setLocalIsAdmin,
  switchOrg,
} from '../data/wixStore';
import type { AuthSession } from '../types/ops';
import { computeOrgFleetStats, getHangarBootstrap, saveMyHangar } from './data/hangarStore';
import {
  buildHangarTourSampleData,
  TOUR_SAMPLE_ORG_NAME,
  TOUR_SAMPLE_PILOT_NAME,
} from './data/tourSampleData';
import type { HangarBootstrapData, HangarShipEntry, HangarTab } from './types/hangar';
import { HANGAR_TOUR_STEPS, HangarTourOverlay } from './components/HangarTourOverlay';
import { MyHangarTab } from './components/MyHangarTab';
import { OrgFleetTab } from './components/OrgFleetTab';
import { TopNav } from './components/TopNav';

interface HangarAppProps {
  onNavigate: (path: string) => void;
}

export function HangarApp({ onNavigate }: HangarAppProps) {
  const [session, setSession] = useState<AuthSession>({
    user: null,
    isAdmin: false,
    allOrgs: [],
    memberOrgs: [],
  });
  const [loadingSession, setLoadingSession] = useState(true);
  const [activeTab, setActiveTab] = useState<HangarTab>('my-hangar');

  const [bootstrap, setBootstrap] = useState<HangarBootstrapData>({
    shipTemplates: [],
    orgHangars: [],
    myHangar: null,
  });
  const [loadingHangar, setLoadingHangar] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);

  const hangarAbortRef = useRef<AbortController | null>(null);
  const hangarReqIdRef = useRef(0);
  const pendingShipsRef = useRef<HangarShipEntry[] | null>(null);
  const saveInFlightRef = useRef(false);
  const activeSavesRef = useRef(0);
  const saveStatusTimerRef = useRef<number | null>(null);

  const [orgModalOpen, setOrgModalOpen] = useState(false);
  const [orgAdminModalOpen, setOrgAdminModalOpen] = useState(false);
  const [orgsDirectoryOpen, setOrgsDirectoryOpen] = useState(false);
  const [aboutModalOpen, setAboutModalOpen] = useState(false);
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [tourSampleMyShips, setTourSampleMyShips] = useState<HangarShipEntry[] | null>(null);
  const preTourTabRef = useRef<HangarTab>('my-hangar');
  const [tourSeen, setTourSeen] = useState<boolean>(() => {
    try {
      return localStorage.getItem('orgforge.hangar.tourSeen.v1') === '1';
    } catch {
      return false;
    }
  });

  const tourOpen = tourStep !== null;

  const markTourSeen = () => {
    setTourSeen(true);
    try {
      localStorage.setItem('orgforge.hangar.tourSeen.v1', '1');
    } catch {
      // ignore storage quota errors
    }
  };

  const handleTourStepChange = (nextIndex: number) => {
    const step = HANGAR_TOUR_STEPS[nextIndex];
    if (step) setActiveTab(step.tab);
    setTourStep(nextIndex);
  };

  const handleStartTour = () => {
    preTourTabRef.current = activeTab;
    setTourSampleMyShips(null);
    handleTourStepChange(0);
    markTourSeen();
  };

  const handleCloseTour = () => {
    setTourStep(null);
    setTourSampleMyShips(null);
    setActiveTab(preTourTabRef.current);
  };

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
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load session.');
    } finally {
      setLoadingSession(false);
    }
  }, []);

  const refreshHangar = useCallback(
    async (orgId: string, user: AuthSession['user']) => {
      hangarAbortRef.current?.abort();
      const controller = new AbortController();
      hangarAbortRef.current = controller;
      const reqId = ++hangarReqIdRef.current;

      setLoadingHangar(true);
      setLoadError(null);
      try {
        const data = await getHangarBootstrap(orgId, user, controller.signal);
        if (controller.signal.aborted || reqId !== hangarReqIdRef.current) return;
        setBootstrap(data);
      } catch (err) {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === 'AbortError')
        ) {
          return;
        }
        if (reqId === hangarReqIdRef.current) {
          setLoadError(err instanceof Error ? err.message : 'Failed to load Hangar data.');
        }
      } finally {
        if (reqId === hangarReqIdRef.current) {
          setLoadingHangar(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    return () => {
      hangarAbortRef.current?.abort();
      if (saveStatusTimerRef.current !== null) {
        window.clearTimeout(saveStatusTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (loadingSession || session.user?.banned) return;
    void refreshHangar(activeOrgId, session.user);
  }, [loadingSession, session.user, activeOrgId, refreshHangar]);

  const handleSaveMyHangar = async (nextShips: HangarShipEntry[]) => {
    const user = session.user;
    if (!user) return;

    if (saveStatusTimerRef.current !== null) {
      window.clearTimeout(saveStatusTimerRef.current);
      saveStatusTimerRef.current = null;
    }
    setSaveStatus(null);
    setLoadError(null);

    // Optimistic update immediately
    setBootstrap((prev) => {
      const updatedMine = {
        discordId: user.discordId,
        username: user.username,
        avatarUrl: user.avatarUrl,
        ships: nextShips,
        updatedAt: new Date().toISOString(),
      };
      const existsInOrg = prev.orgHangars.some((h) => h.discordId === user.discordId);
      return {
        ...prev,
        myHangar: updatedMine,
        orgHangars: existsInOrg
          ? prev.orgHangars.map((h) => (h.discordId === user.discordId ? updatedMine : h))
          : [...prev.orgHangars, updatedMine],
      };
    });

    // Coalesce rapid consecutive saves: always flush the latest ships snapshot sequentially
    pendingShipsRef.current = nextShips;
    if (saveInFlightRef.current) {
      return;
    }

    saveInFlightRef.current = true;
    try {
      while (pendingShipsRef.current !== null) {
        const snapshot = pendingShipsRef.current;
        pendingShipsRef.current = null;
        activeSavesRef.current += 1;
        setSaving(true);
        try {
          const saved = await saveMyHangar(snapshot, user);
          // Only apply server response if no newer local edit arrived while in-flight
          if (pendingShipsRef.current === null) {
            setBootstrap((prev) => ({
              ...prev,
              myHangar: saved,
              orgHangars: prev.orgHangars.map((h) =>
                h.discordId === saved.discordId ? saved : h,
              ),
            }));
            setSaveStatus('SAVED');
            if (saveStatusTimerRef.current !== null) {
              window.clearTimeout(saveStatusTimerRef.current);
            }
            saveStatusTimerRef.current = window.setTimeout(() => {
              setSaveStatus(null);
              saveStatusTimerRef.current = null;
            }, 2000);
          }
        } catch (err) {
          pendingShipsRef.current = null;
          setLoadError(err instanceof Error ? err.message : 'Failed to save Hangar.');
          void refreshHangar(activeOrgId, user);
        } finally {
          activeSavesRef.current = Math.max(0, activeSavesRef.current - 1);
          if (activeSavesRef.current === 0) {
            setSaving(false);
          }
        }
      }
    } finally {
      saveInFlightRef.current = false;
    }
  };

  const handleLocalSignIn = async (username: string, asAdmin?: boolean) => {
    await registerUser(username);
    if (asAdmin !== undefined) setLocalIsAdmin(asAdmin);
    await refreshSession();
  };

  const handleJoinOrg = async (orgId: string, password: string) => {
    await joinOrg(orgId, password);
    await refreshSession();
  };

  const handleCreateOrg = async (name: string, password: string) => {
    await createOrg(name, password);
    await refreshSession();
  };

  const handleSwitchOrg = async (orgId: string) => {
    try {
      setLoadError(null);
      await switchOrg(orgId);
      await refreshSession();
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to switch organization.');
    }
  };

  const handleLogout = async () => {
    try {
      setLoadError(null);
      await logoutSession();
      setOrgModalOpen(false);
      setOrgAdminModalOpen(false);
      await refreshSession();
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to sign out.');
    }
  };

  const handleMarkNotificationsRead = async () => {
    try {
      await markNotificationsRead();
      await refreshSession();
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to update notifications.');
    }
  };

  const handleClearNotifications = async () => {
    try {
      await clearNotifications();
      await refreshSession();
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to clear notifications.');
    }
  };

  const realStats = computeOrgFleetStats(bootstrap.orgHangars, bootstrap.shipTemplates);
  const realMyShips = bootstrap.myHangar?.ships ?? [];

  const sampleBootstrap = useMemo(
    () => buildHangarTourSampleData(bootstrap.shipTemplates),
    [bootstrap.shipTemplates],
  );

  // During the guided tour, use an in-memory sample fleet whenever the user is signed out
  // or has an empty personal hangar / org fleet so every spotlight target is live.
  const usingSampleMyHangar =
    tourOpen && (!session.user || Boolean(session.user.banned) || realMyShips.length === 0);
  const usingSampleOrgFleet =
    tourOpen &&
    (!session.user || Boolean(session.user.banned) || !activeOrg || realStats.totalHulls === 0);
  const usingSampleTourData =
    activeTab === 'org-fleet' ? usingSampleOrgFleet : usingSampleMyHangar;

  const displayedTemplates =
    usingSampleMyHangar || usingSampleOrgFleet
      ? sampleBootstrap.shipTemplates
      : bootstrap.shipTemplates;
  const displayedMyShips = usingSampleMyHangar
    ? (tourSampleMyShips ?? sampleBootstrap.myHangar?.ships ?? [])
    : realMyShips;
  const displayedOrgHangars = usingSampleOrgFleet
    ? sampleBootstrap.orgHangars
    : bootstrap.orgHangars;
  const displayedStats = computeOrgFleetStats(displayedOrgHangars, displayedTemplates);
  const displayedOrgName = usingSampleOrgFleet
    ? TOUR_SAMPLE_ORG_NAME
    : (activeOrg?.name ?? 'Org');
  const displayedPilotName = usingSampleMyHangar
    ? (session.user?.username ?? TOUR_SAMPLE_PILOT_NAME)
    : (session.user?.username ?? TOUR_SAMPLE_PILOT_NAME);

  // Ephemeral in-memory save handler during sample tour preview (never persists to API or localStorage)
  const handleTourSampleSave = async (nextShips: HangarShipEntry[]) => {
    setTourSampleMyShips(nextShips);
  };

  return (
    <div className="flex min-h-screen flex-col">
      <TopNav
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        user={session.user}
        isAdmin={session.isAdmin}
        memberOrgs={session.memberOrgs}
        activeOrgId={activeOrgId}
        canManageActiveOrg={canManageActiveOrg}
        backendMode={backendMode}
        orgHullCount={displayedStats.totalHulls}
        myShipCount={displayedMyShips.length}
        notifications={session.user?.notifications ?? []}
        tourSeen={tourSeen}
        onStartTour={handleStartTour}
        onNavigate={onNavigate}
        onSwitchOrg={handleSwitchOrg}
        onOpenOrgModal={() => setOrgModalOpen(true)}
        onOpenOrgAdminModal={() => setOrgAdminModalOpen(true)}
        onOpenOrgsDirectoryModal={() => setOrgsDirectoryOpen(true)}
        onOpenSignInModal={() => setOrgModalOpen(true)}
        onOpenAboutModal={() => setAboutModalOpen(true)}
        onLogout={handleLogout}
        onMarkNotificationsRead={handleMarkNotificationsRead}
        onClearNotifications={handleClearNotifications}
      />

      <main className="flex w-full flex-1 flex-col px-4 py-4 sm:px-5">
        {loadError && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-[2px] border border-[#963830] bg-[#2B1517] px-4 py-2.5 font-mono-tech text-xs text-[#FFD5D1]">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => setLoadError(null)}
              className="text-[10px] underline uppercase hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {loadingSession && !tourOpen ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="h-6 w-6 animate-spin text-[#89A7C7]" />
          </div>
        ) : !tourOpen && session.user?.banned ? (
          <div className="ref-panel mx-auto max-w-md p-6 text-center">
            <ShieldBan className="mx-auto mb-3 h-8 w-8 text-[#F09A93]" />
            <h2 className="font-display text-lg font-bold tracking-wider uppercase">
              Account Suspended
            </h2>
            <p className="mt-1 text-xs text-[#8B929E]">
              {session.user.bannedReason || 'Your OrgForge access has been suspended.'}
            </p>
          </div>
        ) : !tourOpen && !session.user ? (
          <div className="ref-panel mx-auto max-w-lg overflow-hidden">
            <div className="ref-strip">
              <span>// ORGFORGE · FLEET HANGAR REGISTRY</span>
            </div>
            <div className="ref-hatch-steel h-1.5 w-full" />
            <div className="p-6 text-center">
              <Warehouse className="mx-auto mb-3 h-10 w-10 text-[#89A7C7]" />
              <h2 className="font-display text-xl font-bold tracking-wider text-[#ECEEF2] uppercase">
                Sign In to Access Your Org Hangar
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#8B929E]">
                Register the ships and vehicles you own, see your org&apos;s combined fleet by hull
                or pilot, export shareable PNG Fleet Cards, and deploy directly into Ops Planner.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                {backendMode === 'netlify-wix' ? (
                  <a
                    href={`/api/auth/discord?returnTo=${encodeURIComponent('/hangar')}`}
                    className="ref-btn-olive font-mono-tech inline-flex items-center gap-2 px-5 py-2.5 text-xs uppercase"
                  >
                    <LogIn className="h-4 w-4" />
                    Sign In with Discord
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => setOrgModalOpen(true)}
                    className="ref-btn-olive font-mono-tech inline-flex items-center gap-2 px-5 py-2.5 text-xs uppercase"
                  >
                    <LogIn className="h-4 w-4" />
                    Sign In (Local Preview)
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleStartTour}
                  className="ref-btn-steel font-mono-tech inline-flex items-center gap-2 px-4 py-2.5 text-xs uppercase"
                >
                  <Compass className="h-4 w-4" />
                  Take Guided Tour
                </button>
              </div>
            </div>
          </div>
        ) : !tourOpen && !activeOrg && activeTab === 'org-fleet' ? (
          <div className="ref-panel mx-auto max-w-lg p-6 text-center">
            <UserPlus className="mx-auto mb-3 h-8 w-8 text-[#9DA938]" />
            <h2 className="font-display text-lg font-bold tracking-wider uppercase">
              Join or Create an Org
            </h2>
            <p className="mt-1 text-xs text-[#8B929E]">
              Join an organization to view the combined Org Fleet, or switch to{' '}
              <strong>My Hangar</strong> to start adding your own ships now.
            </p>
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => setOrgModalOpen(true)}
                className="ref-btn-olive font-mono-tech px-4 py-2 text-xs uppercase"
              >
                Join / Create Org
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('my-hangar')}
                className="ref-btn-steel font-mono-tech px-4 py-2 text-xs uppercase"
              >
                Open My Hangar
              </button>
            </div>
          </div>
        ) : loadingHangar && displayedTemplates.length === 0 ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="h-6 w-6 animate-spin text-[#89A7C7]" />
          </div>
        ) : activeTab === 'org-fleet' ? (
          <OrgFleetTab
            orgName={displayedOrgName}
            orgHangars={displayedOrgHangars}
            shipTemplates={displayedTemplates}
            onSwitchToMyHangar={() => setActiveTab('my-hangar')}
            tourFocusStep={tourStep}
          />
        ) : (
          <MyHangarTab
            pilotName={displayedPilotName}
            shipTemplates={displayedTemplates}
            ships={displayedMyShips}
            saving={usingSampleMyHangar ? false : saving}
            saveStatus={usingSampleMyHangar ? null : saveStatus}
            onSave={usingSampleMyHangar ? handleTourSampleSave : handleSaveMyHangar}
            tourFocusStep={tourStep}
          />
        )}
      </main>

      {/* Shared OrgForge Modals */}
      {orgModalOpen && (
        <AuthOrgGate
          backendMode={backendMode}
          signedInUsername={session.user?.username ?? null}
          allOrgs={session.allOrgs}
          memberOrgIds={session.user?.orgIds ?? []}
          isModal
          onClose={() => setOrgModalOpen(false)}
          onLocalSignIn={handleLocalSignIn}
          onJoinOrg={handleJoinOrg}
          onCreateOrg={handleCreateOrg}
        />
      )}

      {orgAdminModalOpen && session.user && activeOrg && canManageActiveOrg && (
        <OrgAdminModal
          orgId={activeOrg.id}
          orgName={activeOrg.name}
          currentDiscordId={session.user.discordId}
          onClose={() => setOrgAdminModalOpen(false)}
          onOrgUpdated={() => {
            void refreshSession();
            void refreshHangar(activeOrgId, session.user);
          }}
        />
      )}

      {orgsDirectoryOpen && (
        <OrgsDirectoryModal
          orgs={session.allOrgs}
          memberOrgIds={session.user?.orgIds ?? []}
          isSignedIn={Boolean(session.user)}
          onClose={() => setOrgsDirectoryOpen(false)}
          onSelectJoinOrg={() => setOrgModalOpen(true)}
        />
      )}

      {aboutModalOpen && <AboutModal onClose={() => setAboutModalOpen(false)} />}

      {tourStep !== null && (
        <HangarTourOverlay
          stepIndex={tourStep}
          onChangeStep={handleTourStepChange}
          onClose={handleCloseTour}
          sampleDataActive={usingSampleTourData}
          isSignedIn={Boolean(session.user)}
          backendMode={backendMode}
          onSignIn={() => {
            handleCloseTour();
            setOrgModalOpen(true);
          }}
        />
      )}
    </div>
  );
}

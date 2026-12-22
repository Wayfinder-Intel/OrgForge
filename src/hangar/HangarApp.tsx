import { useCallback, useEffect, useState } from 'react';
import { Loader2, LogIn, ShieldBan, UserPlus, Warehouse } from 'lucide-react';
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

  const [orgModalOpen, setOrgModalOpen] = useState(false);
  const [orgAdminModalOpen, setOrgAdminModalOpen] = useState(false);
  const [orgsDirectoryOpen, setOrgsDirectoryOpen] = useState(false);
  const [aboutModalOpen, setAboutModalOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [tourStep, setTourStep] = useState(0);
  const [tourSeen, setTourSeen] = useState<boolean>(() => {
    try {
      return localStorage.getItem('orgforge.hangar.tourSeen.v1') === '1';
    } catch {
      return false;
    }
  });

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
      setLoadingHangar(true);
      setLoadError(null);
      try {
        const data = await getHangarBootstrap(orgId, user);
        setBootstrap(data);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Failed to load Hangar data.');
      } finally {
        setLoadingHangar(false);
      }
    },
    [],
  );

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    if (loadingSession || session.user?.banned) return;
    void refreshHangar(activeOrgId, session.user);
  }, [loadingSession, session.user, activeOrgId, refreshHangar]);

  const handleSaveMyHangar = async (nextShips: HangarShipEntry[]) => {
    if (!session.user) return;
    setSaving(true);
    setSaveStatus(null);
    // Optimistic update
    setBootstrap((prev) => {
      const updatedMine = {
        discordId: session.user!.discordId,
        username: session.user!.username,
        avatarUrl: session.user!.avatarUrl,
        ships: nextShips,
        updatedAt: new Date().toISOString(),
      };
      const existsInOrg = prev.orgHangars.some(
        (h) => h.discordId === session.user!.discordId,
      );
      return {
        ...prev,
        myHangar: updatedMine,
        orgHangars: existsInOrg
          ? prev.orgHangars.map((h) =>
              h.discordId === session.user!.discordId ? updatedMine : h,
            )
          : [...prev.orgHangars, updatedMine],
      };
    });

    try {
      const saved = await saveMyHangar(nextShips, session.user);
      setBootstrap((prev) => ({
        ...prev,
        myHangar: saved,
        orgHangars: prev.orgHangars.map((h) =>
          h.discordId === saved.discordId ? saved : h,
        ),
      }));
      setSaveStatus('SAVED');
      window.setTimeout(() => setSaveStatus(null), 2000);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to save Hangar.');
      void refreshHangar(activeOrgId, session.user);
    } finally {
      setSaving(false);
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
    await switchOrg(orgId);
    await refreshSession();
  };

  const handleLogout = async () => {
    await logoutSession();
    setOrgModalOpen(false);
    setOrgAdminModalOpen(false);
    await refreshSession();
  };

  const handleMarkNotificationsRead = async () => {
    await markNotificationsRead();
    await refreshSession();
  };

  const handleClearNotifications = async () => {
    await clearNotifications();
    await refreshSession();
  };

  const stats = computeOrgFleetStats(bootstrap.orgHangars, bootstrap.shipTemplates);
  const myShips = bootstrap.myHangar?.ships ?? [];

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
        orgHullCount={stats.totalHulls}
        myShipCount={myShips.length}
        notifications={session.user?.notifications ?? []}
        tourSeen={tourSeen}
        onStartTour={() => {
          handleTourStepChange(0);
          setTourOpen(true);
          markTourSeen();
        }}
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
          <div className="mb-4 rounded-[2px] border border-[#963830] bg-[#2B1517] px-4 py-2.5 font-mono-tech text-xs text-[#FFD5D1]">
            {loadError}
          </div>
        )}

        {loadingSession ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="h-6 w-6 animate-spin text-[#89A7C7]" />
          </div>
        ) : session.user?.banned ? (
          <div className="ref-panel mx-auto max-w-md p-6 text-center">
            <ShieldBan className="mx-auto mb-3 h-8 w-8 text-[#F09A93]" />
            <h2 className="font-display text-lg font-bold tracking-wider uppercase">
              Account Suspended
            </h2>
            <p className="mt-1 text-xs text-[#8B929E]">
              {session.user.bannedReason || 'Your OrgForge access has been suspended.'}
            </p>
          </div>
        ) : !session.user ? (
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
              <div className="mt-5 flex justify-center">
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
              </div>
            </div>
          </div>
        ) : !activeOrg && activeTab === 'org-fleet' ? (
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
        ) : loadingHangar && bootstrap.shipTemplates.length === 0 ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="h-6 w-6 animate-spin text-[#89A7C7]" />
          </div>
        ) : activeTab === 'org-fleet' ? (
          <OrgFleetTab
            orgName={activeOrg?.name ?? 'Org'}
            orgHangars={bootstrap.orgHangars}
            shipTemplates={bootstrap.shipTemplates}
            onSwitchToMyHangar={() => setActiveTab('my-hangar')}
          />
        ) : (
          <MyHangarTab
            pilotName={session.user.username}
            shipTemplates={bootstrap.shipTemplates}
            ships={myShips}
            saving={saving}
            saveStatus={saveStatus}
            onSave={handleSaveMyHangar}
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

      {tourOpen && (
        <HangarTourOverlay
          stepIndex={tourStep}
          onChangeStep={handleTourStepChange}
          onClose={() => setTourOpen(false)}
        />
      )}
    </div>
  );
}

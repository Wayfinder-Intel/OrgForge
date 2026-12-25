import { lazy, StrictMode, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { HubPage } from './suite/HubPage';

const App = lazy(() => import('./App'));
const CargoApp = lazy(() => import('./cargo/CargoApp').then((m) => ({ default: m.CargoApp })));
const HangarApp = lazy(() => import('./hangar/HangarApp').then((m) => ({ default: m.HangarApp })));
const PlannerApp = lazy(() =>
  import('./planner/PlannerApp').then((m) => ({ default: m.PlannerApp })),
);
const VaultApp = lazy(() => import('./vault/VaultApp').then((m) => ({ default: m.VaultApp })));

type ActiveRoute = 'hub' | 'production' | 'planner' | 'hangar' | 'cargo' | 'vault';

function RouteLoadingFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#121316] px-4 text-[#E6E8EC]">
      <div className="ref-panel w-full max-w-xs overflow-hidden">
        <div className="ref-strip">
          <span>// ORGFORGE</span>
          <span className="text-[#DCE67A]">SYNC</span>
        </div>
        <div className="ref-hatch-olive h-1 w-full opacity-85" />
        <div className="flex items-center gap-3 px-4 py-4">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#3B4352] border-t-[#9DA938]" />
          <span className="font-mono-tech text-[11px] tracking-[0.12em] text-[#B8C0CC] uppercase">
            Initializing module…
          </span>
        </div>
      </div>
    </div>
  );
}

function resolveRoute(pathname: string): ActiveRoute {
  if (pathname.startsWith('/planner')) return 'planner';
  if (pathname.startsWith('/production')) return 'production';
  if (pathname.startsWith('/hangar') || pathname.startsWith('/hanger')) return 'hangar';
  if (pathname.startsWith('/cargo')) return 'cargo';
  if (pathname.startsWith('/vault')) return 'vault';
  return 'hub';
}

function OrgForgeRouter() {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);

  useEffect(() => {
    const onPop = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = (nextPath: string) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
      setPathname(nextPath);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  };

  const activeRoute = resolveRoute(pathname);

  useEffect(() => {
    if (activeRoute === 'planner') {
      document.title = 'OrgForge // Ops Planner';
    } else if (activeRoute === 'production') {
      document.title = 'OrgForge // Production Center';
    } else if (activeRoute === 'hangar') {
      document.title = 'OrgForge // Hangar';
    } else if (activeRoute === 'cargo') {
      document.title = 'OrgForge // Cargo Route Planner';
    } else if (activeRoute === 'vault') {
      document.title = 'OrgForge // Material Vault';
    } else {
      document.title = 'OrgForge // Suite Hub';
    }
  }, [activeRoute]);

  if (activeRoute === 'planner') {
    return (
      <Suspense fallback={<RouteLoadingFallback />}>
        <PlannerApp onNavigate={navigate} />
      </Suspense>
    );
  }

  if (activeRoute === 'production') {
    return (
      <Suspense fallback={<RouteLoadingFallback />}>
        <App onNavigate={navigate} />
      </Suspense>
    );
  }

  if (activeRoute === 'hangar') {
    return (
      <Suspense fallback={<RouteLoadingFallback />}>
        <HangarApp onNavigate={navigate} />
      </Suspense>
    );
  }

  if (activeRoute === 'cargo') {
    return (
      <Suspense fallback={<RouteLoadingFallback />}>
        <CargoApp onNavigate={navigate} />
      </Suspense>
    );
  }

  if (activeRoute === 'vault') {
    return (
      <Suspense fallback={<RouteLoadingFallback />}>
        <VaultApp onNavigate={navigate} />
      </Suspense>
    );
  }

  return <HubPage onNavigate={navigate} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <OrgForgeRouter />
  </StrictMode>,
);

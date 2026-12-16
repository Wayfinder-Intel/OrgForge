import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { PlannerApp } from './planner/PlannerApp';
import { HubPage } from './suite/HubPage';

type ActiveRoute = 'hub' | 'production' | 'planner';

function resolveRoute(pathname: string): ActiveRoute {
  if (pathname.startsWith('/planner')) return 'planner';
  if (pathname.startsWith('/production')) return 'production';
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
    } else {
      document.title = 'OrgForge // Suite Hub';
    }
  }, [activeRoute]);

  if (activeRoute === 'planner') {
    return <PlannerApp onNavigate={navigate} />;
  }

  if (activeRoute === 'production') {
    return <App onNavigate={navigate} />;
  }

  return <HubPage onNavigate={navigate} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <OrgForgeRouter />
  </StrictMode>,
);

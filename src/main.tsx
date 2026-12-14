import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { PlannerApp } from './planner/PlannerApp';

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
    }
  };

  const isPlanner = pathname.startsWith('/planner');

  useEffect(() => {
    document.title = isPlanner ? 'OrgForge // Ops Planner' : 'OrgForge // Production Center';
  }, [isPlanner]);

  if (isPlanner) {
    return <PlannerApp onSwitchToProduction={() => navigate('/')} />;
  }

  return <App onSwitchToPlanner={() => navigate('/planner')} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <OrgForgeRouter />
  </StrictMode>,
);

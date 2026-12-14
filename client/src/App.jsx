import { Component, lazy, Suspense, useEffect, useState } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { MapPinOff } from 'lucide-react';
import Layout from './components/layout/Layout.jsx';
import { Alert, Button, Empty, Spinner } from './components/ui/index.jsx';
import { preloadProject } from './store/actions.js';
import { useStore } from './store/store.js';

const pages = {
  '/': lazy(() => import('./pages/OverviewPage.jsx')), '/map': lazy(() => import('./pages/MapPage.jsx')), '/raster': lazy(() => import('./pages/RasterPage.jsx')),
  '/spatial': lazy(() => import('./pages/SpatialPage.jsx')), '/environment': lazy(() => import('./pages/EnvironmentPage.jsx')), '/exports': lazy(() => import('./pages/ExportsPage.jsx')), '/data': lazy(() => import('./pages/DataPage.jsx')),
  '/reports': lazy(() => import('./pages/ReportsPage.jsx')), '/project': lazy(() => import('./pages/ProjectPage.jsx')), '/settings': lazy(() => import('./pages/SettingsPage.jsx')),
};

class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) { return { error }; }

  render() {
    if (!this.state.error) return this.props.children;
    return <div className="p-6"><Alert tone="error" title="This page stopped working"><p>{this.state.error.message}</p><p className="mt-1">Your datasets are not affected.</p><Button size="sm" className="mt-2" onClick={() => this.setState({ error: null })}>Try again</Button></Alert></div>;
  }
}

export default function App() {
  const { pathname } = useLocation(); const status = useStore((s) => s.status); const loadError = useStore((s) => s.loadError); const load = useStore((s) => s.load);
  const toast = useStore((s) => s.toast); const [step, setStep] = useState(import.meta.env.VITE_ONLINE ? 'Project data' : null);
  useEffect(() => {
    (async () => {
      await load();
      if (!import.meta.env.VITE_ONLINE) return;
      try { if (useStore.getState().status === 'ready') await preloadProject(setStep); } catch (e) { toast(`Some project data could not be loaded. Reload the page to try again. ${e.message}`, 'error'); }
      setStep(null);
    })();
  }, [load, toast]);
  const blocked = status === 'error' && pathname !== '/settings';
  return (
    <Layout>
      <ErrorBoundary key={pathname}>
        {status === 'loading' ? <Spinner label="Loading datasets" /> : step ? <Spinner label={`Downloading project data: ${step}`} /> : blocked ? (
          <div className="p-6"><Alert tone="error" title="Datasets could not be loaded"><p>{loadError}</p><div className="mt-2 flex gap-2"><Button size="sm" onClick={load}>Retry</Button><Link className="inline-flex items-center px-2 underline" to="/settings">Open Settings</Link></div></Alert></div>
        ) : (
          <Suspense fallback={<Spinner label="Opening page" />}>
            <Routes>
              {Object.entries(pages).map(([path, Page]) => <Route key={path} path={path} element={<Page />} />)}
              <Route path="*" element={<Empty icon={MapPinOff} title="Page not found" action={<Link className="underline" to="/">Go to the dashboard</Link>}>This address does not match any page.</Empty>} />
            </Routes>
          </Suspense>
        )}
      </ErrorBoundary>
    </Layout>
  );
}

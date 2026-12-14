import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ChevronRight, HardDrive, Menu, Server, Upload, X } from 'lucide-react';
import { NAV } from '../../nav.js';
import { useStore } from '../../store/store.js';
import { Alert, cx, IconButton, SampleBadge } from '../ui/index.jsx';

function Sidebar({ open, onNavigate }) {
  return (
    <aside className={cx('no-print fixed inset-y-0 left-0 z-[1200] flex w-60 flex-col bg-nav text-nav-ink transition-transform lg:static lg:w-16 lg:translate-x-0 xl:w-60', open ? 'translate-x-0' : '-translate-x-full')}>
      <Link to="/" onClick={onNavigate} className="flex min-h-16 items-center gap-3 border-b border-white/10 px-4 text-white">
        <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-8 rounded ring-1 ring-white/15" />
        <span className="leading-tight lg:hidden xl:block"><span className="block font-semibold">Bangka Belitung</span><span className="block text-xs text-nav-ink">Tin mining and environment</span></span>
      </Link>
      <nav aria-label="Main" className="flex-1 overflow-y-auto p-2">
        {NAV.map(({ path, label, icon: Icon }) => (
          <NavLink key={path} to={path} end title={label} onClick={onNavigate} className={({ isActive }) => cx('mb-0.5 flex min-h-10 items-center gap-3 rounded-md px-3 transition-colors lg:justify-center xl:justify-start', isActive ? 'bg-nav-2 font-medium text-white' : 'hover:bg-white/5 hover:text-white')}>
            <Icon size={18} className="shrink-0" aria-hidden /><span className="lg:sr-only xl:not-sr-only">{label}</span>
          </NavLink>))}
      </nav>
      <p className="border-t border-white/10 px-4 py-3 font-mono text-[11px] leading-relaxed lg:hidden xl:block">105.0°–108.5° E<br />1.3°–3.4° S</p>
    </aside>
  );
}
function Toasts() {
  const toasts = useStore((s) => s.toasts); const dismiss = useStore((s) => s.dismissToast);
  return <div aria-live="polite" className="no-print fixed bottom-4 right-4 z-[2000] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2">{toasts.map((t) => <div key={t.id} className="relative shadow-lg"><Alert tone={t.tone} className="pr-10">{t.message}</Alert><IconButton icon={X} label="Dismiss" className="absolute right-0.5 top-0.5" onClick={() => dismiss(t.id)} /></div>)}</div>;
}
export default function Layout({ children }) {
  const [open, setOpen] = useState(false); const { pathname } = useLocation(); const current = NAV.find((n) => n.path === pathname);
  const storage = useStore((s) => s.settings.storage); const datasets = useStore((s) => s.datasets); const samples = datasets.some((d) => d.isSample);
  useEffect(() => { document.title = `${current?.label ?? 'Page not found'} | Bangka Belitung Tin GIS`; }, [current]);
  return (
    <div className="flex h-full">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[3000] focus:rounded focus:bg-white focus:px-3 focus:py-2">Skip to content</a>
      <Sidebar open={open} onNavigate={() => setOpen(false)} />
      {open && <button type="button" aria-label="Close menu" className="fixed inset-0 z-[1100] bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex min-h-14 items-center justify-between gap-3 border-b border-line bg-white px-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <IconButton icon={Menu} label="Open menu" className="lg:hidden" onClick={() => setOpen(true)} />
            <nav aria-label="Breadcrumb"><ol className="flex min-w-0 items-center gap-1.5 text-[13px]"><li className="hidden sm:block">{pathname === '/' ? <span className="text-ink-3">Home</span> : <Link to="/" className="text-ink-3 hover:underline">Home</Link>}</li><li aria-hidden className="hidden text-[#a3b0ba] sm:block"><ChevronRight size={14} /></li><li aria-current="page" className="truncate font-medium">{current?.label ?? 'Not found'}</li></ol></nav>
          </div>
          <div className="flex items-center gap-3 text-[13px]">
            {samples && <Link to="/data" title="Some datasets are marked as sample data"><SampleBadge /></Link>}
            <Link to="/settings" className="hidden items-center gap-1.5 text-ink-3 hover:text-ink md:flex">{storage === 'api' ? <Server size={15} aria-hidden /> : <HardDrive size={15} aria-hidden />}{storage === 'api' ? 'Server storage' : 'Browser storage'}</Link>
            <Link to="/data" className="inline-flex min-h-9 items-center gap-2 rounded-md bg-accent px-3 font-medium text-white hover:bg-accent-2"><Upload size={16} aria-hidden /><span>Upload<span className="hidden sm:inline"> data</span></span></Link>
          </div>
        </header>
        <main id="main" className={cx('min-h-0 flex-1 overflow-auto', pathname !== '/map' && 'p-4 sm:p-6')}><div className={pathname === '/map' ? 'h-full' : 'mx-auto max-w-[1440px]'}>{children}</div></main>
      </div>
      <Toasts />
    </div>
  );
}

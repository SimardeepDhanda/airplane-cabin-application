import { useEffect, useRef, useState } from 'react';
import { ConfirmModal } from '../components/Modal';
import { Toasts } from '../components/ui';
import { Repository } from '../data/repository';
import { CabinPage } from '../features/cabin/CabinPage';
import { ChecksLogsPage } from '../features/checks/ChecksLogsPage';
import { ServicePage } from '../features/service/ServicePage';
import { SummaryPage } from '../features/summary/SummaryPage';
import { Header, PhaseBanner } from './Header';
import { NavProvider, TABS, useNav } from './nav';
import { StoreProvider, useStore } from './store';

export function App() {
  return (
    <StoreProvider>
      <NavProvider>
        <Shell />
        <Toasts />
      </NavProvider>
    </StoreProvider>
  );
}

function Shell() {
  const { load } = useStore();
  if (load.status === 'loading') {
    return (
      <div className="splash" aria-busy="true">
        <span className="wordmark">AeroCabin</span>
        <span>Loading flight data…</span>
      </div>
    );
  }
  if (load.status === 'error') return <StorageError message={load.message} />;
  return (
    <div className="shell">
      <StickyTop />
      <main className="main" id="main">
        <Page />
      </main>
    </div>
  );
}

/** Header and tabs stay pinned; their measured height feeds layout (map and panel heights). */
function StickyTop() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => document.documentElement.style.setProperty('--top-h', `${el.offsetHeight}px`);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="top" ref={ref}>
      <Header />
      <TabBar />
      <PhaseBanner />
    </div>
  );
}

function TabBar() {
  const { tab, setTab } = useNav();
  const { state, manifest } = useStore();
  const openReq = state?.requests.filter((r) => r.status !== 'resolved').length ?? 0;
  return (
    <nav className="tabbar" aria-label="Sections">
      {TABS.map((t) => (
        <button key={t.id} type="button" className="tab" aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
          {t.label}
          {t.id === 'service' && openReq > 0 && <span className="tab-count" aria-label={`${openReq} open requests`}>{openReq}</span>}
          {t.id === 'cabin' && <span className="tab-meta">{manifest.passengers.length} pax</span>}
        </button>
      ))}
    </nav>
  );
}

function Page() {
  const { tab } = useNav();
  switch (tab) {
    case 'cabin':
      return <CabinPage />;
    case 'service':
      return <ServicePage />;
    case 'checks':
      return <ChecksLogsPage />;
    case 'summary':
      return <SummaryPage />;
  }
}

function StorageError({ message }: { message: string }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="splash">
      <span className="wordmark">AeroCabin</span>
      <p role="alert">Local data could not be opened: {message}</p>
      <div className="row-gap">
        <button className="btn" type="button" onClick={() => window.location.reload()}>Try again</button>
        <button className="btn btn-danger" type="button" onClick={() => setConfirm(true)}>Clear local demo data</button>
      </div>
      {confirm && (
        <ConfirmModal
          title="Clear local demo data?"
          confirmLabel="Clear and reload"
          danger
          onClose={() => setConfirm(false)}
          onConfirm={async () => {
            await new Repository().db.delete().catch(() => undefined);
            window.location.reload();
          }}
        >
          <p>This deletes everything stored by AeroCabin on this device and loads the original demo flight.</p>
        </ConfirmModal>
      )}
    </div>
  );
}

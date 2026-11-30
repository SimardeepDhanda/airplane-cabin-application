import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Tab = 'cabin' | 'service' | 'checks' | 'summary';
export const TABS: { id: Tab; label: string }[] = [
  { id: 'cabin', label: 'Cabin' },
  { id: 'service', label: 'Service' },
  { id: 'checks', label: 'Checks & Logs' },
  { id: 'summary', label: 'Summary' },
];

interface Nav {
  tab: Tab;
  setTab: (t: Tab) => void;
  selectedSeat: string | null;
  selectSeat: (id: string | null) => void;
  /** Switches to the cabin map and selects a seat. */
  showSeat: (id: string) => void;
}

const NavContext = createContext<Nav | null>(null);

function tabFromHash(): Tab {
  const h = window.location.hash.replace('#', '');
  return (TABS.some((t) => t.id === h) ? h : 'cabin') as Tab;
}

export function NavProvider({ children }: { children: ReactNode }) {
  const [tab, setTabState] = useState<Tab>(tabFromHash);
  const [selectedSeat, selectSeat] = useState<string | null>(null);

  useEffect(() => {
    const onHash = () => setTabState(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const setTab = useCallback((t: Tab) => {
    setTabState(t);
    if (window.location.hash !== `#${t}`) history.replaceState(null, '', `#${t}`);
    window.scrollTo({ top: 0 });
  }, []);

  const showSeat = useCallback(
    (id: string) => {
      selectSeat(id);
      setTab('cabin');
    },
    [setTab],
  );

  const value = useMemo(() => ({ tab, setTab, selectedSeat, selectSeat, showSeat }), [tab, setTab, selectedSeat, showSeat]);
  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
}

export function useNav(): Nav {
  const n = useContext(NavContext);
  if (!n) throw new Error('NavProvider missing');
  return n;
}

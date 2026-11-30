import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Result } from '../domain/result';
import type { Changes, Ctx, Manifest, OpsState } from '../domain/types';
import { Repository, type Theme } from '../data/repository';
import { getManifest } from '../data/seed';

export type LoadState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready' };

interface Toast {
  id: number;
  text: string;
  tone: 'ok' | 'error';
}

interface Store {
  load: LoadState;
  state: OpsState | null;
  manifest: Manifest;
  dbReady: boolean;
  /** Runs a domain operation, persists it atomically and refreshes state. Returns an error message on failure. */
  run: (op: (s: OpsState, ctx: Ctx) => Result<Changes>, success?: string, opts?: { allowClosed?: boolean }) => Promise<string | null>;
  resetDemo: () => Promise<void>;
  theme: Theme;
  setTheme: (t: Theme) => void;
  toasts: Toast[];
  notify: (text: string, tone?: Toast['tone']) => void;
  dismissToast: (id: number) => void;
}

const StoreContext = createContext<Store | null>(null);

function newCtx(): Ctx {
  return {
    now: new Date().toISOString(),
    id: () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`),
  };
}

function initialTheme(): Theme {
  const attr = document.documentElement.dataset.theme;
  if (attr === 'dark' || attr === 'light') return attr;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function StoreProvider({ children, repo }: { children: ReactNode; repo?: Repository }) {
  const repoRef = useRef(repo ?? new Repository());
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [state, setState] = useState<OpsState | null>(null);
  const [theme, setThemeState] = useState<Theme>(initialTheme);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);
  const manifest = getManifest();

  const notify = useCallback((text: string, tone: Toast['tone'] = 'ok') => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-1), { id, text, tone }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' ? 5000 : 2000);
  }, []);
  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = repoRef.current;
        await r.init();
        const [s, savedTheme] = await Promise.all([r.load(), r.getTheme()]);
        if (cancelled) return;
        setState(s);
        if (savedTheme) setThemeState(savedTheme);
        setLoad({ status: 'ready' });
        navigator.storage?.persist?.().catch(() => undefined);
      } catch (e) {
        if (!cancelled) setLoad({ status: 'error', message: describeError(e) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#11161c' : '#0f2a43');
    try {
      localStorage.setItem('aerocabin-theme', theme);
    } catch {
      /* storage unavailable */
    }
  }, [theme]);

  const setTheme = useCallback(
    (t: Theme) => {
      setThemeState(t);
      repoRef.current.setTheme(t).catch(() => notify('Theme could not be saved.', 'error'));
    },
    [notify],
  );

  // Serialise writes so that each operation sees the result of the previous one.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const stateRef = useRef(state);
  stateRef.current = state;

  const run = useCallback<Store['run']>(
    (op, success, opts) => {
      const task = queue.current.then(async () => {
        const current = stateRef.current;
        if (!current) return 'Data is still loading.';
        const result: Result<Changes> =
          current.flight.phase === 'post_flight' && !opts?.allowClosed
            ? { ok: false, error: 'Flight completed. Records are read-only.' }
            : op(current, newCtx());
        if (!result.ok) {
          notify(result.error, 'error');
          return result.error;
        }
        try {
          await repoRef.current.commit(result.value);
          const fresh = await repoRef.current.load();
          stateRef.current = fresh;
          setState(fresh);
          if (success) notify(success);
          return null;
        } catch (e) {
          const msg = `Not saved: ${describeError(e)}`;
          notify(msg, 'error');
          return msg;
        }
      });
      queue.current = task.catch(() => undefined);
      return task;
    },
    [notify],
  );

  const resetDemo = useCallback(async () => {
    try {
      await repoRef.current.reset();
      const fresh = await repoRef.current.load();
      stateRef.current = fresh;
      setState(fresh);
      notify('Demo data restored');
    } catch (e) {
      notify(`Reset failed: ${describeError(e)}`, 'error');
    }
  }, [notify]);

  const value = useMemo<Store>(
    () => ({ load, state, manifest, dbReady: load.status === 'ready', run, resetDemo, theme, setTheme, toasts, notify, dismissToast }),
    [load, state, manifest, run, resetDemo, theme, setTheme, toasts, notify, dismissToast],
  );
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const s = useContext(StoreContext);
  if (!s) throw new Error('StoreProvider missing');
  return s;
}

/** For components rendered only once data is ready. */
export function useOps() {
  const s = useStore();
  if (!s.state) throw new Error('State not loaded');
  return { ...s, state: s.state };
}

function describeError(e: unknown): string {
  if (e instanceof Error) {
    if (e.name === 'QuotaExceededError') return 'device storage is full.';
    if (e.name === 'VersionError') return 'stored data is from a newer version of the app.';
    if (e.name === 'InvalidStateError' || e.name === 'MissingAPIError') return 'local storage is unavailable (private browsing?).';
    return e.message;
  }
  return String(e);
}

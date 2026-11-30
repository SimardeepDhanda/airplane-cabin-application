import { useEffect, useState } from 'react';

export type OfflineReadiness = 'checking' | 'ready' | 'unavailable';

/** Online/offline according to the browser. This alone says nothing about offline readiness. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

/**
 * Offline-ready only when a service worker controls the page, the app shell is in the cache,
 * and local data has been initialised.
 */
export function useOfflineReadiness(dbReady: boolean): OfflineReadiness {
  const [swReady, setSwReady] = useState<OfflineReadiness>('checking');

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !import.meta.env.PROD) {
      setSwReady('unavailable');
      return;
    }
    let cancelled = false;
    let timer: number | undefined;

    const verify = async () => {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        const active = reg?.active;
        const cached = await caches.match('/index.html', { ignoreSearch: true });
        const controlled = !!navigator.serviceWorker.controller;
        if (!cancelled && active && cached && controlled) {
          setSwReady('ready');
          return;
        }
      } catch {
        /* keep checking */
      }
      if (!cancelled) timer = window.setTimeout(verify, 1500);
    };

    import('virtual:pwa-register')
      .then(({ registerSW }) => {
        registerSW({
          immediate: true,
          onOfflineReady: () => verify(),
          onRegisterError: () => !cancelled && setSwReady('unavailable'),
        });
        verify();
      })
      .catch(() => !cancelled && setSwReady('unavailable'));

    const onController = () => verify();
    navigator.serviceWorker.addEventListener('controllerchange', onController);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      navigator.serviceWorker.removeEventListener('controllerchange', onController);
    };
  }, []);

  if (swReady === 'ready' && !dbReady) return 'checking';
  return swReady;
}

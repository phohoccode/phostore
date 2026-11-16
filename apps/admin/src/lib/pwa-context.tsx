'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAdminAuth } from './auth-context';
import {
  BeforeInstallPromptEvent,
  detectPwaPlatform,
  isIosSafariBrowser,
  isStandaloneDisplayMode,
  PwaInstallMode,
  PwaPlatform,
  resolvePwaInstallMode,
} from './pwa-helpers';
import { LEGACY_STATIC_CACHE_PREFIX, STATIC_CACHE_PREFIX } from './pwa-sw-template';

export type SwStatus = 'idle' | 'registered' | 'unsupported' | 'error';

export interface PwaContextValue {
  platform: PwaPlatform;
  isIosSafari: boolean;
  isStandalone: boolean;
  isInstalled: boolean;
  canPromptInstall: boolean;
  isInstalling: boolean;
  installMode: PwaInstallMode;
  isOnline: boolean;
  swStatus: SwStatus;
  updateAvailable: boolean;
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  applyUpdate: () => Promise<void>;
}

const defaultPwaContext: PwaContextValue = {
  platform: 'desktop',
  isIosSafari: false,
  isStandalone: false,
  isInstalled: false,
  canPromptInstall: false,
  isInstalling: false,
  installMode: 'desktop-browser-guide',
  isOnline: true,
  swStatus: 'idle',
  updateAvailable: false,
  promptInstall: async () => 'unavailable',
  applyUpdate: async () => undefined,
};

const PwaContext = createContext<PwaContextValue>(defaultPwaContext);

const UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000;

export function PwaProvider({ children }: { children: React.ReactNode }) {
  const { status: authStatus } = useAdminAuth();

  const [platform, setPlatform] = useState<PwaPlatform>('desktop');
  const [isIosSafari, setIsIosSafari] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [canPromptInstall, setCanPromptInstall] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [supportsServiceWorker, setSupportsServiceWorker] = useState(true);
  const [swStatus, setSwStatus] = useState<SwStatus>('idle');
  const [updateAvailable, setUpdateAvailable] = useState(false);

  const deferredPromptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const waitingWorkerRef = useRef<ServiceWorker | null>(null);
  const lastUpdateCheckRef = useRef<number>(0);
  const prevAuthStatusRef = useRef(authStatus);

  // Detect environment, display mode, online state, and install prompt events on client mount.
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const ua = window.navigator.userAgent || '';
    const detectedPlatform = detectPwaPlatform(
      ua,
      window.navigator.maxTouchPoints || 0,
      window.navigator.platform || '',
    );
    setPlatform(detectedPlatform);
    setIsIosSafari(detectedPlatform === 'ios' ? isIosSafariBrowser(ua) : false);
    setIsOnline(window.navigator.onLine);
    setSupportsServiceWorker('serviceWorker' in window.navigator);

    const standaloneQuery = window.matchMedia('(display-mode: standalone)');
    const wcoQuery = window.matchMedia('(display-mode: window-controls-overlay)');

    const syncStandalone = () => {
      const standalone = isStandaloneDisplayMode({
        displayModeStandalone: standaloneQuery.matches,
        displayModeWco: wcoQuery.matches,
        navigatorStandalone: (window.navigator as { standalone?: boolean }).standalone,
        referrer: document.referrer,
      });
      setIsStandalone(standalone);
      if (standalone) {
        deferredPromptRef.current = null;
        setCanPromptInstall(false);
      }
    };

    syncStandalone();

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    const handleBeforeInstallPrompt = (event: Event) => {
      const promptEvent = event as BeforeInstallPromptEvent;
      if (typeof promptEvent.prompt !== 'function') return;
      // Hold the prompt event so user-triggered "Cài ứng dụng" invokes prompt() cleanly.
      promptEvent.preventDefault();
      deferredPromptRef.current = promptEvent;
      setCanPromptInstall(true);
    };

    const handleAppInstalled = () => {
      deferredPromptRef.current = null;
      setCanPromptInstall(false);
      setIsInstalled(true);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    standaloneQuery.addEventListener('change', syncStandalone);
    wcoQuery.addEventListener('change', syncStandalone);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      standaloneQuery.removeEventListener('change', syncStandalone);
      wcoQuery.removeEventListener('change', syncStandalone);
    };
  }, []);

  // Register the Admin Service Worker only for the /admin scope. Customer
  // pages keep their own metadata and are never controlled by Admin caching.
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in window.navigator)) {
      setSwStatus('unsupported');
      return;
    }

    let disposed = false;

    const isDevOrLocalhost =
      process.env.NODE_ENV !== 'production' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';

    if (isDevOrLocalhost) {
      void (async () => {
        try {
          const regs = await window.navigator.serviceWorker.getRegistrations();
          await Promise.all(
            regs
              .filter((reg) => {
                const scriptUrl =
                  reg.active?.scriptURL || reg.waiting?.scriptURL || reg.installing?.scriptURL || '';
                return scriptUrl.endsWith('/sw.js') || scriptUrl.endsWith('/admin/sw.js');
              })
              .map((reg) => reg.unregister()),
          );
          if ('caches' in window) {
            const keys = await window.caches.keys();
            await Promise.all(
              keys
                .filter(
                  (key) =>
                    key.startsWith(STATIC_CACHE_PREFIX) || key.startsWith(LEGACY_STATIC_CACHE_PREFIX),
                )
                .map((key) => window.caches.delete(key)),
            );
          }
        } catch {
          // Ignore dev cleanup errors.
        }
      })();
      return;
    }

    const markWaiting = (worker: ServiceWorker | null) => {
      if (!worker || disposed) return;
      waitingWorkerRef.current = worker;
      setUpdateAvailable(true);
    };

    const registerSw = async () => {
      try {
        const oldRegistrations = await window.navigator.serviceWorker.getRegistrations();
        await Promise.all(
          oldRegistrations
            .filter((registration) => {
              const scriptUrl =
                registration.active?.scriptURL ||
                registration.waiting?.scriptURL ||
                registration.installing?.scriptURL ||
                '';
              return scriptUrl.endsWith('/sw.js') && !scriptUrl.endsWith('/admin/sw.js');
            })
            .map((registration) => registration.unregister()),
        );
        const registration = await window.navigator.serviceWorker.register('/admin/sw.js', {
          scope: '/admin',
          updateViaCache: 'none',
        });
        if (disposed) return;

        registrationRef.current = registration;
        lastUpdateCheckRef.current = Date.now();
        setSwStatus('registered');

        if (registration.waiting && window.navigator.serviceWorker.controller) {
          markWaiting(registration.waiting);
        }

        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (
              installing.state === 'installed' &&
              window.navigator.serviceWorker.controller
            ) {
              markWaiting(registration.waiting || installing);
            }
          });
        });
      } catch {
        if (!disposed) setSwStatus('error');
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      const registration = registrationRef.current;
      if (!registration) return;
      const now = Date.now();
      if (now - lastUpdateCheckRef.current < UPDATE_CHECK_INTERVAL_MS) return;
      lastUpdateCheckRef.current = now;
      void registration.update().catch(() => undefined);
    };

    void registerSw();
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Defense-in-depth: notify SW to purge any non-static caches on logout/session termination.
  useEffect(() => {
    const prev = prevAuthStatusRef.current;
    prevAuthStatusRef.current = authStatus;

    if (
      prev === 'authenticated' &&
      authStatus === 'unauthenticated' &&
      typeof window !== 'undefined' &&
      'serviceWorker' in window.navigator
    ) {
      window.navigator.serviceWorker.controller?.postMessage({
        type: 'PURGE_NON_STATIC_CACHES',
      });
    }
  }, [authStatus]);

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const promptEvent = deferredPromptRef.current;
    if (!promptEvent || isInstalling || isStandalone) {
      return 'unavailable';
    }

    setIsInstalling(true);
    // Single-use browser event per spec: clear before invoking prompt().
    deferredPromptRef.current = null;
    setCanPromptInstall(false);

    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice?.outcome === 'accepted') {
        setIsInstalled(true);
        return 'accepted';
      }
      return 'dismissed';
    } catch {
      return 'unavailable';
    } finally {
      setIsInstalling(false);
    }
  }, [isInstalling, isStandalone]);

  const applyUpdate = useCallback(async () => {
    const waiting = waitingWorkerRef.current || registrationRef.current?.waiting;
    if (!waiting || typeof window === 'undefined' || !('serviceWorker' in window.navigator)) {
      window.location.reload();
      return;
    }

    let reloaded = false;
    const onControllerChange = () => {
      if (reloaded) return;
      reloaded = true;
      window.navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      window.location.reload();
    };

    window.navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    waiting.postMessage({ type: 'SKIP_WAITING' });

    // Safety fallback if controllerchange does not fire within 2s.
    setTimeout(() => {
      if (!reloaded) {
        reloaded = true;
        window.navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
        window.location.reload();
      }
    }, 2000);
  }, []);

  const installMode = useMemo(
    () =>
      resolvePwaInstallMode({
        isStandalone,
        isInstalled,
        hasDeferredPrompt: canPromptInstall,
        platform,
        isIosSafari,
        supportsServiceWorker,
      }),
    [isStandalone, isInstalled, canPromptInstall, platform, isIosSafari, supportsServiceWorker],
  );

  const value = useMemo<PwaContextValue>(
    () => ({
      platform,
      isIosSafari,
      isStandalone,
      isInstalled,
      canPromptInstall,
      isInstalling,
      installMode,
      isOnline,
      swStatus,
      updateAvailable,
      promptInstall,
      applyUpdate,
    }),
    [
      platform,
      isIosSafari,
      isStandalone,
      isInstalled,
      canPromptInstall,
      isInstalling,
      installMode,
      isOnline,
      swStatus,
      updateAvailable,
      promptInstall,
      applyUpdate,
    ],
  );

  return <PwaContext.Provider value={value}>{children}</PwaContext.Provider>;
}

export function usePwa(): PwaContextValue {
  return useContext(PwaContext);
}


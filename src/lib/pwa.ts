import { Platform } from 'react-native';
import { market } from '@/markets';
import { applyAcqHandoffParams, detectAcq } from './acq';
import { creatorRef, firstTouchAcq } from './track';

// Web only: make the site installable ("Adicionar à tela inicial") and keep Chrome's install prompt
// so we can offer it from our own button at a good moment.
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let deferred: InstallEvent | null = null;
const listeners = new Set<() => void>();
const installedListeners = new Set<() => void>();

if (Platform.OS === 'web' && typeof window !== 'undefined') {
  const head = document.head;
  const add = (tag: string, attrs: Record<string, string>) => {
    const selector = tag === 'link'
      ? `link[rel="${attrs.rel}"][href="${attrs.href}"]`
      : `meta[name="${attrs.name}"]`;
    if (head.querySelector(selector)) return;
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    head.appendChild(el);
  };
  add('link', { rel: 'manifest', href: '/manifest.json' });
  add('link', { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' });
  add('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' });
  add('meta', { name: 'apple-mobile-web-app-title', content: market.persona.name });
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
    // First open downloads the app; persist hashed files as they arrive so a later
    // home-screen open can reuse them even if the phone has dropped the HTTP cache.
    const hashedAppFile = /^\/(?:_expo\/static|assets|fonts)\/.+(?:[.-][a-f0-9]{8,})(?:@\dx)?\.[a-z0-9]+$/i;
    const pending = new Set<string>([`${window.location.origin}/`]);
    const flushPending = () => {
      navigator.serviceWorker.ready.then((reg) => {
        const worker = reg.active;
        if (!worker || pending.size === 0) return;
        const urls = [...pending];
        pending.clear();
        worker.postMessage({ type: 'CACHE_URLS', urls });
      }).catch(() => {});
    };
    const rememberUrl = (href: string) => {
      try {
        const parsed = new URL(href, window.location.origin);
        if (parsed.origin !== window.location.origin) return;
        if (parsed.pathname === '/' || hashedAppFile.test(parsed.pathname)) {
          pending.add(parsed.origin + parsed.pathname);
          flushPending();
        }
      } catch {
        // Ignore malformed resource names.
      }
    };
    const scanResources = () => {
      rememberUrl(`${window.location.origin}/`);
      for (const entry of performance.getEntriesByType('resource')) rememberUrl(entry.name);
    };
    scanResources();
    if (document.readyState === 'complete') scanResources();
    else window.addEventListener('load', scanResources);
    navigator.serviceWorker.addEventListener('controllerchange', scanResources);
    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) rememberUrl(entry.name);
      });
      observer.observe({ type: 'resource', buffered: true });
    } catch {
      // Older browsers still persist files from the load scan and later fetches.
    }
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener('appinstalled', () => {
    installedListeners.forEach((l) => l());
    listeners.forEach((l) => l());
  });
}

export function isStandalone() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return true;
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
}

export function isIOS() {
  return Platform.OS === 'web' && typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function isAndroid() {
  return Platform.OS === 'web' && typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
}

/** Instagram, TikTok and Facebook open links in their own browser, which can't install anything. */
export function isInAppBrowser() {
  return Platform.OS === 'web' && typeof navigator !== 'undefined' && /Instagram|FBAN|FBAV|TikTok|musical_ly|Bytedance|BytedanceWebview|Line\//i.test(navigator.userAgent);
}

/**
 * The URL the copy-link button already uses: keep the creator code (?c=), the first-touch
 * marketing source, and the transfer token (?t=) so the jump into Chrome stays attributed
 * and paid state follows. Chrome has its own storage, so the source has to travel on the URL.
 */
export function installHandoffUrl(transfer: string | null): string {
  if (typeof window === 'undefined') return '';
  try {
    const c = creatorRef();
    const q = new URLSearchParams(c ? { c } : Object.fromEntries(new URLSearchParams(window.location.search)));
    // Never copy a real Facebook click id into Chrome. Presence is rewritten below when we recorded it.
    q.delete('fbclid');
    const stored = firstTouchAcq();
    const touch = stored ?? detectAcq({
      search: window.location.search,
      referrer: typeof document !== 'undefined' ? document.referrer : null,
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
    });
    applyAcqHandoffParams(q, touch);
    if (transfer) q.set('t', transfer);
    const qs = q.toString();
    return `${window.location.origin}/${qs ? `?${qs}` : ''}`;
  } catch {
    try {
      return window.location.href;
    } catch {
      return '';
    }
  }
}

/**
 * Android intent that opens this https URL in Chrome. The fallback is the same
 * https URL, so a phone without Chrome still lands in the default browser.
 */
export function chromeIntentUrl(pageUrl: string): string {
  try {
    const u = new URL(pageUrl);
    const scheme = u.protocol === 'http:' ? 'http' : 'https';
    const hostPath = `${u.host}${u.pathname}${u.search}${u.hash}`;
    return `intent://${hostPath}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(u.toString())};end`;
  } catch {
    return pageUrl;
  }
}

export type InstallMode = 'prompt' | 'ios' | 'inapp' | 'android' | null;

/**
 * 'prompt' = one-tap install; 'ios' = Safari Share-menu steps; 'inapp' = open in the real browser first;
 * 'android' = Chrome menu fallback; null = already installed or not on the web.
 */
export function installMode(): InstallMode {
  if (Platform.OS !== 'web' || isStandalone()) return null;
  if (isInAppBrowser()) return 'inapp';
  if (deferred) return 'prompt';
  if (isIOS()) return 'ios';
  if (/android/i.test(navigator.userAgent)) return 'android';
  return null;
}

export function onInstallAvailable(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function onAppInstalled(fn: () => void) {
  installedListeners.add(fn);
  return () => {
    installedListeners.delete(fn);
  };
}

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  await deferred.prompt();
  const { outcome } = await deferred.userChoice;
  deferred = null;
  return outcome === 'accepted';
}

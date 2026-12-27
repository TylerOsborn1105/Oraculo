import { Platform } from 'react-native';
import { market } from '@/markets';
import { creatorRef } from './track';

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
    // First open downloads the app; persist those files so a later home-screen open can reuse them
    // even if the phone has dropped the ordinary HTTP cache.
    const persistAppFiles = () => {
      navigator.serviceWorker.ready.then((reg) => {
        const worker = reg.active;
        if (!worker) return;
        const urls = new Set<string>([`${window.location.origin}/`]);
        for (const entry of performance.getEntriesByType('resource')) {
          try {
            const parsed = new URL(entry.name);
            if (parsed.origin !== window.location.origin) continue;
            if (/^\/(_expo\/static|assets|fonts)\//.test(parsed.pathname)) urls.add(parsed.href);
          } catch {
            // Ignore malformed resource names.
          }
        }
        worker.postMessage({ type: 'CACHE_URLS', urls: [...urls] });
      }).catch(() => {});
    };
    if (document.readyState === 'complete') persistAppFiles();
    else window.addEventListener('load', persistAppFiles);
    navigator.serviceWorker.addEventListener('controllerchange', persistAppFiles);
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
 * The URL the copy-link button already uses: keep the creator code (?c=) and the
 * transfer token (?t=) so the jump into Chrome stays attributed and paid state follows.
 */
export function installHandoffUrl(transfer: string | null): string {
  if (typeof window === 'undefined') return '';
  try {
    const c = creatorRef();
    const q = new URLSearchParams(c ? { c } : Object.fromEntries(new URLSearchParams(window.location.search)));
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

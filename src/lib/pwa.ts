import { Platform } from 'react-native';
import { market } from '@/markets';

// Web only: make the site installable ("Adicionar à tela inicial") and keep Chrome's install prompt
// so we can offer it from our own button at a good moment.
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let deferred: InstallEvent | null = null;
const listeners = new Set<() => void>();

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
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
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

/** Instagram, TikTok and Facebook open links in their own browser, which can't install anything. */
export function isInAppBrowser() {
  return Platform.OS === 'web' && typeof navigator !== 'undefined' && /Instagram|FBAN|FBAV|TikTok|musical_ly|Bytedance|BytedanceWebview|Line\//i.test(navigator.userAgent);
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

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  await deferred.prompt();
  const { outcome } = await deferred.userChoice;
  deferred = null;
  return outcome === 'accepted';
}

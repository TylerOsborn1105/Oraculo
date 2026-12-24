import { Linking, Platform, Share } from 'react-native';
import { market } from '@/markets';
import { track } from './track';


/** Link that pairs a shared streak. It is not an invite (`i`), so it does not grant a bonus question. */
export function pairUrl(code: string | undefined, name?: string) {
  const base = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : market.links.site;
  if (!code) return base;
  const q = new URLSearchParams({ par: code });
  if (name) q.set('n', name.split(' ')[0]);
  return `${base}/?${q.toString()}`;
}

export function inviteUrl(code: string | undefined, opts?: { casal?: boolean; name?: string }) {
  const base = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : market.links.site;
  if (!code) return base;
  const q = new URLSearchParams({ i: code });
  if (opts?.casal) q.set('p', 'casal');
  if (opts?.name) q.set('n', opts.name.split(' ')[0]);
  return `${base}/?${q.toString()}`;
}

/**
 * Opens the phone's share sheet (WhatsApp, Instagram…). With `image`, shares the picture too where the
 * browser allows files. Falls back to copying the text. Returns 'shared' | 'copied' | 'none'.
 */
/** wa.me link with the same text the share sheet uses, plus the personal invite URL. */
export function whatsAppHref(text: string, url: string) {
  return `https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`;
}

/** One tap: open WhatsApp with the message. Tracks the click, then leaves the share sheet alone. */
export function shareWhatsApp(text: string, url: string, what: string) {
  track('whatsapp_share', { what, platform: Platform.OS });
  const href = whatsAppHref(text, url);
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    // A `noopener` feature makes browsers return null even when the tab opens, which used to
    // send this tab to WhatsApp as well. Drop the opener after a real window comes back.
    const opened = window.open(href, '_blank');
    if (opened) opened.opener = null;
    else window.location.assign(href);
    return;
  }
  Linking.openURL(href).catch(() => {});
}

export async function shareOut(text: string, url: string, what: string, image?: Blob | null): Promise<'shared' | 'copied' | 'none'> {
  track('share', { what, image: !!image, platform: Platform.OS });
  if (Platform.OS !== 'web') {
    try {
      await Share.share({ message: `${text}\n${url}` });
      return 'shared';
    } catch {
      return 'none';
    }
  }
  try {
    if (image && navigator.canShare) {
      const file = new File([image], market.id.startsWith('es') ? 'dona-lupe.jpg' : 'dona-cida.jpg', { type: 'image/jpeg' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], text: `${text}\n${url}`, title: market.persona.name });
        return 'shared';
      }
    }
    if (navigator.share) {
      await navigator.share({ title: market.persona.name, text, url });
      return 'shared';
    }
    await navigator.clipboard.writeText(`${text}\n${url}`);
    return 'copied';
  } catch {
    return 'none';
  }
}

/** Save a JPEG on the phone when the share sheet cannot take a file (common on mobile Safari). */
export function downloadImage(image: Blob, filename: string) {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return false;
  try {
    const href = URL.createObjectURL(image);
    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1500);
    return true;
  } catch {
    return false;
  }
}

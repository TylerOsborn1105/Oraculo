import { Platform, Share } from 'react-native';
import { market } from '@/markets';
import { track } from './track';

const SITE = 'https://donacida.vercel.app';

export function inviteUrl(code: string | undefined, opts?: { casal?: boolean; name?: string }) {
  const base = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : SITE;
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
      const file = new File([image], 'dona-cida.jpg', { type: 'image/jpeg' });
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

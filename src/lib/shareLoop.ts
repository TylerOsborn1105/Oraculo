import { Linking, Platform, Share } from 'react-native';
import type { DrawnCard } from '@/decks';
import { market } from '@/markets';
import { track } from './track';

export type FriendShareResult = 'shared' | 'fallback' | 'copied' | 'cancelled' | 'none';

let busy = false;

function sidNow() {
  const alphabet = 'abcdefghijkmnopqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 8; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return out;
}

/** Canonical site for this market, with ?ref=share so visits and sign-ups can be counted. */
export function friendShareUrl(sid?: string) {
  const local = Platform.OS === 'web' && typeof window !== 'undefined'
    && /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname);
  const base = local ? window.location.origin : market.links.site.replace(/\/$/, '');
  const q = new URLSearchParams({ ref: 'share' });
  if (sid) q.set('sid', sid);
  return `${base}/?${q.toString()}`;
}

export function friendCardName(cards: DrawnCard[] | undefined | null) {
  const names = (cards ?? [])
    .map((c) => market.deckNames[c.key])
    .filter((n): n is string => !!n);
  if (!names.length) return market.strings.invite.friendFallbackName;
  if (names.length === 1) return names[0];
  return names.slice(0, 3).join(' · ');
}

export function friendShareMessage(cardName: string | null) {
  return market.strings.invite.friendMessage(cardName);
}

function isMobileShareTarget() {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return true;
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPod|Mobile/i.test(ua)) return true;
  if (/iPad/i.test(ua)) return true;
  if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) return true;
  return false;
}

function openHref(href: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const opened = window.open(href, '_blank');
    if (opened) opened.opener = null;
    else window.location.assign(href);
    return;
  }
  Linking.openURL(href).catch(() => {});
}

async function copyText(text: string) {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through */ }
  try {
    if (typeof document === 'undefined') return false;
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

function canShareFiles(file: File) {
  try {
    return typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

/**
 * Share a teaser card after a reading. Never throws. Repeated taps while a share is
 * in flight are ignored. Cancel on the share sheet is a quiet no-op.
 */
export async function shareFriend(opts: {
  cards?: DrawnCard[] | null;
  what: string;
  image?: Blob | null;
}): Promise<FriendShareResult> {
  if (busy) return 'none';
  busy = true;
  const sid = sidNow();
  const url = friendShareUrl(sid);
  const cardName = friendCardName(opts.cards);
  const text = friendShareMessage(opts.cards?.length ? cardName : null);
  const payload = `${text}\n${url}`;
  const first = opts.cards?.[0];

  try {
    track('share_click', {
      what: opts.what,
      platform: Platform.OS,
      sid,
      mobile: isMobileShareTarget(),
    });

    if (Platform.OS !== 'web') {
      try {
        await Share.share({ message: payload });
        return 'shared';
      } catch {
        return 'none';
      }
    }

    if (!isMobileShareTarget()) {
      await copyText(url);
      openHref(`https://web.whatsapp.com/send?text=${encodeURIComponent(payload)}`);
      return 'copied';
    }

    let image = opts.image ?? null;
    if (!image) {
      const { makeFriendShareImage } = await import('./storyImage');
      image = await makeFriendShareImage({
        cardName,
        cardKey: first?.key ?? null,
        reversed: first?.reversed,
        teaser: market.strings.invite.friendTeaser,
        url,
      });
    }

    if (image) {
      const file = new File([image], market.id === 'es-MX' ? 'dona-lupe.png' : 'dona-cida.png', { type: 'image/png' });
      if (canShareFiles(file) && navigator.share) {
        try {
          await navigator.share({ files: [file], text: payload, title: market.persona.name });
          return 'shared';
        } catch (err) {
          const name = err && typeof err === 'object' && 'name' in err ? String((err as { name?: string }).name) : '';
          if (name === 'AbortError') return 'cancelled';
        }
      }
    }

    openHref(`https://wa.me/?text=${encodeURIComponent(payload)}`);
    return 'fallback';
  } catch {
    try {
      openHref(`https://wa.me/?text=${encodeURIComponent(payload)}`);
      return 'fallback';
    } catch {
      return 'none';
    }
  } finally {
    busy = false;
  }
}

import { Linking, Platform, Share } from 'react-native';
import type { DrawnCard } from '@/decks';
import { market } from '@/markets';
import { trackNow } from './track';

export type FriendShareResult = 'shared' | 'fallback' | 'copied' | 'copy_failed' | 'cancelled' | 'none';

let busy = false;
let coolUntil = 0;

function sidNow() {
  const alphabet = 'abcdefghijkmnopqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 8; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return out;
}

/** Canonical site for this market, with ?ref=share so visits and sign-ups can be counted. */
export function friendShareUrl(sid?: string) {
  // Shared cards open the market's own site: donacida.app or donalupe.app.
  const base = market.links.site.replace(/\/$/, '');
  const q = new URLSearchParams({ ref: 'share' });
  if (sid) q.set('sid', sid);
  return `${base}/?${q.toString()}`;
}

export function friendCardNames(cards: DrawnCard[] | undefined | null) {
  return (cards ?? [])
    .map((c) => market.deckNames[c.key])
    .filter((n): n is string => !!n);
}

export function friendCardName(cards: DrawnCard[] | undefined | null) {
  const names = friendCardNames(cards);
  if (!names.length) return market.strings.invite.friendGenericTitle;
  if (names.length === 1) return names[0];
  return names.slice(0, 3).join(' · ');
}

export function friendShareMessage(cards: DrawnCard[] | undefined | null) {
  return market.strings.invite.friendMessage(friendCardNames(cards).slice(0, 3));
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
    if (opened) {
      opened.opener = null;
      return 'tab' as const;
    }
    return 'same' as const;
  }
  Linking.openURL(href).catch(() => {});
  return 'tab' as const;
}

function assignHref(href: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') window.location.assign(href);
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

async function recordClick(what: string, sid: string, keepalive: boolean) {
  await trackNow('share_click', {
    what,
    platform: Platform.OS,
    sid,
    mobile: isMobileShareTarget(),
  }, { keepalive: keepalive || Platform.OS === 'web' });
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
  if (busy || Date.now() < coolUntil) return 'none';
  busy = true;
  const sid = sidNow();
  const url = friendShareUrl(sid);
  const names = friendCardNames(opts.cards);
  const text = friendShareMessage(opts.cards);
  const payload = `${text}\n${url}`;
  const first = opts.cards?.[0];
  const generic = !names.length;

  try {
    if (Platform.OS !== 'web') {
      await recordClick(opts.what, sid, false);
      try {
        await Share.share({ message: payload });
        return 'shared';
      } catch {
        return 'none';
      }
    }

    if (!isMobileShareTarget()) {
      const copied = await copyText(url);
      const href = `https://web.whatsapp.com/send?text=${encodeURIComponent(payload)}`;
      const how = openHref(href);
      // A blocked popup opens WhatsApp in this tab. Record the click before leaving.
      await recordClick(opts.what, sid, how === 'same');
      if (how === 'same') assignHref(href);
      return copied ? 'copied' : 'copy_failed';
    }

    await recordClick(opts.what, sid, false);

    let image = opts.image ?? null;
    if (!image) {
      const { makeFriendShareImage } = await import('./storyImage');
      image = await makeFriendShareImage({
        cardName: generic ? market.strings.invite.friendGenericTitle : friendCardName(opts.cards),
        cardNames: names,
        cardKey: first?.key ?? null,
        reversed: first?.reversed,
        teaser: market.strings.invite.friendTeaser,
        url,
        generic,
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

    const href = `https://wa.me/?text=${encodeURIComponent(payload)}`;
    const how = openHref(href);
    if (how === 'same') assignHref(href);
    return 'fallback';
  } catch {
    try {
      const href = `https://wa.me/?text=${encodeURIComponent(payload)}`;
      const how = openHref(href);
      if (how === 'same') assignHref(href);
      return 'fallback';
    } catch {
      return 'none';
    }
  } finally {
    busy = false;
    coolUntil = Date.now() + 1200;
  }
}

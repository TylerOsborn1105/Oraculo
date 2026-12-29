/** First-touch marketing source. Kept apart from the creator ref so payouts never see a social channel. */

export const ACQ_KEY = 'acq_v1';

export const ACQ_SOURCES = ['facebook', 'instagram', 'tiktok', 'youtube', 'kwai', 'whatsapp', 'google'] as const;
export type AcqSource = (typeof ACQ_SOURCES)[number];
export type AcqVia = 'utm' | 'fbclid' | 'referrer' | 'inapp';

export type AcqTouch = {
  source: AcqSource;
  medium?: string;
  content?: string;
  /** True when the landing URL had fbclid. The click id itself is never stored. */
  fbclid?: true;
  via: AcqVia;
};

const SOURCE_SET = new Set<string>(ACQ_SOURCES);
const SOURCE_ALIASES: Record<string, AcqSource> = {
  fb: 'facebook',
  ig: 'instagram',
  yt: 'youtube',
  wa: 'whatsapp',
};

/** Lowercase token safe to keep in event props and on a handoff URL. */
export function sanitizeAcqToken(raw: string | null | undefined, max = 40): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '').slice(0, max);
  return cleaned || undefined;
}

function allowSource(raw: string | null | undefined): AcqSource | undefined {
  const token = sanitizeAcqToken(raw, 30);
  if (!token) return undefined;
  if (SOURCE_SET.has(token)) return token as AcqSource;
  return SOURCE_ALIASES[token];
}

function hostnameOf(referrer: string | null | undefined): string | undefined {
  if (!referrer) return undefined;
  try {
    return new URL(referrer).hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return undefined;
  }
}

function hostSource(hostname: string): AcqSource | undefined {
  const h = hostname.toLowerCase();
  if (h === 'facebook.com' || h.endsWith('.facebook.com') || h === 'fb.com' || h.endsWith('.fb.com') || h === 'fb.me' || h.endsWith('.fb.me')) {
    return 'facebook';
  }
  if (h === 'instagram.com' || h.endsWith('.instagram.com')) return 'instagram';
  if (h === 'tiktok.com' || h.endsWith('.tiktok.com')) return 'tiktok';
  if (h === 'youtube.com' || h.endsWith('.youtube.com') || h === 'youtu.be' || h.endsWith('.youtu.be')) return 'youtube';
  if (h === 'kwai.com' || h.endsWith('.kwai.com') || h === 'kw.ai' || h.endsWith('.kw.ai')) return 'kwai';
  if (h === 'whatsapp.com' || h.endsWith('.whatsapp.com') || h === 'wa.me' || h.endsWith('.wa.me')) return 'whatsapp';
  return undefined;
}

function uaSource(userAgent: string): AcqSource | undefined {
  if (/Instagram/i.test(userAgent)) return 'instagram';
  if (/FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(userAgent)) return 'facebook';
  if (/TikTok|musical_ly|BytedanceWebview/i.test(userAgent)) return 'tiktok';
  return undefined;
}

function searchParams(search: string | undefined): URLSearchParams {
  if (!search) return new URLSearchParams();
  return new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
}

/**
 * Read a marketing source from the landing URL, then the referrer, then the in-app browser.
 * Unknown utm_source values are ignored. fbclid is recorded only as present.
 */
export function detectAcq(input: {
  search?: string;
  referrer?: string | null;
  userAgent?: string | null;
}): AcqTouch | null {
  const q = searchParams(input.search);
  const fbclidPresent = q.has('fbclid');
  const medium = sanitizeAcqToken(q.get('utm_medium'));
  const content = sanitizeAcqToken(q.get('utm_content'));
  const utmSource = allowSource(q.get('utm_source'));

  let source: AcqSource | undefined;
  let via: AcqVia | undefined;
  if (utmSource) {
    source = utmSource;
    via = 'utm';
  } else if (fbclidPresent) {
    source = 'facebook';
    via = 'fbclid';
  } else {
    const fromRef = hostSource(hostnameOf(input.referrer) ?? '');
    if (fromRef) {
      source = fromRef;
      via = 'referrer';
    } else {
      const fromUa = input.userAgent ? uaSource(input.userAgent) : undefined;
      if (fromUa) {
        source = fromUa;
        via = 'inapp';
      }
    }
  }
  if (!source || !via) return null;
  const touch: AcqTouch = { source, via };
  if (medium) touch.medium = medium;
  if (content) touch.content = content;
  if (fbclidPresent) touch.fbclid = true;
  return touch;
}

export function parseStoredAcq(raw: string | null | undefined): AcqTouch | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<AcqTouch>;
    const source = allowSource(value.source ?? null);
    if (!source) return null;
    const via: AcqVia = value.via === 'utm' || value.via === 'fbclid' || value.via === 'referrer' || value.via === 'inapp'
      ? value.via
      : 'utm';
    const touch: AcqTouch = { source, via };
    const medium = sanitizeAcqToken(value.medium);
    const content = sanitizeAcqToken(value.content);
    if (medium) touch.medium = medium;
    if (content) touch.content = content;
    if (value.fbclid === true) touch.fbclid = true;
    return touch;
  } catch {
    return null;
  }
}

/** First stored touch wins. A person who already opened the app keeps that first visit, even if it was untagged. */
export function resolveFirstTouch(opts: {
  stored: AcqTouch | null;
  alreadyOpened: boolean;
  detected: AcqTouch | null;
}): AcqTouch | null {
  if (opts.stored) return opts.stored;
  if (opts.alreadyOpened) return null;
  return opts.detected;
}

/** Compact props copied onto every event so a missing first_open row still carries the source. */
export function acqEventProps(touch: AcqTouch | null): Record<string, unknown> {
  if (!touch) return {};
  const props: Record<string, unknown> = { acq_source: touch.source, acq_via: touch.via };
  if (touch.medium) props.acq_medium = touch.medium;
  if (touch.content) props.acq_content = touch.content;
  if (touch.fbclid) props.acq_fbclid = true;
  return props;
}

/**
 * Put the stored first touch on the Chrome handoff URL. fbclid is rewritten to a presence flag,
 * never the original click id. Creator codes stay on ?c= and are not written here.
 */
export function applyAcqHandoffParams(q: URLSearchParams, touch: AcqTouch | null) {
  if (!touch) return;
  q.set('utm_source', touch.source);
  if (touch.medium) q.set('utm_medium', touch.medium);
  else q.delete('utm_medium');
  if (touch.content) q.set('utm_content', touch.content);
  else q.delete('utm_content');
  if (touch.fbclid) q.set('fbclid', '1');
  else q.delete('fbclid');
}

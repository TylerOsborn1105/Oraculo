/** When the home card may appear, and what a valid answer looks like. No storage, no network. */

export const FEEDBACK_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;
/** A new app open counts as another session only after this quiet gap, so a refresh is not a second visit. */
export const FEEDBACK_SESSION_GAP_MS = 30 * 60 * 1000;

const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

export type FeedbackGate = {
  onboarded: boolean;
  sessions: number;
  readings: number;
  hiddenUntil: number | null;
  now: number;
};

/** Home only, after the 2nd session or the 2nd reading, and not during the 30-day quiet period. */
export function feedbackEligible(g: FeedbackGate): boolean {
  if (!g.onboarded) return false;
  if (g.hiddenUntil != null && g.now < g.hiddenUntil) return false;
  return g.sessions >= 2 || g.readings >= 2;
}

/**
 * Session 1 is the first launch (usually onboarding). Later launches count only once the person
 * has finished onboarding, and only when the previous counted open is at least 30 minutes old.
 */
export function nextSessionCount(prev: number, lastAt: number, now: number, onboarded: boolean): number {
  const sessions = Number.isFinite(prev) && prev > 0 ? prev : 0;
  if (sessions === 0) return 1;
  if (!onboarded) return sessions;
  if (lastAt > 0 && now - lastAt < FEEDBACK_SESSION_GAP_MS) return sessions;
  return sessions + 1;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Real readings have a uuid. Crisis notes and local placeholders do not count. */
export function countsAsReading(id: string): boolean {
  return UUID_RE.test(id);
}

export function normalizeFeedbackEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidFeedbackEmail(email: string): boolean {
  if (!email || email.length > 254) return false;
  if (email.includes('..') || email.startsWith('.') || email.includes('.@') || email.includes('@.')) return false;
  return EMAIL_RE.test(email);
}

export type FeedbackDraft = {
  liked: string;
  confusing: string;
  comeBack: string;
  rating: number | null;
  email: string;
  consent: boolean;
};

export type FeedbackIssue = 'empty' | 'email' | 'consent';

export type FeedbackPayload = {
  answers: { liked?: string; confusing?: string; return?: string };
  rating: number | null;
  email: string | null;
  consent: boolean;
};

/** Null when the draft can be stored. Email is optional; consent is required only to keep an address. */
export function feedbackIssue(d: FeedbackDraft): FeedbackIssue | null {
  const email = normalizeFeedbackEmail(d.email);
  if (email && !isValidFeedbackEmail(email)) return 'email';
  if (email && !d.consent) return 'consent';
  const hasText = [d.liked, d.confusing, d.comeBack].some((v) => v.trim().length > 0);
  const hasRating = d.rating != null;
  if (!hasText && !hasRating && !email) return 'empty';
  return null;
}

/** Email is kept only together with consent. The three questions stay optional. */
export function feedbackPayload(d: FeedbackDraft): FeedbackPayload {
  const liked = d.liked.trim();
  const confusing = d.confusing.trim();
  const comeBack = d.comeBack.trim();
  const email = normalizeFeedbackEmail(d.email);
  const keepEmail = isValidFeedbackEmail(email) && d.consent;
  const answers: FeedbackPayload['answers'] = {};
  if (liked) answers.liked = liked.slice(0, 600);
  if (confusing) answers.confusing = confusing.slice(0, 600);
  if (comeBack) answers.return = comeBack.slice(0, 600);
  return {
    answers,
    rating: d.rating != null && d.rating >= 1 && d.rating <= 5 ? d.rating : null,
    email: keepEmail ? email : null,
    consent: keepEmail,
  };
}

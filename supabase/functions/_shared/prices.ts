// Price sets for web Checkout. Amounts are in the currency's minor unit (centavos / cents).
// es-US is not a language market: Doña Lupe stays es-MX, and US visitors pay in USD.
import type { Plan } from './grant.ts';

export type PriceSet = {
  currency: string;
  locale: string;
  amounts: Record<Plan, number>;
  names: Record<Plan, string>;
};

export type PriceGeneration = 'legacy' | 'new';

/** Mexico catalog before the 2026 new-user test. Existing accounts keep these amounts. */
export const MXN_LEGACY_AMOUNTS: Record<Plan, number> = {
  monthly: 3900, yearly: 23900, yearly_offer: 15900, pass_month: 3900, pass_year: 23900, pass_year_offer: 15900,
  special: 1900, specials3: 3900, questions3: 1900, reading1: 1900, readings3: 3900,
};

/** push_config key for the Mexico new-user cutoff. Empty, missing, or "off" keeps legacy prices. */
export const MXN_CUTOFF_KEY = 'mxn_new_user_prices_after';

/** Mexico catalog for accounts created after the new-user cutoff. */
export const MXN_NEW_AMOUNTS: Record<Plan, number> = {
  monthly: 5900, yearly: 25900, yearly_offer: 19900, pass_month: 5900, pass_year: 25900, pass_year_offer: 19900,
  special: 2900, specials3: 4900, questions3: 2900, reading1: 2900, readings3: 4900,
};

/**
 * Suggested Stripe lookup_key values if catalog Prices are created later.
 * Checkout still works with inline price_data when a lookup_key is missing.
 * Grandfathered (legacy) checkouts keep inline amounts so old subscriptions stay on their Price.
 */
export const MXN_NEW_LOOKUP_KEYS: Record<Plan, string> = {
  monthly: 'dona_lupe_mxn_monthly_2026',
  yearly: 'dona_lupe_mxn_yearly_2026',
  yearly_offer: 'dona_lupe_mxn_yearly_offer_2026',
  pass_month: 'dona_lupe_mxn_pass_month_2026',
  pass_year: 'dona_lupe_mxn_pass_year_2026',
  pass_year_offer: 'dona_lupe_mxn_pass_year_offer_2026',
  special: 'dona_lupe_mxn_special_2026',
  specials3: 'dona_lupe_mxn_specials3_2026',
  questions3: 'dona_lupe_mxn_questions3_2026',
  reading1: 'dona_lupe_mxn_reading1_2026',
  readings3: 'dona_lupe_mxn_readings3_2026',
};

const MX_NAMES: PriceSet['names'] = {
  monthly: 'Doña Lupe Premium (mensual)',
  yearly: 'Doña Lupe Premium (anual)',
  yearly_offer: 'Doña Lupe Premium (anual, oferta de bienvenida)',
  pass_month: 'Doña Lupe Premium: 1 mes',
  pass_year: 'Doña Lupe Premium: 1 año',
  pass_year_offer: 'Doña Lupe Premium: 1 año (oferta de bienvenida)',
  special: 'Lectura especial',
  specials3: 'Doña Lupe: 3 lecturas especiales',
  questions3: '3 preguntas para Doña Lupe',
  reading1: 'Doña Lupe: 1 lectura',
  readings3: 'Doña Lupe: 3 lecturas',
};

export const PRICES: Record<string, PriceSet> = {
  'pt-BR': {
    currency: 'brl',
    locale: 'pt-BR',
    amounts: { monthly: 990, yearly: 5990, yearly_offer: 3990, pass_month: 990, pass_year: 5990, pass_year_offer: 3990, special: 490, specials3: 990, questions3: 490, reading1: 490, readings3: 990 },
    names: {
      monthly: 'Dona Cida Premium (mensal)',
      yearly: 'Dona Cida Premium (anual)',
      yearly_offer: 'Dona Cida Premium (anual, oferta de boas-vindas)',
      pass_month: 'Dona Cida Premium: 1 mês',
      pass_year: 'Dona Cida Premium: 1 ano',
      pass_year_offer: 'Dona Cida Premium: 1 ano (oferta de boas-vindas)',
      special: 'Leitura especial',
      specials3: 'Dona Cida: 3 leituras especiais',
      questions3: '3 perguntas para a Dona Cida',
      reading1: 'Dona Cida: 1 leitura',
      readings3: 'Dona Cida: 3 leituras',
    },
  },
  'es-MX': {
    currency: 'mxn',
    locale: 'es-MX',
    // reading1 / readings3 match the Brazil one-time consultas in shape. The Mexico paywall does not offer them.
    // Default catalog stays the legacy amounts. New-user amounts come from mxnPriceSet('new') after the cutoff.
    amounts: { ...MXN_LEGACY_AMOUNTS },
    names: MX_NAMES,
  },
  // Middle USD tier approved 2026-12-24. Yearly welcome offer and 3-pack are proposed values for Tyler to confirm.
  'es-US': {
    currency: 'usd',
    locale: 'es-US',
    amounts: { monthly: 499, yearly: 2999, yearly_offer: 1999, pass_month: 499, pass_year: 2999, pass_year_offer: 1999, special: 299, specials3: 599, questions3: 299, reading1: 299, readings3: 599 },
    names: { ...MX_NAMES },
  },
};

/** Language/persona market stays pt-BR or es-MX. US visitors on Doña Lupe use the USD set. */
export function priceSetId(market: string, country: string | null | undefined): string {
  if (market === 'es-MX' && (country ?? '').toUpperCase() === 'US') return 'es-US';
  return PRICES[market] ? market : 'pt-BR';
}

/** New-user Brazil test prices. v1 stays in PRICES['pt-BR'] and is the default. */
export const PRICES_BR_V2: PriceSet = {
  currency: 'brl',
  locale: 'pt-BR',
  amounts: { monthly: 1490, yearly: 7490, yearly_offer: 4990, pass_month: 1490, pass_year: 7490, pass_year_offer: 4990, special: 990, specials3: 1990, questions3: 1490, reading1: 990, readings3: 1990 },
  names: PRICES['pt-BR'].names,
};

export function pricesFor(market: string, country: string | null | undefined, cohort?: string | null): PriceSet {
  const set = PRICES[priceSetId(market, country)] ?? PRICES['pt-BR'];
  if (set.currency === 'brl' && cohort === 'v2_2027') return PRICES_BR_V2;
  return set;
}

export function mxnPriceSet(generation: PriceGeneration): PriceSet {
  return {
    currency: 'mxn',
    locale: 'es-MX',
    amounts: { ...(generation === 'new' ? MXN_NEW_AMOUNTS : MXN_LEGACY_AMOUNTS) },
    names: MX_NAMES,
  };
}

function cutoffInstant(raw: string | null | undefined): string | null {
  const value = (raw ?? '').trim();
  if (!value || value.toLowerCase() === 'off') return null;
  return Number.isFinite(Date.parse(value)) ? value : null;
}

/**
 * Prefer the push_config row. A present row that is empty, "off", or unreadable
 * turns the gate off. The env var is used only when the row is missing.
 */
export function resolveMxnCutoffIso(opts: {
  configPresent: boolean;
  configValue?: string | null;
  envValue?: string | null;
}): string | null {
  if (opts.configPresent) return cutoffInstant(opts.configValue);
  return cutoffInstant(opts.envValue);
}

/**
 * New MXN prices apply only when a cutoff is configured and this account is new.
 * Missing cutoff, "off", missing created_at, or an offer already shown before the cutoff
 * keeps the legacy amounts so nobody already promised a price is charged more.
 */
export function mxnPriceGeneration(opts: {
  createdAt?: string | null;
  offerShownAt?: string | null;
  cutoffIso?: string | null;
}): PriceGeneration {
  const cutoffIso = cutoffInstant(opts.cutoffIso);
  const cutoff = Date.parse(cutoffIso ?? '');
  if (!Number.isFinite(cutoff)) return 'legacy';
  const created = Date.parse(opts.createdAt ?? '');
  if (!Number.isFinite(created) || created < cutoff) return 'legacy';
  const shown = Date.parse(opts.offerShownAt ?? '');
  if (Number.isFinite(shown) && shown < cutoff) return 'legacy';
  return 'new';
}

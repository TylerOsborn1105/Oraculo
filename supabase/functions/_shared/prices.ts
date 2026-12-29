// Price sets for web Checkout. Amounts are in the currency's minor unit (centavos / cents).
// es-US is not a language market: Doña Lupe stays es-MX, and US visitors pay in USD.
import type { Plan } from './grant.ts';

export type PriceSet = {
  currency: string;
  locale: string;
  amounts: Record<Plan, number>;
  names: Record<Plan, string>;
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
    amounts: { monthly: 3900, yearly: 23900, yearly_offer: 15900, pass_month: 3900, pass_year: 23900, pass_year_offer: 15900, special: 1900, specials3: 3900, questions3: 1900, reading1: 1900, readings3: 3900 },
    names: {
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
    },
  },
  // Middle USD tier approved 2026-12-24. Yearly welcome offer and 3-pack are proposed values for Tyler to confirm.
  'es-US': {
    currency: 'usd',
    locale: 'es-US',
    amounts: { monthly: 499, yearly: 2999, yearly_offer: 1999, pass_month: 499, pass_year: 2999, pass_year_offer: 1999, special: 299, specials3: 599, questions3: 299, reading1: 299, readings3: 599 },
    names: {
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
    },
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

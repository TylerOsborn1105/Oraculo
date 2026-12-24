import esMX from '../es-MX';
import type { Market } from '../types';

// Doña Lupe for Spanish speakers in the US. Everything not listed here is the Mexican pack.
// What changes: dollar prices, the 988 Lifeline, US holidays, legal pages, and "enlace" instead of "liga".
const mx = esMX.strings;

const market: Market = {
  ...esMX,
  id: 'es-US',
  locale: 'es-US',
  fallbackPrices: { reading: '$2.99', pack: '$5.99' },
  links: {
    ...esMX.links,
    privacy: 'https://donalupe.app/privacidad-eeuu.html',
    terms: 'https://donalupe.app/terminos-eeuu.html',
  },
  seasons: esMX.seasons.map((s) => {
    if (s.id === 'sanvalentin') return { ...s, kicker: 'San Valentín' };
    // Second Sunday of May in the US, not May 10.
    if (s.id === 'madres') return { ...s, from: undefined, to: undefined, rule: 'maes' as const };
    return s;
  }),
  strings: {
    ...mx,
    // US forms put the month first, so say the order out loud.
    onboarding: { ...mx.onboarding, birthHint: `${mx.onboarding.birthHint} Primero el día y luego el mes.` },
    feedback: { ...mx.feedback, consentHref: '/privacidad-eeuu.html' },
    reading: {
      ...mx.reading,
      crisisNote:
        'Corazón, hoy no voy a abrir las cartas. Lo que me contaste importa más que cualquier lectura, y no tienes que cargarlo a solas.\n\nLlama ahora al 988 y oprime el 2 para hablar en español, o manda la palabra AYUDA por mensaje de texto al 988. Del otro lado hay alguien que te escucha sin juzgarte.\n\nSi sientes que puedes hacerte daño en este momento, llama al 911 o ve a emergencias, y pídele a alguien de confianza que se quede contigo.',
    },
    invite: {
      ...mx.invite,
      cardBody: 'Manda tu enlace. Quien entre recibe una pregunta extra y, cuando haga su primera lectura, tú ganas una lectura especial a tu elección.',
      shareText: 'Me estoy echando las cartas con Doña Lupe. Entra con mi enlace y Doña Lupe te regala una pregunta extra:',
      casalSendBody: 'Esa persona abre tu enlace y ve las cartas de ustedes desde su lado. Cuando haga su primera lectura, tú ganas una lectura especial.',
      copied: 'Enlace copiado. Solo pégalo en WhatsApp.',
    },
    install: {
      ...mx.install,
      body: 'Queda igualito que una app: abre directo, sin andar buscando el enlace.',
      copyLink: 'Copiar el enlace',
      copied: 'Enlace copiado. Pégalo en Chrome o Safari.',
    },
    shared: { ...mx.shared, self: 'Este enlace es tuyo.' },
    paywall: {
      ...mx.paywall,
      yearlySave: 'Anual · Ahorra 50%',
      // True while the yearly price stays under $36 ($34.99 / 12 = $2.92).
      yearlyBadge: 'menos de $3 al mes',
    },
    settings: {
      ...mx.settings,
      support: 'Si estás pasando por un momento difícil, llama al 988 y oprime el 2 para hablar en español, o manda AYUDA por texto al 988. En una emergencia, llama al 911.',
    },
  },
};

export default market;

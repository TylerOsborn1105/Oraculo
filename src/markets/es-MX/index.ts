import type { Market } from '../types';
import { deckNames } from './deckNames';

// Second market, ready for when Brazil works. Have a native speaker review before launch.
const market: Market = {
  id: 'es-MX',
  persona: {
    name: 'Doña Lupe',
    title: 'Tarotista y cartomántica',
    emoji: '🔮',
    greeting: (p) =>
      ({
        morning: 'Buenos días, mi reina. Las cartas madrugaron por ti.',
        afternoon: 'Buenas tardes, corazón. ¿Vemos qué dicen las cartas?',
        night: 'Buenas noches, mi vida. De noche las cartas hablan más bajito — y más claro.',
      })[p],
  },
  deckNames,
  deckLabels: { tarot: 'Tarot', cigano: 'Baraja Gitana' },
  positions: {
    tarot: ['Pasado', 'Presente', 'Futuro'],
    cigano: ['La situación', 'El camino', 'El desenlace'],
  },
  specials: [
    {
      id: 'amor',
      productId: 'special_amor',
      deck: 'tarot',
      cards: 5,
      emoji: '❤️',
      title: 'Lectura del Amor',
      blurb: 'Tú, la otra persona, lo que los une, lo que estorba y el consejo de las cartas.',
      positions: ['Tú', 'La otra persona', 'Lo que los une', 'Lo que estorba', 'El consejo'],
    },
    {
      id: 'ano',
      productId: 'special_ano',
      deck: 'tarot',
      cards: 12,
      emoji: '✨',
      title: 'Tus 12 Meses',
      blurb: 'Una carta para cada uno de los próximos 12 meses.',
      positions: ['Mes 1', 'Mes 2', 'Mes 3', 'Mes 4', 'Mes 5', 'Mes 6', 'Mes 7', 'Mes 8', 'Mes 9', 'Mes 10', 'Mes 11', 'Mes 12'],
    },
    {
      id: 'caminhos',
      productId: 'special_caminhos',
      deck: 'cigano',
      cards: 5,
      emoji: '🗝️',
      title: 'Abre Caminos',
      blurb: 'Trabajo y prosperidad con la Baraja Gitana: qué te frena y qué te abre camino.',
      positions: ['Dónde estás', 'Lo que te frena', 'Lo que te ayuda', 'La oportunidad', 'El desenlace'],
    },
  ],
  links: {
    privacy: 'https://example.com/privacidad',
    terms: 'https://example.com/terminos',
    storeUrl: 'https://play.google.com/store/apps/details?id=com.oraculoapps.cartas',
  },
  strings: {
    ageGate: {
      title: 'Antes de empezar',
      body: 'Esta app es para mayores de 18 años. Las lecturas son de entretenimiento y reflexión; no sustituyen orientación médica, legal, financiera ni psicológica.',
      confirm: 'Tengo 18 años o más',
      deny: 'Soy menor de 18',
      denied: '¡Lo siento, corazón! Esta app es solo para mayores de 18 años.',
    },
    home: {
      dailyTitle: 'Tu carta del día',
      dailyCta: 'Sacar mi carta',
      dailyRevealHint: 'Toca la carta para revelarla',
      askTitle: 'Pregúntale a Doña Lupe',
      askBody: 'Amor, trabajo, esa duda que no te deja dormir… Las cartas responden.',
      askCta: 'Hacer una pregunta',
      specialsTitle: 'Lecturas especiales',
      premiumBadge: 'Premium',
    },
    ask: {
      title: 'Tu pregunta',
      chooseDeck: 'Elige la baraja',
      placeholder: 'Ej.: ¿Todavía piensa en mí?',
      submit: 'Barajar y sacar las cartas',
      drawing: 'Doña Lupe está barajando…',
      freeLeft: (n) => (n === 1 ? 'Tu primera pregunta corre por nuestra cuenta.' : `Te quedan ${n} preguntas gratis.`),
      unlimited: 'Preguntas ilimitadas ✨',
      tooShort: 'Escribe tu pregunta con un poquito más de detalle.',
    },
    reading: {
      yourCards: 'Tus cartas',
      reversed: 'invertida',
      share: 'Compartir',
      again: 'Nueva pregunta',
      shareFooter: 'Saqué mis cartas con Doña Lupe 🔮',
    },
    specials: { buy: 'Comprar', included: 'Incluida en Premium', owned: 'Abrir' },
    paywall: {
      title: 'Doña Lupe Premium',
      subtitle: 'Pregunta lo que quieras, cuando quieras.',
      bullets: [
        'Preguntas ilimitadas con Tarot y Baraja Gitana',
        'Todas las lecturas especiales incluidas',
        'Lecturas más largas y detalladas',
        'Cancela cuando quieras desde Google Play',
      ],
      monthly: 'Mensual',
      yearly: 'Anual',
      bestValue: 'Mejor precio',
      restore: 'Restaurar compras',
      restored: '¡Compras restauradas!',
      nothingToRestore: 'No encontramos compras en esta cuenta.',
      legal: 'La suscripción se renueva automáticamente hasta que la canceles en Google Play. Lecturas de entretenimiento.',
      close: 'Ahora no',
      unavailable: 'Las suscripciones aún no están disponibles. Intenta más tarde.',
    },
    settings: {
      title: 'Ajustes',
      disclaimerTitle: 'Sobre las lecturas',
      disclaimer:
        'Las lecturas se generan con inteligencia artificial inspirada en la tradición del Tarot y la Baraja Gitana. Son de entretenimiento y autoconocimiento y no predicen el futuro. Nunca tomes decisiones de salud, dinero o asuntos legales basándote en ellas.',
      privacy: 'Política de privacidad',
      terms: 'Términos de uso',
      restore: 'Restaurar compras',
      version: 'Versión',
      deleteData: 'Borrar mis datos',
      deleteConfirm: 'Toca de nuevo para confirmar: esto borra tus lecturas y tu cuenta en este dispositivo.',
      deleted: 'Listo. Tus datos fueron borrados.',
    },
    errors: {
      network: 'Sin conexión. Revisa tu internet e inténtalo de nuevo.',
      generic: 'Las cartas se revolvieron. Inténtalo de nuevo en un momento.',
      limit: 'Ya usaste tu pregunta gratis. Suscríbete a Premium para seguir.',
    },
  },
};

export default market;

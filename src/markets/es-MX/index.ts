import type { Market } from '../types';
import { deckNames } from './deckNames';

// Doña Lupe: the Mexican (es-MX) market pack. REVISED DRAFT v3 (2026-12-09): v2 plus the fixes from the independent review (es-MX-review-2.md).
// Rules kept in every string: tú (never vos/vosotros), Mexican words (ahorita, platicar, echar las cartas, liga),
// no promises about the future, no "the card knows what another person thinks", AI + fictional-character
// disclosure, honest paywall copy (price visible, "a tu ritmo (hasta 40 preguntas al día)" instead of "ilimitado", real cancel path).
// Ids such as 'caminhos' and 'casal' stay as they are: the server pack and the Stripe product ids use them.

const market: Market = {
  id: 'es-MX',
  locale: 'es-MX',
  persona: { name: 'Doña Lupe', title: 'Cartomántica desde 1983' },
  deckNames,
  askPositions: { tarot: ['Pasado', 'Presente', 'Futuro'], cigano: ['La situación', 'El camino', 'El desenlace'] },
  deckLabels: { tarot: 'Tarot', cigano: 'Baraja Gitana' },
  specials: [
    {
      id: 'ano',
      productId: 'special_ano',
      deck: 'tarot',
      cards: 12,
      cardKey: 'major_10',
      title: 'Tus Próximos 12 Meses',
      blurb: 'Una carta para cada mes que viene. La lectura favorita de fin de año.',
    },
    {
      id: 'amor',
      productId: 'special_amor',
      deck: 'tarot',
      cards: 5,
      cardKey: 'major_06',
      title: 'Lectura del Amor',
      blurb: 'Tú, la otra persona, lo que los une, lo que estorba y el consejo de las cartas.',
    },
    {
      id: 'casal',
      productId: 'special_casal',
      deck: 'tarot',
      cards: 5,
      cardKey: 'cups_02',
      title: 'Lectura de Pareja',
      blurb: 'Lo que se mueve entre ustedes dos y hacia dónde pueden ir. Después, manda su parte.',
    },
    {
      id: 'caminhos',
      productId: 'special_caminhos',
      deck: 'cigano',
      cards: 5,
      cardKey: 'cigano_33',
      title: 'Abre Caminos',
      blurb: 'Trabajo y dinero con la Baraja Gitana: qué te frena y qué te abre camino.',
    },
  ],
  links: {
    site: 'https://donalupe.app',
    // Draft legal pages on the Mexico domain. Pending a lawyer's review (see markets/es-MX/static).
    privacy: 'https://donalupe.app/privacidad.html',
    terms: 'https://donalupe.app/terminos.html',
    // Web only for now. No Mexico Play listing, so this must not point at Dona Cida's package.
    storeUrl: '',
  },
  seasons: [
    {
      id: 'virada', from: '12-01', to: '01-10', specialId: 'ano', kicker: 'Año Nuevo',
      title: '¿Qué te dicen las cartas de {year}?',
      body: 'Una carta para cada mes del año que empieza. La lectura perfecta para antes de las doce uvas.',
    },
    {
      id: 'sanvalentin', from: '02-01', to: '02-14', specialId: 'casal', kicker: 'Día del Amor y la Amistad',
      title: '¿Y ustedes dos, qué?',
      body: 'La Lectura de Pareja: lo que se mueve entre los dos, hacia dónde van y el consejo de las cartas.',
    },
    {
      id: 'madres', from: '05-01', to: '05-10', question: '¿Qué necesito escuchar como mamá en este momento?', kicker: 'Día de las Madres',
      title: 'Un ratito solo para ti, mamá',
      body: 'Tú cuidas a todos. Hoy Doña Lupe te echa las cartas a ti.',
    },
  ],
  notifications: [
    '{name}, tu carta de hoy ya está en la mesa. Ven antes de que se enfríe el café.',
    'Antes de mandar ese mensaje, mira primero la carta de hoy.',
    'Hoy me levanté pensando en ti, {name}. Saqué una carta y trae un recadito.',
    'Si algo nuevo quiere entrar en tu vida, la carta de hoy te ayuda a pensarlo. Ven a verla.',
    '{name}, la carta de hoy es de las que te hacen pensar dos veces.',
    'Respira. Antes de decidir algo hoy, mira tu carta.',
    'Hoy la carta salió cortita y directa, corazón. Mejor échale un ojo.',
    'Tu día ya tiene carta. Solo faltas tú.',
    '{name}, la baraja volvió a hablar. Yo nomás doy el recado.',
    '¿Y si la carta de hoy te dice justo lo que necesitas escuchar? Ven a verla.',
  ],
  eveningNotifications: [
    'Todavía hay tiempo, {name}: tu carta de hoy te está esperando.',
    'No dejes que se rompa tu racha, corazón. Una carta, un minutito.',
    'Te guardé tu carta todo el día. Ven por ella antes de dormir.',
  ],
  strings: {
    onboarding: {
      welcomeTitle: 'Soy Doña Lupe.',
      welcomeBody:
        'Llevo más de cuarenta años echando cartas. Tarot, Baraja Gitana… y gente. Cuéntame un poquito de ti y ahorita mismo te echo las cartas.',
      start: 'Empezar',
      ageTitle: 'Primero, una pregunta en serio.',
      ageBody:
        'Mis lecturas son para mayores de 18 años. Son para reflexionar y entretenerte, y no sustituyen la orientación médica, legal, financiera ni psicológica.',
      ageYes: 'Tengo 18 años o más',
      ageNo: 'Soy menor de 18',
      ageDenied: 'Ay, corazón, todavía no es tu momento. Esta app es solo para mayores de 18 años.',
      nameTitle: '¿Cómo te llamo?',
      namePlaceholder: 'Tu primer nombre',
      birthTitle: '¿Cuándo naciste?',
      birthHint: 'Las cartas platican mejor contigo cuando sé cuál es tu signo.',
      birthPlaceholder: 'DD/MM/AAAA',
      birthInvalid: '¿Me revisas esa fecha?',
      focusTitle: '¿Qué te pesa en el corazón ahorita?',
      focus: { love: 'Amor', work: 'Trabajo y dinero', family: 'Familia', self: 'Mi propio camino' },
      relTitle: '¿Y en el amor, cómo andas?',
      rel: { single: 'Sin pareja', dating: 'Conociendo a alguien', committed: 'En una relación', complicated: 'Es complicado' },
      questionTitle: (name) => `Ahora sí, ${name}. ¿Cuál es tu pregunta?`,
      questionHint: 'Tómate tu tiempo para escribirla. Las cartas lo notan.',
      suggestions: {
        love: ['¿Qué hay entre esa persona y yo?', '¿Esta relación me está haciendo bien?', '¿Qué me dicen las cartas sobre abrirme a alguien nuevo?'],
        work: ['¿Qué me conviene hacer con esa oportunidad de trabajo?', '¿Es momento de cambiar de trabajo?', '¿Cómo puedo cuidar mejor mi dinero este año?'],
        family: ['¿Cómo mejoro la relación con mi familia?', '¿Qué necesito entender de mi mamá?'],
        self: ['¿Cuál es mi siguiente paso?', '¿Qué necesito soltar?', '¿Por qué siento que no avanzo?'],
      },
      notifTitle: '¿Quieres recibir la carta del día?',
      notifBody: 'Cada mañana te mando un mensajito con tu carta. Nada de spam, te lo prometo.',
      notifYes: 'Sí, quiero',
      notifNo: 'Ahora no',
      shuffling: ['Barajando las cartas…', 'Cortando la baraja en tres…', 'Sacando tus cartas…'],
      next: 'Continuar',
      afterReading: 'Continuar',
    },
    home: {
      greeting: (p, name) => {
        const n = name ? `, ${name}` : '';
        return { morning: `Buenos días${n}.`, afternoon: `Buenas tardes${n}.`, night: `Buenas noches${n}.` }[p];
      },
      streak: (d) => (d === 1 ? '1 día seguido' : `${d} días seguidos`),
      dailyKicker: 'La carta del día',
      dailyCta: 'Voltear la carta de hoy',
      dailyRevealHint: 'Toca la carta para voltearla',
      askKicker: 'Consulta',
      askTitle: 'Pregúntale a Doña Lupe',
      askBody: 'Amor, trabajo, esa duda que no te deja en paz.',
      askCta: 'Hacer una pregunta',
      specialsKicker: 'Lecturas especiales',
      premiumCta: 'Ver Premium',
      premiumNudge: '¿Te gustó tu carta? Con Premium preguntas a tu ritmo (hasta 40 preguntas al día).',
      premiumNudgeCta: 'Ver Premium',
      premiumNudgeLater: 'Ahora no',
    },
    ask: {
      title: 'Tu pregunta',
      chooseDeck: '¿Con qué baraja?',
      placeholder: 'Escribe aquí. Ej.: ¿Qué hay entre esa persona y yo?',
      submit: 'Barajar y sacar',
      drawing: 'Barajando…',
      freeLeft: (n) => (n === 1 ? 'Te queda 1 pregunta gratis.' : `Te quedan ${n} preguntas gratis.`),
      unlimited: 'Premium: pregunta a tu ritmo (hasta 40 preguntas al día).',
      packTitle: 'Se acabaron tus preguntas gratis',
      packBody: 'Pero tu pregunta ya está aquí, guardadita. Solo elige:',
      packCta: (p) => `3 preguntas por ${p}`,
      packNote: 'Pago único · tus 3 preguntas quedan disponibles al instante',
      packPremium: 'Preguntas a tu ritmo con Premium (hasta 40 preguntas al día)',
      tooShort: 'Escríbeme un poquito más, corazón.',
    },
    reading: {
      reversed: 'invertida',
      share: 'Compartir lectura',
      again: 'Hacer otra pregunta',
      shareFooter: 'Me echó las cartas Doña Lupe',
      signature: 'Con cariño, Doña Lupe',
      copied: 'Lectura copiada. Solo pégala en WhatsApp.',
      aiNote: 'Doña Lupe es un personaje de ficción. Sus lecturas las escribe una inteligencia artificial, solo para reflexionar y entretenerte.',
      crisisNote:
        'Corazón, hoy no voy a abrir las cartas. Lo que me contaste importa más que cualquier lectura, y no tienes que cargarlo a solas.\n\nLlama ahora a la Línea de la Vida: 800 911 2000. Es gratis y contestan las 24 horas, todos los días. Del otro lado hay alguien que te escucha sin juzgarte.\n\nSi sientes que puedes hacerte daño en este momento, llama al 911 o ve a urgencias, y pídele a alguien de confianza que se quede contigo.',
    },
    specials: {
      buy: 'Comprar lectura',
      buyOne: 'Comprar',
      included: 'Incluida en tu Premium',
      open: 'Echar las cartas',
      contextPlaceholder: '¿Quieres contarme algo antes? (opcional)',
      useGift: 'Usar mi regalo',
      bundle: (price) => `3 lecturas por ${price} (mejor precio)`,
      bundleEach: (price) => `${price} cada una`,
    },
    invite: {
      welcomeFriend: (n) => (n ? `${n} te mandó conmigo.` : 'Alguien te mandó conmigo.'),
      welcomeCasal: (n) => (n ? `${n} les echó las cartas a los dos.` : 'Alguien les echó las cartas a los dos.'),
      casalBody: 'Ahora te toca ver lo que dicen las cartas de tu lado.',
      giftLine: 'Y te dejó un regalito: una pregunta extra, cortesía de la casa.',
      casalQuestion: (n) => (n ? `¿Cómo está la conexión entre ${n} y yo?` : '¿Cómo está la conexión entre esa persona y yo?'),
      cardKicker: 'Invita a alguien',
      cardTitle: 'Gana una lectura especial',
      cardBody: 'Manda tu liga. Quien entre recibe una pregunta extra y, cuando haga su primera lectura, tú ganas una lectura especial a tu elección.',
      cardCta: 'Mandar mi invitación',
      count: (n) => (n === 1 ? '1 persona ya llegó con tu invitación.' : `${n} personas ya llegaron con tu invitación.`),
      shareText: 'Me estoy echando las cartas con Doña Lupe. Entra con mi liga y Doña Lupe te regala una pregunta extra:',
      whatsapp: 'Enviar por WhatsApp',
      casalSendTitle: 'Ahora mándale su parte',
      casalSendBody: 'Esa persona abre tu liga y ve las cartas de ustedes desde su lado. Cuando haga su primera lectura, tú ganas una lectura especial.',
      casalSendCta: 'Mandársela a esa persona',
      casalShareText: 'Le pedí a Doña Lupe que nos echara las cartas a los dos. Ahora te toca ver tu parte:',
      shareDaily: 'Compartir la carta del día',
      shareGift: 'Contarle a alguien',
      copied: 'Liga copiada. Solo pégala en WhatsApp.',
      storyCta: 'Ven, te echo las cartas',
    },
    offer: {
      kicker: 'Oferta de bienvenida',
      title: 'Antes de que te vayas, corazón…',
      body: (p, was) => `Premium por un año entero por ${p}, en vez de ${was}. Preguntas a tu ritmo (hasta 40 preguntas al día), todas las lecturas especiales y tu cuaderno completo.`,
      once: 'Esta oferta aparece una sola vez.',
      renewNote: (p) => `Con tarjeta, se renueva por ${p} al año hasta que la canceles en Ajustes → Administrar suscripción.`,
      card: 'La quiero con tarjeta',
      // Dormant in Mexico while the billing function reports no one-time method (Pix is Brazil only). Reworded without "Pix".
      pix: 'Pagar una sola vez',
      decline: 'Ahora no',
      saveLine: (perMonth, saved) => `solo ${perMonth} al mes. Ahorras ${saved}`,
    },
    install: {
      cta: 'Poner a Doña Lupe en la pantalla del celular',
      iosHint: 'En iPhone: toca Compartir y luego “Agregar a pantalla de inicio”.',
      title: 'Deja a Doña Lupe en tu pantalla',
      body: 'Queda igualito que una app: abre directo, sin andar buscando la liga.',
      now: 'Ponerla en mi pantalla',
      later: 'Ahora no',
      iosSteps: [
        'Toca el botón Compartir de Safari (el cuadrito con la flecha hacia arriba).',
        'Baja y toca “Agregar a pantalla de inicio”.',
        'Toca “Agregar”. Listo.',
      ],
      androidSteps: [
        'Toca los tres puntitos (⋮) arriba en Chrome.',
        'Toca “Instalar app” o “Agregar a la pantalla principal”.',
        'Confirma. Listo.',
      ],
      inAppTitle: 'Primero ábrela en tu navegador',
      inAppSteps: [
        'Estás dentro de Instagram o TikTok, y desde ahí no se puede instalar.',
        'Toca los tres puntitos (⋯) en la esquina.',
        'Elige “Abrir en el navegador” y regresa aquí.',
      ],
      copyLink: 'Copiar la liga',
      copied: 'Liga copiada. Pégala en Chrome o Safari.',
      settings: 'Poner en la pantalla del celular',
    },
    push: {
      askTitle: '¿Te aviso?',
      askBody: 'Te mando un recadito a las 8 de la mañana cuando tu carta del día esté lista. Nada de spam, te lo prometo.',
      yes: 'Sí, avísame',
      later: 'Ahora no',
      iosFirst: 'En iPhone, los avisos solo funcionan si Doña Lupe está en la pantalla de inicio. Ponla ahí primero, son 10 segundos.',
      denied: 'Los avisos están bloqueados en este navegador. Actívalos en la configuración del sitio.',
      enabled: '¡Listo! Mañana a las 8 te escribo.',
    },
    birthday: {
      kicker: 'Tu cumpleaños',
      title: (n) => (n ? `¡Feliz cumpleaños, ${n}!` : '¡Feliz cumpleaños!'),
      body: 'Tu cumpleaños es como el año nuevo de tu vida. ¿Vemos qué te dicen las cartas para tus próximos 12 meses?',
    },
    ritual: {
      weekKicker: 'Tu semana',
      giftNames: { question: 'una pregunta gratis', special: 'una lectura especial de regalo' },
      nextGift: (d, g, done) =>
        d === 1 ? (done ? `Vuelve mañana y recibe ${g}.` : `Voltea la carta de hoy y recibe ${g}.`) : `${d} días seguidos más y recibes ${g}.`,
      giftTitle: 'Un regalo de Doña Lupe',
      giftBody: (n, g) => `${n} días seguidos conmigo. Eso merece ${g}.`,
      giftUseQuestion: 'Hacer mi pregunta',
      giftUseSpecial: 'Elegir la lectura',
      tomorrow: (h) => (h <= 1 ? 'Tu próxima carta sale en un ratito.' : `Tu próxima carta sale en ${h} horas. Hasta mañana.`),
      broken: (b) => `Tu racha volvió a cero (tu récord es ${b}). ¿Empezamos hoy?`,
      best: (n) => `récord: ${n}`,
      diaryTitle: 'Cuaderno de cartas',
      diaryLink: 'Abrir mi cuaderno',
      diaryEmpty: 'Tu cuaderno empieza con la carta de hoy.',
      diaryCount: (n) => (n === 1 ? '1 carta guardada' : `${n} cartas guardadas`),
      diaryShare: (date) => `mi carta del ${date}`,
      giftSpecialReady: 'Tienes una lectura especial de regalo. Elige abajo.',
      colophon: 'Doña Lupe · Cartomántica desde 1983',
    },
    paywall: {
      kicker: 'Doña Lupe Premium',
      title: 'Pregunta lo que necesites, a tu ritmo.',
      subtitle: 'Tu primera lectura fue solo el principio.',
      bullets: [
        'Las 4 lecturas especiales, incluidas',
        'Pregunta a tu ritmo (hasta 40 preguntas al día)',
        'La carta del día sigue siendo gratis, siempre.',
      ],
      timeline: [
        ['Hoy', 'Todo desbloqueado, sin pagar nada.'],
        ['Hasta el día 3', 'Cancela en Ajustes → Administrar suscripción y no pagas nada.'],
        ['Día 3', 'Empieza la suscripción anual.'],
      ],
      trialLine: (price) => `3 días gratis, después ${price} al año`,
      ctaTrial: 'Empezar 3 días gratis',
      cta: 'Suscribirme',
      monthly: 'Mensual',
      yearly: 'Anual',
      perMonth: (price) => `${price} al mes`,
      bestValue: 'Mejor precio',
      restore: 'Restaurar compras',
      restored: 'Compras restauradas.',
      nothingToRestore: 'No encontré compras en esta cuenta.',
      // Mexico is web-only. paywall.tsx shows this fallback when prices have not loaded, so it must name the web cancel path (no Google Play).
      legal:
        'Con tarjeta, la suscripción se renueva automáticamente hasta que la canceles en Ajustes → Administrar suscripción. Cancela antes de que termine la prueba y no se cobra nada. Lecturas de entretenimiento.',
      legalWeb:
        'Con tarjeta, la suscripción se renueva automáticamente hasta que la canceles en Ajustes → Administrar suscripción. Cancela antes de que termine la prueba y no se cobra nada. Lecturas de entretenimiento.',
      close: 'Ahora no',
      unavailable: 'Las suscripciones todavía no están disponibles. Inténtalo más tarde.',
      // Dormant in Mexico while no one-time method is offered (Pix is Brazil only). Reworded without "Pix".
      payPix: 'Pagar una sola vez',
      pixNote: 'Pago único: vale por el periodo que elijas y no se renueva solo.',
      confirming: 'Confirmando tu pago…',
      yearlySave: 'Anual · Ahorra casi 50%',
      yearlyDetail: (perMonth, perYear) => `${perMonth} al mes · ${perYear} que se cobran una vez al año`,
      monthlyLine: (price) => `Mensual · ${price} al mes`,
      monthlyYearTotal: (total) => `${total} en 12 meses`,
      // The code rounds $239 / 12 = $19.92 up to $20, so say "menos de" to match the yearlyBadge.
      afterTrial: (perYear, perMonth) => `Después de la prueba, ${perYear} al año (menos de ${perMonth} al mes). Cancela cuando quieras.`,
      fairTerms:
        'Sin plazo forzoso. Cancela en Ajustes → Administrar suscripción (se abre la página segura de Stripe) antes del día 3 y no se cobra nada.',
      fairTermsPlain:
        'Sin plazo forzoso. Cancela cuando quieras en Ajustes → Administrar suscripción (se abre la página segura de Stripe). Pago seguro con Stripe.',
      // Only true while the yearly price stays at or under $239 MXN a year ($19.9 a month). Remove or update if the price changes.
      yearlyBadge: 'menos de $20 al mes',
      pixPrefers: (price, span) => span === 'month'
        ? `¿Prefieres pagar una sola vez? 1 mes por ${price}, sin renovación automática.`
        : `¿Prefieres pagar una sola vez? 1 año por ${price}, sin renovación automática. La prueba gratis es solo con tarjeta.`,
      softClose: 'Ahora no. Quiero seguir con la carta del día gratis.',
    },
    settings: {
      title: 'Ajustes',
      disclaimerTitle: 'Sobre las lecturas',
      disclaimer:
        'Doña Lupe es un personaje de ficción. Sus lecturas las escribe una inteligencia artificial inspirada en la tradición del Tarot y la Baraja Gitana. Son para entretenerte y conocerte mejor, y no predicen el futuro. No tomes decisiones de salud, dinero o asuntos legales basándote en ellas.',
      notifications: 'Aviso de la carta del día',
      notificationsOn: 'Activado',
      notificationsOff: 'Desactivado',
      privacy: 'Aviso de privacidad',
      terms: 'Términos de uso',
      restore: 'Restaurar compras',
      manage: 'Administrar suscripción',
      version: 'Versión',
      deleteData: 'Borrar mis datos',
      deleteConfirm: 'Toca otra vez para confirmar. Esto borra tus lecturas y tu cuenta.',
      deleted: 'Listo. Tus datos fueron borrados.',
      support: 'Si estás pasando por un momento difícil, llama a la Línea de la Vida: 800 911 2000. Es gratis y contestan las 24 horas. En una emergencia, llama al 911.',
      noSubscription: 'Todavía no tienes suscripción. ¿Quieres ver Premium?',
      seePremium: 'Ver Premium',
    },
    errors: {
      network: 'No hay conexión. Revisa tu internet e inténtalo de nuevo.',
      generic: 'Las cartas se revolvieron. Inténtalo de nuevo en un momento.',
      limit: 'Ya usaste tu pregunta gratis. Con Premium preguntas a tu ritmo (hasta 40 preguntas al día).',
    },
    notFound: {
      title: 'Esta página no existe',
      body: 'Puede que la dirección haya cambiado. Vuelve al inicio.',
      home: 'Volver al inicio',
    },
  },
};

/** Shown under a reading that contains La Muerte (major_13). es-MX only. */
export const deathReassurance =
  'Respira: en el tarot, La Muerte no anuncia que alguien vaya a morir. Habla de cierres y de cambios: algo termina para que otra cosa pueda empezar.';

/** Same reassurance for El Ataúd / La Guadaña, without naming La Muerte. */
export const deathReassuranceThisCard =
  'Respira: esta carta no anuncia que alguien vaya a morir. Habla de cierres y de cambios: algo termina para que otra cosa pueda empezar.';

export default market;

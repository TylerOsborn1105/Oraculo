// Server-side push copy, per market. Same voice as the app; {name} is the person's first name.
// Every market needs every key: the sender falls back to pt-BR if one is missing.

export type PushCopy = {
  title: string;
  daily: string[];
  evening: string[];
  streak: (days: number) => string;
  giftSoon: string;
  pairWait: (name: string | null) => string;
  gift: string;
  invite: (name: string | null) => string;
  trial: string;
  winback: string[];
  day2: (name: string | null) => string;
  winbackYear: (name: string | null) => string;
  winbackQuestion: (name: string | null) => string;
  birthday: (name: string | null) => string;
  seasons: Record<string, { body: string; url: string }>;
};

export const PUSH: Record<string, PushCopy> = {
  'pt-BR': {
    title: 'Dona Cida',
    daily: [
      '{name}, sua carta de hoje já está na mesa. Vem ver antes do café esfriar.',
      'Acordei pensando em você, {name}. Tirei uma carta. Ela tem um recado.',
      'Tem coisa boa querendo chegar, mas você precisa abrir a porta. A carta do dia explica.',
      'Respira. Antes de decidir qualquer coisa hoje, olha a sua carta.',
      'Seu dia já tem carta. Só falta você.',
      '{name}, o baralho falou de novo. Eu só dou o recado.',
      'Um minutinho só pra você hoje. Vem ver a carta do dia e o recado que ela trouxe.',
    ],
    evening: [
      'Ainda dá tempo, {name}: sua carta de hoje está esperando.',
      'Guardei sua carta o dia todo. Vem buscar antes de dormir.',
      'Uma carta, um minuto. Ela ainda está aqui pra você.',
    ],
    streak: (n) => `Sua sequência de ${n} dias está esperando a carta de hoje. Não deixa zerar, meu bem.`,
    giftSoon: 'A carta de hoje destrava o seu presente. Não deixa a sequência parar agora.',
    pairWait: (n) => (n ? `${n} já virou a carta de hoje. Falta a sua para a sequência a dois continuar.` : 'Sua dupla já virou a carta de hoje. Falta a sua para a sequência continuar.'),
    gift: 'Você tem um presente guardado comigo. Vem buscar.',
    invite: (n) =>
      n ? `${n} chegou pelo seu convite! Sua leitura especial está liberada.` : 'Sua amiga chegou pelo seu convite! Sua leitura especial está liberada.',
    trial: 'Seu teste grátis termina amanhã. Se não quiser continuar, cancele em Ajustes, sem custo nenhum.',
    winback: [
      'Faz uns dias que você não aparece… tirei uma carta pra você mesmo assim.',
      'Senti sua falta, {name}. Sua carta de hoje está separada.',
    ],
    day2: (n) => (n
      ? `${n}, sua 2ª pergunta grátis abriu. Vem, que eu tiro as cartas.`
      : 'Sua 2ª pergunta grátis abriu. Vem, que eu tiro as cartas.'),
    winbackYear: (n) => (n
      ? `${n}, sua Carta de 2027 ainda está na mesa. É de graça, uma vez só.`
      : 'Sua Carta de 2027 ainda está na mesa. É de graça, uma vez só.'),
    winbackQuestion: (n) => (n
      ? `${n}, sua 2ª pergunta grátis ainda está aberta. Vem perguntar.`
      : 'Sua 2ª pergunta grátis ainda está aberta. Vem perguntar.'),
    birthday: (n) => (n ? `Feliz aniversário, ${n}! Seu ano novo pessoal começa hoje. Quer ver o que ele traz?` : 'Feliz aniversário! Seu ano novo pessoal começa hoje. Quer ver o que ele traz?'),
    seasons: {
      virada: { body: 'A virada está chegando. Já tirou a sua Previsão para 2027?', url: '/previsao-2027' },
      carnaval: { body: 'Carnaval chegando… amor de folia ou amor pra vida? As cartas sabem.', url: '/special/amor' },
      maes: { body: 'Dia das Mães chegando. Hoje quem cuida de você sou eu: uma leitura só sua.', url: '/ask' },
      namorados: { body: 'Dia dos Namorados chegando. E vocês dois, hein? Faça a Leitura do Casal.', url: '/special/casal' },
      saojoao: { body: 'Noite de São João: fogueira, quadrilha e aquele crush. Vem ver o que as cartas dizem.', url: '/special/amor' },
      bruxas: { body: 'Noite das bruxas, meu bem. O véu está fino: pergunte o que quer saber de verdade.', url: '/ask' },
    },
  },
  'es-MX': {
    title: 'Doña Lupe',
    daily: [
      '{name}, tu carta de hoy ya está en la mesa. Ven antes de que se enfríe el café.',
      'Hoy me levanté pensando en ti, {name}. Saqué una carta y trae un recadito.',
      'Si algo nuevo quiere entrar en tu vida, la carta del día te ayuda a pensarlo. Ven a verla.',
      'Respira. Antes de decidir algo hoy, mira tu carta.',
      'Tu día ya tiene carta. Solo faltas tú.',
      '{name}, la baraja volvió a hablar. Yo nomás doy el recado.',
      '¿Y si la carta de hoy te dice justo lo que necesitas escuchar? Ven a verla.',
    ],
    evening: [
      'Todavía hay tiempo, {name}: tu carta de hoy te está esperando.',
      'Te guardé tu carta todo el día. Ven por ella antes de dormir.',
      'Una carta, un minutito. Todavía está aquí para ti.',
    ],
    streak: (n) => `Tu racha de ${n} días está esperando la carta de hoy. No la dejes en cero, corazón.`,
    giftSoon: 'La carta de hoy abre tu regalito. No dejes que la racha se detenga ahora.',
    pairWait: (n) => (n ? `${n} ya volteó la carta del día. Falta la tuya para que la racha compartida siga.` : 'Tu pareja de racha ya volteó la carta del día. Falta la tuya para que siga.'),
    gift: 'Tienes un regalito guardado conmigo. Ven por él.',
    invite: (n) =>
      n ? `¡${n} llegó con tu invitación! Tu lectura especial ya está lista.` : '¡Alguien llegó con tu invitación! Tu lectura especial ya está lista.',
    trial: 'Tu prueba gratis termina mañana. Si no quieres seguir, cancela en Ajustes → Administrar suscripción y no se te cobra nada.',
    winback: ['Hace unos días que no te veo… de todos modos te saqué una carta.', 'Te extrañé, {name}. Tu carta de hoy está apartada.'],
    day2: (n) => (n
      ? `${n}, tu 2.ª pregunta gratis ya se abrió. Ven y te echo las cartas.`
      : 'Tu 2.ª pregunta gratis ya se abrió. Ven y te echo las cartas.'),
    winbackYear: (n) => (n
      ? `${n}, tu Carta de 2027 sigue en la mesa. Es gratis, una sola vez.`
      : 'Tu Carta de 2027 sigue en la mesa. Es gratis, una sola vez.'),
    winbackQuestion: (n) => (n
      ? `${n}, tu 2.ª pregunta gratis sigue abierta. Ven a preguntar.`
      : 'Tu 2.ª pregunta gratis sigue abierta. Ven a preguntar.'),
    birthday: (n) => (n ? `¡Feliz cumpleaños, ${n}! ¿Vemos qué te dicen las cartas para tu nuevo año?` : '¡Feliz cumpleaños! ¿Vemos qué te dicen las cartas para tu nuevo año?'),
    seasons: {
      virada: { body: 'Ya viene el Año Nuevo. ¿Quieres tu Predicción para 2027?', url: '/prediccion-2027' },
      sanvalentin: { body: 'Ya viene el Día del Amor y la Amistad. ¿Y ustedes dos, qué? Haz la Lectura de Pareja.', url: '/special/casal' },
      madres: { body: 'Ya viene el Día de las Madres. Hoy quien te cuida soy yo: una lectura solo tuya.', url: '/ask' },
    },
  },
};

// US Spanish speakers: same Doña Lupe, US holiday names.
PUSH['es-US'] = {
  ...PUSH['es-MX'],
  seasons: {
    ...PUSH['es-MX'].seasons,
    sanvalentin: { body: 'Ya viene San Valentín. ¿Y ustedes dos, qué? Haz la Lectura de Pareja.', url: '/special/casal' },
  },
};

/** Gregorian Easter (Anonymous algorithm). */
function easter(y: number) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

const md = (m: number, d: number) => `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** Friday before the 2nd Sunday of May (Mother's Day in Brazil and the US). */
function mothersDayFriday(y: number) {
  const firstSunday = 1 + ((7 - new Date(Date.UTC(y, 4, 1)).getUTCDay()) % 7);
  return md(5, firstSunday + 7 - 2);
}

/** Which seasonal push (if any) goes out on this local date (YYYY-MM-DD). One day per season, a few days before. */
export function seasonFor(market: string, localDate: string): string | null {
  const [y, m, d] = localDate.split('-').map(Number);
  const today = md(m, d);
  const fixed: Record<string, Record<string, string>> = {
    'pt-BR': { '12-27': 'virada', '06-05': 'namorados', '06-20': 'saojoao', '10-28': 'bruxas' },
    'es-MX': { '12-27': 'virada', '02-10': 'sanvalentin', '05-07': 'madres' },
    'es-US': { '12-27': 'virada', '02-10': 'sanvalentin' },
  };
  if (fixed[market]?.[today]) return fixed[market][today];
  if (market === 'es-US' && today === mothersDayFriday(y)) return 'madres';
  if (market === 'pt-BR') {
    const e = easter(y);
    const carnavalFri = new Date(Date.UTC(y, e.month - 1, e.day - 51)); // Friday before Carnaval Tuesday
    if (today === md(carnavalFri.getUTCMonth() + 1, carnavalFri.getUTCDate())) return 'carnaval';
    if (today === mothersDayFriday(y)) return 'maes';
  }
  return null;
}

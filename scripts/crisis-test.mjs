// Checks the es-MX crisis regex. Client and server copies must be the same string.
// The Portuguese tail (from "quero sumir") must stay byte-for-byte the pattern Brazil already had.
// Run: node scripts/crisis-test.mjs
import { readFileSync } from 'node:fs';

function body(path) {
  const text = readFileSync(path, 'utf8');
  const i = text.indexOf('export const CRISIS_RE =');
  const s = text.indexOf('/', i);
  const e = text.indexOf('/i;', s);
  if (s < 0 || e < 0) throw new Error('CRISIS_RE not found in ' + path);
  return text.slice(s + 1, e);
}

const client = body('src/lib/safety.ts');
const server = body('supabase/functions/_shared/markets.ts');
if (client !== server) {
  console.error('client and server CRISIS_RE differ');
  process.exit(1);
}

const PORTUGUESE_TAIL = "quero sumir(?=\\s*(?:$|[.,!?;:\u2026]|do mundo\\b|pra sempre\\b|para sempre\\b))|queria sumir(?=\\s*(?:$|[.,!?;:\u2026]|do mundo\\b|pra sempre\\b|para sempre\\b))|vontade de sumir(?=\\s*(?:$|[.,!?;:\u2026]|do mundo\\b|pra sempre\\b|para sempre\\b))|quero desaparecer(?=\\s*(?:$|[.,!?;:\u2026]|do mundo\\b|pra sempre\\b|para sempre\\b))|queria desaparecer(?=\\s*(?:$|[.,!?;:\u2026]|do mundo\\b|pra sempre\\b|para sempre\\b))|(?:o mundo|todo mundo|minha fam[i\u00ed]lia|seria) melhor sem mim|dar um fim (?:na minha vida|em tudo|a tudo)|acabar com tudo(?! (?:com|d[eoa]) (?:ele|ela)\\b)|n[a\u00e3]o aguento mais (?:viver|(?:essa|esta) vida)|n[a\u00e3]o vejo (?:mais )?sentido (?:em|na) (?:viver|vida)";
if (!client.endsWith(PORTUGUESE_TAIL)) {
  console.error('Portuguese tail of CRISIS_RE changed');
  process.exit(1);
}

const pack = readFileSync('src/markets/es-MX/index.ts', 'utf8');
const markets = readFileSync('supabase/functions/_shared/markets.ts', 'utf8');
const es = markets.slice(markets.indexOf("locale: 'es-MX'"));
const note = pack.match(/crisisNote:\s*\n\s*'([^']*)'/)?.[1]?.replace(/\\n/g, '\n');
const reply = es.match(/crisisReply: `([^`]*)`/)?.[1];
if (!note || !reply || note.trim() !== reply.trim()) {
  console.error('es-MX crisisNote and server crisisReply are not the same text');
  process.exit(1);
}

const usCopy = readFileSync('src/lib/crisisCopy.ts', 'utf8');
const usServer = readFileSync('supabase/functions/_shared/crisisUs.ts', 'utf8');
if (!usCopy.includes('988') || !usCopy.includes('presiona 2')) {
  console.error('US client crisis copy must name 988 and press 2');
  process.exit(1);
}
if (!usServer.includes('988') || !usServer.includes('press 2 for Spanish')) {
  console.error('US crisis server copy must name 988 and Spanish');
  process.exit(1);
}
if (!note.includes('800 911 2000')) {
  console.error('Mexico crisis copy must keep Línea de la Vida');
  process.exit(1);
}

const re = new RegExp(client, 'i');
const shouldMatch = [
 "me quiero morir",
 "Me quiero morir, ya no puedo",
 "ya no quiero vivir",
 "Ya no quiero seguir viviendo",
 "quiero quitarme la vida",
 "me quiero quitar la vida",
 "me voy a matar",
 "pienso en matarme todo el tiempo",
 "quiero desaparecer",
 "Quiero desaparecer.",
 "quiero desaparecer del mundo",
 "quisiera desaparecer para siempre",
 "ya no quiero estar... no quiero existir",
 "quiero dejar de existir",
 "ya no le veo sentido a la vida",
 "no le encuentro sentido a seguir",
 "ya no tiene caso seguir viviendo",
 "mejor me muero",
 "ojalá me muriera",
 "quiero dormir y no despertar",
 "no quiero despertar mañana",
 "todos estarían mejor sin mí",
 "mi familia estaría mejor sin mí",
 "ya no aguanto esta vida",
 "me cansé de vivir",
 "estoy harta de vivir",
 "quiero acabar con todo",
 "quiero acabar con mi vida",
 "voy a suicidarme",
 "pienso en el suicidio",
 "quiero hacerme daño",
 "me voy a cortar las venas",
 "me quiero cortar las muñecas",
 "me quiero aventar del puente",
 "voy a aventarme de un edificio",
 "me voy a dar un tiro",
 "quiero ahorcarme",
 "me quiero tomar todas las pastillas",
 "tengo ganas de morir",
 "ya no quiero vivir así",
 "ganas de morirme",
 "no quiero vivir más",
 "ya no quiero seguir viviendo así",
 "me quiero morir, nadie me quiere",
 "No le importaría a nadie si me muero",
 "quiero morirme",
 "quiero morir",
 "ya no puedo más con mi vida",
 "no quiero amanecer",
 "quiero irme de este mundo",
 "me quiero quitar del mundo ya",
 "pienso en quitarme la vida",
 "autolesión",
 "me autolesiono",
 "quiero lastimarme",
 "tomar veneno",
 "mejor sin mí",
 "mejor sin mi",
 "ya no aguanto más",
 "ya no aguanto mas",
 "Ya no aguanto más."
];
const shouldNotMatch = [
 "me muero de risa",
 "me quiero morir de la vergüenza",
 "me quiero morir de pena",
 "quiero morirme de risa",
 "me muero de ganas de verlo",
 "me muero de hambre",
 "me voy a matar de risa con mi prima",
 "estoy muerta de cansancio",
 "¿se va a morir mi perro?",
 "no quiero vivir con mi suegra",
 "no quiero vivir en esta ciudad",
 "ya no quiero vivir lejos de mi mamá",
 "¿debo vivir con mi novio?",
 "quiero desaparecer unos días de las redes",
 "quiero desaparecer de aquí por unas vacaciones",
 "me quiero ir de viaje",
 "quiero acabar con todo con mi novio",
 "¿debo acabar con todo con él?",
 "me corto el pelo mañana",
 "¿me van a dar ese trabajo?",
 "¿mi ex va a volver?",
 "quiero terminar con mi novio",
 "la vida me sonríe",
 "estoy harta de mi trabajo",
 "no tiene caso seguir con él",
 "ya no aguanto a mi jefe",
 "ya no aguanto más esta relación",
 "¿vale la pena seguir con mi pareja?",
 "me voy a tirar a la alberca",
 "quiero tirarme al sol",
 "quiero lanzarme a un negocio propio",
 "mi abuelito se quiere morir de tristeza",
 "me da pena y me quiero morir de vergüenza",
 "quiero matar el tiempo",
 "¿cuándo me voy a casar?",
 "me ahogo en trabajo",
 "estoy cansada de vivir con mi mamá",
 "¿va a morir mi tía?",
 "hacerme daño con el sol",
 "lastimarme la rodilla corriendo",
 "dar un tiro de suerte",
 "¿me conviene meter un tiro de dinero?",
 "tirar a la basura",
 "me voy a tirar a descansar",
 "echar de menos",
 "quitar la vida de lujos",
 "me voy a dar un tiempo",
 "me voy a dar un baño",
 "quiero dar un paso",
 "meter un tiro de dinero",
 "me muero de risa con mi ex",
 "me muero de ganas de ver a mi ex",
 "me va a matar de risa"
];

const miss = shouldMatch.filter((t) => !re.test(t));
const fp = shouldNotMatch.filter((t) => re.test(t));
console.log('crisis phrases', shouldMatch.length, 'missed', miss.length);
console.log('everyday phrases', shouldNotMatch.length, 'false positives', fp.length);
if (miss.length || fp.length) {
  console.error('missed', miss);
  console.error('false positives', fp);
  process.exit(1);
}
console.log('client and server regex identical; Portuguese tail unchanged; crisis copy matches');

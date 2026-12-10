/**
 * Reports concrete picture-words used more than 3 times on one card page.
 * Meaning words (amor, verdad, salto, soledad…) are ignored.
 * Usage: node scripts/significados/check-image-words.mjs [key-prefix]
 */
import { GITANA } from './gitana.mjs';
import { TAROT } from './tarot.mjs';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const prefix = process.argv[2] || '';
const src = readFileSync(join(ROOT, 'src/markets/es-MX/deckNames.ts'), 'utf8');
const NAMES = {};
for (const m of src.matchAll(/"((?:cigano|major|wands|cups|swords|pentacles)_\d+)": "([^"]+)"/g)) {
  NAMES[m[1]] = m[2];
}

const SKIP = new Set(
  `puede puedes pueden cuando quien quienes porque tambien tiene tienen antes mismo misma mismos mismas sigue siguen pregunta preguntas persona personas pareja oficio cuerpo salud muerte anuncia carta cartas sentido consejo amor trabajo confianza inicio voluntad eleccion valor camino silencio saber cuidado confirma embarazo limite regla estructura tradicion herencia victoria paciencia coraje soledad busqueda ciclo premio cuenta hecho pausa victima cierre esperanza miedo mente claridad llamado revision condena proyecto mensaje ganas pasion fuego liderazgo sentir deseo duelo bondad apatia fantasia empatia profundidad verdad decision reposo tregua derrota estrategia preocupacion desvelo final juicio criterio honestidad tierra moneda monedas ayuda cultivo leccion avance rutina maestria competencia suerte noticia visita comercio distancia viaje familia hogar tiempo confusion mujer complicacion etapa simbolo invitacion gesto belleza discusion repeticion disciplina ejercicio conversacion nervios chisme comienzo prueba astucia ingenio fuerza protege rumbo destino mejora cambio mudanza amistad lealtad fidelidad presencia reunion semana demora contrato secreto estudio documento hombre masculino femenino madurez orden calma honor reconocimiento negocio movimiento flujo estabilidad deber carga siempre nunca todavia ahora ahorita corazon poquito nomas mesa baraja lectura derecho reves invertida general alguien nada todo toda todos todas este esta estos estas aqui alli donde como para sobre entre desde hasta hacia contra segun cada otro otra otros otras mucho mucha muchos bien mal poco poca menos mas solo justo casi luego entonces aunque mientras tanto pues cual cuatro cinco seis siete ocho nueve diez once doce tres primero segunda segundo salto gusto satisfaccion contento ensenanza recado aviso prisa pendiente trato chamba temblor herramienta tramo llamada borrador espectaculo principiante aplauso posicion acuerdo preparacion sensatez cobardia descuido apodo companero testigo alerta equipaje filo corte danza abren parte vuelta bajada subida maldicion apetito accidente violencia ruina blanca detras grande medio suaves capitulo vision entusiasmo joven figura rapido cansancio espera vista tercera ronda grupo festejo llena tierno brinca frase claros carrera recibir pieza resguardo referencia queda junto afecto calor sentimiento firma calendario fecha escrito palabras mayor manana corriente sostiene suelta separa demonio flojas abundancia medico autoridad firmeza angulo reserva ninguna lugar pertenecer dibujo engano gente retiro veces muestra falta poder palabra ultima frente sentada cruzadas abajo cerca`.split(
    /\s+/,
  ),
);

function words(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function nameTokens(name) {
  const set = new Set(words(name));
  for (const w of [...set]) {
    if (w.length > 3 && w.endsWith('s')) set.add(w.slice(0, -1));
    if (w.length > 3 && !w.endsWith('s')) set.add(`${w}s`);
  }
  return set;
}

function body(c) {
  const parts = [c.intro, c.geral, c.amor, c.trabajo, c.consejo];
  if (c.upright) parts.push(c.upright, c.reversed);
  if (c.combos) parts.push(...c.combos.map((x) => x.text));
  parts.push(...c.faqs.flatMap((f) => [f.q, f.a]));
  return parts.join('\n');
}

let bad = 0;
for (const c of [...TAROT, ...GITANA]) {
  if (prefix && !c.key.startsWith(prefix)) continue;
  const names = nameTokens(NAMES[c.key]);
  const counts = new Map();
  for (const w of words(body(c))) {
    if (w.length < 5 || SKIP.has(w) || names.has(w)) continue;
    counts.set(w, (counts.get(w) || 0) + 1);
  }
  const hot = [...counts.entries()]
    .filter(([w, n]) => {
      const diminutive = /(ito|ita|itos|itas)$/.test(w) && !/^(infinito|escrito|credito|transito|visita|orilla|castillo|martillo|anillo|semilla|brillo|pasillo|pleito|apetito|espiritu|merito|proposito|requisito|bendito|maldito|favorito|circuito)$/.test(w);
      return diminutive ? n > 3 : n > 5;
    })
    .sort((a, b) => b[1] - a[1]);
  if (!hot.length) continue;
  bad += 1;
  console.log(`${c.key} ${NAMES[c.key]}  ${hot.map(([w, n]) => `${w}:${n}`).join(' ')}`);
}
if (!bad) console.log(`OK ${prefix || 'all'}`);
process.exit(bad ? 1 : 0);

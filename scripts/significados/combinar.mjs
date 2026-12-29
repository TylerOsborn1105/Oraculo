/** Deterministic Baraja Gitana combination text, built from the published card meanings. */

function firstSentence(text) {
  const s = String(text || '').trim();
  const m = s.match(/^.*?[.!?](?=\s|$)/);
  return (m ? m[0] : s).trim();
}

function pairKey(a, b) {
  return [a, b].sort().join('+');
}

export function lookupCombo(cards, a, b) {
  const left = cards[a];
  const right = cards[b];
  if (!left || !right) return '';
  const direct = (left.combos || []).find((c) => c.key === b);
  if (direct?.text) return direct.text;
  const reverse = (right.combos || []).find((c) => c.key === a);
  if (reverse?.text) return reverse.text;
  return '';
}

export function interpretCombination(cards, keys) {
  const picked = keys.filter(Boolean);
  if (picked.length < 2) {
    return {
      ok: false,
      title: 'Faltan cartas',
      paragraphs: ['Elige por lo menos dos cartas. Una sola ya tiene su página; la combinación empieza cuando entra la segunda a la mesa.'],
    };
  }
  if (picked.length > 3) {
    return {
      ok: false,
      title: 'Cartas de más',
      paragraphs: ['En esta página leo dos cartas, y máximo tres. Quita las que se pasaron y deja la mesa más chica.'],
    };
  }

  const unique = [...new Set(picked)];
  if (unique.length === 1) {
    const card = cards[unique[0]];
    return {
      ok: true,
      title: `${card.name} en doble`,
      paragraphs: [
        `Elegiste ${card.name} dos veces. En la baraja de verdad la carta no se repite. Aquí leo el tema en doble: ${card.plain}`,
        firstSentence(card.geral),
        `En el amor: ${firstSentence(card.amor)}`,
        `Consejo: ${card.consejo}`,
      ],
    };
  }

  const chosen = unique.map((key) => cards[key]).filter(Boolean);
  if (chosen.length !== unique.length) {
    return {
      ok: false,
      title: 'Carta desconocida',
      paragraphs: ['No reconocí una de las cartas. Elige de nuevo, por el nombre o por el número.'],
    };
  }

  const [a, b, c] = chosen;
  const written = lookupCombo(cards, a.key, b.key);
  const paragraphs = [];
  paragraphs.push(`${a.name} habla de ${lower(a.plain)} ${b.name} habla de ${lower(b.plain)}`);
  if (written) paragraphs.push(written);
  else {
    paragraphs.push(
      `Juntas, ${a.name} y ${b.name} piden que leas un asunto a la luz del otro. ${firstSentence(a.geral)} ${firstSentence(b.geral)}`,
    );
  }
  paragraphs.push(`${a.name}, en el amor: ${firstSentence(a.amor)}`);
  paragraphs.push(`${b.name}, en el amor: ${firstSentence(b.amor)}`);
  paragraphs.push(`${a.name}, en el trabajo: ${firstSentence(a.trabajo)}`);
  paragraphs.push(`${b.name}, en el trabajo: ${firstSentence(b.trabajo)}`);

  if (c) {
    const withFirst = lookupCombo(cards, a.key, c.key);
    const withSecond = lookupCombo(cards, b.key, c.key);
    paragraphs.push(`La tercera carta, ${c.name}, entra como el tono de la mesa: ${c.plain}`);
    if (withFirst) paragraphs.push(withFirst);
    else if (withSecond) paragraphs.push(withSecond);
    else paragraphs.push(`${c.name} no borra las dos primeras. Muestra el modo en que anda el asunto: ${firstSentence(c.geral)}`);
    paragraphs.push(`Consejo de la mesa: ${a.consejo} ${c.consejo}`);
  } else {
    paragraphs.push(`Consejo de la mesa: ${a.consejo} ${b.consejo}`);
  }

  return {
    ok: true,
    title: c ? `${a.name}, ${b.name} y ${c.name}` : `${a.name} y ${b.name}`,
    paragraphs,
    pair: pairKey(a.key, b.key),
  };
}

function lower(line) {
  const text = String(line || '').trim();
  if (!text) return '';
  return text.charAt(0).toLowerCase() + text.slice(1);
}

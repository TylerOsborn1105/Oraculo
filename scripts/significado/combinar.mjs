/** Deterministic Baralho Cigano combination text, built from the published card meanings. */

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
      title: 'Faltam cartas',
      paragraphs: ['Escolha pelo menos duas cartas. Uma sozinha já tem página própria; a combinação começa quando a segunda entra na mesa.'],
    };
  }
  if (picked.length > 3) {
    return {
      ok: false,
      title: 'Cartas demais',
      paragraphs: ['Nesta página eu leio duas cartas, e no máximo três. Tire as que passaram disso e deixe a mesa menor.'],
    };
  }

  const unique = [...new Set(picked)];
  if (unique.length === 1) {
    const card = cards[unique[0]];
    return {
      ok: true,
      title: `${card.name} em dobro`,
      paragraphs: [
        `Você escolheu ${card.name} duas vezes. No baralho de verdade a carta não se repete. Aqui eu leio o tema em dobro: ${card.plain}`,
        firstSentence(card.geral),
        `No amor: ${firstSentence(card.amor)}`,
        `Conselho: ${card.conselho}`,
      ],
    };
  }

  const chosen = unique.map((key) => cards[key]).filter(Boolean);
  if (chosen.length !== unique.length) {
    return {
      ok: false,
      title: 'Carta desconhecida',
      paragraphs: ['Não reconheci uma das cartas. Escolha de novo, pelo nome ou pelo número.'],
    };
  }

  const [a, b, c] = chosen;
  const written = lookupCombo(cards, a.key, b.key);
  const paragraphs = [];
  paragraphs.push(`${a.name} fala de ${lower(a.plain)} ${b.name} fala de ${lower(b.plain)}`);
  if (written) paragraphs.push(written);
  else {
    paragraphs.push(
      `Juntas, ${a.name} e ${b.name} pedem para você ler um assunto à luz do outro. ${firstSentence(a.geral)} ${firstSentence(b.geral)}`,
    );
  }
  paragraphs.push(`${a.name}, no amor: ${firstSentence(a.amor)}`);
  paragraphs.push(`${b.name}, no amor: ${firstSentence(b.amor)}`);
  paragraphs.push(`${a.name}, no trabalho: ${firstSentence(a.trabalho)}`);
  paragraphs.push(`${b.name}, no trabalho: ${firstSentence(b.trabalho)}`);

  if (c) {
    const withFirst = lookupCombo(cards, a.key, c.key);
    const withSecond = lookupCombo(cards, b.key, c.key);
    paragraphs.push(`A terceira carta, ${c.name}, entra como o tom da mesa: ${c.plain}`);
    if (withFirst) paragraphs.push(withFirst);
    else if (withSecond) paragraphs.push(withSecond);
    else paragraphs.push(`${c.name} não apaga as duas primeiras. Ela mostra o jeito como o assunto anda: ${firstSentence(c.geral)}`);
    paragraphs.push(`Conselho da mesa: ${a.conselho} ${c.conselho}`);
  } else {
    paragraphs.push(`Conselho da mesa: ${a.conselho} ${b.conselho}`);
  }

  return {
    ok: true,
    title: c ? `${a.name}, ${b.name} e ${c.name}` : `${a.name} e ${b.name}`,
    paragraphs,
    pair: pairKey(a.key, b.key),
  };
}

function lower(line) {
  const text = String(line || '').trim();
  if (!text) return '';
  return text.charAt(0).toLowerCase() + text.slice(1);
}

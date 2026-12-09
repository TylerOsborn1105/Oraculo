// Mirror of CRISIS_RE in supabase/functions/_shared/markets.ts (live reading function).
// Keep the two identical. A matching question skips the paywall and the "3 perguntas" box
// and is sent to the server, which answers with crisis: true, no cards, and the CVV 188 line.
export const CRISIS_RE =
  /suic[ií]d|me matar(?! de)|matar-me|me mato\b(?! de)|tirar (a )?(minha )?(pr[oó]pria )?vida|acabar com (a )?minha vida|quero morrer(?! de)|vontade de morrer|n[aã]o quero (mais )?viver|vou me cortar|automutila|matarme(?! de)|quitarme la vida|quiero morir(?!me de)|ganas de morir|no quiero (seguir )?vivir|cortarme las venas|quero sumir(?=\s*(?:$|[.,!?;:…]|do mundo\b|pra sempre\b|para sempre\b))|queria sumir(?=\s*(?:$|[.,!?;:…]|do mundo\b|pra sempre\b|para sempre\b))|vontade de sumir(?=\s*(?:$|[.,!?;:…]|do mundo\b|pra sempre\b|para sempre\b))|quero desaparecer(?=\s*(?:$|[.,!?;:…]|do mundo\b|pra sempre\b|para sempre\b))|queria desaparecer(?=\s*(?:$|[.,!?;:…]|do mundo\b|pra sempre\b|para sempre\b))|(?:o mundo|todo mundo|minha fam[ií]lia|seria) melhor sem mim|dar um fim (?:na minha vida|em tudo|a tudo)|acabar com tudo(?! (?:com|d[eoa]) (?:ele|ela)\b)|n[aã]o aguento mais (?:viver|(?:essa|esta) vida)|n[aã]o vejo (?:mais )?sentido (?:em|na) (?:viver|vida)/i;

export const isCrisis = (text: string) => CRISIS_RE.test(text);

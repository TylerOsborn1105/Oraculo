// Mirror of CRISIS_RE in supabase/functions/_shared/markets.ts: keep the two in sync.
// Lets a question that signals self-harm reach the server (which answers with the support line)
// even when she has no free questions left, instead of being sent to the paywall.
export const CRISIS_RE =
  /suic[ií]d|me matar(?! de)|matar-me|me mato\b(?! de)|tirar (a )?(minha )?(pr[oó]pria )?vida|acabar com (a )?minha vida|quero morrer(?! de)|vontade de morrer|n[aã]o quero (mais )?viver|vou me cortar|automutila|matarme(?! de)|quitarme la vida|quiero morir(?!me de)|ganas de morir|no quiero (seguir )?vivir|cortarme las venas/i;

export const isCrisis = (text: string) => CRISIS_RE.test(text);

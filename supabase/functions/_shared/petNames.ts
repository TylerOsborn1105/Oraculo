// pt-BR pet-name pacing for Dona Cida. The model is told, per reading, whether a
// pet name is allowed and which one; leftover names are stripped after generation.
// es-MX is untouched.

export type AddressPref = 'f' | 'm' | 'n' | string | null | undefined;

export type PetNamePlan = {
  allowed: string | null;
};

const NEUTRAL = ['meu bem', 'minha flor'] as const;
const FEMININE = ['meu bem', 'minha flor', 'querida', 'filha'] as const;
const MASCULINE = ['meu bem', 'minha flor', 'querido', 'filho'] as const;

/** Longest first so "minha querida" wins over "querida". */
const NAME =
  'minha querida|meu querido|minha filha|meu filho|meu bem|minha flor|benzinho|meu anjo|minha linda|meu lindo|querida|querido|filha|filho';

const ALWAYS_PET = /(?<![\p{L}])(?:meu bem|minha flor|benzinho|meu anjo|minha linda|meu lindo|minha querida|meu querido|minha filha|meu filho)(?![\p{L}])/giu;

/** Vocative only: "sua filha" and "você é querida" stay. */
const VOCATIVE = new RegExp(
  String.raw`(?:^|(?<=[.!?…\n]\s{0,3})|(?<=,\s)|(?<=:\s)|(?<=\b(?:ah|oh|olha|então|entao|vai|vem|anda)\s))(${NAME})(?![\p{L}])`,
  'giu',
);

export function petNamesFor(addressPref: AddressPref): readonly string[] {
  if (addressPref === 'f') return FEMININE;
  if (addressPref === 'm') return MASCULINE;
  return NEUTRAL;
}

function normalize(name: string): string {
  return name.toLowerCase().normalize('NFC');
}

function canonical(name: string): string {
  const n = normalize(name);
  if (n === 'minha querida') return 'querida';
  if (n === 'meu querido') return 'querido';
  if (n === 'minha filha') return 'filha';
  if (n === 'meu filho') return 'filho';
  return n;
}

/** Pet names used as address in this reading, in order of appearance. */
export function petNamesIn(text: string): string[] {
  if (!text) return [];
  const found: { at: number; name: string }[] = [];
  for (const re of [ALWAYS_PET, VOCATIVE]) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const raw = m[1] ?? m[0];
      found.push({ at: m.index + (m[0].length - raw.length), name: canonical(raw) });
    }
  }
  found.sort((a, b) => a.at - b.at);
  const out: string[] = [];
  const seenAt = new Set<number>();
  for (const hit of found) {
    if (seenAt.has(hit.at)) continue;
    seenAt.add(hit.at);
    out.push(hit.name);
  }
  return out;
}

export function hasPetName(text: string): boolean {
  return petNamesIn(text).length > 0;
}

/**
 * Allow a pet name only when none of this user's last 3 readings used one.
 * That keeps the rate at or under 1 in 4 and blocks consecutive uses.
 * The chosen name rotates and is never the last one this user heard.
 */
export function planPetName(recentTextsNewestFirst: string[], addressPref: AddressPref): PetNamePlan {
  const recent = recentTextsNewestFirst.filter((t) => typeof t === 'string');
  if (recent.slice(0, 3).some(hasPetName)) return { allowed: null };

  const set = petNamesFor(addressPref);
  let lastUsed: string | null = null;
  for (const text of recent) {
    const names = petNamesIn(text);
    if (names.length) {
      lastUsed = names[names.length - 1];
      break;
    }
  }
  const idx = lastUsed ? set.findIndex((n) => n === lastUsed) : -1;
  const next = set[(idx + 1) % set.length];
  if (addressPref !== 'f' && addressPref !== 'm' && (next === 'querida' || next === 'querido' || next === 'filha' || next === 'filho')) {
    return { allowed: 'meu bem' };
  }
  return { allowed: next };
}

export function petNameInstruction(plan: PetNamePlan): string {
  if (!plan.allowed) {
    return 'Pet names this time: use none. Do not address the person as "meu bem", "minha flor", "querida", "querido", "filha", "filho", or any similar term of endearment. Speak warmly without a pet name.';
  }
  return `Pet names this time: you may use "${plan.allowed}" once, naturally, as a term of address. Use no other pet name, and do not use "${plan.allowed}" more than once.`;
}

function tidy(text: string): string {
  let out = text
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ +([,.!?…])/g, '$1')
    .replace(/,\s*,+/g, ',')
    .replace(/^\s*[,;:]\s*/gm, '')
    .replace(/\(\s*\)/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  out = out.replace(/(^|[.!?…]\s+|\n+)([a-záéíóúâêôãõà])/g, (_, lead: string, ch: string) => lead + ch.toUpperCase());
  return out;
}

function stripMatch(text: string, start: number, end: number): string {
  let from = start;
  let to = end;
  const before = text.slice(0, from);
  const after = text.slice(to);
  if (/,\s*$/.test(before) && /^\s*[,.!?…]/.test(after)) {
    from = before.replace(/,\s*$/, '').length;
  } else if (/,\s*$/.test(before) && /^\s*$/.test(after)) {
    from = before.replace(/,\s*$/, '').length;
  } else if (/^\s*,/.test(after)) {
    to += after.match(/^\s*,\s*/)?.[0].length ?? 0;
  } else if (/\s$/.test(before) && /^\s/.test(after)) {
    to += 1;
  }
  return text.slice(0, from) + text.slice(to);
}

type Hit = { start: number; end: number; name: string };

function vocativeHits(text: string): Hit[] {
  const hits: Hit[] = [];
  const seen = new Set<string>();
  for (const re of [ALWAYS_PET, VOCATIVE]) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const raw = m[1] ?? m[0];
      const start = m.index + (m[0].length - raw.length);
      const end = start + raw.length;
      const key = `${start}:${end}`;
      if (seen.has(key)) continue;
      seen.add(key);
      hits.push({ start, end, name: canonical(raw) });
    }
  }
  hits.sort((a, b) => a.start - b.start);
  return hits;
}

/** Keep at most the allowed pet name, once. Drop every other vocative. */
export function enforcePetNames(text: string, plan: PetNamePlan): string {
  if (!text) return text;
  const hits = vocativeHits(text);
  if (!hits.length) return text;

  const allowed = plan.allowed ? canonical(plan.allowed) : null;
  let kept = false;
  const drop: Hit[] = [];
  for (const hit of hits) {
    if (allowed && hit.name === allowed && !kept) {
      kept = true;
      continue;
    }
    drop.push(hit);
  }
  if (!drop.length) return text;

  let out = text;
  for (const hit of drop.sort((a, b) => b.start - a.start)) {
    out = stripMatch(out, hit.start, hit.end);
  }
  return tidy(out);
}

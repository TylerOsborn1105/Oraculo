// Stable Anthropic system prefix + optional unknown-gender guide.
// The cached block must stay identical across calls for the same market.

export type SystemBlock = {
  type: 'text';
  text: string;
  cache_control?: { type: 'ephemeral' };
};

export function genderUnknown(who: string): boolean {
  return who.includes('Grammatical gender: UNKNOWN');
}

export function stableSystemText(
  m: { persona: string; crisis: string; language: string },
  rules: string,
): string {
  return `${m.persona}\n\n${rules}\n\nSafety: ${m.crisis}\n\nAlways reply in ${m.language}.`;
}

/** Cached per-market prefix, plus Mexico's long gender guide only when gender is UNKNOWN. */
export function systemBlocks(
  m: { persona: string; crisis: string; language: string; genderGuide?: string },
  rules: string,
  who: string,
): SystemBlock[] {
  const blocks: SystemBlock[] = [
    { type: 'text', text: stableSystemText(m, rules), cache_control: { type: 'ephemeral' } },
  ];
  if (genderUnknown(who) && m.genderGuide) {
    blocks.push({ type: 'text', text: m.genderGuide });
  }
  return blocks;
}

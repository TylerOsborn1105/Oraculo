// Task lines sent after the cached persona prefix. The system prompt stays
// cached and short so time-to-first-token does not move. These lines ask for
// a reading that could only belong to this person.

export function dailyTask(): string {
  return [
    "Give today's card message for this person, not a generic horoscope.",
    'Open on the card and what it is doing in their day. Use the notes about them (name once if you have it, what weighs on them, their love situation) so the advice could not be copied onto a stranger.',
    'Name one feeling or choice they are likely carrying today, then one practical step they can take before tonight.',
    'Stay warm, specific, and a little witty. No stock phrases like "the universe wants" or "trust the journey".',
    '90-120 words.',
  ].join(' ');
}

export function askTask(question: string, words: string, firstFree: boolean): string {
  const leverage = firstFree
    ? 'This is their first personal question. Make it feel like you sat down with them: answer the question they actually typed, echo one concrete detail from it, and leave them with something they will remember tomorrow.'
    : 'Answer THIS question, not a stock tarot essay. Tie every position back to what they actually asked.';
  return [
    `The person asks: """${question}"""`,
    leverage,
    'Use what you know about them (name once, what they care about, their love situation) without listing the profile.',
    'Read the cards position by position, then close with a clear answer about their own situation and choices (never about what another person thinks or feels) and one piece of advice.',
    'Never open with a generic greeting that could fit anyone. Never pad with vague comfort.',
    `${words} words.`,
  ].join('\n');
}

export function yearCardTask(): string {
  return [
    'This is their one free Card of 2027: a single card for the year ahead.',
    'Speak to this person specifically: their name once if you have it, what they care about most, and their love situation if you know it.',
    'Say what energy this card brings into 2027, one hope, one caution, and one practical step that fits their life.',
    'Make it memorable enough to screenshot. Close with one or two short warm sentences of blessing they can share.',
    '160-210 words.',
  ].join(' ');
}

export function yearForecastTask(): string {
  return [
    'This is a New Year 2027 reading with three positions: love in 2027, money and work in 2027, and the energy / card of the year.',
    'Read every position in order, tied to this person (name once if you have it, what they care about, their love situation).',
    'Close with one or two short warm sentences of blessing for 2027 that the person can share.',
    '240-320 words.',
  ].join(' ');
}

export function specialTask(focus: string, month: string, question: string, longSpread: boolean): string {
  return [
    `This is a paid special reading: ${focus}. Current month: ${month}.`,
    question ? `Context from the person: """${question}"""` : 'They did not add extra context; read from the profile notes and the cards.',
    'Read every position in order, tied to this person, then give an overall message they can act on.',
    'Be specific. No filler, no repeated card keywords, no generic New Year slogans.',
    `${longSpread ? '480-640' : '320-420'} words.`,
  ].join('\n');
}

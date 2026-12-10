import { CUPS } from './tarot-cups.mjs';
import { MAJORS_A } from './tarot-major-a.mjs';
import { MAJORS_B } from './tarot-major-b.mjs';
import { OROS } from './tarot-oros.mjs';
import { SWORDS } from './tarot-swords.mjs';
import { WANDS } from './tarot-wands.mjs';

export const TAROT = [...MAJORS_A, ...MAJORS_B, ...WANDS, ...CUPS, ...SWORDS, ...OROS];

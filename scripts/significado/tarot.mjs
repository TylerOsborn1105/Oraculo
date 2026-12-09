import { CUPS } from './tarot-cups.mjs';
import { MAJORS } from './tarot-major.mjs';
import { PENTACLES } from './tarot-pentacles.mjs';
import { SWORDS } from './tarot-swords.mjs';
import { WANDS } from './tarot-wands.mjs';

export const TAROT = [...MAJORS, ...WANDS, ...CUPS, ...SWORDS, ...PENTACLES];

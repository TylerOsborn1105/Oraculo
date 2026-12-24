import { market } from '@/markets';
import { isUsVisitor } from './visitorCountry';

export const US_CRISIS_NOTE =
  'Corazón, hoy no voy a abrir las cartas. Lo que me contaste importa más que cualquier lectura, y no tienes que cargarlo a solas.\n\nLlama o envía un mensaje de texto al 988 y presiona 2 para español. Es gratis y contestan las 24 horas, todos los días. Del otro lado hay alguien que te escucha sin juzgarte.\n\nSi sientes que puedes hacerte daño en este momento, llama al 911 o ve a urgencias, y pídele a alguien de confianza que se quede contigo.';

export const US_SUPPORT =
  'Si estás pasando por un momento difícil, llama o envía un mensaje de texto al 988 y presiona 2 para español. Es gratis y contestan las 24 horas. En una emergencia, llama al 911.';

export function crisisNote(): string {
  if (market.id === 'es-MX' && isUsVisitor()) return US_CRISIS_NOTE;
  return market.strings.reading.crisisNote;
}

export function supportLine(): string {
  if (market.id === 'es-MX' && isUsVisitor()) return US_SUPPORT;
  return market.strings.settings.support;
}

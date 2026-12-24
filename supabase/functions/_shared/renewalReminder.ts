// California Automatic Renewal Law: yearly plans need a reminder 15–45 days before renewal.
// Pure helpers so the window can be tested without sending mail.

export const REMINDER_MIN_DAYS = 15;
export const REMINDER_MAX_DAYS = 45;
export const REMINDER_TARGET_DAYS = 30;

export type YearlySub = {
  interval?: string | null;
  status?: string | null;
  currentPeriodEnd?: number | null;
  cancelAtPeriodEnd?: boolean | null;
};

/** True when a yearly subscription's period end is inside the 15–45 day reminder window. */
export function yearlyReminderDue(sub: YearlySub, nowMs = Date.now()): boolean {
  if ((sub.interval ?? '') !== 'year') return false;
  if (sub.cancelAtPeriodEnd) return false;
  if (!['active', 'trialing'].includes(sub.status ?? '')) return false;
  const end = sub.currentPeriodEnd;
  if (!end) return false;
  const days = (end * 1000 - nowMs) / 86400000;
  return days >= REMINDER_MIN_DAYS && days <= REMINDER_MAX_DAYS;
}

export function reminderEmail(opts: {
  amountLabel: string;
  intervalLabel: string;
  renewsOn: string;
}): { subject: string; text: string } {
  const subject = 'Tu suscripción anual de Doña Lupe se renueva pronto';
  const text = [
    'Hola, corazón.',
    '',
    `Tu suscripción a Doña Lupe Premium se renueva sola el ${opts.renewsOn}.`,
    `El cobro es ${opts.amountLabel}, ${opts.intervalLabel}.`,
    '',
    'Si quieres seguir, no tienes que hacer nada.',
    'Si quieres cancelar, entra a donalupe.app, abre Ajustes → Administrar suscripción (se abre la página segura de Stripe) y cancela antes de esa fecha. La cancelación vale al terminar el periodo ya pagado.',
    '',
    'Doña Lupe es un personaje de ficción. Las lecturas las escribe una inteligencia artificial, solo para entretenerte.',
    '',
    'Con cariño,',
    'Doña Lupe',
  ].join('\n');
  return { subject, text };
}

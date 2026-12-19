/**
 * After onboarding, the full-screen paywall waits until every free question is spent.
 * That includes the invite bonus ("uma pergunta extra" / "una pregunta extra").
 * A crisis reply never opens the paywall.
 */
export function shouldShowPaywallAfterOnboarding(crisis: boolean, freeLeft: number): boolean {
  if (crisis) return false;
  return !(freeLeft > 0);
}

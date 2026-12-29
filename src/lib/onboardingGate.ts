/**
 * After onboarding, the full-screen paywall waits until every free question is spent.
 * That includes the invite bonus ("uma pergunta extra" / "una pregunta extra").
 * A crisis reply never opens the paywall.
 *
 * When the goal flow is on, invited and non-invited people both see the questions
 * after the daily card. The leftover free or bonus question is still kept: skip
 * goes home, and the personalized paywall never spends it.
 */
export function shouldShowPaywallAfterOnboarding(crisis: boolean, freeLeft: number): boolean {
  if (crisis) return false;
  return !(freeLeft > 0);
}

export function shouldStartGoalFlowAfterOnboarding(opts: {
  enabled: boolean;
  crisis: boolean;
  premium: boolean;
}): boolean {
  if (!opts.enabled) return false;
  if (opts.crisis) return false;
  if (opts.premium) return false;
  return true;
}

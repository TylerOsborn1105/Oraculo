type Plan = 'monthly' | 'yearly' | 'yearly_offer' | 'pass_month' | 'pass_year' | 'pass_year_offer' | 'special' | 'specials3' | 'questions3' | 'reading1' | 'readings3';

/** Brazil web checkout never opens a card-only subscription. Stale clients that still send yearly/monthly land on the Pix+Card pass. */
export function brazilCheckoutPlan(plan: Plan): Plan {
  if (plan === 'yearly') return 'pass_year';
  if (plan === 'monthly') return 'pass_month';
  if (plan === 'yearly_offer') return 'pass_year_offer';
  return plan;
}

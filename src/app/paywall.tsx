import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Body, Button, Heading, Kicker, Portrait, Screen, WaxSeal } from '@/components/ui';
import { buyPlan, getPlans, restore, type Plan } from '@/lib/purchases';
import { confirmCheckout, cohortOf, formatMoney, getWebPlans, leadPlanOf, startCheckout, welcomeOfferOpen, type WebPlan, type WebPlans } from '@/lib/webBilling';
import { SecondQuestionNote } from '@/components/SecondQuestionNote';
import { ShareFriendButton } from '@/components/ShareFriendButton';
import { loadGoalFlow, personalizedPaywall } from '@/lib/goalFlow';
import { isInvitedUser, track } from '@/lib/track';
import { useApp } from '@/lib/state';
import { market } from '@/markets';
import { useUsVisitor } from '@/lib/visitorCountry';
import { colors, fonts, lift, radius, space } from '@/theme';

function Lozenge({ color = colors.oxblood }: { color?: string }) {
  return (
    <Svg width={10} height={14} style={{ marginTop: 4 }}>
      <Path d="M5 1 L9 7 L5 13 L1 7 Z" fill={color} />
    </Svg>
  );
}

/** Intl inserts a no-break space after R$; the paywall copy uses a normal space. */
function money(cents: number, plans: WebPlans) {
  return formatMoney(cents, plans).replace(/\u00a0/g, ' ');
}

/** Keep "R$ 4,90" together so a 320 px button wraps before the price, not inside it. */
function moneyHold(cents: number, plans: WebPlans) {
  return money(cents, plans).replace(/^(R\$|\$)\s+/, '$1\u00a0');
}

function plansFromWeb(p: WebPlans): Plan[] {
  const yearly: Plan = { id: 'yearly', price: formatMoney(p.amounts.yearly, p), monthlyEquivalent: formatMoney(Math.round(p.amounts.yearly / 12), p), trialDays: p.trialDays, pkg: null };
  const monthly: Plan = { id: 'monthly', price: formatMoney(p.amounts.monthly, p), pkg: null };
  // Mexico pesos and Brazil v2 lead with monthly. Brazil v1 and US Spanish keep yearly first.
  return leadPlanOf(p) === 'monthly' ? [monthly, yearly] : [yearly, monthly];
}

/** "menos de R$5 por mês" is only true while the yearly plan is under R$60. */
function yearlyBadgeText(plans: WebPlans | null, fallback?: string) {
  if (!plans) return fallback ?? null;
  if (plans.currency === 'usd') return 'menos de $3 USD al mes';
  if (plans.currency === 'brl' && Math.round(plans.amounts.yearly / 12) >= 500) return null;
  if (plans.currency === 'mxn' && plans.amounts.yearly <= 23900) return 'menos de $20 MXN al mes';
  return fallback ?? null;
}

export default function Paywall() {
  const s = market.strings.paywall;
  const usVisitor = useUsVisitor();
  const { height: windowH } = useWindowDimensions();
  // Short phones keep the type a step smaller so the price and the first button stay easy to see.
  const compact = windowH < 800;
  const { from, q, checkout, session_id: sessionId } = useLocalSearchParams<{ from?: string; q?: string; checkout?: string; session_id?: string }>();
  // Where to come back to after paying, keeping a question she already typed.
  const back = `/paywall?${new URLSearchParams({ ...(from ? { from } : {}), ...(q ? { q } : {}) }).toString()}`;
  const [pix, setPix] = useState(false);
  const [webPlans, setWebPlans] = useState<WebPlans | null>(null);
  const [offer, setOffer] = useState(false);
  const [offerBusy, setOfferBusy] = useState(false);
  const [confirming, setConfirming] = useState(checkout === 'success' && !!sessionId);
  const { refreshPremium, refreshRitual, profile, freeLeft } = useApp();
  const [goalCopy, setGoalCopy] = useState<ReturnType<typeof personalizedPaywall> | null>(null);
  const [goalReady, setGoalReady] = useState(false);
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [pricing, setPricing] = useState<'loading' | 'ready' | 'empty'>('loading');
  const [selected, setSelected] = useState<Plan['id']>('yearly');
  const [busy, setBusy] = useState<null | 'card' | 'pix' | 'reading1' | 'readings3' | 'restore'>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const paying = useRef(false);

  // Back from Stripe Checkout (web): record the purchase, then continue.
  // A one-time consulta is not Premium: send her to the question, with the credit already on the account.
  useEffect(() => {
    if (checkout !== 'success' || !sessionId) return;
    confirmCheckout(sessionId).then(async (st) => {
      await refreshPremium();
      const credits = st?.plan === 'reading1' || st?.plan === 'readings3' || st?.plan === 'questions3';
      if (credits) await refreshRitual();
      setConfirming(false);
      if (credits) {
        if (q) router.replace({ pathname: '/ask', params: { q, autorun: '1' } });
        else router.replace('/ask');
        return;
      }
      if (!st?.premium) return;
      if (q) router.replace({ pathname: '/ask', params: { q } });
      else router.replace('/');
    });
  }, [checkout, sessionId, refreshPremium, refreshRitual, q]);

  useEffect(() => {
    if (from !== 'goal') return;
    let cancel = false;
    (async () => {
      const saved = await loadGoalFlow();
      // The invite bonus can land after the first reading, so read the real remaining questions.
      const ritual = isInvitedUser() ? await refreshRitual() : null;
      if (cancel) return;
      const left = typeof ritual?.freeLeft === 'number' ? ritual.freeLeft : freeLeft;
      // Only personalize after this person actually answered the goal flow.
      if (saved?.answers.topic && saved.answers.frequency && saved.answers.deck) {
        setGoalCopy(personalizedPaywall({
          name: profile.name,
          answers: saved.answers,
          invitedBonus: isInvitedUser() && left > 0,
        }));
      } else {
        setGoalCopy(null);
      }
      setGoalReady(true);
    })();
    return () => { cancel = true; };
  }, [from, profile.name, freeLeft, refreshRitual]);

  useEffect(() => {
    let cancel = false;
    const load = async (): Promise<boolean> => {
      if (Platform.OS === 'web') {
        const p = await getWebPlans();
        if (cancel) return false;
        setPix(!!p?.pix);
        setWebPlans(p);
        if (!p) return false;
        const next = plansFromWeb(p);
        setPlans(next);
        setSelected(leadPlanOf(p));
        track('paywall_view', { from: from ?? 'direct', price_cohort: cohortOf(p) });
        return true;
      }
      const native = await getPlans();
      if (cancel) return false;
      setPlans(native);
      if (native.length) setSelected(native[0]?.id ?? 'yearly');
      track('paywall_view', { from: from ?? 'direct', price_cohort: 'v1' });
      return native.length > 0;
    };
    // A slow first auth used to resolve as "no plans" and flash the unavailable line. Keep the
    // loading state up through a couple of tries, and only then say prices are unavailable.
    (async () => {
      for (let i = 0; i < 3 && !cancel; i++) {
        if (i) await new Promise((r) => setTimeout(r, 700));
        if (cancel) return;
        if (await load()) {
          if (!cancel) setPricing('ready');
          return;
        }
      }
      if (!cancel) {
        setPricing('empty');
        track('paywall_view', { from: from ?? 'direct' });
      }
    })();
    return () => { cancel = true; };
  }, [from]);

  const exit = () => (from === 'onboarding' || from === 'goal' || !router.canGoBack() ? router.replace('/') : router.back());

  // One-time welcome offer the first time someone closes the paywall (web; Play needs its own product).
  const leave = async () => {
    track('paywall_dismiss', { from: from ?? 'direct' });
    if (Platform.OS === 'web' && webPlans?.amounts.yearly_offer && !(await AsyncStorage.getItem('offer_seen').catch(() => '1'))) {
      const open = await welcomeOfferOpen();
      await AsyncStorage.setItem('offer_seen', '1').catch(() => {});
      // null: the server didn't answer, so keep today's once-per-browser offer. Checkout still refuses a repeat.
      if (open !== false) {
        track('offer_view', { from: from ?? 'direct' });
        return setOffer(true);
      }
    }
    exit();
  };

  const brazilPass = Platform.OS === 'web' && market.id === 'pt-BR';
  const takeOffer = async (viaPix: boolean) => {
    if (paying.current) return;
    paying.current = true;
    setOfferBusy(true);
    // Brazil never opens the card-only welcome subscription. Pix and card share the one-time pass.
    const offerPlan: WebPlan = brazilPass || viaPix ? 'pass_year_offer' : 'yearly_offer';
    const result = await startCheckout(offerPlan, back);
    if (result === 'offer_used') {
      // The welcome price is gone for this account. Stay here, on the regular yearly price.
      setOffer(false);
      setSelected(webPlans ? leadPlanOf(webPlans) : 'yearly');
      setOfferBusy(false);
      paying.current = false;
      return;
    }
    if (result !== true) {
      setOfferBusy(false);
      paying.current = false;
    }
  };
  const plan = plans?.find((p) => p.id === selected);
  const hasTrial = !!plan?.trialDays;
  const priced = Platform.OS === 'web' ? webPlans : null;
  const saveRatio = priced ? 1 - priced.amounts.yearly / (priced.amounts.monthly * 12) : 0;
  const yearlyTitle = saveRatio >= 0.45 && saveRatio < 0.55 ? s.yearlySave : s.yearly;
  // Brazil's one-time consultas are the low-friction path. Mexico has no Pix product, so this stays off.
  const showOneTime = !!(pix && priced && s.oneTime && priced.amounts.reading1 && priced.amounts.readings3);
  const leadWithOneTime = Platform.OS === 'web' && !!s.oneTime;

  const purchase = async (target: Plan, opts?: { pix?: boolean }) => {
    if (paying.current) return;
    paying.current = true;
    setBusy(opts?.pix || brazilPass ? 'pix' : 'card');
    if (brazilPass) {
      const pass: WebPlan = target.id === 'yearly' ? 'pass_year' : 'pass_month';
      const result = await startCheckout(pass, back);
      if (result !== true) {
        setBusy(null);
        paying.current = false;
      }
      return;
    }
    if (Platform.OS === 'web') {
      // startCheckout returns true once the browser is leaving for Stripe. Keep the lock so a second tap cannot open another session.
      const result = await startCheckout(opts?.pix ? (target.id === 'yearly' ? 'pass_year' : 'pass_month') : target.id, back);
      if (result !== true) {
        setBusy(null);
        paying.current = false;
      }
      return;
    }
    const ok = await buyPlan(target, { ...opts, returnPath: back });
    if (!ok) {
      setBusy(null);
      paying.current = false;
    }
    if (ok) {
      track('purchase', { plan: target.id, via: 'play', price_cohort: 'v1' });
      await refreshPremium();
      exit();
    }
  };

  const buyCredits = async (which: 'reading1' | 'readings3') => {
    if (paying.current) return;
    paying.current = true;
    setBusy(which);
    const result = await startCheckout(which, back);
    if (result !== true) {
      setBusy(null);
      paying.current = false;
      setMsg(s.unavailable);
    }
  };

  const doRestore = async () => {
    setBusy('restore');
    const ok = await restore();
    await refreshPremium();
    setBusy(null);
    setMsg(ok ? s.restored : s.nothingToRestore);
    if (ok) exit();
  };

  const offerSave = webPlans && webPlans.amounts.yearly > webPlans.amounts.yearly_offer
    ? market.strings.offer.saveLine(
        money(Math.round(webPlans.amounts.yearly_offer / 12), webPlans),
        money(webPlans.amounts.yearly - webPlans.amounts.yearly_offer, webPlans),
      )
    : null;

  if (from === 'goal' && !goalReady) {
    return (
      <Screen edges={['top', 'bottom']} scroll={false}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space(4) }}>
          <Portrait size={84} />
          <Body italic muted>{s.loading}</Body>
        </View>
      </Screen>
    );
  }

  if (confirming) {
    return (
      <Screen edges={['top', 'bottom']} scroll={false}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space(4) }}>
          <Portrait size={84} />
          <Body italic muted>{s.confirming}</Body>
        </View>
      </Screen>
    );
  }

  const shownBullets = goalCopy?.bullets ?? s.bullets;
  const bullets = (
    <View style={{ gap: compact ? space(1) : space(2) }}>
      {shownBullets.map((b) => (
        <View key={b} style={{ flexDirection: 'row', gap: space(2) }}>
          <Lozenge />
          <Body style={{ flex: 1, fontSize: compact ? 14 : 16, lineHeight: compact ? 18 : 21 }}>{b}</Body>
        </View>
      ))}
    </View>
  );

  const loadingPrices = (
    <View style={styles.loadingBox}>
      <ActivityIndicator color={colors.oxblood} />
      <Body italic muted>{s.loading}</Body>
    </View>
  );

  const oneTime = showOneTime && s.oneTime && priced ? (
    <View style={{ gap: compact ? space(2) : space(3) }}>
      <View style={{ alignItems: 'center', gap: space(1) }}>
        <Kicker>{s.oneTime.title}</Kicker>
        <Text style={[styles.fine, compact && styles.fineCompact]}>{s.oneTime.hint}</Text>
      </View>
      <Button
        label={s.oneTime.single(moneyHold(priced.amounts.reading1, priced))}
        mark={s.oneTime.mark}
        onPress={() => buyCredits('reading1')}
        loading={busy === 'reading1'}
        disabled={!!busy}
        compact={compact}
      />
      <Button
        label={s.oneTime.bundle(moneyHold(priced.amounts.readings3, priced))}
        mark={s.oneTime.mark}
        variant="secondary"
        compact={compact}
        onPress={() => buyCredits('readings3')}
        loading={busy === 'readings3'}
        disabled={!!busy}
      />
    </View>
  ) : null;

  const span = plan?.id === 'monthly' ? 'month' as const : 'year' as const;
  const passPrice = priced && plan
    ? money(plan.id === 'monthly' ? priced.amounts.pass_month : priced.amounts.pass_year, priced)
    : '';

  return (
    <Screen edges={['top', 'bottom']} contentStyle={styles.screen}>
      <View style={styles.closeRow}>
        <Pressable onPress={leave} accessibilityRole="button" accessibilityLabel={s.close} hitSlop={8} style={styles.closeHit}>
          <Text style={styles.close}>×</Text>
        </Pressable>
      </View>

      <View style={[styles.hero, compact && { gap: space(2) }]}>
        <View>
          <Portrait size={compact ? 40 : 52} />
          <View style={{ position: 'absolute', right: -10, bottom: -4 }}>
            <WaxSeal size={28} glyph={market.persona.name.split(' ').pop()!.charAt(0)} />
          </View>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Kicker>{s.kicker}</Kicker>
          <Heading size={compact ? 22 : 26}>{goalCopy?.title ?? s.title}</Heading>
          {goalCopy?.subtitle ? <Body muted style={{ fontSize: compact ? 14 : 16, lineHeight: compact ? 18 : 21 }}>{goalCopy.subtitle}</Body> : null}
        </View>
      </View>

      {leadWithOneTime ? (
        pricing === 'empty' ? <Body muted style={{ textAlign: 'center' }}>{s.unavailable}</Body>
          : oneTime ?? (pricing === 'loading' ? loadingPrices : null)
      ) : bullets}

      {pricing === 'loading' ? (
        leadWithOneTime ? null : loadingPrices
      ) : pricing === 'empty' ? (
        leadWithOneTime ? null : <Body muted style={{ textAlign: 'center' }}>{s.unavailable}</Body>
      ) : (
        <View style={{ gap: compact ? space(2) : space(3) }}>
          {!plans?.length ? (
            <Body muted style={{ textAlign: 'center' }}>{s.unavailable}</Body>
          ) : (
            <View style={{ gap: space(2) }}>
              {plans.map((p) => {
                const on = selected === p.id;
                const title = priced
                  ? (p.id === 'yearly' ? yearlyTitle : s.monthlyLine(money(priced.amounts.monthly, priced)))
                  : (p.id === 'yearly' ? s.yearly : s.monthly);
                const detail = priced
                  ? (p.id === 'yearly'
                    ? s.yearlyDetail(money(Math.round(priced.amounts.yearly / 12), priced), money(priced.amounts.yearly, priced))
                    : s.monthlyYearTotal(money(priced.amounts.monthly * 12, priced)))
                  : (p.id === 'yearly' && p.monthlyEquivalent ? s.perMonth(p.monthlyEquivalent) : null);
                return (
                  <Pressable key={p.id} onPress={() => setSelected(p.id)} style={[styles.plan, compact && styles.planCompact, on && styles.planOn]}>
                    <View style={{ flex: 1, gap: 1 }}>
                      <Text style={[styles.planName, on && { color: colors.paper }]}>
                        {title}
                        {!priced && p.id === 'yearly' ? <Text style={[styles.best, on && { color: colors.paper }]}>{`   ${s.bestValue}`}</Text> : null}
                      </Text>
                      {p.id === 'yearly' && yearlyBadgeText(priced, s.yearlyBadge) ? (
                        <View style={[styles.badge, on && styles.badgeOn]}>
                          <Text style={[styles.badgeText, on && styles.badgeTextOn]}>{yearlyBadgeText(priced, s.yearlyBadge)}</Text>
                        </View>
                      ) : null}
                      {detail ? <Text style={[styles.planSub, on && { color: colors.paperDeep }]}>{detail}</Text> : null}
                    </View>
                    {priced ? null : <Text style={[styles.planPrice, on && { color: colors.paper }]}>{p.price}</Text>}
                  </Pressable>
                );
              })}
              {brazilPass && priced && plan ? (
                <>
                  <Button
                    label={s.payPixCard ?? s.payPix}
                    onPress={() => purchase(plan, { pix: true })}
                    loading={busy === 'pix'}
                    disabled={!!busy || !plan}
                  />
                  <Text style={[styles.pixDetail, compact && styles.fineCompact]}>
                    {s.passNote ?? (s.pixDetail ? s.pixDetail(passPrice, span) : s.pixPrefers(passPrice, span))}
                  </Text>
                </>
              ) : pix && priced && plan ? (
                <>
                  <Button label={s.payPix} onPress={() => purchase(plan, { pix: true })} loading={busy === 'pix'} disabled={!!busy || !plan} />
                  <Text style={[styles.pixDetail, compact && styles.fineCompact]}>
                    {s.pixDetail ? s.pixDetail(passPrice, span) : s.pixPrefers(passPrice, span)}
                  </Text>
                  {hasTrial && s.trialCardOnly ? <Text style={[styles.fine, compact && styles.fineCompact]}>{s.trialCardOnly}</Text> : null}
                </>
              ) : null}
              {brazilPass ? null : (
                <Button
                  label={hasTrial ? s.ctaTrial : (pix && priced && s.ctaCard ? s.ctaCard : s.cta)}
                  variant={pix && priced ? 'secondary' : 'primary'}
                  onPress={() => plan && purchase(plan)}
                  loading={busy === 'card'}
                  disabled={!!busy || !plan}
                />
              )}
              {s.checkoutNote ? (
                <Text style={[styles.fine, compact && styles.fineCompact]}>{s.checkoutNote}</Text>
              ) : null}
              {priced && hasTrial && !brazilPass ? (
                <Text style={[styles.fine, compact && styles.fineCompact]}>{s.afterTrial(money(priced.amounts.yearly, priced), money(Math.round(priced.amounts.yearly / 12), priced))}</Text>
              ) : null}
              {priced ? (
                brazilPass ? null : (
                  <Text style={[styles.fine, compact && styles.fineCompact]}>
                    {hasTrial && priced.trialDays === 3 ? s.fairTerms : s.fairTermsPlain}
                    {usVisitor ? ' Si contratas el plan anual, te mandamos un recordatorio antes de la renovación, con el monto y cómo cancelar.' : ''}
                  </Text>
                )
              ) : (
                <Text style={[styles.fine, compact && styles.fineCompact]}>{s.legal}</Text>
              )}
            </View>
          )}
        </View>
      )}

      {leadWithOneTime && pricing === 'ready' ? bullets : null}
      {from === 'onboarding' || from === 'ask' ? <SecondQuestionNote question={q} /> : null}
      <ShareFriendButton what="paywall" />

      {msg ? <Body muted style={{ textAlign: 'center' }}>{msg}</Body> : null}
      <Pressable onPress={leave} accessibilityRole="button" style={styles.softCloseHit}>
        <Text style={styles.softClose}>{goalCopy?.close ?? s.softClose}</Text>
      </Pressable>
      {/* Web purchases are tied to this browser; "restore" only means something on Google Play. */}
      {Platform.OS !== 'web' ? <Button label={s.restore} variant="link" onPress={doRestore} disabled={!!busy} /> : (
        // Paid in Instagram's browser, now in Safari or the home-screen app: restore by email in Settings.
        <Pressable onPress={() => router.push('/settings')} accessibilityRole="button" style={styles.softCloseHit}>
          <Text style={styles.fine}>{market.id === 'es-MX' ? 'Ya pagué en otro navegador' : 'Já paguei em outro navegador'}</Text>
        </Pressable>
      )}
      <Text style={styles.fine}>
        <Text style={styles.legalLink} onPress={() => Linking.openURL(market.links.terms)}>{market.strings.settings.terms}</Text>
        {'  ·  '}
        <Text style={styles.legalLink} onPress={() => Linking.openURL(market.links.privacy)}>{market.strings.settings.privacy}</Text>
      </Text>

      <Modal visible={offer} transparent animationType="fade" onRequestClose={exit}>
        <View style={styles.offerBackdrop}>
          <View style={styles.offerSheet}>
            <View style={{ alignItems: 'center', gap: space(3) }}>
              <WaxSeal size={60} glyph="✶" />
              <Kicker>{market.strings.offer.kicker}</Kicker>
              <Heading size={28} style={{ textAlign: 'center' }}>{market.strings.offer.title}</Heading>
              {webPlans ? (
                <Body style={{ textAlign: 'center' }}>
                  {market.strings.offer.body(money(webPlans.amounts.yearly_offer, webPlans), money(webPlans.amounts.yearly, webPlans))}
                </Body>
              ) : null}
              {offerSave ? <Body style={{ textAlign: 'center' }}>{offerSave}</Body> : null}
              <Body muted italic style={{ textAlign: 'center' }}>{market.strings.offer.once}</Body>
            </View>
            {brazilPass ? (
              <Button label={s.payPixCard ?? market.strings.offer.pix} onPress={() => takeOffer(true)} loading={offerBusy} />
            ) : (
              <>
                <Button label={market.strings.offer.card} onPress={() => takeOffer(false)} loading={offerBusy} />
                {pix ? <Button label={market.strings.offer.pix} variant="secondary" onPress={() => takeOffer(true)} disabled={offerBusy} /> : null}
              </>
            )}
            <Button label={market.strings.offer.decline} variant="link" onPress={() => { setOffer(false); exit(); }} />
            {webPlans ? (
              <Text style={styles.fine}>
                {brazilPass
                  ? (s.passNote ?? market.strings.offer.renewNote(money(webPlans.amounts.yearly_offer, webPlans)))
                  : market.strings.offer.renewNote(money(webPlans.amounts.yearly_offer, webPlans))}
              </Text>
            ) : null}
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { paddingTop: space(1), paddingBottom: space(6), gap: space(3) },
  closeRow: { flexDirection: 'row', justifyContent: 'flex-end', marginBottom: -space(2) },
  closeHit: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  close: { fontSize: 28, color: colors.inkSoft, fontFamily: fonts.body, lineHeight: 32 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  loadingBox: { alignItems: 'center', justifyContent: 'center', gap: space(3), paddingVertical: space(5), minHeight: 96 },
  plan: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: space(3), paddingHorizontal: space(3),
    borderWidth: 1, borderColor: colors.ink, borderRadius: radius,
  },
  planCompact: { paddingVertical: space(2), paddingHorizontal: space(2) },
  planOn: { backgroundColor: colors.ink },
  planName: { fontFamily: fonts.bodyBold, fontSize: 17, color: colors.ink, lineHeight: 22 },
  best: { fontFamily: fonts.caps, fontSize: 14, color: colors.oxblood, letterSpacing: 1 },
  badge: { alignSelf: 'flex-start', backgroundColor: colors.oxblood, borderRadius: 2, paddingHorizontal: space(2), paddingVertical: 1, marginTop: 2 },
  badgeOn: { backgroundColor: colors.paper },
  badgeText: { fontFamily: fonts.caps, fontSize: 13, letterSpacing: 0.4, color: colors.paper },
  badgeTextOn: { color: colors.oxblood },
  planSub: { fontFamily: fonts.body, fontSize: 15, color: colors.inkSoft, lineHeight: 20 },
  planPrice: { fontFamily: fonts.bodyMedium, fontSize: 18, color: colors.ink },
  fine: { fontFamily: fonts.body, color: colors.inkSoft, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  fineCompact: { fontSize: 12, lineHeight: 16 },
  pixDetail: { fontFamily: fonts.body, color: colors.ink, fontSize: 15, textAlign: 'center', lineHeight: 21 },
  softCloseHit: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space(2) },
  softClose: { fontFamily: fonts.body, color: colors.ink, fontSize: 16, textAlign: 'center', lineHeight: 22, textDecorationLine: 'underline' },
  offerBackdrop: { flex: 1, backgroundColor: 'rgba(33,27,23,0.6)', justifyContent: 'center', padding: space(5) },
  offerSheet: { backgroundColor: '#FBF6EE', borderRadius: radius, borderWidth: 1, borderColor: colors.ink, padding: space(6), gap: space(3), width: '100%', maxWidth: 480, alignSelf: 'center', ...lift.sheet },
  legalLink: { textDecorationLine: 'underline', color: colors.inkSoft },
});

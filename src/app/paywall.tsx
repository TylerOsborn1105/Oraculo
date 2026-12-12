import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Body, Button, Heading, Kicker, Portrait, Screen, WaxSeal } from '@/components/ui';
import { buyPlan, getPlans, restore, type Plan } from '@/lib/purchases';
import { confirmCheckout, formatMoney, getWebPlans, startCheckout, welcomeOfferOpen, type WebPlans } from '@/lib/webBilling';
import { track } from '@/lib/track';
import { useApp } from '@/lib/state';
import { market } from '@/markets';
import { colors, fonts, radius, space } from '@/theme';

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

export default function Paywall() {
  const s = market.strings.paywall;
  const { height: windowH } = useWindowDimensions();
  // Short phones were clipping the es-MX bullets. Tighten only that market so the
  // price and the trial button stay on screen at 360x640 through 390x844.
  const compact = market.id === 'es-MX' && windowH < 800;
  const { from, q, checkout, session_id: sessionId } = useLocalSearchParams<{ from?: string; q?: string; checkout?: string; session_id?: string }>();
  // Where to come back to after paying, keeping a question she already typed.
  const back = `/paywall?${new URLSearchParams({ ...(from ? { from } : {}), ...(q ? { q } : {}) }).toString()}`;
  const [pix, setPix] = useState(false);
  const [webPlans, setWebPlans] = useState<WebPlans | null>(null);
  const [offer, setOffer] = useState(false);
  const [offerBusy, setOfferBusy] = useState(false);
  const [confirming, setConfirming] = useState(checkout === 'success' && !!sessionId);
  const { refreshPremium, refreshRitual } = useApp();
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [selected, setSelected] = useState<Plan['id']>('yearly');
  const [busy, setBusy] = useState<null | 'card' | 'pix' | 'reading1' | 'readings3' | 'restore'>(null);
  const [msg, setMsg] = useState<string | null>(null);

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
    track('paywall_view', { from: from ?? 'direct' });
  }, [from]);

  useEffect(() => {
    if (Platform.OS === 'web') getWebPlans().then((p) => {
      setPix(!!p?.pix);
      setWebPlans(p);
    });
    getPlans().then((p) => {
      setPlans(p);
      if (p.length && !p.find((x) => x.id === 'yearly')) setSelected(p[0].id);
    });
  }, []);

  const exit = () => (from === 'onboarding' || !router.canGoBack() ? router.replace('/') : router.back());

  // One-time welcome offer the first time someone closes the paywall (web; Play needs its own product).
  const leave = async () => {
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

  const takeOffer = async (viaPix: boolean) => {
    setOfferBusy(true);
    const result = await startCheckout(viaPix ? 'pass_year_offer' : 'yearly_offer', back);
    if (result === 'offer_used') {
      // The welcome price is gone for this account. Stay here, on the regular yearly price.
      setOffer(false);
      setSelected('yearly');
      setOfferBusy(false);
      return;
    }
    if (result !== true) setOfferBusy(false);
  };
  const plan = plans?.find((p) => p.id === selected);
  const hasTrial = !!plan?.trialDays;
  const priced = Platform.OS === 'web' ? webPlans : null;
  const saveRatio = priced ? 1 - priced.amounts.yearly / (priced.amounts.monthly * 12) : 0;
  const yearlyTitle = saveRatio >= 0.45 && saveRatio < 0.55 ? s.yearlySave : s.yearly;

  const purchase = async (target: Plan, opts?: { pix?: boolean }) => {
    setBusy(opts?.pix ? 'pix' : 'card');
    const ok = await buyPlan(target, { ...opts, returnPath: back });
    if (!ok) setBusy(null);
    if (ok) {
      if (Platform.OS !== 'web') track('purchase', { plan: target.id, via: 'play' });
      await refreshPremium();
      exit();
    }
  };

  const buyCredits = async (which: 'reading1' | 'readings3') => {
    setBusy(which);
    const result = await startCheckout(which, back);
    if (result !== true) {
      setBusy(null);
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

  return (
    <Screen edges={['top', 'bottom']} scroll={false} contentStyle={styles.screen}>
      <View style={styles.column}>
        <ScrollView style={[styles.top, pix && priced && styles.topPix]} contentContainerStyle={{ gap: space(2) }} bounces={false}>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
            <Pressable onPress={leave} hitSlop={16} accessibilityLabel={s.close}>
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
              <Heading size={compact ? 22 : 26}>{s.title}</Heading>
            </View>
          </View>

          <View style={{ gap: compact ? space(1) : space(2) }}>
            {s.bullets.map((b) => (
              <View key={b} style={{ flexDirection: 'row', gap: space(2) }}>
                <Lozenge />
                <Body style={{ flex: 1, fontSize: compact ? 14 : 16, lineHeight: compact ? 18 : 21 }}>{b}</Body>
              </View>
            ))}
          </View>
        </ScrollView>

        <View style={[styles.bottom, pix && priced && styles.bottomPix, compact && { gap: space(1), paddingTop: space(1) }]}>
          {(() => {
            const span = plan?.id === 'monthly' ? 'month' as const : 'year' as const;
            const passPrice = priced && plan
              ? money(plan.id === 'monthly' ? priced.amounts.pass_month : priced.amounts.pass_year, priced)
              : '';
            const showOneTime = !!(pix && priced && s.oneTime && priced.amounts.reading1 && priced.amounts.readings3);
            const offers = (
              <View style={{ gap: compact ? space(1) : space(2) }}>
                {plans === null ? null : plans.length === 0 ? (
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
                            {p.id === 'yearly' && s.yearlyBadge ? (
                              <View style={[styles.badge, on && styles.badgeOn]}>
                                <Text style={[styles.badgeText, on && styles.badgeTextOn]}>{s.yearlyBadge}</Text>
                              </View>
                            ) : null}
                            {detail ? <Text style={[styles.planSub, on && { color: colors.paperDeep }]}>{detail}</Text> : null}
                          </View>
                          {priced ? null : <Text style={[styles.planPrice, on && { color: colors.paper }]}>{p.price}</Text>}
                        </Pressable>
                      );
                    })}
                    {pix && priced && plan ? (
                      <>
                        <Button label={s.payPix} onPress={() => purchase(plan, { pix: true })} loading={busy === 'pix'} disabled={!!busy || !plan} />
                        <Text style={[styles.pixDetail, compact && styles.fineCompact]}>
                          {s.pixDetail ? s.pixDetail(passPrice, span) : s.pixPrefers(passPrice, span)}
                        </Text>
                        {hasTrial && s.trialCardOnly ? <Text style={[styles.fine, compact && styles.fineCompact]}>{s.trialCardOnly}</Text> : null}
                      </>
                    ) : null}
                    <Button
                      label={hasTrial ? s.ctaTrial : (pix && priced && s.ctaCard ? s.ctaCard : s.cta)}
                      variant={pix && priced ? 'secondary' : 'primary'}
                      onPress={() => plan && purchase(plan)}
                      loading={busy === 'card'}
                      disabled={!!busy || !plan}
                    />
                    {priced && hasTrial ? (
                      <Text style={[styles.fine, compact && styles.fineCompact]}>{s.afterTrial(money(priced.amounts.yearly, priced), money(Math.round(priced.amounts.yearly / 12), priced))}</Text>
                    ) : null}
                    {priced ? (
                      <Text style={[styles.fine, compact && styles.fineCompact]}>{hasTrial && priced.trialDays === 3 ? s.fairTerms : s.fairTermsPlain}</Text>
                    ) : (
                      <Text style={[styles.fine, compact && styles.fineCompact]}>{s.legal}</Text>
                    )}
                    {showOneTime && s.oneTime && priced ? (
                      <View style={{ gap: space(2), marginTop: space(1) }}>
                        <Text style={styles.oneTimeTitle}>{s.oneTime.title}</Text>
                        <Text style={[styles.fine, compact && styles.fineCompact]}>{s.oneTime.hint}</Text>
                        <Button label={s.oneTime.single(money(priced.amounts.reading1, priced))} variant="secondary" onPress={() => buyCredits('reading1')} loading={busy === 'reading1'} disabled={!!busy} />
                        <Button label={s.oneTime.bundle(money(priced.amounts.readings3, priced))} variant="secondary" onPress={() => buyCredits('readings3')} loading={busy === 'readings3'} disabled={!!busy} />
                      </View>
                    ) : null}
                  </View>
                )}

                {msg ? <Body muted style={{ textAlign: 'center' }}>{msg}</Body> : null}
                <Pressable onPress={leave} accessibilityRole="button">
                  <Text style={styles.softClose}>{s.softClose}</Text>
                </Pressable>
                {/* Web purchases are tied to this browser; "restore" only means something on Google Play. */}
                {Platform.OS !== 'web' ? <Button label={s.restore} variant="link" onPress={doRestore} disabled={!!busy} /> : (
                  // Paid in Instagram's browser, now in Safari or the home-screen app: restore by email in Settings.
                  <Pressable onPress={() => router.push('/settings')} accessibilityRole="button">
                    <Text style={styles.fine}>{market.id === 'es-MX' ? 'Ya pagué en otro navegador' : 'Já paguei em outro navegador'}</Text>
                  </Pressable>
                )}
                <Text style={styles.fine}>
                  <Text style={styles.legalLink} onPress={() => Linking.openURL(market.links.terms)}>{market.strings.settings.terms}</Text>
                  {'  ·  '}
                  <Text style={styles.legalLink} onPress={() => Linking.openURL(market.links.privacy)}>{market.strings.settings.privacy}</Text>
                </Text>
              </View>
            );
            // Brazil adds Pix and the one-time consultas, so this block scrolls instead of clipping.
            return pix && priced ? (
              <ScrollView style={styles.bottomScroll} contentContainerStyle={{ gap: compact ? space(1) : space(2), paddingBottom: space(2) }} bounces={false}>
                {offers}
              </ScrollView>
            ) : offers;
          })()}
        </View>
      </View>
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
            <Button label={market.strings.offer.card} onPress={() => takeOffer(false)} loading={offerBusy} />
            {pix ? <Button label={market.strings.offer.pix} variant="secondary" onPress={() => takeOffer(true)} disabled={offerBusy} /> : null}
            <Button label={market.strings.offer.decline} variant="link" onPress={() => { setOffer(false); exit(); }} />
            {webPlans ? <Text style={styles.fine}>{market.strings.offer.renewNote(money(webPlans.amounts.yearly_offer, webPlans))}</Text> : null}
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { paddingTop: space(2), paddingBottom: space(2), gap: 0 },
  column: { flex: 1, minHeight: 0 },
  top: { flexGrow: 0, flexShrink: 1 },
  // Brazil's offer block scrolls on its own. Don't let that steal the bullets above it.
  topPix: { flexShrink: 0 },
  bottom: { gap: space(2), paddingTop: space(2) },
  bottomPix: { flexGrow: 1, flexShrink: 1, minHeight: 0, gap: 0 },
  bottomScroll: { flex: 1 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  close: { fontSize: 28, color: colors.inkSoft, fontFamily: fonts.body, lineHeight: 30 },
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
  oneTimeTitle: { fontFamily: fonts.caps, color: colors.oxblood, fontSize: 16, letterSpacing: 0.6, textAlign: 'center', marginTop: space(2) },
  softClose: { fontFamily: fonts.body, color: colors.ink, fontSize: 16, textAlign: 'center', lineHeight: 22, textDecorationLine: 'underline' },
  offerBackdrop: { flex: 1, backgroundColor: 'rgba(33,27,23,0.6)', justifyContent: 'center', padding: space(5) },
  offerSheet: { backgroundColor: colors.paper, borderRadius: radius, borderWidth: 1, borderColor: colors.ink, padding: space(6), gap: space(3), width: '100%', maxWidth: 480, alignSelf: 'center' },
  legalLink: { textDecorationLine: 'underline', color: colors.inkSoft },
});

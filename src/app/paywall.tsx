import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Body, Button, Heading, Kicker, Ornament, Portrait, Screen, WaxSeal } from '@/components/ui';
import { buyPlan, getPlans, restore, type Plan } from '@/lib/purchases';
import { confirmCheckout, formatMoney, getWebPlans, startCheckout, type WebPlans } from '@/lib/webBilling';
import { track } from '@/lib/track';
import { useApp } from '@/lib/state';
import { market } from '@/markets';
import { colors, fonts, radius, space } from '@/theme';

function Lozenge({ color = colors.oxblood }: { color?: string }) {
  return (
    <Svg width={10} height={14} style={{ marginTop: 7 }}>
      <Path d="M5 1 L9 7 L5 13 L1 7 Z" fill={color} />
    </Svg>
  );
}

export default function Paywall() {
  const s = market.strings.paywall;
  const { from, q, checkout, session_id: sessionId } = useLocalSearchParams<{ from?: string; q?: string; checkout?: string; session_id?: string }>();
  // Where to come back to after paying, keeping a question she already typed.
  const back = `/paywall?${new URLSearchParams({ ...(from ? { from } : {}), ...(q ? { q } : {}) }).toString()}`;
  const [pix, setPix] = useState(false);
  const [webPlans, setWebPlans] = useState<WebPlans | null>(null);
  const [offer, setOffer] = useState(false);
  const [offerBusy, setOfferBusy] = useState(false);
  const [confirming, setConfirming] = useState(checkout === 'success' && !!sessionId);
  const { refreshPremium } = useApp();
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [selected, setSelected] = useState<Plan['id']>('yearly');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // Back from Stripe Checkout (web): record the purchase, then continue.
  useEffect(() => {
    if (checkout !== 'success' || !sessionId) return;
    confirmCheckout(sessionId).then(async (st) => {
      await refreshPremium();
      setConfirming(false);
      if (!st?.premium) return;
      if (q) router.replace({ pathname: '/ask', params: { q } });
      else router.replace('/');
    });
  }, [checkout, sessionId, refreshPremium, q]);

  useEffect(() => {
    track('paywall_view', { from: from ?? 'direct' });
    AsyncStorage.setItem('paywall_day', new Date().toDateString()).catch(() => {});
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
      await AsyncStorage.setItem('offer_seen', '1').catch(() => {});
      track('offer_view', { from: from ?? 'direct' });
      return setOffer(true);
    }
    exit();
  };

  const takeOffer = async (viaPix: boolean) => {
    setOfferBusy(true);
    const ok = await startCheckout(viaPix ? 'pass_year_offer' : 'yearly_offer', back);
    if (!ok) setOfferBusy(false);
  };
  const plan = plans?.find((p) => p.id === selected);
  const hasTrial = !!plan?.trialDays;

  const buy = async (opts?: { pix?: boolean }) => {
    if (!plan) return setMsg(s.unavailable);
    setBusy(true);
    const ok = await buyPlan(plan, { ...opts, returnPath: back });
    setBusy(false);
    if (ok) {
      if (Platform.OS !== 'web') track('purchase', { plan: plan.id, via: 'play' });
      await refreshPremium();
      exit();
    }
  };

  const doRestore = async () => {
    setBusy(true);
    const ok = await restore();
    await refreshPremium();
    setBusy(false);
    setMsg(ok ? s.restored : s.nothingToRestore);
    if (ok) exit();
  };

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
    <Screen edges={['top', 'bottom']}>
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
        <Pressable onPress={leave} hitSlop={16} accessibilityLabel={s.close}>
          <Text style={styles.close}>×</Text>
        </Pressable>
      </View>

      <View style={{ alignItems: 'center', gap: space(3) }}>
        <View>
          <Portrait size={84} />
          <View style={{ position: 'absolute', right: -14, bottom: -6 }}>
            <WaxSeal size={44} glyph={market.persona.name.split(" ").pop()!.charAt(0)} />
          </View>
        </View>
        <Kicker>{s.kicker}</Kicker>
        <Heading size={32} style={{ textAlign: 'center' }}>{s.title}</Heading>
        <Body muted italic style={{ textAlign: 'center' }}>{s.subtitle}</Body>
      </View>

      <Ornament />

      <View style={{ gap: space(3) }}>
        {s.bullets.map((b) => (
          <View key={b} style={{ flexDirection: 'row', gap: space(3) }}>
            <Lozenge />
            <Body style={{ flex: 1 }}>{b}</Body>
          </View>
        ))}
      </View>

      {hasTrial && (
        <View style={styles.timeline}>
          {s.timeline.map(([when, what], i) => (
            <View key={when} style={{ flexDirection: 'row', gap: space(3) }}>
              <View style={{ alignItems: 'center', width: 14 }}>
                <View style={[styles.dot, i === 0 && { backgroundColor: colors.oxblood }]} />
                {i < s.timeline.length - 1 ? <View style={styles.rail} /> : null}
              </View>
              <View style={{ flex: 1, paddingBottom: space(3) }}>
                <Text style={styles.when}>{when}</Text>
                <Text style={styles.what}>{what}</Text>
              </View>
            </View>
          ))}
        </View>
      )}

      {plans === null ? null : plans.length === 0 ? (
        <Body muted style={{ textAlign: 'center' }}>{s.unavailable}</Body>
      ) : (
        <View style={{ gap: space(3) }}>
          {plans.map((p) => {
            const on = selected === p.id;
            return (
              <Pressable key={p.id} onPress={() => setSelected(p.id)} style={[styles.plan, on && styles.planOn]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[styles.planName, on && { color: colors.paper }]}>
                    {p.id === 'yearly' ? s.yearly : s.monthly}
                    {p.id === 'yearly' ? <Text style={[styles.best, on && { color: colors.paper }]}>{`   ${s.bestValue}`}</Text> : null}
                  </Text>
                  {p.id === 'yearly' && p.monthlyEquivalent ? (
                    <Text style={[styles.planSub, on && { color: colors.paperDeep }]}>{s.perMonth(p.monthlyEquivalent)}</Text>
                  ) : null}
                </View>
                <Text style={[styles.planPrice, on && { color: colors.paper }]}>{p.price}</Text>
              </Pressable>
            );
          })}
          {hasTrial && plan ? <Body muted style={{ textAlign: 'center' }}>{s.trialLine(plan.price)}</Body> : null}
          <Button label={hasTrial ? s.ctaTrial : s.cta} onPress={() => buy()} loading={busy} />
          {pix ? (
            <>
              <Button label={`${s.payPix}  ·  ${plan?.price ?? ''}`} variant="secondary" onPress={() => buy({ pix: true })} disabled={busy} />
              <Text style={styles.legal}>{s.pixNote}</Text>
            </>
          ) : null}
        </View>
      )}

      {msg ? <Body muted style={{ textAlign: 'center' }}>{msg}</Body> : null}
      {/* Web purchases are tied to this browser; "restore" only means something on Google Play. */}
      {Platform.OS !== 'web' ? <Button label={s.restore} variant="link" onPress={doRestore} disabled={busy} /> : null}
      <Text style={styles.legal}>{Platform.OS === 'web' ? s.legalWeb : s.legal}</Text>
      <Text style={styles.legal}>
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
                  {market.strings.offer.body(formatMoney(webPlans.amounts.yearly_offer, webPlans), formatMoney(webPlans.amounts.yearly, webPlans))}
                </Body>
              ) : null}
              <Body muted italic style={{ textAlign: 'center' }}>{market.strings.offer.once}</Body>
            </View>
            <Button label={market.strings.offer.card} onPress={() => takeOffer(false)} loading={offerBusy} />
            {pix ? <Button label={market.strings.offer.pix} variant="secondary" onPress={() => takeOffer(true)} disabled={offerBusy} /> : null}
            <Button label={market.strings.offer.decline} variant="link" onPress={() => { setOffer(false); exit(); }} />
            {webPlans ? <Text style={styles.legal}>{market.strings.offer.renewNote(formatMoney(webPlans.amounts.yearly_offer, webPlans))}</Text> : null}
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  close: { fontSize: 34, color: colors.inkSoft, fontFamily: fonts.body, lineHeight: 36 },
  timeline: { marginTop: space(2), paddingTop: space(4), borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.inkFaint },
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1, borderColor: colors.oxblood, marginTop: 6 },
  rail: { flex: 1, width: 1, backgroundColor: colors.paperEdge, marginTop: 2 },
  when: { fontFamily: fonts.caps, fontSize: 15, color: colors.oxblood, letterSpacing: 1 },
  what: { fontFamily: fonts.body, fontSize: 17, color: colors.ink, lineHeight: 23 },
  plan: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: space(4), paddingHorizontal: space(4),
    borderWidth: 1, borderColor: colors.ink, borderRadius: radius,
  },
  planOn: { backgroundColor: colors.ink },
  planName: { fontFamily: fonts.bodyBold, fontSize: 19, color: colors.ink },
  best: { fontFamily: fonts.caps, fontSize: 14, color: colors.oxblood, letterSpacing: 1 },
  planSub: { fontFamily: fonts.body, fontSize: 15, color: colors.inkSoft },
  planPrice: { fontFamily: fonts.bodyMedium, fontSize: 19, color: colors.ink },
  offerBackdrop: { flex: 1, backgroundColor: 'rgba(33,27,23,0.6)', justifyContent: 'center', padding: space(5) },
  offerSheet: { backgroundColor: colors.paper, borderRadius: radius, borderWidth: 1, borderColor: colors.ink, padding: space(6), gap: space(3), width: '100%', maxWidth: 480, alignSelf: 'center' },
  legalLink: { textDecorationLine: 'underline' },
  legal: { fontFamily: fonts.body, color: colors.inkFaint, fontSize: 13, textAlign: 'center', lineHeight: 18 },
});

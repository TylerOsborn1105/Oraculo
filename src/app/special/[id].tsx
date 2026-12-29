import { Image } from 'expo-image';
import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { ReadingView } from '@/components/ReadingView';
import { Shuffle } from '@/components/Shuffle';
import { Body, Button, Frame, Heading, Kicker, Ornament, Screen, WaxSeal } from '@/components/ui';
import { cardByKey } from '@/decks';
import { ApiError, readingErrorText, requestReading, type Reading } from '@/lib/api';
import { crisisNote } from '@/lib/crisisCopy';
import { isCrisis } from '@/lib/safety';
import { buyProduct, buySpecialBundle, getProductPrices } from '@/lib/purchases';
import { confirmCheckout, formatMoney, getWebPlans, type WebPlans } from '@/lib/webBilling';
import { inviteUrl, shareOut, shareWhatsApp } from '@/lib/invite';
import { useApp } from '@/lib/state';
import { track } from '@/lib/track';
import { market } from '@/markets';
import { colors, fonts, radius, space } from '@/theme';

export default function SpecialScreen() {
  const { id, checkout, session_id: sessionId } = useLocalSearchParams<{ id: string; checkout?: string; session_id?: string }>();
  const sp = market.specials.find((x) => x.id === id);
  const { premium, ritual, refreshRitual, profile } = useApp();
  const [sent, setSent] = useState<string | null>(null);
  const hasGift = !premium && (ritual?.giftSpecials ?? 0) > 0;
  const [price, setPrice] = useState<string | null>(null);
  const [bundlePlans, setBundlePlans] = useState<WebPlans | null>(null);
  const [context, setContext] = useState('');
  const returning = checkout === 'success' && !!sessionId;
  const [loading, setLoading] = useState(returning);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [paying, setPaying] = useState<'single' | 'bundle' | null>(null);
  const payingLock = useRef(false);

  useEffect(() => {
    if (sp && !premium) getProductPrices([sp.productId]).then((p) => setPrice((p[sp.productId] ?? '').replace(/\u00a0/g, ' ') || null));
  }, [sp, premium]);

  useEffect(() => {
    if (Platform.OS === 'web' && sp && !premium) getWebPlans().then(setBundlePlans);
  }, [sp, premium]);

  // Back from Stripe Checkout (web): record the purchase, then draw the reading straight away.
  // A 3-pack lands as credits; this draw spends one of them on the reading she was looking at.
  useEffect(() => {
    if (!sp || !returning || !sessionId) return;
    confirmCheckout(sessionId)
      .then(() => refreshRitual())
      .then(() => requestReading({ kind: 'special', specialId: sp.id }, {
        onMeta: (partial) => {
          setReading({ ...partial, text: partial.text || '' });
          setLoading(false);
        },
        onText: (text) => setReading((prev) => (prev ? { ...prev, text } : prev)),
      }))
      .then((r) => {
        setReading(r);
        track('reading', { kind: 'special', id: sp.id, paid: true });
        refreshRitual();
      })
      .catch(() => setError(market.strings.errors.generic))
      .finally(() => setLoading(false));
  }, [sp, returning, sessionId, refreshRitual]);

  if (!sp) {
    return (
      <Screen>
        <Redirect href="/" />
      </Screen>
    );
  }
  const thumb = cardByKey(sp.cardKey);
  const run = () => requestReading({ kind: 'special', specialId: sp.id, question: context.trim() || undefined }, {
    onMeta: (partial) => {
      setReading({ ...partial, text: partial.text || '' });
      setLoading(false);
    },
    onText: (text) => setReading((prev) => (prev ? { ...prev, text } : prev)),
  });

  const draw = async () => {
    try {
      setLoading(true);
      setReading(await run());
      track('reading', { kind: 'special', id: sp.id, gift: hasGift || undefined });
      if (hasGift) refreshRitual();
    } catch (e) {
      const code = e instanceof ApiError ? e.code : 'generic';
      setError(code === 'not_purchased' ? market.strings.paywall.unavailable : readingErrorText(e));
    } finally {
      setLoading(false);
    }
  };

  const start = async (which: 'read' | 'single' | 'bundle') => {
    setError(null);
    // A crisis note in the optional context is answered with support. No checkout, no cards.
    if (isCrisis(context)) {
      setLoading(true);
      try {
        setReading(await run());
      } catch {
        setReading({
          id: `crisis-local-${Date.now()}`,
          cards: [],
          positions: [],
          text: crisisNote(),
          crisis: true,
        });
      } finally {
        setLoading(false);
      }
      return;
    }
    // Not covered (no Premium, no credit): go straight to payment. Trying the reading first
    // flashed the shuffle screen before the checkout opened.
    if (!premium && !hasGift) {
      if (payingLock.current) return;
      payingLock.current = true;
      setPaying(which === 'bundle' ? 'bundle' : 'single');
      const path = `/special/${sp.id}`;
      const ok = which === 'bundle' ? await buySpecialBundle(path) : await buyProduct(sp.productId, path);
      if (Platform.OS === 'web') {
        if (!ok) {
          setPaying(null);
          payingLock.current = false;
          setError(market.strings.paywall.unavailable);
        }
        return; // the browser is on its way to Stripe Checkout
      }
      setPaying(null);
      payingLock.current = false;
      if (!ok) return setError(market.strings.paywall.unavailable);
    }
    await draw();
  };

  const bundlePrice = bundlePlans?.amounts.specials3;
  const money = (cents: number) => (bundlePlans ? formatMoney(cents, bundlePlans).replace(/\u00a0/g, ' ') : '');
  const showBundle = Platform.OS === 'web' && !premium && !hasGift && !!bundlePrice;
  const singleLabel = `${showBundle ? market.strings.specials.buyOne : market.strings.specials.buy}${price ? `  ·  ${price}` : ''}`;
  const cta = premium ? market.strings.specials.open : hasGift ? market.strings.specials.useGift : singleLabel;

  return (
    <Screen scroll={!loading}>
      <Stack.Screen options={{ title: '' }} />
      {loading && !reading ? (
        <Shuffle lines={market.strings.onboarding.shuffling} />
      ) : reading ? (
        <ReadingView
          reading={reading}
          question={context.trim() || undefined}
          hideWhatsApp={sp.id === 'casal'}
          after={
            sp.id === 'casal' ? (
              <Frame>
                <View style={{ alignItems: 'center', gap: space(3) }}>
                  <WaxSeal size={52} glyph="♥" />
                  <Heading size={26} style={{ textAlign: 'center' }}>{market.strings.invite.casalSendTitle}</Heading>
                  <Body muted style={{ textAlign: 'center' }}>{market.strings.invite.casalSendBody}</Body>
                  <View style={{ alignSelf: 'stretch', gap: space(3) }}>
                    <Button
                      label={market.strings.invite.whatsapp}
                      onPress={() => shareWhatsApp(
                        market.strings.invite.casalShareText,
                        inviteUrl(ritual?.inviteCode, { casal: true, name: profile.name }),
                        'casal',
                      )}
                    />
                    <Button
                      label={market.strings.invite.casalSendCta}
                      variant="secondary"
                      onPress={async () => {
                        const r = await shareOut(
                          market.strings.invite.casalShareText,
                          inviteUrl(ritual?.inviteCode, { casal: true, name: profile.name }),
                          'casal',
                        );
                        if (r === 'copied') setSent(market.strings.invite.copied);
                      }}
                    />
                  </View>
                  {sent ? <Body muted italic>{sent}</Body> : null}
                </View>
              </Frame>
            ) : null
          }
        />
      ) : (
        <>
          <View style={{ alignItems: 'center', gap: space(3) }}>
            {thumb ? <Image source={thumb.image} style={styles.thumb} contentFit="cover" /> : null}
            <Kicker>{market.deckLabels[sp.deck]}  ·  {sp.cards}</Kicker>
            <Heading size={34} style={{ textAlign: 'center' }}>{sp.title}</Heading>
          </View>
          <Ornament />
          <Body>{sp.blurb}</Body>
          <TextInput
            value={context}
            onChangeText={setContext}
            placeholder={market.strings.specials.contextPlaceholder}
            placeholderTextColor={colors.inkFaint}
            multiline
            maxLength={300}
            style={styles.box}
          />
          {premium ? <Body muted italic>{market.strings.specials.included}</Body> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {showBundle && bundlePrice ? (
            <View style={{ gap: space(2) }}>
              <Button
                label={market.strings.specials.bundle(money(bundlePrice))}
                onPress={() => start('bundle')}
                loading={paying === 'bundle'}
                disabled={paying === 'single'}
              />
              <Text style={styles.each}>{market.strings.specials.bundleEach(money(Math.round(bundlePrice / 3)))}</Text>
              <Button
                label={singleLabel}
                variant="secondary"
                onPress={() => start('single')}
                loading={paying === 'single'}
                disabled={paying === 'bundle'}
              />
            </View>
          ) : (
            <Button label={cta} onPress={() => start(premium || hasGift ? 'read' : 'single')} loading={paying !== null} />
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  thumb: { width: 120, height: 120 * 1.68, borderRadius: 4 },
  box: {
    fontFamily: fonts.body, fontSize: 18, color: colors.ink, minHeight: 90, borderWidth: 1, borderColor: colors.ink,
    borderRadius: radius, padding: space(4), textAlignVertical: 'top', backgroundColor: 'rgba(255,255,255,0.35)',
  },
  each: { fontFamily: fonts.body, color: colors.oxblood, fontSize: 15, textAlign: 'center', marginTop: -4 },
  error: { fontFamily: fonts.bodyItalic, color: colors.danger, fontSize: 16 },
});

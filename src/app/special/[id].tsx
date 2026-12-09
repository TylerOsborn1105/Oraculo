import { Image } from 'expo-image';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { ReadingView } from '@/components/ReadingView';
import { Shuffle } from '@/components/Shuffle';
import { Body, Button, Frame, Heading, Kicker, Ornament, Screen, WaxSeal } from '@/components/ui';
import { cardByKey } from '@/decks';
import { ApiError, requestReading, type Reading } from '@/lib/api';
import { isCrisis } from '@/lib/safety';
import { buyProduct, getProductPrices } from '@/lib/purchases';
import { confirmCheckout } from '@/lib/webBilling';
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
  const [context, setContext] = useState('');
  const returning = checkout === 'success' && !!sessionId;
  const [loading, setLoading] = useState(returning);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    if (sp && !premium) getProductPrices([sp.productId]).then((p) => setPrice(p[sp.productId] ?? null));
  }, [sp, premium]);

  // Back from Stripe Checkout (web): record the purchase, then draw the reading straight away.
  useEffect(() => {
    if (!sp || !returning || !sessionId) return;
    confirmCheckout(sessionId)
      .then(() => requestReading({ kind: 'special', specialId: sp.id }))
      .then((r) => {
        setReading(r);
        track('reading', { kind: 'special', id: sp.id, paid: true });
      })
      .catch(() => setError(market.strings.errors.generic))
      .finally(() => setLoading(false));
  }, [sp, returning, sessionId]);

  if (!sp) return null;
  const thumb = cardByKey(sp.cardKey);
  const run = () => requestReading({ kind: 'special', specialId: sp.id, question: context.trim() || undefined });

  const start = async () => {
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
          text: market.strings.reading.crisisNote,
          crisis: true,
        });
      } finally {
        setLoading(false);
      }
      return;
    }
    // Not covered (no Premium, no streak gift): go straight to payment. Trying the reading first
    // flashed the shuffle screen before the checkout opened.
    if (!premium && !hasGift) {
      setPaying(true);
      const ok = await buyProduct(sp.productId, `/special/${sp.id}`);
      if (Platform.OS === 'web') {
        if (!ok) {
          setPaying(false);
          setError(market.strings.paywall.unavailable);
        }
        return; // the browser is on its way to Stripe Checkout
      }
      setPaying(false);
      if (!ok) return setError(market.strings.paywall.unavailable);
    }
    try {
      setLoading(true);
      setReading(await run());
      track('reading', { kind: 'special', id: sp.id, gift: hasGift || undefined });
      if (hasGift) refreshRitual();
    } catch (e) {
      const code = e instanceof ApiError ? e.code : 'generic';
      setError(code === 'network' ? market.strings.errors.network : code === 'not_purchased' ? market.strings.paywall.unavailable : market.strings.errors.generic);
    } finally {
      setLoading(false);
    }
  };

  const cta = premium ? market.strings.specials.open : hasGift ? market.strings.specials.useGift : `${market.strings.specials.buy}${price ? `  ·  ${price}` : ''}`;

  return (
    <Screen scroll={!loading}>
      <Stack.Screen options={{ title: '' }} />
      {loading ? (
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
          <Button label={cta} onPress={start} loading={paying} />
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
  error: { fontFamily: fonts.bodyItalic, color: colors.danger, fontSize: 16 },
});

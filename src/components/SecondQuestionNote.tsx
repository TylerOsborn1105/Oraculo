import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { Body, Button, Frame, Heading, Kicker } from '@/components/ui';
import { formatMoney, getWebPlans, startCheckout, type WebPlans } from '@/lib/webBilling';
import { useApp } from '@/lib/state';
import { track } from '@/lib/track';
import { market } from '@/markets';
import { space } from '@/theme';

/** Day-1 lock, Day-2 / install unlock, and the R$4,90 Pix path if they want another reading now. */
export function SecondQuestionNote({ question }: { question?: string }) {
  const { premium, ritual, freeLeft } = useApp();
  const s = market.strings.home;
  const [plans, setPlans] = useState<WebPlans | null>(null);
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web') getWebPlans().then(setPlans);
  }, []);

  if (premium) return null;
  const second = ritual?.secondQuestion;
  const locked = !!second && !second.unlocked && (ritual?.freeLeft ?? freeLeft) <= 0;
  const ready = !!second?.unlocked && !second.used && (ritual?.freeLeft ?? freeLeft) > 0;
  if (!locked && !ready) return null;

  const price = plans?.amounts.reading1
    ? formatMoney(plans.amounts.reading1, plans).replace(/\u00a0/g, ' ')
    : null;

  const buyNow = async () => {
    if (!price) return router.push({ pathname: '/paywall', params: { from: 'ask', ...(question ? { q: question } : {}) } });
    setPaying(true);
    const path = question ? `/ask?${new URLSearchParams({ q: question }).toString()}` : '/ask';
    const ok = await startCheckout('reading1', path);
    if (!ok) setPaying(false);
  };

  return (
    <Frame>
      <View style={{ gap: space(3) }}>
        <Kicker>{s.secondKicker}</Kicker>
        <Heading size={24}>{ready ? s.secondReadyTitle : s.secondLockedTitle}</Heading>
        <Body>{ready ? s.secondReadyBody : s.secondLockedBody}</Body>
        {ready ? (
          <Button label={s.secondCta} onPress={() => { track('second_question_ask'); router.push('/ask'); }} />
        ) : price ? (
          <Button label={s.secondPix(price)} variant="secondary" onPress={buyNow} loading={paying} />
        ) : (
          <Button
            label={market.id === 'es-MX'
              ? s.secondPix(plans?.currency === 'usd' ? '$2.99 USD' : '$29 MXN')
              : 'Quer outra agora? Pix ou cartão.'}
            variant="secondary"
            onPress={() => router.push({ pathname: '/paywall', params: { from: 'ask', ...(question ? { q: question } : {}) } })}
          />
        )}
      </View>
    </Frame>
  );
}

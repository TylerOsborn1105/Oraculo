import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { Body, Button, Frame, Heading, Kicker } from '@/components/ui';
import { buySpecialBundle } from '@/lib/purchases';
import { formatMoney, getWebPlans, startCheckout, type WebPlans } from '@/lib/webBilling';
import { market } from '@/markets';
import { space } from '@/theme';

/** Pix + Card upsell under the free 2027 card: 12 months, then the 3-pack. */
export function YearCardUpsell() {
  const s = market.strings.yearCard;
  const [plans, setPlans] = useState<WebPlans | null>(null);
  const [busy, setBusy] = useState<'months' | 'pack' | null>(null);

  useEffect(() => {
    if (Platform.OS === 'web') getWebPlans().then(setPlans);
  }, []);

  const money = (cents: number) => (plans ? formatMoney(cents, plans).replace(/\u00a0/g, ' ') : '');
  const monthsPrice = plans?.amounts.special;
  const packPrice = plans?.amounts.specials3;

  const buyMonths = async () => {
    setBusy('months');
    if (Platform.OS === 'web') {
      const ok = await startCheckout('special', '/special/ano', 'ano');
      if (!ok) setBusy(null);
      return;
    }
    router.push({ pathname: '/special/[id]', params: { id: 'ano' } });
    setBusy(null);
  };

  const buyPack = async () => {
    setBusy('pack');
    const ok = await buySpecialBundle('/special/ano');
    if (!ok) setBusy(null);
  };

  return (
    <Frame>
      <View style={{ gap: space(3) }}>
        <Kicker>{s.upsellKicker}</Kicker>
        <Heading size={24} style={{ textAlign: 'center' }}>{s.upsellTitle}</Heading>
        <Body muted style={{ textAlign: 'center' }}>{s.upsellBody}</Body>
        <Button
          label={s.months(monthsPrice ? money(monthsPrice) : (market.id === 'es-MX' ? (plans?.currency === 'usd' ? '$2.99 USD' : '$19 MXN') : 'Pix ou cartão'))}
          onPress={buyMonths}
          loading={busy === 'months'}
          disabled={!!busy}
        />
        <Button
          label={s.pack(packPrice ? money(packPrice) : (market.id === 'es-MX' ? (plans?.currency === 'usd' ? '$5.99 USD' : '$39 MXN') : 'Pix ou cartão'))}
          variant="secondary"
          onPress={buyPack}
          loading={busy === 'pack'}
          disabled={!!busy}
        />
        <Body muted italic style={{ textAlign: 'center' }}>{s.packHint}</Body>
      </View>
    </Frame>
  );
}

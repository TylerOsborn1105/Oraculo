import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, TextInput } from 'react-native';
import { ReadingView } from '@/components/ReadingView';
import { Body, Button, Card, Screen, Title } from '@/components/ui';
import { ApiError, requestReading, type Reading } from '@/lib/api';
import { buyProduct, getProductPrices } from '@/lib/purchases';
import { useApp } from '@/lib/state';
import { market } from '@/markets';
import { colors, radius, space } from '@/theme';

export default function SpecialScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sp = market.specials.find((x) => x.id === id);
  const { premium } = useApp();
  const [price, setPrice] = useState<string | null>(null);
  const [context, setContext] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);

  useEffect(() => {
    if (sp && !premium) getProductPrices([sp.productId]).then((p) => setPrice(p[sp.productId] ?? null));
  }, [sp, premium]);

  if (!sp) return null;

  const run = async () => {
    const body = { kind: 'special' as const, specialId: sp.id, question: context.trim() || undefined };
    return requestReading(body);
  };

  const start = async () => {
    setLoading(true);
    setError(null);
    try {
      try {
        setReading(await run());
      } catch (e) {
        // Not paid yet → buy the one-off reading, then run it.
        if (e instanceof ApiError && e.code === 'not_purchased') {
          const ok = await buyProduct(sp.productId);
          if (!ok) return setError(market.strings.paywall.unavailable);
          setReading(await run());
        } else throw e;
      }
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'network' ? market.strings.errors.network : market.strings.errors.generic);
    } finally {
      setLoading(false);
    }
  };

  const cta = premium
    ? market.strings.specials.owned
    : `${market.strings.specials.buy}${price ? ` · ${price}` : ''}`;

  return (
    <Screen>
      <Stack.Screen options={{ title: sp.title }} />
      {reading ? (
        <ReadingView reading={reading} />
      ) : (
        <Card>
          <Text style={{ fontSize: 40 }}>{sp.emoji}</Text>
          <Title>{sp.title}</Title>
          <Body>{sp.blurb}</Body>
          <TextInput
            value={context}
            onChangeText={setContext}
            placeholder={market.strings.ask.placeholder}
            placeholderTextColor={colors.muted}
            multiline
            maxLength={300}
            style={{ minHeight: 80, backgroundColor: colors.surfaceHi, color: colors.text, borderRadius: radius.md, padding: space(3), fontSize: 15, textAlignVertical: 'top' }}
          />
          {premium ? <Body muted>{market.strings.specials.included}</Body> : null}
          {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
          <Button label={loading ? market.strings.ask.drawing : cta} onPress={start} loading={loading} />
        </Card>
      )}
    </Screen>
  );
}

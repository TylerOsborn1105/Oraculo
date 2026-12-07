import { Link, router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TarotCard } from '@/components/TarotCard';
import { Body, Button, Card, Screen, Title } from '@/components/ui';
import { ApiError, requestReading, type Reading } from '@/lib/api';
import { useApp } from '@/lib/state';
import { market } from '@/markets';
import { colors, serif, space } from '@/theme';

function partOfDay(): 'morning' | 'afternoon' | 'night' {
  const h = new Date().getHours();
  return h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'night';
}

export default function Home() {
  const { premium } = useApp();
  const s = market.strings.home;
  const [daily, setDaily] = useState<Reading | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const drawDaily = async () => {
    setLoading(true);
    setError(null);
    try {
      setDaily(await requestReading({ kind: 'daily' }));
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'network' ? market.strings.errors.network : market.strings.errors.generic);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Link href="/settings" asChild>
              <Pressable hitSlop={12}>
                <Text style={{ color: colors.gold, fontSize: 22 }}>⚙︎</Text>
              </Pressable>
            </Link>
          ),
        }}
      />
      <Body muted>{market.persona.greeting(partOfDay())}</Body>

      <Card style={{ alignItems: 'center' }}>
        <Title>{s.dailyTitle}</Title>
        {daily ? (
          <>
            <TarotCard card={daily.cards[0]} width={170} faceDown onRevealed={() => setRevealed(true)} />
            {!revealed ? <Body muted center>{s.dailyRevealHint}</Body> : <Body>{daily.text}</Body>}
          </>
        ) : (
          <>
            <TarotCard width={150} faceDown />
            <View style={{ alignSelf: 'stretch' }}>
              <Button label={s.dailyCta} onPress={drawDaily} loading={loading} />
            </View>
            {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
          </>
        )}
      </Card>

      <Card>
        <Title>{s.askTitle}</Title>
        <Body>{s.askBody}</Body>
        <Button label={s.askCta} onPress={() => router.push('/ask')} />
      </Card>

      <Text style={styles.section}>{s.specialsTitle}</Text>
      {market.specials.map((sp) => (
        <Pressable key={sp.id} onPress={() => router.push({ pathname: '/special/[id]', params: { id: sp.id } })}>
          <Card style={styles.special}>
            <Text style={{ fontSize: 30 }}>{sp.emoji}</Text>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.spTitle}>{sp.title}</Text>
              <Text style={styles.spBlurb}>{sp.blurb}</Text>
            </View>
          </Card>
        </Pressable>
      ))}

      {!premium && (
        <Button label={`✦ ${market.strings.paywall.title}`} variant="ghost" onPress={() => router.push('/paywall')} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { color: colors.gold, fontFamily: serif, fontSize: 20, fontWeight: '700', marginTop: space(2) },
  special: { flexDirection: 'row', alignItems: 'center', gap: space(4) },
  spTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
  spBlurb: { color: colors.muted, fontSize: 14, lineHeight: 20 },
});

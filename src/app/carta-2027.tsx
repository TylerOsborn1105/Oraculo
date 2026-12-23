import AsyncStorage from '@react-native-async-storage/async-storage';
import { Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ReadingView } from '@/components/ReadingView';
import { Shuffle } from '@/components/Shuffle';
import { YearCardShare } from '@/components/YearCardShare';
import { YearCardUpsell } from '@/components/YearCardUpsell';
import { Body, Button, Heading, Kicker, Ornament, Screen } from '@/components/ui';
import { getYearCard, readingErrorText, requestReading, type Reading } from '@/lib/api';
import { YEAR_CARD_CACHE_KEY } from '@/lib/yearCard';
import { useApp } from '@/lib/state';
import { track } from '@/lib/track';
import { market } from '@/markets';
import { colors, fonts, space } from '@/theme';

export default function YearCardScreen() {
  const s = market.strings.yearCard;
  const { premium, refreshRitual } = useApp();
  const [loading, setLoading] = useState(false);
  const [booting, setBooting] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [revealed, setRevealed] = useState(false);
  const drawing = useRef(false);

  useEffect(() => {
    let cancel = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(YEAR_CARD_CACHE_KEY);
        if (!cancel && raw) {
          const saved = JSON.parse(raw) as { reading?: Reading };
          if (saved.reading?.cards?.length === 1 && saved.reading.text) {
            setReading(saved.reading);
            return;
          }
        }
      } catch { /* stale cache */ }
      const remote = await getYearCard();
      if (!cancel && remote?.cards?.length === 1) {
        setReading(remote);
        AsyncStorage.setItem(YEAR_CARD_CACHE_KEY, JSON.stringify({ reading: remote })).catch(() => {});
      }
    })().finally(() => { if (!cancel) setBooting(false); });
    return () => { cancel = true; };
  }, []);

  const draw = async () => {
    if (drawing.current || loading) return;
    drawing.current = true;
    setLoading(true);
    setError(null);
    try {
      const r = await requestReading({ kind: 'yearcard' }, {
        onMeta: (partial) => {
          setReading({ ...partial, positions: partial.positions?.length ? partial.positions : [s.position], text: partial.text || '' });
          setLoading(false);
        },
        onText: (text) => setReading((prev) => (prev ? { ...prev, text } : prev)),
      });
      const next = { ...r, positions: r.positions?.length ? r.positions : [s.position] };
      setReading(next);
      AsyncStorage.setItem(YEAR_CARD_CACHE_KEY, JSON.stringify({ reading: next })).catch(() => {});
      track('reading', { kind: 'yearcard', id: 'carta2027' });
      refreshRitual();
    } catch (e) {
      setError(readingErrorText(e));
    } finally {
      drawing.current = false;
      setLoading(false);
    }
  };

  const yearCard = reading?.cards[0];

  return (
    <Screen scroll={!loading}>
      <Stack.Screen options={{ title: '' }} />
      {loading && !reading ? (
        <Shuffle lines={market.strings.onboarding.shuffling} />
      ) : reading && yearCard ? (
        <ReadingView
          reading={reading}
          hideShare
          onAllRevealed={() => setRevealed(true)}
          after={revealed ? (
            <View style={{ gap: space(4) }}>
              <YearCardShare card={yearCard} text={reading.text} />
              {!premium ? <YearCardUpsell /> : null}
            </View>
          ) : null}
        />
      ) : (
        <>
          <View style={{ alignItems: 'center', gap: space(3) }}>
            <Kicker>{s.kicker}</Kicker>
            <Heading size={34} style={{ textAlign: 'center' }}>{s.title}</Heading>
          </View>
          <Ornament />
          <Body>{s.intro}</Body>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Button label={s.draw} onPress={draw} loading={loading || booting} />
          {loading ? <Body muted italic style={{ textAlign: 'center' }}>{s.loading}</Body> : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  error: { fontFamily: fonts.bodyItalic, color: colors.danger, fontSize: 16, textAlign: 'center' },
});

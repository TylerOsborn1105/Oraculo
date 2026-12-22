import AsyncStorage from '@react-native-async-storage/async-storage';
import { Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ReadingView } from '@/components/ReadingView';
import { Shuffle } from '@/components/Shuffle';
import { YearCardShare } from '@/components/YearCardShare';
import { Body, Button, Heading, Kicker, Ornament, Screen } from '@/components/ui';
import { getYearForecast, readingErrorText, requestReading, type Reading } from '@/lib/api';
import { YEAR_FORECAST_CACHE_KEY } from '@/lib/yearForecast';
import { track } from '@/lib/track';
import { market } from '@/markets';
import { colors, fonts, space } from '@/theme';

export default function YearForecastScreen() {
  const s = market.strings.year2027;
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
        const raw = await AsyncStorage.getItem(YEAR_FORECAST_CACHE_KEY);
        if (!cancel && raw) {
          const saved = JSON.parse(raw) as { reading?: Reading };
          if (saved.reading?.cards?.length === 3 && saved.reading.text) {
            setReading(saved.reading);
            return;
          }
        }
      } catch { /* stale cache */ }
      const remote = await getYearForecast();
      if (!cancel && remote?.cards?.length === 3) {
        setReading(remote);
        AsyncStorage.setItem(YEAR_FORECAST_CACHE_KEY, JSON.stringify({ reading: remote })).catch(() => {});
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
      const r = await requestReading({ kind: 'year' }, {
        onMeta: (partial) => {
          setReading({ ...partial, positions: partial.positions?.length === 3 ? partial.positions : [...s.positions], text: partial.text || '' });
          setLoading(false);
        },
        onText: (text) => setReading((prev) => (prev ? { ...prev, text } : prev)),
      });
      const next = { ...r, positions: r.positions?.length === 3 ? r.positions : [...s.positions] };
      setReading(next);
      AsyncStorage.setItem(YEAR_FORECAST_CACHE_KEY, JSON.stringify({ reading: next })).catch(() => {});
      track('reading', { kind: 'year', id: 'previsao2027' });
    } catch (e) {
      setError(readingErrorText(e));
    } finally {
      drawing.current = false;
      setLoading(false);
    }
  };

  const yearCard = reading?.cards[2];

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
          after={revealed ? <YearCardShare card={yearCard} text={reading.text} /> : null}
        />
      ) : (
        <>
          <View style={{ alignItems: 'center', gap: space(3) }}>
            <Kicker>{s.kicker}</Kicker>
            <Heading size={34} style={{ textAlign: 'center' }}>{s.title}</Heading>
          </View>
          <Ornament />
          <Body>{s.intro}</Body>
          <View style={{ gap: space(2) }}>
            {s.positions.map((label, i) => (
              <Text key={label} style={styles.pos}>{`${i + 1}  ·  ${label}`}</Text>
            ))}
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Button label={s.draw} onPress={draw} loading={loading || booting} />
          {loading ? <Body muted italic style={{ textAlign: 'center' }}>{s.loading}</Body> : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  pos: { fontFamily: fonts.body, fontSize: 18, color: colors.ink, lineHeight: 26 },
  error: { fontFamily: fonts.bodyItalic, color: colors.danger, fontSize: 16, textAlign: 'center' },
});

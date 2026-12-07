import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ReadingView } from '@/components/ReadingView';
import { Body, Button, Screen } from '@/components/ui';
import type { DeckId } from '@/decks';
import { ApiError, requestReading, type Reading } from '@/lib/api';
import { useApp } from '@/lib/state';
import { market } from '@/markets';
import { colors, radius, space } from '@/theme';

export default function Ask() {
  const { premium, freeLeft, setFreeLeft } = useApp();
  const s = market.strings.ask;
  const [deck, setDeck] = useState<DeckId>('tarot');
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);

  const submit = async () => {
    if (question.trim().length < 8) return setError(s.tooShort);
    if (!premium && freeLeft <= 0) return router.push('/paywall');
    setLoading(true);
    setError(null);
    try {
      const r = await requestReading({ kind: 'ask', deck, question: question.trim() });
      if (typeof r.freeLeft === 'number') setFreeLeft(r.freeLeft);
      setReading(r);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : 'generic';
      if (code === 'limit') {
        setFreeLeft(0);
        router.push('/paywall');
      } else if (code === 'too_short') setError(s.tooShort);
      else if (code === 'network') setError(market.strings.errors.network);
      else setError(market.strings.errors.generic);
    } finally {
      setLoading(false);
    }
  };

  if (reading) {
    return (
      <Screen>
        <Body muted>“{question.trim()}”</Body>
        <ReadingView
          reading={reading}
          onAgain={() => {
            setReading(null);
            setQuestion('');
          }}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <Text style={styles.label}>{s.chooseDeck}</Text>
      <View style={styles.row}>
        {(['tarot', 'cigano'] as DeckId[]).map((d) => (
          <Pressable key={d} onPress={() => setDeck(d)} style={[styles.chip, deck === d && styles.chipOn]}>
            <Text style={[styles.chipText, deck === d && { color: colors.bg }]}>{market.deckLabels[d]}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput
        value={question}
        onChangeText={setQuestion}
        placeholder={s.placeholder}
        placeholderTextColor={colors.muted}
        multiline
        maxLength={300}
        style={styles.input}
      />
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
      <Button label={loading ? s.drawing : s.submit} onPress={submit} loading={loading} />
      <Body muted center>{premium ? s.unlimited : freeLeft > 0 ? s.freeLeft(freeLeft) : market.strings.errors.limit}</Body>
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: { color: colors.muted, fontSize: 14 },
  row: { flexDirection: 'row', gap: space(3) },
  chip: { flex: 1, paddingVertical: space(3), borderRadius: radius.lg, borderWidth: 1, borderColor: colors.gold, alignItems: 'center' },
  chipOn: { backgroundColor: colors.gold },
  chipText: { color: colors.gold, fontWeight: '700' },
  input: {
    minHeight: 120, backgroundColor: colors.surface, color: colors.text, borderRadius: radius.md, padding: space(4),
    fontSize: 16, textAlignVertical: 'top', borderWidth: 1, borderColor: '#3a2c5e',
  },
});

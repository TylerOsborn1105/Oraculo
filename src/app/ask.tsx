import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, TextInput } from 'react-native';
import { DeckToggle } from '@/components/DeckToggle';
import { ReadingView } from '@/components/ReadingView';
import { Shuffle } from '@/components/Shuffle';
import { Body, Button, Screen } from '@/components/ui';
import type { DeckId } from '@/decks';
import { ApiError, requestReading, type Reading } from '@/lib/api';
import { useApp } from '@/lib/state';
import { track } from '@/lib/track';
import { market } from '@/markets';
import { colors, fonts, radius, space } from '@/theme';

export default function Ask() {
  const { premium, freeLeft, setFreeLeft } = useApp();
  const s = market.strings.ask;
  const [deck, setDeck] = useState<DeckId>('tarot');
  const { q } = useLocalSearchParams<{ q?: string }>();
  const [question, setQuestion] = useState(typeof q === 'string' ? q.slice(0, 300) : '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);

  const submit = async () => {
    if (question.trim().length < 8) return setError(s.tooShort);
    if (!premium && freeLeft <= 0) {
      track('ask_limit');
      return router.push('/paywall');
    }
    setLoading(true);
    setError(null);
    try {
      const [r] = await Promise.all([
        requestReading({ kind: 'ask', deck, question: question.trim() }),
        new Promise((res) => setTimeout(res, 2400)), // let the shuffle breathe
      ]);
      if (typeof r.freeLeft === 'number') setFreeLeft(r.freeLeft);
      setReading(r);
      track('reading', { kind: 'ask', deck });
    } catch (e) {
      const code = e instanceof ApiError ? e.code : 'generic';
      if (code === 'limit') {
        setFreeLeft(0);
        track('ask_limit');
        router.push('/paywall');
      } else if (code === 'too_short') setError(s.tooShort);
      else if (code === 'network') setError(market.strings.errors.network);
      else setError(market.strings.errors.generic);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <Screen scroll={false}>
        <Shuffle lines={market.strings.onboarding.shuffling} />
      </Screen>
    );
  }

  if (reading) {
    return (
      <Screen>
        <ReadingView
          reading={reading}
          question={question.trim()}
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
      <DeckToggle deck={deck} onChange={setDeck} />
      <TextInput
        value={question}
        onChangeText={setQuestion}
        placeholder={s.placeholder}
        placeholderTextColor={colors.inkFaint}
        multiline
        maxLength={300}
        style={styles.box}
        autoFocus
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button label={s.submit} onPress={submit} />
      <Body muted italic style={{ textAlign: 'center' }}>
        {premium ? s.unlimited : freeLeft > 0 ? s.freeLeft(freeLeft) : market.strings.errors.limit}
      </Body>
    </Screen>
  );
}

const styles = StyleSheet.create({
  box: {
    fontFamily: fonts.body, fontSize: 19, color: colors.ink, minHeight: 140, borderWidth: 1, borderColor: colors.ink,
    borderRadius: radius, padding: space(4), textAlignVertical: 'top', backgroundColor: 'rgba(255,255,255,0.35)',
  },
  error: { fontFamily: fonts.bodyItalic, color: colors.danger, fontSize: 16 },
});

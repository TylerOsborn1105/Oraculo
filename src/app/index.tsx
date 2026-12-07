import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TarotCard } from '@/components/TarotCard';
import { Body, Button, Hairline, Heading, Kicker, Ornament, Screen } from '@/components/ui';
import { cardByKey } from '@/decks';
import { ApiError, requestReading, type Reading } from '@/lib/api';
import { useApp } from '@/lib/state';
import { getStreak, touchStreak } from '@/lib/streak';
import { market, type PartOfDay } from '@/markets';
import { colors, fonts, space } from '@/theme';

function partOfDay(): PartOfDay {
  const h = new Date().getHours();
  return h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'night';
}

export default function Home() {
  const { premium, profile } = useApp();
  const s = market.strings.home;
  const [daily, setDaily] = useState<Reading | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [streak, setStreak] = useState(0);

  useEffect(() => {
    getStreak().then(setStreak);
  }, []);

  const drawDaily = async () => {
    setLoading(true);
    setError(null);
    try {
      setDaily(await requestReading({ kind: 'daily' }));
      setStreak(await touchStreak());
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'network' ? market.strings.errors.network : market.strings.errors.generic);
    } finally {
      setLoading(false);
    }
  };

  const today = new Intl.DateTimeFormat(market.locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.topRow}>
        <Kicker>{market.persona.name}</Kicker>
        <Pressable onPress={() => router.push('/settings')} hitSlop={12}>
          <Text style={styles.topLink}>{market.strings.settings.title}</Text>
        </Pressable>
      </View>

      <View style={{ gap: space(1) }}>
        <Heading size={36}>{s.greeting(partOfDay(), profile.name?.split(' ')[0])}</Heading>
        <Text style={styles.date}>
          {today}
          {streak > 0 ? `  ·  ${s.streak(streak)}` : ''}
        </Text>
      </View>

      <Ornament />

      {/* Daily card */}
      <View style={{ gap: space(4) }}>
        <Kicker>{s.dailyKicker}</Kicker>
        {daily ? (
          <View style={styles.dailyRow}>
            <TarotCard card={daily.cards[0]} width={128} faceDown onRevealed={() => setRevealed(true)} showName={false} />
            <View style={{ flex: 1, gap: space(2) }}>
              {revealed ? (
                <>
                  <Text style={styles.cardName}>{market.deckNames[daily.cards[0].key]}</Text>
                  {daily.cards[0].reversed ? <Text style={styles.rev}>{market.strings.reading.reversed}</Text> : null}
                </>
              ) : (
                <Body muted italic>{s.dailyRevealHint}</Body>
              )}
            </View>
          </View>
        ) : (
          <View style={styles.dailyRow}>
            <TarotCard width={128} faceDown />
            <View style={{ flex: 1, gap: space(3) }}>
              <Button label={s.dailyCta} onPress={drawDaily} loading={loading} />
              {error ? <Text style={styles.error}>{error}</Text> : null}
            </View>
          </View>
        )}
        {daily && revealed ? <Body>{daily.text}</Body> : null}
      </View>

      <Hairline />

      {/* Ask */}
      <View style={{ gap: space(2) }}>
        <Kicker>{s.askKicker}</Kicker>
        <Heading size={28}>{s.askTitle}</Heading>
        <Body muted>{s.askBody}</Body>
        <View style={{ marginTop: space(2) }}>
          <Button label={s.askCta} onPress={() => router.push('/ask')} />
        </View>
      </View>

      <Hairline />

      {/* Specials */}
      <Kicker>{s.specialsKicker}</Kicker>
      {market.specials.map((sp) => {
        const thumb = cardByKey(sp.cardKey);
        return (
          <Pressable
            key={sp.id}
            onPress={() => router.push({ pathname: '/special/[id]', params: { id: sp.id } })}
            style={({ pressed }) => [styles.special, pressed && { opacity: 0.7 }]}
          >
            {thumb ? <Image source={thumb.image} style={styles.thumb} contentFit="cover" /> : null}
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.spTitle}>{sp.title}</Text>
              <Text style={styles.spBlurb}>{sp.blurb}</Text>
            </View>
            <Text style={styles.chev}>›</Text>
          </Pressable>
        );
      })}

      {!premium && <Button label={s.premiumCta} variant="link" onPress={() => router.push('/paywall')} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  topLink: { fontFamily: fonts.bodyItalic, fontSize: 16, color: colors.inkSoft },
  date: { fontFamily: fonts.bodyItalic, fontSize: 17, color: colors.inkSoft, textTransform: 'lowercase' },
  dailyRow: { flexDirection: 'row', gap: space(5), alignItems: 'center' },
  cardName: { fontFamily: fonts.display, fontSize: 28, color: colors.ink, lineHeight: 32 },
  rev: { fontFamily: fonts.bodyItalic, fontSize: 16, color: colors.inkSoft },
  error: { fontFamily: fonts.bodyItalic, color: colors.danger, fontSize: 15 },
  special: { flexDirection: 'row', alignItems: 'center', gap: space(4), paddingVertical: space(2) },
  thumb: { width: 54, height: 54 * 1.68, borderRadius: 3 },
  spTitle: { fontFamily: fonts.display, fontSize: 22, color: colors.ink },
  spBlurb: { fontFamily: fonts.body, fontSize: 16, color: colors.inkSoft, lineHeight: 21 },
  chev: { fontFamily: fonts.body, fontSize: 28, color: colors.inkFaint },
});

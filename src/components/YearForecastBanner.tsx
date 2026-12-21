import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Frame, Heading, Kicker } from '@/components/ui';
import { cardByKey } from '@/decks';
import { track } from '@/lib/track';
import { yearForecastPath, yearForecastSeasonOpen } from '@/lib/yearForecast';
import { market } from '@/markets';
import { colors, fonts, space } from '@/theme';

/** Home invitation to the 3-card 2027 reading. Hidden outside the New Year window. */
export function YearForecastBanner() {
  if (!yearForecastSeasonOpen()) return null;
  const s = market.strings.year2027;
  const left = cardByKey('major_06');
  const mid = cardByKey('pentacles_01');
  const right = cardByKey('major_19');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={s.title}
      onPress={() => {
        track('season_tap', { id: 'previsao2027' });
        router.push(yearForecastPath(market.id));
      }}
      style={({ pressed }) => [pressed && { opacity: 0.88 }]}
    >
      <Frame padding={space(4)} style={styles.frame}>
        <View style={styles.inner}>
          <Kicker>{s.kicker}</Kicker>
          <Heading size={28} style={{ textAlign: 'center' }}>{s.title}</Heading>
          <View style={styles.fan}>
            {left ? <Image source={left.image} style={[styles.card, styles.cardLeft]} contentFit="cover" /> : null}
            {mid ? <Image source={mid.image} style={[styles.card, styles.cardMid]} contentFit="cover" /> : null}
            {right ? <Image source={right.image} style={[styles.card, styles.cardRight]} contentFit="cover" /> : null}
          </View>
          <Text style={styles.body}>{s.body}</Text>
          <Text style={styles.cta}>{s.cta} ›</Text>
        </View>
      </Frame>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: { backgroundColor: 'rgba(162,123,59,0.08)' },
  inner: { alignItems: 'center', gap: space(2) },
  fan: { height: 118, width: 168, marginVertical: space(1) },
  card: {
    position: 'absolute', width: 62, height: 62 * 1.68, borderRadius: 3,
    borderWidth: 1, borderColor: colors.ink, backgroundColor: colors.paperDeep,
  },
  cardLeft: { left: 8, top: 10, transform: [{ rotate: '-12deg' }] },
  cardMid: { left: 53, top: 0, zIndex: 2 },
  cardRight: { left: 98, top: 10, transform: [{ rotate: '12deg' }] },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 22, color: colors.inkSoft, textAlign: 'center' },
  cta: { fontFamily: fonts.caps, fontSize: 15, letterSpacing: 1.1, color: colors.oxblood, marginTop: space(1) },
});

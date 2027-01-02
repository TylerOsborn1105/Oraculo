import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Frame, Heading, Kicker } from '@/components/ui';
import { cardByKey } from '@/decks';
import { track } from '@/lib/track';
import { yearCardBody, yearCardPath } from '@/lib/yearCard';
import { useApp } from '@/lib/state';
import { market } from '@/markets';
import { colors, fonts, space } from '@/theme';

/** Always-on home invitation to the free 2027 card. Parchment and oxblood, never a generic promo tile. */
export function YearCardBanner() {
  const { ritual } = useApp();
  const s = market.strings.yearCard;
  const drawn = !!ritual?.yearCardDrawn;
  const card = cardByKey('major_19');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={s.title}
      onPress={() => {
        track('season_tap', { id: 'carta2027' });
        router.push(yearCardPath(market.id));
      }}
      style={({ pressed }) => [pressed && { opacity: 0.88 }]}
    >
      <Frame padding={space(4)} style={styles.frame}>
        <View style={styles.inner}>
          {card ? <Image source={card.image} style={styles.card} contentFit="cover" /> : null}
          <Kicker>{s.kicker}</Kicker>
          <Heading size={28} style={{ textAlign: 'center' }}>{s.title}</Heading>
          <Text style={styles.body}>{yearCardBody(market.id)}</Text>
          <Text style={styles.cta}>{(drawn ? s.reopen : s.cta)} ›</Text>
        </View>
      </Frame>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: { backgroundColor: colors.paper, borderColor: colors.oxblood },
  inner: { alignItems: 'center', gap: space(2) },
  card: {
    width: 72, height: 72 * 1.68, borderRadius: 3,
    borderWidth: 1, borderColor: colors.ink, backgroundColor: colors.paperDeep,
  },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 22, color: colors.inkSoft, textAlign: 'center' },
  cta: { fontFamily: fonts.caps, fontSize: 15, letterSpacing: 1.1, color: colors.oxblood, marginTop: space(1) },
});

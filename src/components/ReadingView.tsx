import { Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { Reading } from '@/lib/api';
import { market } from '@/markets';
import { colors, serif, space } from '@/theme';
import { TarotCard } from './TarotCard';
import { Button, Card } from './ui';

/** Cards (face-down, revealed one by one) followed by Dona Cida's reading. */
export function ReadingView({ reading, onAgain }: { reading: Reading; onAgain?: () => void }) {
  const { width } = useWindowDimensions();
  const n = reading.cards.length;
  const perRow = n <= 3 ? n : n <= 6 ? 3 : 4;
  const cardW = Math.min(150, (width - space(10) - space(3) * (perRow - 1)) / perRow);

  const share = () => {
    const names = reading.cards.map((c) => market.deckNames[c.key]).join(' · ');
    const excerpt = reading.text.length > 280 ? `${reading.text.slice(0, 280).trim()}…` : reading.text;
    Share.share({ message: `${names}\n\n${excerpt}\n\n${market.strings.reading.shareFooter}\n${market.links.storeUrl}` }).catch(() => {});
  };

  return (
    <View style={{ gap: space(5) }}>
      <View style={styles.grid}>
        {reading.cards.map((c, i) => (
          <TarotCard key={`${reading.id}-${i}`} card={c} width={cardW} faceDown autoRevealMs={400 + i * 450} label={reading.positions[i]} />
        ))}
      </View>
      <Card>
        <Text style={styles.persona}>
          {market.persona.emoji} {market.persona.name}
        </Text>
        <Text style={styles.text}>{reading.text}</Text>
      </Card>
      <Button label={market.strings.reading.share} onPress={share} />
      {onAgain ? <Button label={market.strings.reading.again} variant="ghost" onPress={onAgain} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space(3) },
  persona: { color: colors.gold, fontFamily: serif, fontSize: 18, fontWeight: '700' },
  text: { color: colors.text, fontSize: 16, lineHeight: 25 },
});

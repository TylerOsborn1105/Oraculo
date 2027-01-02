import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { DeckId } from '@/decks';
import { market } from '@/markets';
import { colors, fonts, space } from '@/theme';

export function DeckToggle({ deck, onChange }: { deck: DeckId; onChange: (d: DeckId) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: space(5) }}>
      {(['tarot', 'cigano'] as DeckId[]).map((d) => (
        <Pressable key={d} onPress={() => onChange(d)} hitSlop={8} accessibilityRole="tab" accessibilityState={{ selected: deck === d }} style={styles.tabHit}>
          <Text style={[styles.tab, deck === d && styles.tabOn]}>{market.deckLabels[d]}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  tabHit: { minHeight: 44, justifyContent: 'center' },
  tab: { fontFamily: fonts.caps, fontSize: 18, color: colors.inkFaint, letterSpacing: 1, paddingBottom: 4 },
  tabOn: { color: colors.ink, borderBottomWidth: 1.5, borderBottomColor: colors.oxblood },
});

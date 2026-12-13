import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { CARD_RATIO, CardBack, TarotCard } from '@/components/TarotCard';
import { Body, Heading, Kicker, Screen } from '@/components/ui';
import { getDiscoveredArcana } from '@/lib/api';
import { ARCANA_CACHE_KEY, ARCANA_COUNT, isMajorKey, majorKey } from '@/lib/arcana';
import { market } from '@/markets';
import { colors, fonts, space } from '@/theme';

const COLS = 3;

export default function Arcanos() {
  const a = market.strings.arcana;
  const [found, setFound] = useState<Set<string>>(new Set());
  const win = useWindowDimensions();
  const content = Math.min(win.width, 560) - space(6) * 2;
  const gap = space(3);
  const cardW = Math.floor((content - gap * (COLS - 1)) / COLS);

  useFocusEffect(
    useCallback(() => {
      let cancel = false;
      AsyncStorage.getItem(ARCANA_CACHE_KEY).then((raw) => {
        if (cancel || !raw) return;
        try {
          const keys = JSON.parse(raw) as unknown;
          if (Array.isArray(keys)) setFound(new Set(keys.filter((k) => typeof k === 'string' && isMajorKey(k))));
        } catch { /* stale cache */ }
      });
      getDiscoveredArcana().then((keys) => {
        if (cancel || !keys) return;
        setFound(new Set(keys));
        AsyncStorage.setItem(ARCANA_CACHE_KEY, JSON.stringify(keys)).catch(() => {});
      });
      return () => { cancel = true; };
    }, []),
  );

  return (
    <Screen edges={['bottom', 'left', 'right']}>
      <Kicker>{market.persona.name}</Kicker>
      <Heading size={34}>{a.title}</Heading>
      <Body muted>{a.body}</Body>
      <Text style={styles.count}>{a.count(found.size)}</Text>
      <View style={[styles.grid, { gap }]}>
        {Array.from({ length: ARCANA_COUNT }, (_, i) => {
          const key = majorKey(i);
          const known = found.has(key);
          return (
            <View key={key} style={{ width: cardW, alignItems: 'center' }}>
              {known ? (
                <TarotCard card={{ key, reversed: false }} width={cardW} showName />
              ) : (
                <View accessible accessibilityLabel={a.hidden} style={{ width: cardW }}>
                  <View style={{ width: cardW, height: cardW * CARD_RATIO, borderRadius: 4, overflow: 'hidden' }}>
                    <CardBack width={cardW} height={cardW * CARD_RATIO} />
                  </View>
                  <Text style={styles.hidden}> </Text>
                </View>
              )}
            </View>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  count: { fontFamily: fonts.bodyItalic, fontSize: 18, color: colors.oxblood },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-start' },
  hidden: { fontFamily: fonts.body, fontSize: 15, lineHeight: 19, minHeight: 19 },
});

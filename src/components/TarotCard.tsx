import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { cardByKey, type DrawnCard } from '@/decks';
import { market } from '@/markets';
import { colors, radius, serif } from '@/theme';

type Props = {
  card?: DrawnCard;
  width: number;
  /** Start face-down and flip when tapped (or automatically after `autoRevealMs`). */
  faceDown?: boolean;
  autoRevealMs?: number;
  label?: string;
  onRevealed?: () => void;
};

const RATIO = 1.62;

export function TarotCard({ card, width, faceDown = false, autoRevealMs, label, onRevealed }: Props) {
  const [revealed, setRevealed] = useState(!faceDown);
  const [flip] = useState(() => new Animated.Value(faceDown ? 0 : 1));
  const height = width * RATIO;
  const def = card ? cardByKey(card.key) : undefined;

  const reveal = () => {
    if (revealed || !card) return;
    setRevealed(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    Animated.timing(flip, { toValue: 1, duration: 550, useNativeDriver: true }).start(() => onRevealed?.());
  };

  useEffect(() => {
    if (faceDown && card && autoRevealMs != null) {
      const t = setTimeout(reveal, autoRevealMs);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card?.key]);

  const [backRot, frontRot] = useMemo(
    () => [
      flip.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }),
      flip.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] }),
    ],
    [flip],
  );

  return (
    <View style={{ width, alignItems: 'center', gap: 6 }}>
      {label ? <Text style={styles.label} numberOfLines={1}>{label}</Text> : null}
      <Pressable onPress={reveal} style={{ width, height }} accessibilityLabel={def ? market.deckNames[def.key] : 'card'}>
        <Animated.View style={[styles.face, { width, height, transform: [{ perspective: 800 }, { rotateY: backRot }] }]}>
          <CardBack />
        </Animated.View>
        <Animated.View style={[styles.face, { width, height, transform: [{ perspective: 800 }, { rotateY: frontRot }] }]}>
          {def ? (
            <Image
              source={def.image}
              style={{ width: '100%', height: '100%', transform: [{ rotate: card?.reversed ? '180deg' : '0deg' }] }}
              contentFit="cover"
            />
          ) : null}
        </Animated.View>
      </Pressable>
      {def && revealed ? (
        <Text style={styles.name} numberOfLines={2}>
          {market.deckNames[def.key]}
          {card?.reversed ? ` (${market.strings.reading.reversed})` : ''}
        </Text>
      ) : null}
    </View>
  );
}

function CardBack() {
  return (
    <View style={styles.back}>
      <View style={styles.backInner}>
        <Text style={styles.backStar}>✦</Text>
        <Text style={styles.backMoon}>☾</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  face: { position: 'absolute', top: 0, left: 0, borderRadius: radius.sm, overflow: 'hidden', backfaceVisibility: 'hidden', backgroundColor: colors.surface },
  back: { flex: 1, backgroundColor: '#2a1b4d', padding: 6 },
  backInner: { flex: 1, borderWidth: 1.5, borderColor: colors.gold, borderRadius: radius.sm - 4, alignItems: 'center', justifyContent: 'center', gap: 4 },
  backStar: { color: colors.gold, fontSize: 28 },
  backMoon: { color: colors.goldDim, fontSize: 22 },
  label: { color: colors.muted, fontSize: 12, textTransform: 'uppercase', letterSpacing: 1 },
  name: { color: colors.text, fontSize: 13, textAlign: 'center', fontFamily: serif },
});

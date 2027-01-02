import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';
import { cardByKey, type DrawnCard } from '@/decks';
import { TITLE_BANDS } from '@/decks/bands';
import { market } from '@/markets';
import { colors, fonts, lift } from '@/theme';

type Props = {
  card?: DrawnCard;
  width: number;
  /** Start face-down and flip when tapped (or automatically after `autoRevealMs`). */
  faceDown?: boolean;
  autoRevealMs?: number;
  label?: string;
  showName?: boolean;
  onRevealed?: () => void;
  /** Tap on a card with nothing drawn yet (e.g. the daily card before the draw). */
  onPress?: () => void;
};

export const CARD_RATIO = 1.68;

export function TarotCard({ card, width, faceDown = false, autoRevealMs, label, showName = true, onRevealed, onPress }: Props) {
  const [revealed, setRevealed] = useState(!faceDown);
  const [named, setNamed] = useState(!faceDown);
  const [flip] = useState(() => new Animated.Value(faceDown ? 0 : 1));
  const height = width * CARD_RATIO;
  const def = card ? cardByKey(card.key) : undefined;

  const [zoomed, setZoomed] = useState(false);
  const win = useWindowDimensions();

  const isUp = revealed || !faceDown;
  const showNamed = named || !faceDown;
  const flipOpen = useCallback(() => {
    setRevealed(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    Animated.timing(flip, { toValue: 1, duration: 600, useNativeDriver: true }).start(() => {
      setNamed(true);
      onRevealed?.();
    });
  }, [flip, onRevealed]);

  const reveal = useCallback(() => {
    if (!card) return onPress?.();
    // Face up already: a tap opens the card large, to see the old engraving up close.
    if (isUp) return setZoomed(true);
    flipOpen();
  }, [isUp, card, flipOpen, onPress]);

  // Told it's face up after mounting (e.g. today's card loaded from cache): show the face, no animation.
  useEffect(() => {
    if (!faceDown && card) flip.setValue(1);
  }, [faceDown, card, flip]);

  // Auto-flip only ever flips (never zooms), and only while still face down.
  useEffect(() => {
    if (faceDown && card && autoRevealMs != null && !revealed) {
      const t = setTimeout(flipOpen, autoRevealMs);
      return () => clearTimeout(t);
    }
  }, [faceDown, card, autoRevealMs, revealed, flipOpen]);

  const [backRot, frontRot] = useMemo(
    () => [
      flip.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }),
      flip.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] }),
    ],
    [flip],
  );

  return (
    <View style={{ width, alignItems: 'center', gap: 6 }}>
      {label ? (
        <Text
          style={[styles.label, { width: '100%', fontSize: 12, lineHeight: 15, letterSpacing: 0.3 }]}
          numberOfLines={2}
        >
          {label}
        </Text>
      ) : null}
      <Pressable onPress={reveal} style={[{ width, height }, styles.shadow, lift.card]} accessibilityLabel={showNamed && def ? market.deckNames[def.key] : undefined}>
        <Animated.View style={[styles.face, { width, height, transform: [{ perspective: 900 }, { rotateY: backRot }] }]}>
          <CardBack width={width} height={height} />
        </Animated.View>
        <Animated.View style={[styles.face, { width, height, transform: [{ perspective: 900 }, { rotateY: frontRot }] }]}>
          {def ? (
            <View style={{ width: '100%', height: '100%', padding: 3, backgroundColor: '#E4CBA4', transform: [{ rotate: card?.reversed ? '180deg' : '0deg' }] }}>
              <Image source={def.image} style={{ width: '100%', height: '100%' }} contentFit="cover" />
              <CardTitle cardKey={def.key} width={width - 6} height={height - 6} />
            </View>
          ) : null}
        </Animated.View>
      </Pressable>
      {def && showName ? (
        <Text style={[styles.name, { minHeight: card?.reversed ? 54 : 38, opacity: showNamed ? 1 : 0 }]} numberOfLines={3}>
          {market.deckNames[def.key]}
          {card?.reversed ? <Text style={styles.reversed}>{`\n${market.strings.reading.reversed}`}</Text> : null}
        </Text>
      ) : null}
      {def ? (
        <Modal visible={zoomed} transparent animationType="fade" onRequestClose={() => setZoomed(false)}>
          <Pressable style={styles.backdrop} onPress={() => setZoomed(false)} accessibilityRole="button">
            {label ? <Text style={styles.zoomLabel}>{label}</Text> : null}
            {(() => {
              const w = Math.min(win.width - 48, (win.height - 200) / CARD_RATIO, 420);
              return (
                <View style={[{ width: w, height: w * CARD_RATIO, borderRadius: 6, overflow: 'hidden', backgroundColor: '#E7D3B0', transform: [{ rotate: card?.reversed ? '180deg' : '0deg' }] }, lift.sheet]}>
                  <Image source={def.image} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                  <CardTitle cardKey={def.key} width={w} height={w * CARD_RATIO} />
                </View>
              );
            })()}
            <Text style={styles.zoomName}>{market.deckNames[def.key]}</Text>
            {card?.reversed ? <Text style={styles.zoomRev}>{market.strings.reading.reversed}</Text> : null}
          </Pressable>
        </Modal>
      ) : null}
    </View>
  );
}

/** The card's name in the market's language, lettered into the band where the 1909 deck printed English. */
const IMG_RATIO = 624 / 360; // source scans; contentFit "cover" trims a sliver top and bottom
export function CardTitle({ cardKey, width, height }: { cardKey: string; width: number; height: number }) {
  const band = TITLE_BANDS[cardKey];
  if (!band) return null;
  const imgH = width * IMG_RATIO;
  const crop = (imgH - height) / 2;
  const top = band.top * imgH - crop;
  const h = (band.bottom - band.top) * imgH;
  const left = band.left * width;
  const w = (band.right - band.left) * width;
  const name = (market.deckNames[cardKey] ?? '').toUpperCase();
  const size = Math.max(5, Math.min(h * 0.66, (w * 0.94) / (Math.max(name.length, 6) * 0.62)));
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top, left, width: w, height: h, alignItems: 'center', justifyContent: 'center' }}>
      <Text numberOfLines={1} style={{ fontFamily: fonts.caps, color: '#1d1a17', fontSize: size, lineHeight: size * 1.1, letterSpacing: size * 0.04 }}>
        {name}
      </Text>
    </View>
  );
}

/** Engraved card back: paper frame, sunburst and lozenge on oxblood. */
export function CardBack({ width, height }: { width: number; height: number }) {
  const cx = width / 2;
  const cy = height / 2;
  const r = width * 0.18;
  const rays = Array.from({ length: 24 }, (_, i) => (i * Math.PI) / 12);
  return (
    <View style={{ flex: 1, backgroundColor: colors.oxblood }}>
      <Svg width={width} height={height}>
        <Rect x={5} y={5} width={width - 10} height={height - 10} fill="none" stroke={colors.paper} strokeWidth={1} />
        <Rect x={9} y={9} width={width - 18} height={height - 18} fill="none" stroke={colors.paper} strokeWidth={0.5} />
        <G>
          {rays.map((a, i) => (
            <Line
              key={i}
              x1={cx + Math.cos(a) * r * 1.15}
              y1={cy + Math.sin(a) * r * 1.15}
              x2={cx + Math.cos(a) * r * (i % 2 ? 1.6 : 2.1)}
              y2={cy + Math.sin(a) * r * (i % 2 ? 1.6 : 2.1)}
              stroke={colors.paper}
              strokeWidth={0.7}
            />
          ))}
        </G>
        <Circle cx={cx} cy={cy} r={r} fill="none" stroke={colors.paper} strokeWidth={1} />
        <Path d={`M ${cx} ${cy - r * 0.6} L ${cx + r * 0.45} ${cy} L ${cx} ${cy + r * 0.6} L ${cx - r * 0.45} ${cy} Z`} fill={colors.paper} />
        <Circle cx={cx} cy={20} r={1.6} fill={colors.paper} />
        <Circle cx={cx} cy={height - 20} r={1.6} fill={colors.paper} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  face: { position: 'absolute', top: 0, left: 0, borderRadius: 4, overflow: 'hidden', backfaceVisibility: 'hidden', backgroundColor: '#E7D3B0', borderWidth: 1, borderColor: 'rgba(126,42,38,0.45)' },
  shadow: { borderRadius: 4, backgroundColor: '#E7D3B0' },
  label: { fontFamily: fonts.caps, color: colors.oxblood, fontSize: 13, letterSpacing: 1, textAlign: 'center' },
  name: { fontFamily: fonts.bodyMedium, color: colors.ink, fontSize: 15, textAlign: 'center', lineHeight: 19 },
  backdrop: { flex: 1, backgroundColor: 'rgba(33,27,23,0.88)', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24 },
  zoomLabel: { fontFamily: fonts.caps, color: colors.paperEdge, fontSize: 15, letterSpacing: 1.4 },
  zoomName: { fontFamily: fonts.display, color: colors.paper, fontSize: 28, marginTop: 6 },
  zoomRev: { fontFamily: fonts.bodyItalic, color: colors.paperEdge, fontSize: 17 },
  reversed: { fontFamily: fonts.bodyItalic, color: colors.inkSoft, fontSize: 13 },
});

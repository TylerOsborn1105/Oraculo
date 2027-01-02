import { Image } from 'expo-image';
import { useEffect, type ReactNode } from 'react';
import { ActivityIndicator, Image as GrainImage, Platform, Pressable, ScrollView, StyleSheet, Text, View, type TextStyle, type ViewStyle } from 'react-native';
import { dismissBoot } from '@/lib/boot';
import { market } from '@/markets';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Line, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { colors, fonts, lift, radius, space } from '@/theme';

const PAPER = require('../../assets/paper.png');
/** Web uses the same /paper.png the HTML shell already fetched, so the grain downloads once. */
const PAPER_WEB = { uri: '/paper.png' };

function PaperGrain() {
  return (
    <GrainImage
      source={Platform.OS === 'web' ? PAPER_WEB : PAPER}
      resizeMode="repeat"
      style={StyleSheet.absoluteFill}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}

export function Paper({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return (
    <View style={[{ flex: 1, backgroundColor: colors.paper }, style]}>
      <PaperGrain />
      {/* Gentle edge warmth only. No foxing, spots, or heavy shading. */}
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" pointerEvents="none" preserveAspectRatio="none" viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id="paperWarmth" cx="50" cy="42" r="78" gradientUnits="userSpaceOnUse">
            <Stop offset="0.62" stopColor="#A88454" stopOpacity="0" />
            <Stop offset="1" stopColor="#A88454" stopOpacity="0.08" />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill="url(#paperWarmth)" />
      </Svg>
      {children}
    </View>
  );
}

/** Same clean paper as the page, for the navigation bar on inner screens. */
export function HeaderPaper() {
  return (
    <View style={{ flex: 1, backgroundColor: colors.paper, overflow: 'hidden' }}>
      <PaperGrain />
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(126,42,38,0.4)' }} />
    </View>
  );
}

export function Screen({ children, scroll = true, edges = ['bottom', 'left', 'right'], contentStyle, dismissBootScreen = true }: {
  children: ReactNode;
  scroll?: boolean;
  edges?: ('top' | 'bottom' | 'left' | 'right')[];
  contentStyle?: ViewStyle;
  /** False while the screen is only a placeholder, so the HTML splash stays up. */
  dismissBootScreen?: boolean;
}) {
  useEffect(() => {
    if (dismissBootScreen) dismissBoot();
  }, [dismissBootScreen]);
  return (
    <Paper>
      <SafeAreaView style={{ flex: 1 }} edges={edges}>
        {scroll ? (
          <ScrollView contentContainerStyle={[styles.content, contentStyle]} keyboardShouldPersistTaps="handled">{children}</ScrollView>
        ) : (
          <View style={[styles.content, { flex: 1 }, contentStyle]}>{children}</View>
        )}
      </SafeAreaView>
    </Paper>
  );
}

export function Kicker({ children, style }: { children: ReactNode; style?: TextStyle }) {
  return <Text style={[styles.kicker, style]}>{children}</Text>;
}

export function Heading({ children, size = 30, style }: { children: ReactNode; size?: number; style?: TextStyle }) {
  return <Text style={[styles.heading, { fontSize: size, lineHeight: size * 1.15 }, style]}>{children}</Text>;
}

export function Body({ children, muted, italic, style }: { children: ReactNode; muted?: boolean; italic?: boolean; style?: TextStyle }) {
  return (
    <Text style={[styles.body, muted && { color: colors.inkSoft }, italic && { fontFamily: fonts.bodyItalic }, style]}>{children}</Text>
  );
}

/** Engraving-style divider: rule · lozenge · rule. */
export function Ornament({ width = 220, color = colors.ink }: { width?: number; color?: string }) {
  const mid = width / 2;
  return (
    <View style={{ alignItems: 'center', marginVertical: space(1) }}>
      <Svg width={width} height={14}>
        <Line x1={0} y1={7} x2={mid - 18} y2={7} stroke={color} strokeWidth={0.8} />
        <Circle cx={mid - 12} cy={7} r={1.4} fill={color} />
        <Path d={`M ${mid} 1 L ${mid + 6} 7 L ${mid} 13 L ${mid - 6} 7 Z`} fill="none" stroke={color} strokeWidth={0.9} />
        <Circle cx={mid} cy={7} r={1.4} fill={color} />
        <Circle cx={mid + 12} cy={7} r={1.4} fill={color} />
        <Line x1={mid + 18} y1={7} x2={width} y2={7} stroke={color} strokeWidth={0.8} />
      </Svg>
    </View>
  );
}

export function Button({
  label, onPress, variant = 'primary', loading, disabled, mark, nowrap, compact, wrap,
}: { label: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'link'; loading?: boolean; disabled?: boolean; mark?: string; nowrap?: boolean; compact?: boolean; wrap?: boolean }) {
  const isPrimary = variant === 'primary';
  const isLink = variant === 'link';
  const showMark = !!mark && !isLink;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        isLink ? styles.link : [styles.btn, isPrimary ? styles.btnPrimary : styles.btnSecondary, compact && styles.btnCompactPad],
        pressed && isPrimary && styles.btnPrimaryPressed,
        (pressed || disabled) && { opacity: 0.82 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={isPrimary ? colors.paper : colors.ink} />
      ) : showMark ? (
        <View style={styles.markRow}>
          <View style={[styles.mark, isPrimary ? styles.markOn : styles.markOff]}>
            <Text style={[styles.markText, isPrimary ? styles.markTextOn : styles.markTextOff]}>{mark}</Text>
          </View>
          <Text style={[styles.btnText, !isPrimary && { color: colors.ink }, styles.markLabel, compact && styles.btnCompact, compact && { letterSpacing: 0 }]}>{label}</Text>
        </View>
      ) : (
        <Text
          numberOfLines={nowrap && !wrap ? 1 : undefined}
          style={[
            isLink ? styles.linkText : styles.btnText,
            !isPrimary && !isLink && { color: colors.ink },
            nowrap && !wrap && styles.btnNowrap,
            compact && styles.btnCompact,
            wrap && styles.btnWrap,
          ]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

/** A full-width option row used in onboarding and pickers. */
export function Choice({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.choice, selected && styles.choiceOn, pressed && { opacity: 0.8 }]}>
      <Text style={[styles.choiceText, selected && { color: colors.paper }]}>{label}</Text>
      <Text style={[styles.choiceMark, selected && { color: colors.paper }]}>{selected ? '●' : '○'}</Text>
    </Pressable>
  );
}

/** The market persona's portrait, in an oval frame. Brazil keeps dona-cida.jpg. */
const PORTRAIT = market.id === 'es-MX' ? require('../../assets/dona-lupe.jpg') : require('../../assets/dona-cida.jpg');
export function Portrait({ size = 120 }: { size?: number }) {
  const h = size * 1.3;
  return (
    <View style={{ width: size + 14, height: h + 14, borderRadius: (size + 14) / 2, borderWidth: 0.8, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: size, height: h, borderRadius: size / 2, overflow: 'hidden', borderWidth: 1.5, borderColor: colors.ink }}>
        <Image source={PORTRAIT} style={{ width: '100%', height: '100%' }} contentFit="cover" priority="high" loading="eager" />
      </View>
    </View>
  );
}

/** Engraved frame: double rule with corner fleurons, like a 19th-century card case. */
export function Frame({ children, padding = space(5), style }: { children: ReactNode; padding?: number; style?: ViewStyle }) {
  return (
    <View style={[{ backgroundColor: '#F7F1E6', borderWidth: 1, borderColor: colors.ink, padding: 3 }, lift.card, style]}>
      <View style={{ borderWidth: 0.6, borderColor: 'rgba(126,42,38,0.55)', padding, backgroundColor: '#FBF6EE' }}>{children}</View>
      {(['tl', 'tr', 'bl', 'br'] as const).map((c) => (
        <View key={c} pointerEvents="none" style={[styles.corner, CORNER[c]]}>
          <Svg width={22} height={22} viewBox="0 0 22 22">
            <Path d="M11 2 L14 11 L11 20 L8 11 Z" fill={colors.paper} stroke={colors.ink} strokeWidth={0.9} />
            <Circle cx={11} cy={11} r={1.6} fill={colors.oxblood} />
          </Svg>
        </View>
      ))}
    </View>
  );
}
const CORNER = {
  tl: { left: -11, top: -11 }, tr: { right: -11, top: -11 }, bl: { left: -11, bottom: -11 }, br: { right: -11, bottom: -11 },
} as const;

/** Paragraph whose first letter is a two-line oxblood initial, as in old almanacs. */
export function DropCapBody({ text }: { text: string }) {
  const first = text.charAt(0);
  const rest = text.slice(1);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
      <Text style={styles.dropCap}>{first}</Text>
      <Text style={[styles.body, { flex: 1, fontSize: 20, lineHeight: 29, marginLeft: -14 }]}>{rest}</Text>
    </View>
  );
}

const NUMERALS: [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
export function roman(n: number): string {
  let out = '';
  for (const [v, r] of NUMERALS) while (n >= v) { out += r; n -= v; }
  return out;
}

/** Wax seal used for gifts and Premium. */
export function WaxSeal({ size = 56, glyph = '✶' }: { size?: number; glyph?: string }) {
  const r = size / 2;
  const blob = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2;
    const rr = r * (i % 2 ? 0.93 : 1);
    return `${r + Math.cos(a) * rr},${r + Math.sin(a) * rr}`;
  }).join(' ');
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Path d={`M ${blob} Z`} fill={colors.oxblood} />
        <Circle cx={r} cy={r} r={r * 0.68} fill="none" stroke={colors.oxbloodDeep} strokeWidth={1.4} />
        <Circle cx={r} cy={r} r={r * 0.6} fill="none" stroke="#9C3B35" strokeWidth={0.6} />
      </Svg>
      <Text style={{ fontFamily: fonts.display, color: '#E9C9B5', fontSize: size * 0.36, marginTop: -2 }}>{glyph}</Text>
    </View>
  );
}

/** Printer's colophon at the foot of a screen. */
export function Colophon({ children }: { children: ReactNode }) {
  return (
    <View style={{ alignItems: 'center', gap: space(2), marginTop: space(6) }}>
      <Svg width={40} height={10}><Path d="M0 5 H14 M26 5 H40" stroke={colors.oxblood} strokeWidth={0.8} /><Path d="M20 1 L24 5 L20 9 L16 5 Z" fill={colors.oxblood} /></Svg>
      <Text style={{ fontFamily: fonts.caps, fontSize: 13, letterSpacing: 2, color: colors.inkFaint, textAlign: 'center' }}>{children}</Text>
    </View>
  );
}

export function Hairline() {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(126,42,38,0.38)', marginVertical: space(2) }} />;
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: space(6), paddingTop: space(5), paddingBottom: space(14), gap: space(4) },
  kicker: { fontFamily: fonts.caps, color: colors.oxblood, fontSize: 15, letterSpacing: 1.8, lineHeight: 20 },
  heading: { fontFamily: fonts.display, color: colors.ink },
  body: { fontFamily: fonts.body, color: colors.ink, fontSize: 18, lineHeight: 28 },
  btn: { borderRadius: radius, paddingVertical: space(4), paddingHorizontal: space(6), alignItems: 'center', justifyContent: 'center', minHeight: 54 },
  btnPrimary: {
    backgroundColor: colors.oxblood,
    borderTopWidth: 1,
    borderTopColor: 'rgba(243,235,221,0.28)',
    borderBottomWidth: 1,
    borderBottomColor: colors.oxbloodDeep,
  },
  btnPrimaryPressed: { borderTopColor: colors.oxbloodDeep, borderBottomColor: 'rgba(243,235,221,0.18)' },
  btnSecondary: { borderWidth: 1, borderColor: colors.ink, backgroundColor: '#FBF6EE' },
  btnText: { fontFamily: fonts.caps, color: colors.paper, fontSize: 18, lineHeight: 22, letterSpacing: 1.2, textAlign: 'center' },
  btnNowrap: { flexShrink: 0 },
  btnCompact: { fontSize: 15, letterSpacing: 0.3 },
  btnCompactPad: { paddingHorizontal: space(3) },
  btnWrap: { flexShrink: 1, width: '100%', textAlign: 'center' },
  markRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space(2) },
  mark: { borderRadius: 2, paddingHorizontal: space(2), paddingVertical: 2 },
  markOn: { backgroundColor: colors.paper },
  markOff: { backgroundColor: colors.oxblood },
  markText: { fontFamily: fonts.caps, fontSize: 13, letterSpacing: 0.8 },
  markTextOn: { color: colors.oxblood },
  markTextOff: { color: colors.paper },
  markLabel: { flexShrink: 1 },
  link: { paddingVertical: space(3), alignItems: 'center' },
  linkText: { fontFamily: fonts.bodyItalic, color: colors.inkSoft, fontSize: 17, textDecorationLine: 'underline' },
  corner: { position: 'absolute' },
  dropCap: { fontFamily: fonts.display, color: colors.oxblood, fontSize: 52, lineHeight: 52 },
  choice: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: space(4), paddingHorizontal: space(4), borderWidth: 1, borderColor: colors.ink, borderRadius: radius,
  },
  choiceOn: { backgroundColor: colors.ink },
  choiceText: { fontFamily: fonts.body, fontSize: 19, color: colors.ink },
  choiceMark: { fontSize: 14, color: colors.inkSoft },
});

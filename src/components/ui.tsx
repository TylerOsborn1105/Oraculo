import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, type TextStyle, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { colors, fonts, radius, space } from '@/theme';

const PAPER = require('../../assets/paper.png');

export function Paper({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return (
    <View style={[{ flex: 1, backgroundColor: colors.paper }, style]}>
      <Image source={PAPER} style={StyleSheet.absoluteFill} contentFit="cover" />
      {children}
    </View>
  );
}

export function Screen({ children, scroll = true, edges = ['bottom', 'left', 'right'] }: {
  children: ReactNode;
  scroll?: boolean;
  edges?: ('top' | 'bottom' | 'left' | 'right')[];
}) {
  return (
    <Paper>
      <SafeAreaView style={{ flex: 1 }} edges={edges}>
        {scroll ? (
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">{children}</ScrollView>
        ) : (
          <View style={[styles.content, { flex: 1 }]}>{children}</View>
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
  label, onPress, variant = 'primary', loading, disabled,
}: { label: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'link'; loading?: boolean; disabled?: boolean }) {
  const isPrimary = variant === 'primary';
  const isLink = variant === 'link';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        isLink ? styles.link : [styles.btn, isPrimary ? styles.btnPrimary : styles.btnSecondary],
        (pressed || disabled) && { opacity: 0.75 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={isPrimary ? colors.paper : colors.ink} />
      ) : (
        <Text style={[isLink ? styles.linkText : styles.btnText, !isPrimary && !isLink && { color: colors.ink }]}>{label}</Text>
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

/** Dona Cida's portrait: the "Cigana" figure from the 1799 Game of Hope deck, in an oval frame. */
const PORTRAIT = require('../../assets/dona-cida.jpg');
export function Portrait({ size = 120 }: { size?: number }) {
  const h = size * 1.3;
  return (
    <View style={{ width: size + 14, height: h + 14, borderRadius: (size + 14) / 2, borderWidth: 0.8, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: size, height: h, borderRadius: size / 2, overflow: 'hidden', borderWidth: 1.5, borderColor: colors.ink }}>
        <Image source={PORTRAIT} style={{ width: '100%', height: '100%' }} contentFit="cover" />
      </View>
    </View>
  );
}

export function Hairline() {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.inkFaint, marginVertical: space(2) }} />;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space(6), paddingTop: space(4), paddingBottom: space(14), gap: space(4) },
  kicker: { fontFamily: fonts.caps, color: colors.oxblood, fontSize: 15, letterSpacing: 1.6 },
  heading: { fontFamily: fonts.display, color: colors.ink },
  body: { fontFamily: fonts.body, color: colors.ink, fontSize: 18, lineHeight: 27 },
  btn: { borderRadius: radius, paddingVertical: space(4), paddingHorizontal: space(6), alignItems: 'center', justifyContent: 'center', minHeight: 54 },
  btnPrimary: { backgroundColor: colors.oxblood },
  btnSecondary: { borderWidth: 1, borderColor: colors.ink },
  btnText: { fontFamily: fonts.caps, color: colors.paper, fontSize: 18, letterSpacing: 1.2 },
  link: { paddingVertical: space(3), alignItems: 'center' },
  linkText: { fontFamily: fonts.bodyItalic, color: colors.inkSoft, fontSize: 17, textDecorationLine: 'underline' },
  choice: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: space(4), paddingHorizontal: space(4), borderWidth: 1, borderColor: colors.ink, borderRadius: radius,
  },
  choiceOn: { backgroundColor: colors.ink },
  choiceText: { fontFamily: fonts.body, fontSize: 19, color: colors.ink },
  choiceMark: { fontSize: 14, color: colors.inkSoft },
});

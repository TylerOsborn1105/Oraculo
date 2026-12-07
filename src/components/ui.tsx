import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius, serif, space } from '@/theme';

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  return (
    <SafeAreaView style={styles.screen} edges={['bottom', 'left', 'right']}>
      {scroll ? <ScrollView contentContainerStyle={styles.content}>{children}</ScrollView> : <View style={styles.content}>{children}</View>}
    </SafeAreaView>
  );
}

export function Title({ children }: { children: ReactNode }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Body({ children, muted, center }: { children: ReactNode; muted?: boolean; center?: boolean }) {
  return <Text style={[styles.body, muted && { color: colors.muted }, center && { textAlign: 'center' }]}>{children}</Text>;
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Button({
  label, onPress, variant = 'primary', loading, disabled,
}: { label: string; onPress: () => void; variant?: 'primary' | 'ghost'; loading?: boolean; disabled?: boolean }) {
  const ghost = variant === 'ghost';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [styles.btn, ghost ? styles.btnGhost : styles.btnPrimary, (pressed || disabled) && { opacity: 0.7 }]}
    >
      {loading ? <ActivityIndicator color={ghost ? colors.gold : colors.bg} /> : <Text style={[styles.btnText, ghost && { color: colors.gold }]}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space(5), gap: space(4), paddingBottom: space(12) },
  title: { color: colors.gold, fontSize: 24, fontFamily: serif, fontWeight: '700' },
  body: { color: colors.text, fontSize: 16, lineHeight: 24 },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, padding: space(5), gap: space(3), borderWidth: 1, borderColor: '#3a2c5e' },
  btn: { borderRadius: radius.lg, paddingVertical: space(4), paddingHorizontal: space(5), alignItems: 'center', justifyContent: 'center', minHeight: 52 },
  btnPrimary: { backgroundColor: colors.gold },
  btnGhost: { borderWidth: 1, borderColor: colors.gold },
  btnText: { color: colors.bg, fontSize: 16, fontWeight: '700' },
});

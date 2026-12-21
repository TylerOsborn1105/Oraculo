import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Button, Kicker } from '@/components/ui';
import type { SharedView } from '@/lib/api';
import { market } from '@/markets';
import { colors, fonts, space } from '@/theme';

/** A small flame, filled when the shared streak is alive or someone has drawn today. */
export function Flame({ lit }: { lit: boolean }) {
  const ink = lit ? colors.oxblood : colors.inkFaint;
  return (
    <Svg width={18} height={24} viewBox="0 0 18 24">
      <Path
        d="M9 1.2 C9 1.2 2.4 9 2.4 14.2 C2.4 18.6 5.2 22.4 9 22.4 C12.8 22.4 15.6 18.6 15.6 14.2 C15.6 9 9 1.2 9 1.2 Z"
        fill={lit ? colors.oxblood : 'none'}
        stroke={ink}
        strokeWidth={1.2}
      />
      {lit ? <Path d="M9 22 C9 16.5 6.4 14.2 7.2 10.6 C8.2 14.4 11 15.2 11 18.6 C11 20.2 10.2 21.4 9 22 Z" fill="#E9C9B5" /> : null}
    </Svg>
  );
}

export function SharedStreak({
  shared, suggestedName, onShare, onPairSuggested,
}: {
  shared?: SharedView | null;
  suggestedName?: string | null;
  onShare: () => void;
  onPairSuggested?: () => void;
}) {
  const s = market.strings.shared;
  const given = shared?.partnerName?.trim();
  const name = given || s.unnamed;
  const nameStart = given || s.unnamedCap;
  const lit = !!shared && (shared.streak > 0 || shared.partnerToday || shared.meToday);
  const line = !shared
    ? s.body
    : shared.saved ? s.saved
    : shared.nudge ? s.nudge(nameStart)
    : shared.waiting ? s.waiting(name)
    : shared.both ? s.both
    : shared.broken ? s.broken
    : shared.streak > 0 ? s.idle
    : s.body;
  const saveLine = !shared || shared.streak < 2 ? null
    : shared.saved ? s.savedBody
    : shared.savePending || shared.saveAvailable ? s.saveReady
    : shared.saveAvailable === false ? s.saveUsed
    : null;
  const count = shared && shared.streak > 0 ? shared.streak : 0;

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Flame lit={lit} />
        <View style={{ flex: 1, gap: 2 }}>
          <Kicker>{s.kicker}</Kicker>
          {count ? <DayCount n={count} name={name} /> : (
            <Text style={styles.title}>{shared ? s.paired(name) : s.title}</Text>
          )}
          <Text style={styles.line}>{line}</Text>
          {saveLine ? <Text style={styles.line}>{saveLine}</Text> : null}
        </View>
      </View>
      {!shared ? (
        <View style={styles.actions}>
          {suggestedName && onPairSuggested ? (
            <Button label={s.start(suggestedName)} onPress={onPairSuggested} />
          ) : null}
          <Button label={s.cta} variant={suggestedName ? 'secondary' : 'primary'} onPress={onShare} />
        </View>
      ) : null}
    </View>
  );
}

/** The long count stays unless it wraps on a narrow phone, then the short form is used. */
function DayCount({ n, name }: { n: number; name: string }) {
  const s = market.strings.shared;
  const full = s.days(n, name);
  const [compact, setCompact] = useState(false);
  return (
    <Text
      style={styles.count}
      onTextLayout={(e) => {
        if (!compact && e.nativeEvent.lines.length > 1) setCompact(true);
      }}
    >
      {compact ? s.daysShort(n, name) : full}
    </Text>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space(3) },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space(3) },
  count: { fontFamily: fonts.display, fontSize: 26, color: colors.ink, lineHeight: 30 },
  title: { fontFamily: fonts.display, fontSize: 22, color: colors.ink, lineHeight: 26 },
  line: { fontFamily: fonts.bodyItalic, fontSize: 16, lineHeight: 22, color: colors.inkSoft },
  actions: { gap: space(2), marginTop: space(1) },
});

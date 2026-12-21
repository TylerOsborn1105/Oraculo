import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { DiaryEntry, Gift } from '@/lib/api';
import { market } from '@/markets';
import { colors, fonts, space } from '@/theme';
import { Button, Frame, WaxSeal } from './ui';

export function dayKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

/** Seven little card slots, today on the right. Drawn days are inked in oxblood. */
export function WeekStrip({ entries, doneToday }: { entries: DiaryEntry[]; doneToday: boolean }) {
  const drawn = new Set(entries.map((e) => dayKey(new Date(e.created_at))));
  const fmt = new Intl.DateTimeFormat(market.locale, { weekday: 'narrow' });
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return d;
  });
  return (
    <View style={styles.week}>
      {days.map((d, i) => {
        const isToday = i === 6;
        const on = drawn.has(dayKey(d)) || (isToday && doneToday);
        return (
          <View key={i} style={{ alignItems: 'center', gap: space(1) }}>
            <View style={[styles.slot, on && styles.slotOn, isToday && !on && styles.slotToday]}>
              {on ? (
                <Svg width={10} height={10} viewBox="0 0 10 10">
                  <Path d="M5 0 L6.2 3.8 L10 5 L6.2 6.2 L5 10 L3.8 6.2 L0 5 L3.8 3.8 Z" fill={colors.paper} />
                </Svg>
              ) : null}
            </View>
            <Text style={[styles.dayLetter, isToday && { color: colors.oxblood }]}>{fmt.format(d)}</Text>
          </View>
        );
      })}
    </View>
  );
}

/** Shown once, right after the draw that unlocks a gift. */
export function GiftCard({ gift, streak, onUse, onShare, onWhatsApp }: { gift: Gift; streak: number; onUse: () => void; onShare?: () => void; onWhatsApp?: () => void }) {
  const r = market.strings.ritual;
  return (
    <Frame style={{ marginTop: space(2) }}>
      <View style={{ alignItems: 'center', gap: space(3) }}>
        <WaxSeal size={64} glyph={gift === 'question' ? '?' : '✶'} />
        <Text style={styles.giftTitle}>{r.giftTitle}</Text>
        <Text style={styles.giftBody}>{r.giftBody(streak, r.giftNames[gift])}</Text>
        <View style={{ alignSelf: 'stretch', gap: space(3) }}>
          <Button label={gift === 'question' ? r.giftUseQuestion : r.giftUseSpecial} onPress={onUse} />
          {onWhatsApp ? <Button label={market.strings.invite.whatsapp} variant="secondary" onPress={onWhatsApp} /> : null}
        </View>
        {onShare ? <Button label={market.strings.invite.shareGift} variant="link" onPress={onShare} /> : null}
      </View>
    </Frame>
  );
}

/** Hours until local midnight, rounded up. */
export function hoursToMidnight() {
  const now = new Date();
  const mid = new Date(now);
  mid.setHours(24, 0, 0, 0);
  return Math.ceil((mid.getTime() - now.getTime()) / 3600000);
}

/** Teaser for tomorrow plus how close the next streak gift is. Replaces the countdown footer. */
export function DailyReturn({ streak, nextIn, nextKind }: { streak: number; nextIn?: number | null; nextKind?: 'question' | 'special' | null }) {
  const r = market.strings.ritual;
  const gift = nextKind ? r.giftNames[nextKind] : null;
  const progress = gift && nextIn ? r.giftProgress(streak, nextIn, gift) : streak > 0 && streak < 3 ? r.day3Soon : null;
  return (
    <View style={{ gap: space(2) }}>
      <Text style={styles.teaser}>{r.teaser}</Text>
      {progress ? <Text style={styles.progress}>{progress}</Text> : null}
    </View>
  );
}

export function StreakSaveNote({ saved, saveAvailable, savePending, streak }: { saved?: boolean; saveAvailable?: boolean; savePending?: boolean; streak: number }) {
  const r = market.strings.ritual;
  if (saved) {
    return (
      <View style={{ gap: 2 }}>
        <Text style={styles.savedTitle}>{r.savedTitle}</Text>
        <Text style={styles.progress}>{r.savedBody}</Text>
      </View>
    );
  }
  if (streak >= 2 && (savePending || saveAvailable)) return <Text style={styles.progress}>{r.saveReady}</Text>;
  if (streak >= 2 && saveAvailable === false) return <Text style={styles.progress}>{r.saveUsed}</Text>;
  return null;
}

const styles = StyleSheet.create({
  week: { flexDirection: 'row', justifyContent: 'space-between' },
  slot: {
    width: 26, height: 38, borderRadius: 2, borderWidth: 0.8, borderColor: colors.inkFaint,
    alignItems: 'center', justifyContent: 'center',
  },
  slotOn: { backgroundColor: colors.oxblood, borderColor: colors.oxbloodDeep },
  slotToday: { borderColor: colors.oxblood, borderWidth: 1.2, borderStyle: 'dashed' },
  dayLetter: { fontFamily: fonts.caps, fontSize: 13, color: colors.inkSoft, letterSpacing: 1 },
  giftTitle: { fontFamily: fonts.display, fontSize: 26, color: colors.ink, textAlign: 'center' },
  giftBody: { fontFamily: fonts.bodyItalic, fontSize: 18, color: colors.inkSoft, textAlign: 'center', lineHeight: 25 },
  teaser: { fontFamily: fonts.bodyItalic, fontSize: 18, lineHeight: 25, color: colors.ink, textAlign: 'center' },
  progress: { fontFamily: fonts.body, fontSize: 16, lineHeight: 22, color: colors.inkSoft, textAlign: 'center' },
  savedTitle: { fontFamily: fonts.display, fontSize: 22, color: colors.oxblood, textAlign: 'center' },
});

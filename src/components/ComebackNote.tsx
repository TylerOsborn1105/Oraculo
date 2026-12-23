import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Body, Button, Frame, Heading, Kicker } from '@/components/ui';
import { comebackKind, daysAwayFrom, LAST_OPEN_KEY, type ComebackKind } from '@/lib/comeback';
import { MARKET_TZ, calendarDateInTz } from '@/lib/returnQuestion';
import { useApp } from '@/lib/state';
import { track } from '@/lib/track';
import { yearCardPath } from '@/lib/yearCard';
import { market } from '@/markets';
import { space } from '@/theme';

/** In-app welcome-back after 2+ days away. Never blocks the daily card. */
export function ComebackNote() {
  const { ritual, premium, freeLeft } = useApp();
  const s = market.strings.home;
  const [kind, setKind] = useState<ComebackKind | null>(null);

  useEffect(() => {
    let cancel = false;
    const tz = MARKET_TZ[market.id] ?? 'America/Sao_Paulo';
    const today = calendarDateInTz(new Date(), tz);
    AsyncStorage.getItem(LAST_OPEN_KEY).then((last) => {
      if (cancel) return;
      const away = daysAwayFrom(last, today);
      const next = comebackKind({
        daysAway: away,
        secondUnlocked: !!ritual?.secondQuestion?.unlocked,
        secondUsed: !!ritual?.secondQuestion?.used,
        yearCardDrawn: !!ritual?.yearCardDrawn,
        freeLeft: ritual?.freeLeft ?? freeLeft,
      });
      setKind(next);
      AsyncStorage.setItem(LAST_OPEN_KEY, today).catch(() => {});
      if (next) track('comeback_view', { kind: next, daysAway: away });
    }).catch(() => {});
    return () => { cancel = true; };
  }, [ritual?.secondQuestion?.unlocked, ritual?.secondQuestion?.used, ritual?.yearCardDrawn, ritual?.freeLeft, freeLeft]);

  if (!kind) return null;
  if (premium && (kind === 'day2_question' || kind === 'second_question')) return null;

  const copy = {
    day2_question: { title: s.comebackDay2Title, body: s.comebackDay2Body, cta: s.secondCta, go: () => router.push('/ask') },
    year_card: { title: s.comebackYearTitle, body: s.comebackYearBody, cta: market.strings.yearCard.cta, go: () => router.push(yearCardPath(market.id)) },
    second_question: { title: s.comebackQuestionTitle, body: s.comebackQuestionBody, cta: s.secondCta, go: () => router.push('/ask') },
    fresh_card: { title: s.comebackCardTitle, body: s.comebackCardBody, cta: market.strings.home.dailyCta, go: () => {} },
  }[kind];

  return (
    <Frame>
      <View style={{ gap: space(3) }}>
        <Kicker>{s.comebackKicker}</Kicker>
        <Heading size={24}>{copy.title}</Heading>
        <Body>{copy.body}</Body>
        {kind === 'fresh_card' ? null : <Button label={copy.cta} onPress={copy.go} />}
        <Button label={s.comebackLater} variant="link" onPress={() => setKind(null)} />
      </View>
    </Frame>
  );
}

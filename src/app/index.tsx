import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { GiftCard, hoursToMidnight, WeekStrip } from '@/components/Ritual';
import { TarotCard } from '@/components/TarotCard';
import { Body, Button, Colophon, Frame, Hairline, Heading, Kicker, Ornament, Screen, WaxSeal } from '@/components/ui';
import { cardByKey } from '@/decks';
import { ApiError, getDiary, requestReading, type DiaryEntry, type Gift, type Reading } from '@/lib/api';
import { inviteUrl, shareOut } from '@/lib/invite';
import { clearTonight } from '@/lib/notifications';
import { installMode, onInstallAvailable, promptInstall } from '@/lib/pwa';
import { makeStoryImage } from '@/lib/storyImage';
import { useApp } from '@/lib/state';
import { track } from '@/lib/track';
import { market, type PartOfDay } from '@/markets';
import { colors, fonts, space } from '@/theme';

function partOfDay(): PartOfDay {
  const h = new Date().getHours();
  return h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'night';
}

export default function Home() {
  const { premium, profile, ritual, refreshRitual, setFreeLeft, loading: booting } = useApp();
  const s = market.strings.home;
  const r = market.strings.ritual;
  const [daily, setDaily] = useState<Reading | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gift, setGift] = useState<{ kind: Gift; streak: number } | null>(null);
  const [diary, setDiary] = useState<DiaryEntry[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [install, setInstall] = useState(installMode());
  const inv = market.strings.invite;

  useEffect(() => onInstallAvailable(() => setInstall(installMode())), []);

  // Like the top apps: free users see the paywall once a day when they come back (not on the day they joined).
  useEffect(() => {
    if (booting || premium || !profile.onboarded) return;
    if (typeof window !== 'undefined' && window.location?.search.includes('checkout=')) return;
    const today = new Date().toDateString();
    AsyncStorage.getItem('paywall_day').then((d) => {
      if (d && d !== today) router.push({ pathname: '/paywall', params: { from: 'open' } });
    });
  }, [booting, premium, profile.onboarded]);

  const flash = (msg: string) => {
    setNote(msg);
    setTimeout(() => setNote(null), 3000);
  };

  const sendInvite = async () => {
    const r = await shareOut(inv.shareText, inviteUrl(ritual?.inviteCode, { name: profile.name }), 'invite');
    if (r === 'copied') flash(inv.copied);
  };

  const shareDaily = async () => {
    if (!daily) return;
    const url = inviteUrl(ritual?.inviteCode, { name: profile.name });
    const image = await makeStoryImage({ cards: daily.cards, text: daily.text, label: s.dailyKicker, url });
    const r = await shareOut(`${market.deckNames[daily.cards[0].key]} · ${s.dailyKicker}\n\n${inv.shareText}`, url, 'daily', image);
    if (r === 'copied') flash(inv.copied);
  };

  // Refresh streak + diary whenever home comes back into view.
  useFocusEffect(
    useCallback(() => {
      refreshRitual();
      getDiary(14).then(setDiary);
    }, [refreshRitual]),
  );

  // Already drawn today? Show it open (served from cache, no new draw).
  useEffect(() => {
    if (ritual?.doneToday && !daily) {
      requestReading({ kind: 'daily' }).then((d) => {
        setDaily(d);
        setRevealed(true);
      }).catch(() => {});
    }
  }, [ritual?.doneToday, daily]);

  const drawDaily = async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await requestReading({ kind: 'daily' });
      setDaily(d);
      clearTonight();
      track('daily_open', { streak: d.streak, gift: d.gift ?? undefined });
      if (d.gift) setGift({ kind: d.gift, streak: d.streak ?? 0 });
      const st = await refreshRitual();
      if (st) setFreeLeft(st.freeLeft);
      getDiary(14).then(setDiary);
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'network' ? market.strings.errors.network : market.strings.errors.generic);
    } finally {
      setLoading(false);
    }
  };

  const useGift = () => {
    if (!gift) return;
    setGift(null);
    // Special gifts: the list is right below, with a note on top; let them choose.
    if (gift.kind === 'question') router.push('/ask');
  };

  const today = new Intl.DateTimeFormat(market.locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  const streak = ritual?.streak ?? 0;
  const doneToday = ritual?.doneToday ?? !!daily;
  const nextLine = ritual?.next ? r.nextGift(ritual.next.in, r.giftNames[ritual.next.kind], doneToday) : null;

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.topRow}>
        <Kicker>{market.persona.name}</Kicker>
        <Pressable onPress={() => router.push('/settings')} hitSlop={12}>
          <Text style={styles.topLink}>{market.strings.settings.title}</Text>
        </Pressable>
      </View>

      <View style={{ gap: space(1) }}>
        <Heading size={36}>{s.greeting(partOfDay(), profile.name?.split(' ')[0])}</Heading>
        <Text style={styles.date}>{today}</Text>
      </View>

      {/* The ritual: today's card, framed, centre stage. */}
      <Frame padding={space(5)} style={{ marginTop: space(2) }}>
        <View style={{ alignItems: 'center', gap: space(4) }}>
          <Kicker>{s.dailyKicker}</Kicker>
          {daily ? (
            <TarotCard card={daily.cards[0]} width={150} faceDown={!revealed} onRevealed={() => setRevealed(true)} showName={false} />
          ) : (
            <TarotCard width={150} faceDown />
          )}
          {daily && revealed ? (
            <View style={{ alignItems: 'center', gap: 2 }}>
              <Text style={styles.cardName}>{market.deckNames[daily.cards[0].key]}</Text>
              {daily.cards[0].reversed ? <Text style={styles.rev}>{market.strings.reading.reversed}</Text> : null}
            </View>
          ) : daily ? (
            <Body muted italic>{s.dailyRevealHint}</Body>
          ) : (
            <View style={{ alignSelf: 'stretch', gap: space(2) }}>
              <Button label={s.dailyCta} onPress={drawDaily} loading={loading} />
              {error ? <Text style={styles.error}>{error}</Text> : null}
            </View>
          )}
        </View>
        {daily && revealed ? (
          <View style={{ marginTop: space(4), gap: space(3) }}>
            <Ornament width={160} />
            <Body>{daily.text}</Body>
            <Text style={styles.tomorrow}>{r.tomorrow(hoursToMidnight())}</Text>
            <Button label={inv.shareDaily} variant="secondary" onPress={shareDaily} />
            {install === 'prompt' ? (
              <Button label={market.strings.install.cta} variant="link" onPress={async () => { await promptInstall(); setInstall(installMode()); }} />
            ) : install === 'ios' ? (
              <Text style={styles.hint}>{market.strings.install.iosHint}</Text>
            ) : null}
          </View>
        ) : null}
      </Frame>

      {gift ? <GiftCard gift={gift.kind} streak={gift.streak} onUse={useGift} onShare={sendInvite} /> : null}

      {/* Streak: the week at a glance, plus what's coming. */}
      <View style={{ gap: space(3), marginTop: space(2) }}>
        <View style={styles.streakRow}>
          <Kicker>{r.weekKicker}</Kicker>
          <Text style={styles.streakText}>
            {streak > 0 ? s.streak(streak) : ritual && ritual.best > 1 ? r.best(ritual.best) : ''}
          </Text>
        </View>
        <WeekStrip entries={diary} doneToday={doneToday} />
        {streak === 0 && ritual && ritual.best > 1 && !doneToday ? (
          <Body muted italic>{r.broken(ritual.best)}</Body>
        ) : nextLine ? (
          <Body muted italic>{nextLine}</Body>
        ) : null}
        <Button label={r.diaryLink} variant="link" onPress={() => router.push('/diary')} />
      </View>

      <Hairline />

      {/* Ask */}
      <View style={{ gap: space(2) }}>
        <Kicker>{s.askKicker}</Kicker>
        <Heading size={28}>{s.askTitle}</Heading>
        <Body muted>{s.askBody}</Body>
        <View style={{ marginTop: space(2) }}>
          <Button label={s.askCta} onPress={() => router.push('/ask')} variant={doneToday ? 'primary' : 'secondary'} />
        </View>
      </View>

      <Hairline />

      {/* Specials */}
      <Kicker>{s.specialsKicker}</Kicker>
      {ritual && ritual.giftSpecials > 0 && !premium ? <Body italic style={{ color: colors.oxblood }}>{r.giftSpecialReady}</Body> : null}
      {market.specials.map((sp) => {
        const thumb = cardByKey(sp.cardKey);
        return (
          <Pressable
            key={sp.id}
            onPress={() => router.push({ pathname: '/special/[id]', params: { id: sp.id } })}
            style={({ pressed }) => [styles.special, pressed && { opacity: 0.7 }]}
          >
            {thumb ? <Image source={thumb.image} style={styles.thumb} contentFit="cover" /> : null}
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.spTitle}>{sp.title}</Text>
              <Text style={styles.spBlurb}>{sp.blurb}</Text>
            </View>
            <Text style={styles.chev}>›</Text>
          </Pressable>
        );
      })}

      <Hairline />

      {/* Invite: a friend gets a bonus question, you get a special reading. */}
      <Frame>
        <View style={{ alignItems: 'center', gap: space(3) }}>
          <WaxSeal size={52} glyph="✉" />
          <Kicker>{inv.cardKicker}</Kicker>
          <Heading size={26} style={{ textAlign: 'center' }}>{inv.cardTitle}</Heading>
          <Body muted style={{ textAlign: 'center' }}>{inv.cardBody}</Body>
          {ritual?.invitesRewarded ? <Body italic style={{ color: colors.oxblood }}>{inv.count(ritual.invitesRewarded)}</Body> : null}
          <View style={{ alignSelf: 'stretch' }}>
            <Button label={inv.cardCta} onPress={sendInvite} />
          </View>
        </View>
      </Frame>
      {note ? <Body muted italic style={{ textAlign: 'center' }}>{note}</Body> : null}

      {!premium && <Button label={s.premiumCta} variant="link" onPress={() => router.push('/paywall')} />}
      <Colophon>{r.colophon}</Colophon>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  topLink: { fontFamily: fonts.bodyItalic, fontSize: 16, color: colors.inkSoft },
  date: { fontFamily: fonts.bodyItalic, fontSize: 17, color: colors.inkSoft, textTransform: 'lowercase' },
  cardName: { fontFamily: fonts.display, fontSize: 30, color: colors.ink, lineHeight: 34, textAlign: 'center' },
  rev: { fontFamily: fonts.bodyItalic, fontSize: 16, color: colors.inkSoft },
  tomorrow: { fontFamily: fonts.caps, fontSize: 14, letterSpacing: 1.2, color: colors.oxblood, textAlign: 'center', marginTop: space(1) },
  hint: { fontFamily: fonts.bodyItalic, fontSize: 15, color: colors.inkSoft, textAlign: 'center' },
  error: { fontFamily: fonts.bodyItalic, color: colors.danger, fontSize: 15, textAlign: 'center' },
  streakRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  streakText: { fontFamily: fonts.bodyItalic, fontSize: 16, color: colors.inkSoft },
  special: { flexDirection: 'row', alignItems: 'center', gap: space(4), paddingVertical: space(2) },
  thumb: { width: 54, height: 54 * 1.68, borderRadius: 3 },
  spTitle: { fontFamily: fonts.display, fontSize: 22, color: colors.ink },
  spBlurb: { fontFamily: fonts.body, fontSize: 16, color: colors.inkSoft, lineHeight: 21 },
  chev: { fontFamily: fonts.body, fontSize: 28, color: colors.inkFaint },
});

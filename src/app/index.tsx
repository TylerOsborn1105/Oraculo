import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { InstallBanner, ReminderPrompt, SeasonBanner } from '@/components/Banners';
import { YearForecastBanner } from '@/components/YearForecastBanner';
import { YearCardBanner } from '@/components/YearCardBanner';
import { ComebackNote } from '@/components/ComebackNote';
import { SecondQuestionNote } from '@/components/SecondQuestionNote';
import { FeedbackCard } from '@/components/FeedbackCard';
import { DailyReturn, GiftCard, StreakSaveNote, WeekStrip } from '@/components/Ritual';
import { SharedStreak } from '@/components/SharedStreak';
import { ArcanaRing } from '@/components/ArcanaRing';
import { ShareFriendButton } from '@/components/ShareFriendButton';
import { TarotCard } from '@/components/TarotCard';
import { Body, Button, Colophon, Frame, Hairline, Heading, Kicker, Ornament, Screen, WaxSeal } from '@/components/ui';
import { hasFirstDrawBadge, markFirstDraw } from '@/lib/firstDraw';
import { cardByKey } from '@/decks';
import { getDiary, getDiscoveredArcana, pairStreak, readingErrorText, requestReading, warmDiaryCache, type DiaryEntry, type Gift, type Reading } from '@/lib/api';
import { ARCANA_CACHE_KEY, isMajorKey, mergeMajors } from '@/lib/arcana';
import { inviteUrl, pairUrl, shareOut, shareWhatsApp } from '@/lib/invite';
import { clearTonight } from '@/lib/notifications';
import { useApp } from '@/lib/state';
import { clearPair, getPair, track } from '@/lib/track';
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
  const [savedStreak, setSavedStreak] = useState(false);
  const [diary, setDiary] = useState<DiaryEntry[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [nudge, setNudge] = useState(false);
  const [badge, setBadge] = useState(false);
  const [arcana, setArcana] = useState<string[] | null>(null);
  const inv = market.strings.invite;
  const arcanaCopy = market.strings.arcana;

  const arcanaGen = useRef(0);
  const rememberArcana = useCallback((keys: string[], gen: number) => {
    if (gen !== arcanaGen.current) return;
    const clean = keys.filter(isMajorKey);
    setArcana(clean);
    AsyncStorage.setItem(ARCANA_CACHE_KEY, JSON.stringify(clean)).catch(() => {});
  }, []);

  const refreshArcana = useCallback(async () => {
    const gen = ++arcanaGen.current;
    const keys = await getDiscoveredArcana();
    if (keys) rememberArcana(keys, gen);
  }, [rememberArcana]);

  useEffect(() => {
    hasFirstDrawBadge().then(setBadge);
    AsyncStorage.getItem(ARCANA_CACHE_KEY).then((raw) => {
      if (!raw) return;
      try {
        const keys = JSON.parse(raw) as unknown;
        if (Array.isArray(keys)) setArcana(keys.filter((k) => typeof k === 'string' && isMajorKey(k)));
      } catch { /* stale cache */ }
    });
  }, []);

  // After the card is flipped, a dismissible Premium card at most once every 3 days.
  // Return visits no longer open the full-screen paywall before the card of the day.
  // A leftover free or bonus question comes first: no Premium nudge on top of it.
  const questionsLeft = ritual?.freeLeft ?? 0;
  useEffect(() => {
    if (booting || premium || !revealed || questionsLeft > 0) return;
    let cancel = false;
    AsyncStorage.getItem('premium_nudge_at').then((v) => {
      if (cancel) return;
      const last = Number(v ?? 0);
      if (Number.isFinite(last) && Date.now() - last < 3 * 86400000) return;
      setNudge(true);
      AsyncStorage.setItem('premium_nudge_at', String(Date.now())).catch(() => {});
    });
    return () => { cancel = true; };
  }, [booting, premium, revealed, questionsLeft]);

  const flash = (msg: string) => {
    setNote(msg);
    setTimeout(() => setNote(null), 3000);
  };

  const invitePayload = () => ({
    text: inv.shareText,
    url: inviteUrl(ritual?.inviteCode, { name: profile.name }),
  });

  const sendInvite = async () => {
    const { text, url } = invitePayload();
    const r = await shareOut(text, url, 'invite');
    if (r === 'copied') flash(inv.copied);
  };

  const sendInviteWhatsApp = () => {
    const { text, url } = invitePayload();
    shareWhatsApp(text, url, 'invite');
  };

  const sharedCopy = market.strings.shared;
  const sendPair = async () => {
    const url = pairUrl(ritual?.inviteCode, profile.name);
    const result = await shareOut(sharedCopy.shareText, url, 'pair');
    if (result === 'copied') flash(inv.copied);
  };
  const pairReason = (reason?: string) =>
    reason === 'taken' ? sharedCopy.taken : reason === 'self' ? sharedCopy.self : sharedCopy.unknown;
  const claimPair = async (body: { code?: string; with?: 'inviter' }) => {
    const res = await pairStreak(body);
    if (res.ok) {
      flash(sharedCopy.paired(res.partnerName?.trim() || sharedCopy.unnamed));
      await refreshRitual();
    } else {
      flash(pairReason(res.reason));
    }
  };

  // A ?par= link is claimed once the session exists. It does not touch the bonus-question invite.
  useEffect(() => {
    if (!ritual) return;
    let cancel = false;
    getPair().then(async (code) => {
      if (cancel || !code) return;
      await clearPair();
      if (!cancel) await claimPair({ code });
    });
    return () => { cancel = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ritual?.inviteCode]);

  const shareDaily = async () => {
    if (!daily) return;
    const url = inviteUrl(ritual?.inviteCode, { name: profile.name });
    const { makeStoryImage } = await import('@/lib/storyImage');
    const image = await makeStoryImage({ cards: daily.cards, text: daily.text, label: s.dailyKicker, url });
    const r = await shareOut(`${market.deckNames[daily.cards[0].key]} · ${s.dailyKicker}\n\n${inv.shareText}`, url, 'daily', image);
    if (r === 'copied') flash(inv.copied);
  };

  // Refresh streak + diary whenever home comes back into view.
  useFocusEffect(
    useCallback(() => {
      refreshRitual();
      getDiary(14).then((rows) => { if (rows) setDiary(rows); });
      refreshArcana();
    }, [refreshRitual, refreshArcana]),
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
      const firstEver = diary.length === 0 && (ritual?.best ?? 0) < 1 && (ritual?.streak ?? 0) < 1 && !ritual?.doneToday;
      const d = await requestReading({ kind: 'daily' }, {
        onMeta: (partial) => {
          setDaily({ ...partial, text: partial.text || '' });
          setLoading(false);
        },
        onText: (text) => setDaily((prev) => (prev ? { ...prev, text } : prev)),
      });
      setDaily(d);
      warmDiaryCache(d, 'daily');
      router.prefetch('/diary');
      clearTonight();
      if (firstEver) {
        await markFirstDraw();
        setBadge(true);
      }
      const gen = ++arcanaGen.current;
      rememberArcana(mergeMajors(arcana ?? [], d.cards), gen);
      refreshArcana();
      track('daily_open', { streak: d.streak, gift: d.gift ?? undefined });
      if (d.gift) setGift({ kind: d.gift, streak: d.streak ?? 0 });
      setSavedStreak(!!d.saved);
      const st = await refreshRitual();
      if (st) setFreeLeft(st.freeLeft);
      getDiary(14).then((rows) => { if (rows) setDiary(rows); });
    } catch (e) {
      setDaily(null);
      setError(readingErrorText(e));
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
        <Pressable onPress={() => router.push('/settings')} hitSlop={8} style={styles.topHit} accessibilityRole="button">
          <Text style={styles.topLink}>{market.strings.settings.title}</Text>
        </Pressable>
      </View>

      <View style={{ gap: space(1) }}>
        <Heading size={36}>{s.greeting(partOfDay(), profile.name?.split(' ')[0])}</Heading>
        <Text style={styles.date}>{today}</Text>
      </View>

      {!premium && questionsLeft > 0 && !gift ? (
        <Frame padding={space(4)}>
          <View style={{ alignItems: 'center', gap: space(3) }}>
            <WaxSeal size={44} glyph="✦" />
            <Kicker>{s.bonusKicker}</Kicker>
            <Heading size={26} style={{ textAlign: 'center' }}>{s.bonusTitle}</Heading>
            <Body style={{ textAlign: 'center' }}>{s.bonusBody(questionsLeft)}</Body>
            <View style={{ alignSelf: 'stretch', gap: space(1) }}>
              <Button label={s.bonusCta} onPress={() => { track('bonus_ask', { freeLeft: questionsLeft }); router.push('/ask'); }} />
              <Button label={s.premiumCta} variant="link" onPress={() => router.push('/paywall')} />
            </View>
          </View>
        </Frame>
      ) : null}

      {!premium && questionsLeft <= 0 ? <SecondQuestionNote /> : null}

      {badge ? (
        <View style={styles.badge}>
          <WaxSeal size={32} glyph="I" />
          <Text style={styles.badgeText}>{s.firstBadge}</Text>
        </View>
      ) : null}

      {arcana !== null ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={arcanaCopy.count(arcana.length)}
          onPress={() => router.push('/arcanos')}
          style={({ pressed }) => [styles.arcanaRow, pressed && { opacity: 0.75 }]}
        >
          <ArcanaRing found={arcana.length} />
          <View style={{ flex: 1, gap: 2 }}>
            <Kicker>{arcanaCopy.kicker}</Kicker>
            <Text style={styles.arcanaCount}>{arcanaCopy.count(arcana.length)}</Text>
          </View>
          <Text style={styles.chev}>›</Text>
        </Pressable>
      ) : null}

      <ComebackNote />
      <InstallBanner ready={revealed || diary.length > 0 || !!ritual?.doneToday || (ritual?.best ?? 0) > 0 || (ritual?.streak ?? 0) > 0} />
      <YearCardBanner />
      <YearForecastBanner />
      <SeasonBanner name={profile.name} birthDate={profile.birthDate} />

      {/* The ritual: today's card, framed, centre stage. */}
      <Frame padding={space(5)} style={{ marginTop: space(2) }}>
        <View style={{ alignItems: 'center', gap: space(4) }}>
          <Kicker>{s.dailyKicker}</Kicker>
          {daily ? (
            // A fresh draw flips by itself: one tap on the button is the whole ritual.
            <TarotCard key={daily.cards[0].key} card={daily.cards[0]} width={150} faceDown={!revealed} autoRevealMs={revealed ? undefined : 250} onRevealed={() => setRevealed(true)} showName={false} />
          ) : (
            <TarotCard key="placeholder" width={150} faceDown onPress={loading ? undefined : drawDaily} />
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
              {loading ? <Text style={styles.loadingNote}>{s.dailyLoading}</Text> : null}
              {error ? <Text style={styles.error}>{error}</Text> : null}
            </View>
          )}
        </View>
        {daily && (revealed || daily.text) ? (
          <View style={{ marginTop: space(4), gap: space(3) }}>
            <Ornament width={160} />
            {daily.text ? <Body>{daily.text}</Body> : <Body muted italic>{s.dailyLoading}</Body>}
            {daily.text && daily.id !== 'streaming' ? <Text style={styles.aiNote}>{market.strings.reading.aiNote}</Text> : null}
            {daily.id !== 'streaming' && savedStreak ? <StreakSaveNote saved streak={daily.streak ?? streak} /> : null}
            {daily.id !== 'streaming' ? <DailyReturn streak={daily.streak ?? streak} nextIn={daily.next?.in ?? ritual?.next?.in} nextKind={daily.next?.kind ?? ritual?.next?.kind} /> : null}
            {daily.id !== 'streaming' ? (
              <>
                <ShareFriendButton cards={daily.cards} what="daily" />
                <Button
                  label={inv.whatsapp}
                  onPress={() => {
                    if (!daily) return;
                    const url = inviteUrl(ritual?.inviteCode, { name: profile.name });
                    shareWhatsApp(`${market.deckNames[daily.cards[0].key]} · ${s.dailyKicker}\n\n${inv.shareText}`, url, 'daily');
                  }}
                />
                <Button label={inv.shareDaily} variant="secondary" onPress={shareDaily} />
                <ReminderPrompt />
              </>
            ) : null}
          </View>
        ) : null}
      </Frame>

      {nudge && !premium && questionsLeft <= 0 ? (
        <Frame>
          <View style={{ gap: space(3) }}>
            <Body style={{ textAlign: 'center' }}>{s.premiumNudge}</Body>
            <Button label={s.premiumNudgeCta} onPress={() => router.push('/paywall')} />
            <Button label={s.premiumNudgeLater} variant="link" onPress={() => setNudge(false)} />
          </View>
        </Frame>
      ) : null}

      <FeedbackCard onboarded={profile.onboarded} />

      {gift ? <GiftCard gift={gift.kind} streak={gift.streak} onUse={useGift} onShare={sendInvite} onWhatsApp={() => shareWhatsApp(inv.shareText, inviteUrl(ritual?.inviteCode, { name: profile.name }), 'gift')} /> : null}

      {/* Streak: the week at a glance, plus what's coming. */}
      <View style={{ gap: space(3), marginTop: space(2) }}>
        <View style={styles.streakRow}>
          <Kicker>{r.weekKicker}</Kicker>
          <Text style={styles.streakText}>
            {streak > 0 ? s.streak(streak) : ritual && ritual.best > 1 ? r.best(ritual.best) : ''}
          </Text>
        </View>
        <WeekStrip entries={diary} doneToday={doneToday} />
        {streak === 0 && ritual && ritual.best > 1 && !doneToday && !ritual.savePending ? (
          <Body muted italic>{r.broken(ritual.best)}</Body>
        ) : nextLine ? (
          <Body muted italic>{nextLine}</Body>
        ) : null}
        <StreakSaveNote saved={savedStreak} saveAvailable={ritual?.saveAvailable} savePending={ritual?.savePending} streak={streak} />
        <Button label={r.diaryLink} variant="link" onPress={() => router.push('/diary')} />
        <SharedStreak
          shared={ritual?.shared}
          suggestedName={ritual?.pairSuggested?.name}
          onShare={sendPair}
          onPairSuggested={ritual?.pairSuggested ? () => claimPair({ with: 'inviter' }) : undefined}
        />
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
          <View style={{ alignSelf: 'stretch', gap: space(3) }}>
            <Button label={inv.whatsapp} onPress={sendInviteWhatsApp} />
            <Button label={inv.cardCta} variant="secondary" onPress={sendInvite} />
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
  topHit: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end', paddingHorizontal: 8, paddingVertical: 6 },
  topLink: { fontFamily: fonts.bodyItalic, fontSize: 16, lineHeight: 22, color: colors.inkSoft },
  badge: {
    flexDirection: 'row', alignItems: 'center', gap: space(3), alignSelf: 'flex-start',
    borderWidth: 1, borderColor: colors.ink, borderRadius: 3, paddingVertical: space(1), paddingRight: space(4), paddingLeft: space(1),
  },
  badgeText: { fontFamily: fonts.caps, fontSize: 15, letterSpacing: 1.2, color: colors.oxblood },
  arcanaRow: { flexDirection: 'row', alignItems: 'center', gap: space(4) },
  arcanaCount: { fontFamily: fonts.bodyItalic, fontSize: 18, color: colors.ink },
  date: { fontFamily: fonts.bodyItalic, fontSize: 17, color: colors.inkSoft, textTransform: 'lowercase' },
  cardName: { fontFamily: fonts.display, fontSize: 30, color: colors.ink, lineHeight: 34, textAlign: 'center' },
  rev: { fontFamily: fonts.bodyItalic, fontSize: 16, color: colors.inkSoft },
  aiNote: { fontFamily: fonts.bodyItalic, fontSize: 15, lineHeight: 21, color: colors.inkSoft, textAlign: 'center' },
  hint: { fontFamily: fonts.bodyItalic, fontSize: 15, color: colors.inkSoft, textAlign: 'center' },
  error: { fontFamily: fonts.bodyItalic, color: colors.danger, fontSize: 15, textAlign: 'center' },
  loadingNote: { fontFamily: fonts.bodyItalic, color: colors.inkSoft, fontSize: 15, textAlign: 'center' },
  streakRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  streakText: { fontFamily: fonts.bodyItalic, fontSize: 16, color: colors.inkSoft },
  special: { flexDirection: 'row', alignItems: 'center', gap: space(4), paddingVertical: space(2) },
  thumb: { width: 54, height: 54 * 1.68, borderRadius: 3 },
  spTitle: { fontFamily: fonts.display, fontSize: 22, color: colors.ink },
  spBlurb: { fontFamily: fonts.body, fontSize: 16, color: colors.inkSoft, lineHeight: 21 },
  chev: { fontFamily: fonts.body, fontSize: 28, color: colors.inkFaint },
});

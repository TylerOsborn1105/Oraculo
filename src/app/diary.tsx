import { Image } from 'expo-image';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { ShareFriendButton } from '@/components/ShareFriendButton';
import { Body, Button, Colophon, Heading, Kicker, Ornament, Screen } from '@/components/ui';
import { cardByKey } from '@/decks';
import { getDiary, peekDiaryCache, type DiaryEntry } from '@/lib/api';
import { inviteUrl, shareWhatsApp } from '@/lib/invite';
import { useApp } from '@/lib/state';
import { market } from '@/markets';
import { colors, fonts, space } from '@/theme';

/** "Caderno de cartas": every daily card the person has opened, newest first. */
export default function Diary() {
  const r = market.strings.ritual;
  const { ritual, profile } = useApp();
  const [entries, setEntries] = useState<DiaryEntry[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    const kinds: ('daily' | 'ask')[] = ['daily', 'ask'];
    peekDiaryCache(90, kinds).then((cached) => {
      if (cancel || !cached) return;
      setUnavailable(false);
      setEntries(cached);
    });
    getDiary(90, kinds).then((rows) => {
      if (cancel) return;
      if (!rows) {
        setEntries((prev) => {
          if (prev && prev.length) return prev;
          setUnavailable(true);
          return [];
        });
        return;
      }
      setUnavailable(false);
      setEntries(rows);
    });
    const again = () => {
      getDiary(90, kinds).then((rows) => {
        if (cancel || !rows) return;
        setUnavailable(false);
        setEntries(rows);
      });
    };
    if (Platform.OS === 'web' && typeof window !== 'undefined') window.addEventListener('online', again);
    return () => {
      cancel = true;
      if (Platform.OS === 'web' && typeof window !== 'undefined') window.removeEventListener('online', again);
    };
  }, []);

  const fmt = new Intl.DateTimeFormat(market.locale, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <Screen>
      <Stack.Screen options={{ title: '' }} />
      <View style={{ alignItems: 'center', gap: space(2) }}>
        <Kicker>{market.persona.name}</Kicker>
        <Heading size={34} style={{ textAlign: 'center' }}>{r.diaryTitle}</Heading>
        {entries && entries.length > 0 ? <Text style={styles.count}>{r.diaryCount(entries.length)}</Text> : null}
      </View>
      <Ornament />

      {!entries ? (
        <ActivityIndicator color={colors.ink} />
      ) : unavailable ? (
        <Body muted italic style={{ textAlign: 'center' }}>{market.strings.errors.network}</Body>
      ) : entries.length === 0 ? (
        <Body muted italic style={{ textAlign: 'center' }}>{r.diaryEmpty}</Body>
      ) : (
        entries.map((e) => {
          const c = e.cards[0];
          const def = c ? cardByKey(c.key) : undefined;
          const isOpen = open === e.id;
          return (
            <Pressable key={e.id} onPress={() => setOpen(isOpen ? null : e.id)} style={styles.entry}>
              <View style={styles.row}>
                {def ? (
                  <Image
                    source={def.image}
                    style={[styles.thumb, c.reversed && { transform: [{ rotate: '180deg' }] }]}
                    contentFit="cover"
                  />
                ) : null}
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.date}>
                    {e.kind === 'ask' ? `${market.strings.home.askKicker} · ` : ''}
                    {fmt.format(new Date(e.created_at))}
                  </Text>
                  <Text style={styles.name}>
                    {c ? market.deckNames[c.key] : ''}
                    {c?.reversed ? <Text style={styles.rev}>{`  ${market.strings.reading.reversed}`}</Text> : null}
                  </Text>
                  {e.question ? <Text style={styles.preview} numberOfLines={isOpen ? undefined : 2}>{e.question}</Text> : null}
                  {!isOpen && !e.question ? <Text style={styles.preview} numberOfLines={2}>{e.text}</Text> : null}
                </View>
              </View>
              {isOpen ? (
                <View style={{ marginTop: space(3), gap: space(3) }}>
                  <Body>{e.text}</Body>
                  {c ? (
                    <>
                    <ShareFriendButton cards={e.cards} what="diary" />
                    <Button
                      label={market.strings.invite.whatsapp}
                      onPress={() => {
                        const when = new Date(e.created_at);
                        const now = new Date();
                        const isToday = when.getFullYear() === now.getFullYear()
                          && when.getMonth() === now.getMonth()
                          && when.getDate() === now.getDate();
                        const kicker = e.kind === 'ask'
                          ? (e.question || market.strings.ask.title)
                          : isToday ? market.strings.home.dailyKicker : r.diaryShare(fmt.format(when));
                        shareWhatsApp(
                          `${market.deckNames[c.key]} · ${kicker}\n\n${market.strings.invite.shareText}`,
                          inviteUrl(ritual?.inviteCode, { name: profile.name }),
                          'diary',
                        );
                      }}
                    />
                    </>
                  ) : null}
                </View>
              ) : null}
            </Pressable>
          );
        })
      )}
      {entries && entries.length > 0 ? <Text style={styles.aiNote}>{market.strings.reading.aiNote}</Text> : null}
      <Colophon>{r.colophon}</Colophon>
    </Screen>
  );
}

const styles = StyleSheet.create({
  count: { fontFamily: fonts.bodyItalic, fontSize: 16, color: colors.inkSoft },
  entry: { paddingVertical: space(3), borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.inkFaint },
  row: { flexDirection: 'row', gap: space(4), alignItems: 'center' },
  thumb: { width: 48, height: 48 * 1.68, borderRadius: 3 },
  date: { fontFamily: fonts.caps, fontSize: 13, letterSpacing: 1.2, color: colors.oxblood, textTransform: 'lowercase' },
  name: { fontFamily: fonts.display, fontSize: 22, color: colors.ink },
  rev: { fontFamily: fonts.bodyItalic, fontSize: 15, color: colors.inkSoft },
  preview: { fontFamily: fonts.body, fontSize: 15, color: colors.inkSoft, lineHeight: 20 },
  aiNote: { fontFamily: fonts.bodyItalic, fontSize: 15, lineHeight: 21, color: colors.inkSoft, textAlign: 'center', marginTop: space(4) },
});

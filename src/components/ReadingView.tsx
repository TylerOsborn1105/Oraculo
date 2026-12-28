import { Image } from 'expo-image';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Platform, Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { cardByKey } from '@/decks';
import type { Reading } from '@/lib/api';
import { shareCapturedView } from '@/lib/captureView';
import { inviteUrl, shareOut, shareWhatsApp } from '@/lib/invite';
import { crisisNote } from '@/lib/crisisCopy';
import { isCrisis } from '@/lib/safety';
import { useUsVisitor } from '@/lib/visitorCountry';
import { useApp } from '@/lib/state';
import { track } from '@/lib/track';
import { market } from '@/markets';
import { colors, fonts, space } from '@/theme';
import { ShareFriendButton } from './ShareFriendButton';
import { CardTitle, TarotCard } from './TarotCard';
import { Body, Button, DropCapBody, Kicker, Ornament, Paper, roman } from './ui';

/** Cards (face-down, revealed one by one) followed by the persona's letter. */
export function ReadingView({ reading, question, onAgain, label, after, hideWhatsApp, hideShare, onAllRevealed }: {
  reading: Reading; question?: string; onAgain?: () => void; label?: string; after?: ReactNode;
  /** Casal already renders its own WhatsApp button (with the couple invite). */
  hideWhatsApp?: boolean;
  /** The 2027 reading shares its own Carta de 2027 card instead of the generic story. */
  hideShare?: boolean;
  onAllRevealed?: () => void;
}) {
  const { ritual } = useApp();
  useUsVisitor();
  const { width } = useWindowDimensions();
  const n = reading.cards.length;
  const perRow = n <= 3 ? n : n <= 6 ? 3 : 4;
  const gap = space(3);
  const cardW = Math.min(140, (width - space(12) - gap * (perRow - 1)) / perRow);
  const [allRevealed, setAllRevealed] = useState(false);
  const shareRef = useRef<ComponentRef<typeof View>>(null);
  const paragraphs = reading.text.split(/\n+/).filter(Boolean);

  const [copied, setCopied] = useState(false);

  const [sharing, setSharing] = useState(false);
  const clientCrisis = !!question && isCrisis(question);
  const crisis = !!reading.crisis || clientCrisis;

  const sharePayload = () => {
    const url = inviteUrl(ritual?.inviteCode);
    const names = reading.cards.map((c) => market.deckNames[c.key]).join(' · ');
    return { url, text: `${names}\n\n${market.strings.invite.shareText}`, what: label ? 'daily' : 'reading' };
  };

  const share = async () => {
    if (Platform.OS === 'web') {
      // Browser: a story-sized image plus the person's own invite link, into the phone's share sheet.
      setSharing(true);
      const { url, text, what } = sharePayload();
      const { makeStoryImage } = await import('@/lib/storyImage');
      const image = await makeStoryImage({ cards: reading.cards, text: reading.text, question, label, url });
      const result = await shareOut(text, url, what, image);
      setSharing(false);
      if (result === 'copied') {
        setCopied(true);
        setTimeout(() => setCopied(false), 3000);
      }
      return;
    }
    track('share', { cards: reading.cards.length, platform: Platform.OS });
    if (await shareCapturedView(shareRef, market.strings.reading.share)) return;
    const { url, text } = sharePayload();
    Share.share({ message: `${text}\n${url}` }).catch(() => {});
  };

  // Crisis: the server sends crisis: true with the support line and no cards. A client phrase match
  // does the same if that reply never arrives. No share button and no paywall from here.
  // es-MX hides "Hacer otra pregunta": another question under a suicide-support note is the wrong note.
  if (crisis) {
    const source = reading.crisis && reading.text ? reading.text : crisisNote();
    const lines = source.split(/\n+/).filter(Boolean);
    return (
      <View style={{ gap: space(3) }}>
        {lines.map((p, i) => <Body key={i}>{p}</Body>)}
        <Text style={styles.signature}>{market.strings.reading.signature}</Text>
        {onAgain && market.id !== 'es-MX' ? <Button label={market.strings.reading.again} variant="link" onPress={onAgain} /> : null}
      </View>
    );
  }

  const deathKeys = new Set(reading.cards.map((c) => c.key));
  const deathLine = deathKeys.has('major_13')
    ? market.strings.reading.deathReassurance
    : deathKeys.has('cigano_08') || deathKeys.has('cigano_10')
      ? market.strings.reading.deathReassuranceThisCard
      : null;
  const streaming = reading.id === 'streaming' || (!!reading.cards.length && !reading.text);

  return (
    <View style={{ gap: space(5) }}>
      {question ? <Body italic muted>“{question}”</Body> : null}
      <View style={[styles.grid, { gap }]}>
        {reading.cards.map((c, i) => (
          <TarotCard
            key={`${c.key}-${i}`}
            card={c}
            width={cardW}
            faceDown
            autoRevealMs={500 + i * 500}
            label={n > 1 ? `${roman(i + 1)} · ${reading.positions[i]}` : reading.positions[i]}
            onRevealed={i === n - 1 ? () => { setAllRevealed(true); onAllRevealed?.(); } : undefined}
          />
        ))}
      </View>

      <View style={{ gap: space(3) }}>
        <Ornament />
        {paragraphs.map((p, i) => (i === 0 ? <DropCapBody key={i} text={p} /> : <Body key={i}>{p}</Body>))}
        {streaming && !paragraphs.length ? <Body muted italic>{market.strings.home.dailyLoading}</Body> : null}
        {deathLine && allRevealed ? <Body italic>{deathLine}</Body> : null}
        {reading.text ? <Text style={styles.signature}>{market.strings.reading.signature}</Text> : null}
        {reading.text ? <Text style={styles.aiNote}>{market.strings.reading.aiNote}</Text> : null}
      </View>

      {streaming ? null : after}
      {streaming ? null : <ShareFriendButton cards={reading.cards} what={label ? 'daily' : 'reading'} />}
      {streaming || hideShare || hideWhatsApp ? null : (
        <Button
          label={market.strings.invite.whatsapp}
          onPress={() => {
            const { url, text, what } = sharePayload();
            shareWhatsApp(text, url, what);
          }}
        />
      )}
      {streaming || hideShare ? null : <Button label={market.strings.reading.share} onPress={share} variant="secondary" loading={sharing} />}
      {copied ? <Body muted italic style={{ textAlign: 'center' }}>{market.strings.invite.copied}</Body> : null}
      {!streaming && onAgain ? <Button label={market.strings.reading.again} variant="link" onPress={onAgain} /> : null}

      {/* Off-screen share card (rendered, captured as an image for WhatsApp/Instagram stories). */}
      <View style={styles.offscreen} pointerEvents="none">
        <View ref={shareRef} collapsable={false} style={styles.shareCard}>
          <Paper style={{ padding: 36, gap: 22 }}>
            <Kicker style={{ textAlign: 'center' }}>{market.persona.name}</Kicker>
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 14 }}>
              {reading.cards.slice(0, 3).map((c, i) => {
                const def = cardByKey(c.key);
                return def ? (
                  // Upright on the share card (a reversed card upside down just reads as a mistake); stamped instead.
                  <View key={i} style={{ width: 170, height: 170 * 1.68, borderRadius: 4, overflow: 'hidden' }}>
                    <Image source={def.image} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                    <CardTitle cardKey={def.key} width={170} height={170 * 1.68} />
                    {c.reversed ? <Text style={styles.shareStamp}>{market.strings.reading.reversed}</Text> : null}
                  </View>
                ) : null;
              })}
            </View>
            <Text style={styles.shareNames}>{reading.cards.slice(0, 3).map((c) => market.deckNames[c.key]).join('  ·  ')}</Text>
            {question ? <Text style={styles.shareQuestion}>“{question}”</Text> : null}
            <Text style={styles.shareText} numberOfLines={7}>{paragraphs[0]}</Text>
            <Ornament width={260} />
            <Text style={styles.shareFooter}>{market.strings.reading.shareFooter}</Text>
          </Paper>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shareStamp: {
    position: 'absolute', top: 14, right: -30, width: 120, textAlign: 'center', transform: [{ rotate: '35deg' }],
    backgroundColor: colors.oxblood, color: colors.paper, fontFamily: fonts.caps, fontSize: 13, letterSpacing: 1, paddingVertical: 3,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  signature: { fontFamily: fonts.displayItalic, color: colors.oxblood, fontSize: 22, marginTop: space(2) },
  aiNote: { fontFamily: fonts.bodyItalic, color: colors.inkSoft, fontSize: 15, lineHeight: 21, textAlign: 'center' },
  offscreen: { position: 'absolute', left: -10000, top: 0 },
  shareCard: { width: 720, height: 1280 },
  shareNames: { fontFamily: fonts.bodyMedium, fontSize: 26, color: colors.ink, textAlign: 'center' },
  shareQuestion: { fontFamily: fonts.bodyItalic, fontSize: 28, color: colors.inkSoft, textAlign: 'center' },
  shareText: { fontFamily: fonts.body, fontSize: 30, lineHeight: 42, color: colors.ink },
  shareFooter: { fontFamily: fonts.caps, fontSize: 24, color: colors.oxblood, textAlign: 'center', letterSpacing: 1.5 },
});

import * as Sharing from 'expo-sharing';
import { Image } from 'expo-image';
import { useRef, useState, type ComponentRef } from 'react';
import { Platform, Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { cardByKey } from '@/decks';
import type { Reading } from '@/lib/api';
import { track } from '@/lib/track';
import { market } from '@/markets';
import { colors, fonts, space } from '@/theme';
import { TarotCard } from './TarotCard';
import { Body, Button, DropCapBody, Kicker, Ornament, Paper, roman } from './ui';

/** Cards (face-down, revealed one by one) followed by the persona's letter. */
export function ReadingView({ reading, question, onAgain }: { reading: Reading; question?: string; onAgain?: () => void }) {
  const { width } = useWindowDimensions();
  const n = reading.cards.length;
  const perRow = n <= 3 ? n : n <= 6 ? 3 : 4;
  const gap = space(3);
  const cardW = Math.min(140, (width - space(12) - gap * (perRow - 1)) / perRow);
  const [allRevealed, setAllRevealed] = useState(false);
  const shareRef = useRef<ComponentRef<typeof View>>(null);
  const paragraphs = reading.text.split(/\n+/).filter(Boolean);

  const [copied, setCopied] = useState(false);

  const share = async () => {
    track('share', { cards: reading.cards.length, platform: Platform.OS });
    if (Platform.OS === 'web') {
      // Browser: the phone's share sheet where there is one (WhatsApp, Instagram…), else copy the text.
      const names = reading.cards.map((c) => market.deckNames[c.key]).join(' · ');
      const url = typeof window !== 'undefined' ? window.location.origin : '';
      const text = `${names}\n\n“${paragraphs[0]?.slice(0, 220) ?? ''}…”\n\n${market.strings.reading.shareFooter}`;
      try {
        if (typeof navigator !== 'undefined' && navigator.share) {
          await navigator.share({ title: market.persona.name, text, url });
          return;
        }
        await navigator.clipboard.writeText(`${text}\n${url}`);
        setCopied(true);
        setTimeout(() => setCopied(false), 3000);
      } catch {
        /* user closed the share sheet */
      }
      return;
    }
    try {
      const uri = await captureRef(shareRef as never, { format: 'png', quality: 1 });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: market.strings.reading.share });
        return;
      }
    } catch {
      /* fall back to text */
    }
    const names = reading.cards.map((c) => market.deckNames[c.key]).join(' · ');
    Share.share({ message: `${names}\n\n${market.strings.reading.shareFooter}\n${market.links.storeUrl}` }).catch(() => {});
  };

  return (
    <View style={{ gap: space(5) }}>
      {question ? <Body italic muted>“{question}”</Body> : null}
      <View style={[styles.grid, { gap }]}>
        {reading.cards.map((c, i) => (
          <TarotCard
            key={`${reading.id}-${i}`}
            card={c}
            width={cardW}
            faceDown
            autoRevealMs={500 + i * 500}
            label={n > 1 ? `${roman(i + 1)} · ${reading.positions[i]}` : reading.positions[i]}
            onRevealed={i === n - 1 ? () => setAllRevealed(true) : undefined}
          />
        ))}
      </View>

      <View style={{ opacity: allRevealed ? 1 : 0.15, gap: space(3) }}>
        <Ornament />
        {paragraphs.map((p, i) => (i === 0 ? <DropCapBody key={i} text={p} /> : <Body key={i}>{p}</Body>))}
        <Text style={styles.signature}>{market.strings.reading.signature}</Text>
      </View>

      <Button label={market.strings.reading.share} onPress={share} variant="secondary" />
      {copied ? <Body muted italic style={{ textAlign: 'center' }}>{market.strings.reading.copied}</Body> : null}
      {onAgain ? <Button label={market.strings.reading.again} variant="link" onPress={onAgain} /> : null}

      {/* Off-screen share card (rendered, captured as an image for WhatsApp/Instagram stories). */}
      <View style={styles.offscreen} pointerEvents="none">
        <View ref={shareRef} collapsable={false} style={styles.shareCard}>
          <Paper style={{ padding: 36, gap: 22 }}>
            <Kicker style={{ textAlign: 'center' }}>{market.persona.name}</Kicker>
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 14 }}>
              {reading.cards.slice(0, 3).map((c, i) => {
                const def = cardByKey(c.key);
                return def ? (
                  <Image key={i} source={def.image} style={{ width: 170, height: 170 * 1.68, borderRadius: 4, transform: [{ rotate: c.reversed ? '180deg' : '0deg' }] }} />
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
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  signature: { fontFamily: fonts.displayItalic, color: colors.oxblood, fontSize: 22, marginTop: space(2) },
  offscreen: { position: 'absolute', left: -10000, top: 0 },
  shareCard: { width: 720, height: 1280 },
  shareNames: { fontFamily: fonts.bodyMedium, fontSize: 26, color: colors.ink, textAlign: 'center' },
  shareQuestion: { fontFamily: fonts.bodyItalic, fontSize: 28, color: colors.inkSoft, textAlign: 'center' },
  shareText: { fontFamily: fonts.body, fontSize: 30, lineHeight: 42, color: colors.ink },
  shareFooter: { fontFamily: fonts.caps, fontSize: 24, color: colors.oxblood, textAlign: 'center', letterSpacing: 1.5 },
});

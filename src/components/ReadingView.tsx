import { Image } from 'expo-image';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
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

function readReducedMotion() {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(readReducedMotion);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (alive) setReduced(value);
    }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    const mq = Platform.OS === 'web' && typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
    const onMedia = () => {
      if (mq) setReduced(mq.matches);
    };
    mq?.addEventListener('change', onMedia);
    return () => {
      alive = false;
      sub.remove();
      mq?.removeEventListener('change', onMedia);
    };
  }, []);
  return reduced;
}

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
  const { width, height } = useWindowDimensions();
  const reducedMotion = usePrefersReducedMotion();
  const n = reading.cards.length;
  const cardKey = reading.cards.map((c) => c.key).join('|');
  const perRow = n <= 3 ? Math.max(n, 1) : n <= 6 ? 3 : 4;
  const compactSpread = n > 0 && n <= 3;
  const gap = compactSpread ? 8 : space(3);
  const frameW = Math.min(width, 560);
  const spreadW = compactSpread ? frameW - space(2) * 2 : frameW - space(6) * 2;
  const cardW = n === 1
    ? Math.min(compactSpread ? 208 : 156, spreadW * 0.56)
    : Math.floor((spreadW - gap * (perRow - 1)) / perRow);
  const [revealedFor, setRevealedFor] = useState<string | null>(n === 0 ? '' : null);
  const [shareFallbackFor, setShareFallbackFor] = useState<string | null>(null);
  const allRevealed = n === 0 || revealedFor === cardKey;
  const shareFallback = shareFallbackFor === cardKey;
  const [fade] = useState(() => new Animated.Value(0));
  const [settle] = useState(() => new Animated.Value(0));
  const [pulse] = useState(() => new Animated.Value(1));
  const [waitOut] = useState(() => new Animated.Value(1));
  const [spreadH, setSpreadH] = useState(0);
  const [settleDoneFor, setSettleDoneFor] = useState<string | null>(null);
  const announcedFor = useRef<string | null>(null);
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
      return result;
    }
    track('share', { cards: reading.cards.length, platform: Platform.OS });
    if (await shareCapturedView(shareRef, market.strings.reading.share)) return 'shared';
    const { url, text } = sharePayload();
    try {
      await Share.share({ message: `${text}\n${url}` });
      return 'shared';
    } catch {
      return 'none';
    }
  };

  const streaming = reading.id === 'streaming' || (!!reading.cards.length && !reading.text);
  const textDone = !!reading.text && !streaming;
  const settled = allRevealed && (n === 0 || textDone);
  const staging = compactSpread && !(settled && (reducedMotion || settleDoneFor === cardKey));

  useEffect(() => {
    if (!settled) {
      settle.setValue(0);
      fade.setValue(0);
      waitOut.setValue(1);
      return;
    }
    if (reducedMotion || !compactSpread) {
      settle.setValue(1);
      fade.setValue(1);
      waitOut.setValue(0);
      if (announcedFor.current !== cardKey) {
        announcedFor.current = cardKey;
        onAllRevealed?.();
      }
      return;
    }
    Animated.parallel([
      Animated.timing(settle, { toValue: 1, duration: 460, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      Animated.timing(waitOut, { toValue: 0, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(fade, { toValue: 1, duration: 340, delay: 90, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]).start(({ finished }) => {
      if (!finished) return;
      setSettleDoneFor(cardKey);
      if (announcedFor.current !== cardKey) {
        announcedFor.current = cardKey;
        onAllRevealed?.();
      }
    });
  }, [cardKey, compactSpread, fade, onAllRevealed, reducedMotion, settle, settled, waitOut]);

  useEffect(() => {
    if (settled || reducedMotion) {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 0.58, duration: 1200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 1200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse, reducedMotion, settled]);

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
  const showReading = settled;
  const readingReady = settled && (!compactSpread || reducedMotion || settleDoneFor === cardKey);

  const openShare = async () => {
    const canNative = Platform.OS !== 'web' || (typeof navigator !== 'undefined' && typeof navigator.share === 'function');
    if (!canNative) {
      setShareFallbackFor(cardKey);
      return;
    }
    const result = await share();
    if (result === 'none') setShareFallbackFor(cardKey);
  };

  const openH = Math.max(340, Math.round(height * 0.76));
  const closedH = spreadH || Math.round(cardW * 1.68 + 92);
  const stageMinHeight = staging
    ? settle.interpolate({ inputRange: [0, 1], outputRange: [openH, closedH] })
    : undefined;

  return (
    <View style={{ gap: space(5) }}>
      <Animated.View
        style={[
          styles.stage,
          compactSpread ? styles.spreadWide : styles.spread,
          staging ? { minHeight: stageMinHeight, justifyContent: 'center' } : null,
        ]}
      >
        <View style={styles.spreadBlock}>
          <View
            style={[styles.grid, { gap }]}
            onLayout={(e) => {
              const next = Math.round(e.nativeEvent.layout.height);
              setSpreadH((prev) => (Math.abs(prev - next) < 2 ? prev : next));
            }}
          >
            {reading.cards.map((c, i) => (
              <TarotCard
                key={`${c.key}-${i}`}
                card={c}
                width={cardW}
                faceDown
                autoRevealMs={500 + i * 500}
                label={n > 1 ? `${roman(i + 1)} · ${reading.positions[i]}` : reading.positions[i]}
                onRevealed={i === n - 1 ? () => { setRevealedFor(cardKey); } : undefined}
              />
            ))}
          </View>
          {n > 0 && staging ? (
            <Animated.Text
              pointerEvents="none"
              style={[
                styles.waiting,
                styles.waitingFloat,
                { opacity: settled ? waitOut : pulse },
              ]}
            >
              {market.strings.reading.waiting}
            </Animated.Text>
          ) : null}
        </View>
      </Animated.View>

      {showReading ? (
        <Animated.View style={{ gap: space(3), opacity: fade }}>
          {question ? <Body italic muted>“{question}”</Body> : null}
          <Ornament />
          {paragraphs.map((p, i) => (i === 0 ? <DropCapBody key={i} text={p} /> : <Body key={i}>{p}</Body>))}
          {!paragraphs.length ? <Body muted italic>{market.strings.home.dailyLoading}</Body> : null}
          {deathLine ? <Body italic>{deathLine}</Body> : null}
          {textDone ? <Text style={styles.signature}>{market.strings.reading.signature}</Text> : null}
          {textDone ? <Text style={styles.aiNote}>{market.strings.reading.aiNote}</Text> : null}
        </Animated.View>
      ) : null}

      {textDone && readingReady ? after : null}
      {textDone && readingReady && !hideShare ? (
        <Button label={market.strings.reading.shareAction} onPress={openShare} variant="secondary" loading={sharing} />
      ) : null}
      {textDone && readingReady && shareFallback ? <ShareFriendButton cards={reading.cards} what={label ? 'daily' : 'reading'} variant="secondary" /> : null}
      {textDone && readingReady && shareFallback && !hideShare && !hideWhatsApp ? (
        <Button
          label={market.strings.invite.whatsapp}
          variant="secondary"
          onPress={() => {
            const { url, text, what } = sharePayload();
            shareWhatsApp(text, url, what);
          }}
        />
      ) : null}
      {textDone && readingReady && shareFallback && !hideShare ? <Button label={market.strings.reading.share} onPress={share} variant="secondary" loading={sharing} /> : null}
      {copied ? <Body muted italic style={{ textAlign: 'center' }}>{market.strings.invite.copied}</Body> : null}
      {textDone && readingReady && onAgain ? <Button label={market.strings.reading.again} variant="link" onPress={onAgain} /> : null}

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
  stage: { alignItems: 'center', gap: space(4) },
  spread: { marginHorizontal: -space(3) },
  spreadWide: { marginHorizontal: -space(4), alignSelf: 'stretch' },
  spreadBlock: { alignSelf: 'stretch', alignItems: 'center' },
  waiting: { fontFamily: fonts.bodyItalic, color: colors.oxblood, fontSize: 16, lineHeight: 22, textAlign: 'center', paddingHorizontal: space(4) },
  waitingFloat: { position: 'absolute', top: '100%', left: 0, right: 0, marginTop: space(4) },
  signature: { fontFamily: fonts.displayItalic, color: colors.oxblood, fontSize: 22, marginTop: space(2) },
  aiNote: { fontFamily: fonts.bodyItalic, color: colors.inkSoft, fontSize: 15, lineHeight: 21, textAlign: 'center' },
  offscreen: { position: 'absolute', left: -10000, top: 0 },
  shareCard: { width: 720, height: 1280 },
  shareNames: { fontFamily: fonts.bodyMedium, fontSize: 26, color: colors.ink, textAlign: 'center' },
  shareQuestion: { fontFamily: fonts.bodyItalic, fontSize: 28, color: colors.inkSoft, textAlign: 'center' },
  shareText: { fontFamily: fonts.body, fontSize: 30, lineHeight: 42, color: colors.ink },
  shareFooter: { fontFamily: fonts.caps, fontSize: 24, color: colors.oxblood, textAlign: 'center', letterSpacing: 1.5 },
});

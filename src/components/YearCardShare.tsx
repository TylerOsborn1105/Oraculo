import { useEffect, useState } from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import { Body, Button, Frame, Heading, Kicker } from '@/components/ui';
import type { DrawnCard } from '@/decks';
import { downloadImage, inviteUrl, shareOut, shareWhatsApp } from '@/lib/invite';
import { useApp } from '@/lib/state';
import { yearBlessing } from '@/lib/yearForecast';
import { market } from '@/markets';
import { colors, fonts, space } from '@/theme';

const FILE = () => (market.id.startsWith('es') ? 'carta-de-2027-dona-lupe.jpg' : 'carta-de-2027-dona-cida.jpg');

/** Preview plus one-tap share / download for the 9:16 Carta de 2027. */
export function YearCardShare({ card, text }: { card: DrawnCard; text: string }) {
  const { ritual, profile } = useApp();
  const s = market.strings.year2027;
  const blessing = yearBlessing(text, s.blessingFallback);
  const [preview, setPreview] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let url: string | null = null;
    let cancel = false;
    (async () => {
      if (Platform.OS !== 'web') return;
      const { makeYearCardImage } = await import('@/lib/storyImage');
      const image = await makeYearCardImage({
        card,
        blessing,
        url: inviteUrl(ritual?.inviteCode, { name: profile.name }),
      });
      if (cancel || !image) return;
      url = URL.createObjectURL(image);
      setBlob(image);
      setPreview(url);
    })();
    return () => {
      cancel = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [card, blessing, ritual?.inviteCode, profile.name]);

  const payload = () => {
    const url = inviteUrl(ritual?.inviteCode, { name: profile.name });
    return { url, text: `${market.deckNames[card.key]} · ${s.cardKicker}\n\n${s.shareText}` };
  };

  const share = async () => {
    setBusy(true);
    setNote(null);
    const { url, text: shareText } = payload();
    let image = blob;
    if (!image && Platform.OS === 'web') {
      const { makeYearCardImage } = await import('@/lib/storyImage');
      image = await makeYearCardImage({ card, blessing, url });
    }
    const result = await shareOut(shareText, url, 'year2027', image);
    if (result === 'none' && image) {
      downloadImage(image, FILE());
      setNote(s.downloaded);
    } else if (result === 'copied') {
      if (image) downloadImage(image, FILE());
      setNote(image ? s.downloaded : market.strings.invite.copied);
    }
    setBusy(false);
  };

  const download = () => {
    if (!blob) return;
    downloadImage(blob, FILE());
    setNote(s.downloaded);
  };

  return (
    <Frame>
      <View style={{ alignItems: 'center', gap: space(3) }}>
        <Kicker>{s.cardKicker}</Kicker>
        <Heading size={26} style={{ textAlign: 'center' }}>{s.cardTitle}</Heading>
        {preview ? (
          <Image source={{ uri: preview }} style={styles.preview} resizeMode="contain" accessibilityLabel={s.cardTitle} />
        ) : (
          <View style={styles.preview} />
        )}
        <Text style={styles.blessing}>“{blessing}”</Text>
        <View style={{ alignSelf: 'stretch', gap: space(2) }}>
          <Button
            label={market.strings.invite.whatsapp}
            onPress={() => {
              const { url, text: shareText } = payload();
              shareWhatsApp(shareText, url, 'year2027');
            }}
          />
          <Button label={s.share} variant="secondary" onPress={share} loading={busy} />
          <Button label={s.download} variant="link" onPress={download} disabled={!blob} />
        </View>
        {note ? <Body muted italic style={{ textAlign: 'center' }}>{note}</Body> : null}
      </View>
    </Frame>
  );
}

const styles = StyleSheet.create({
  preview: {
    width: 198, height: 352, borderRadius: 4, borderWidth: 1, borderColor: colors.ink,
    backgroundColor: colors.paperDeep,
  },
  blessing: { fontFamily: fonts.displayItalic, fontSize: 20, lineHeight: 26, color: colors.ink, textAlign: 'center' },
});

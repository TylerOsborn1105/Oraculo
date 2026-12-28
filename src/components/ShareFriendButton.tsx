import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { Body, Button } from '@/components/ui';
import type { DrawnCard } from '@/decks';
import { friendCardName, friendShareUrl, shareFriend } from '@/lib/shareLoop';
import { market } from '@/markets';
import { space } from '@/theme';

/** Warm WhatsApp growth-loop button. The card image is a teaser only: name, line, domain. */
export function ShareFriendButton({
  cards,
  what,
}: {
  cards?: DrawnCard[] | null;
  what: string;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [pack, setPack] = useState<{ key: string; blob: Blob | null }>({ key: '', blob: null });
  const cardName = friendCardName(cards);
  const firstKey = cards?.[0]?.key ?? '';
  const reversed = !!cards?.[0]?.reversed;
  const genKey = `${cardName}|${firstKey}|${reversed ? 1 : 0}`;
  const image = pack.key === genKey ? pack.blob : null;

  useEffect(() => {
    let cancel = false;
    if (Platform.OS !== 'web') return;
    (async () => {
      const { makeFriendShareImage } = await import('@/lib/storyImage');
      const blob = await makeFriendShareImage({
        cardName,
        cardKey: firstKey || null,
        reversed,
        teaser: market.strings.invite.friendTeaser,
        url: friendShareUrl(),
      });
      if (!cancel) setPack({ key: genKey, blob });
    })();
    return () => { cancel = true; };
  }, [cardName, firstKey, reversed, genKey]);

  const onPress = async () => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    const result = await shareFriend({ cards, what, image });
    if (result === 'copied') setNote(market.strings.invite.friendCopied);
    setBusy(false);
  };

  return (
    <View style={{ gap: space(2) }}>
      <Button label={market.strings.invite.friendShare} onPress={onPress} loading={busy} />
      {note ? <Body muted italic style={{ textAlign: 'center' }}>{note}</Body> : null}
    </View>
  );
}

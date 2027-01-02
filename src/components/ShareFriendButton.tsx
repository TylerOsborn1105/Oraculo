import { useEffect, useState } from 'react';
import { Platform, View, useWindowDimensions } from 'react-native';
import { Body, Button } from '@/components/ui';
import type { DrawnCard } from '@/decks';
import { friendCardName, friendCardNames, friendShareUrl, shareFriend } from '@/lib/shareLoop';
import { market } from '@/markets';
import { space } from '@/theme';

/** Warm WhatsApp growth-loop button. The card image is a teaser only: name, line, domain. */
export function ShareFriendButton({
  cards,
  what,
  variant = 'primary',
}: {
  cards?: DrawnCard[] | null;
  what: string;
  variant?: 'primary' | 'secondary';
}) {
  const { width } = useWindowDimensions();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [pack, setPack] = useState<{ key: string; blob: Blob | null }>({ key: '', blob: null });
  const names = friendCardNames(cards);
  const namesKey = names.join('|');
  const cardName = friendCardName(cards);
  const firstKey = cards?.[0]?.key ?? '';
  const reversed = !!cards?.[0]?.reversed;
  const generic = !names.length;
  const genKey = `${cardName}|${firstKey}|${reversed ? 1 : 0}|${generic ? 1 : 0}`;
  const image = pack.key === genKey ? pack.blob : null;
  const compact = width < 400;
  // Keep the speech-bubble emoji on the same line as the last word, even when the label wraps.
  const label = market.strings.invite.friendShare.replace(/ (\S+)$/u, '\u00A0$1');

  useEffect(() => {
    let cancel = false;
    if (Platform.OS !== 'web') return;
    (async () => {
      const { makeFriendShareImage } = await import('@/lib/storyImage');
      const blob = await makeFriendShareImage({
        cardName,
        cardNames: namesKey ? namesKey.split('|') : [],
        cardKey: firstKey || null,
        reversed,
        teaser: market.strings.invite.friendTeaser,
        url: friendShareUrl(),
        generic,
      });
      if (!cancel) setPack({ key: genKey, blob });
    })();
    return () => { cancel = true; };
  }, [cardName, firstKey, reversed, genKey, generic, namesKey]);

  const onPress = async () => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    const result = await shareFriend({ cards, what, image });
    if (result === 'copied') setNote(market.strings.invite.friendCopied);
    if (result === 'copy_failed') setNote(market.strings.invite.friendCopyFail);
    setBusy(false);
  };

  return (
    <View style={{ gap: space(2) }}>
      <Button
        label={label}
        onPress={onPress}
        loading={busy}
        wrap
        compact={compact}
        variant={variant}
      />
      {note ? <Body muted italic style={{ textAlign: 'center' }}>{note}</Body> : null}
    </View>
  );
}

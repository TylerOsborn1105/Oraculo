import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { saveAddressPref } from '@/lib/api';
import type { Address } from '@/lib/profile';
import { useApp } from '@/lib/state';
import { track } from '@/lib/track';
import { market } from '@/markets';
import { colors, space } from '@/theme';
import { Body, Button, Choice, Heading } from './ui';

export const ADDRESS_ORDER: Address[] = ['f', 'm', 'n'];

/** The three options, in the persona's words. Shared by the one-time card and Ajustes. */
export function addressLabels(): Record<Address, string> {
  const a = market.strings.address;
  return { f: a.female, m: a.male, n: a.neutral };
}

/** Saves the choice on the phone and, best effort, on the profile so it survives a reinstall. */
export function useSetAddress() {
  const { updateProfile } = useApp();
  return async (a: Address, via: 'card' | 'settings' | 'dismiss') => {
    await updateProfile({ address: a, addressAsked: true });
    track('address_set', { a, via });
    await saveAddressPref(a);
  };
}

/**
 * One small, optional question shown under a reading, once. It never blocks the reading or the next step.
 * Showing it counts as asking, so it does not come back; a dismissal means Neutro and lives on in Ajustes.
 */
export function AddressCard() {
  const { profile, updateProfile } = useApp();
  const setAddress = useSetAddress();
  const a = market.strings.address;
  const [visible] = useState(() => !profile.addressAsked && !profile.address);
  const [chosen, setChosen] = useState<Address | null>(null);

  useEffect(() => {
    if (visible) {
      updateProfile({ addressAsked: true });
      track('address_shown');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!visible) return null;
  if (chosen) {
    return (
      <View style={styles.card}>
        <Body italic muted>{a.thanks[chosen]}</Body>
      </View>
    );
  }
  const labels = addressLabels();
  return (
    <View style={styles.card} accessibilityLabel={a.title}>
      <Heading size={22}>{a.title}</Heading>
      <Body muted italic>{a.hint}</Body>
      <View style={{ gap: space(2) }}>
        {ADDRESS_ORDER.map((k) => (
          <Choice
            key={k}
            label={labels[k]}
            onPress={() => {
              setChosen(k);
              setAddress(k, 'card');
            }}
          />
        ))}
      </View>
      <Button
        label={a.later}
        variant="link"
        onPress={() => {
          setChosen('n');
          setAddress('n', 'dismiss');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: space(3), borderTopWidth: 1, borderTopColor: colors.inkFaint, paddingTop: space(4) },
});

import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Text } from 'react-native';
import { Body, Button, Card, Screen, Title } from '@/components/ui';
import { deleteMyData } from '@/lib/api';
import { restore } from '@/lib/purchases';
import { useApp } from '@/lib/state';
import { market } from '@/markets';
import { colors } from '@/theme';

export default function Settings() {
  const s = market.strings.settings;
  const { refreshPremium } = useApp();
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <Screen>
      <Card>
        <Title>{s.disclaimerTitle}</Title>
        <Body>{s.disclaimer}</Body>
      </Card>
      <Button
        label={s.restore}
        variant="ghost"
        onPress={async () => {
          const ok = await restore();
          await refreshPremium();
          setMsg(ok ? market.strings.paywall.restored : market.strings.paywall.nothingToRestore);
        }}
      />
      {msg ? <Body muted center>{msg}</Body> : null}
      <Button label={s.privacy} variant="ghost" onPress={() => Linking.openURL(market.links.privacy)} />
      <Button label={s.terms} variant="ghost" onPress={() => Linking.openURL(market.links.terms)} />
      <Button
        label={confirmDelete ? s.deleteConfirm : s.deleteData}
        variant="ghost"
        onPress={async () => {
          if (!confirmDelete) return setConfirmDelete(true);
          const ok = await deleteMyData();
          setConfirmDelete(false);
          setMsg(ok ? s.deleted : market.strings.errors.generic);
        }}
      />
      <Text style={{ color: colors.muted, textAlign: 'center' }}>
        {s.version} {Constants.expoConfig?.version}
      </Text>
    </Screen>
  );
}

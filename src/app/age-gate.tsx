import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Body, Button, Screen, Title } from '@/components/ui';
import { useApp } from '@/lib/state';
import { market } from '@/markets';
import { colors } from '@/theme';

export default function AgeGate() {
  const { confirmAge } = useApp();
  const [denied, setDenied] = useState(false);
  const s = market.strings.ageGate;

  return (
    <Screen scroll={false}>
      <View style={{ flex: 1, justifyContent: 'center', gap: 20, paddingTop: 80 }}>
        <Text style={{ fontSize: 56, textAlign: 'center' }}>{market.persona.emoji}</Text>
        <Title>{s.title}</Title>
        <Body>{denied ? s.denied : s.body}</Body>
        {!denied && (
          <>
            <Button
              label={s.confirm}
              onPress={async () => {
                await confirmAge();
                router.replace('/');
              }}
            />
            <Button label={s.deny} variant="ghost" onPress={() => setDenied(true)} />
          </>
        )}
        <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center' }}>{market.persona.name} · {market.persona.title}</Text>
      </View>
    </Screen>
  );
}

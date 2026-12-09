import { router, Stack } from 'expo-router';
import { Body, Button, Heading, Screen } from '@/components/ui';
import { market } from '@/markets';

export default function NotFound() {
  const s = market.strings.notFound;
  return (
    <Screen edges={['top', 'bottom']}>
      <Stack.Screen options={{ title: s.title, headerShown: false }} />
      <Heading>{s.title}</Heading>
      <Body>{s.body}</Body>
      <Button label={s.home} onPress={() => router.replace('/')} />
    </Screen>
  );
}

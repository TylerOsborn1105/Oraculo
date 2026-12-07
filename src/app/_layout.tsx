import { Redirect, Stack, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppStateProvider, useApp } from '@/lib/state';
import { market } from '@/markets';
import { colors, serif } from '@/theme';

function Gate() {
  const { loading, ageOk } = useApp();
  const segments = useSegments();

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.gold} />
      </View>
    );
  }
  if (!ageOk && segments[0] !== 'age-gate') return <Redirect href="/age-gate" />;

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.gold,
        headerTitleStyle: { fontFamily: serif },
        contentStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
      }}
    >
      <Stack.Screen name="index" options={{ title: market.persona.name }} />
      <Stack.Screen name="age-gate" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="ask" options={{ title: market.strings.ask.title }} />
      <Stack.Screen name="special/[id]" options={{ title: '' }} />
      <Stack.Screen name="paywall" options={{ presentation: 'modal', headerShown: false }} />
      <Stack.Screen name="settings" options={{ title: market.strings.settings.title }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppStateProvider>
        <StatusBar style="light" />
        <Gate />
      </AppStateProvider>
    </SafeAreaProvider>
  );
}

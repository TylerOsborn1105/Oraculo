import '@/lib/pwa';
import { Redirect, Stack, router, useSegments, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Body, Button, HeaderPaper, Heading, Paper, Screen } from '@/components/ui';
import { useAppFonts } from '@/lib/fonts';
import { isCompGrantedNotice } from '@/lib/premiumComp';
import { AppStateProvider, useApp } from '@/lib/state';
import { market } from '@/markets';
import { colors, fonts } from '@/theme';

/** Async route chunks can fail offline; keep a paper screen instead of a blank one. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const chunkFailed = /AsyncRequireError|Loading module|chunk|dynamically imported|Failed to fetch|Importing a module/i.test(`${error?.name ?? ''} ${error?.message ?? ''}`);
  const offline = (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.onLine === false) || chunkFailed;
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const again = () => retry();
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [retry]);
  return (
    <Screen edges={['top', 'bottom']}>
      <Heading>{market.persona.name}</Heading>
      <Body>{offline ? market.strings.errors.network : market.strings.errors.generic}</Body>
      <Button label={market.strings.errors.retry} onPress={retry} />
    </Screen>
  );
}

function CompBanner() {
  const { compNotice, dismissCompNotice } = useApp();
  if (Platform.OS !== 'web' || !compNotice) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={compNotice}
      onPress={dismissCompNotice}
      style={{ paddingVertical: 10, paddingHorizontal: 20, backgroundColor: colors.paperDeep }}
    >
      <Text style={{ fontFamily: fonts.bodyItalic, fontSize: 18, lineHeight: 24, textAlign: 'center', color: isCompGrantedNotice(compNotice) ? colors.oxblood : colors.danger }}>
        {compNotice}
      </Text>
    </Pressable>
  );
}

function Gate() {
  const { loading, profile, goalPending, premium } = useApp();
  const segments = useSegments();
  // Once the navigator is up, keep it mounted. Swapping it for a Redirect when onboarding
  // finishes (or when the segment flickers) used to throw away the reading and land on home.
  const [stackHeld, setStackHeld] = useState(false);

  if (loading) {
    return (
      <Paper>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.oxblood} />
        </View>
      </Paper>
    );
  }
  const top: string | undefined = segments[0];
  const inOnboarding = top === 'onboarding' || top === 'paywall' || top === 'goal';
  // `*not-found` is the web form of the unmatched route. Typed routes only name `+not-found`.
  const unmatched = top === '+not-found' || (top as string | undefined) === '*not-found';
  const holdStack = profile.onboarded || inOnboarding || unmatched;
  if (holdStack && !stackHeld) setStackHeld(true);
  const sendToOnboarding = !profile.onboarded && !inOnboarding && !unmatched;
  const sendToGoal = profile.onboarded && goalPending && !premium && top !== 'goal' && top !== 'paywall' && !unmatched;

  const stack = (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.paper },
        headerBackground: () => <HeaderPaper />,
        headerTintColor: colors.ink,
        headerTitleStyle: { fontFamily: fonts.display, fontSize: 22 },
        contentStyle: { backgroundColor: colors.paper },
        headerShadowVisible: false,
        headerLeft: ({ canGoBack, tintColor }) => (canGoBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={market.id === 'es-MX' ? 'Atrás' : 'Voltar'}
            onPress={() => router.back()}
            style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={{ color: tintColor ?? colors.ink, fontSize: 28, lineHeight: 32 }}>‹</Text>
          </Pressable>
        ) : null),
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="goal" options={{ headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="ask" options={{ title: market.strings.ask.title }} />
      <Stack.Screen name="special/[id]" options={{ title: '' }} />
      <Stack.Screen name="previsao-2027" options={{ title: '' }} />
      <Stack.Screen name="prediccion-2027" options={{ title: '' }} />
      <Stack.Screen name="lectura-2027" options={{ title: '' }} />
      <Stack.Screen name="carta-2027" options={{ title: '' }} />
      <Stack.Screen name="carta-de-2027" options={{ title: '' }} />
      <Stack.Screen name="paywall" options={{ presentation: 'modal', headerShown: false }} />
      <Stack.Screen name="settings" options={{ title: market.strings.settings.title }} />
      <Stack.Screen name="diary" options={{ title: '' }} />
      <Stack.Screen name="arcanos" options={{ title: '' }} />
      <Stack.Screen name="+not-found" options={{ headerShown: false }} />
    </Stack>
  );

  const gate = !stackHeld ? (
    <Redirect href="/onboarding" />
  ) : (
    <>
      {stack}
      {sendToOnboarding ? <Redirect href="/onboarding" /> : null}
      {sendToGoal ? <Redirect href="/goal" /> : null}
    </>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.paper }}>
      <CompBanner />
      <View style={{ flex: 1 }}>{gate}</View>
    </View>
  );
}

export default function RootLayout() {
  const fontsReady = useAppFonts();
  if (!fontsReady) return <Paper>{null}</Paper>;

  return (
    <SafeAreaProvider>
      <AppStateProvider>
        <StatusBar style="dark" />
        <Gate />
      </AppStateProvider>
    </SafeAreaProvider>
  );
}

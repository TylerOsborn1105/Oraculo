import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Body, Button, Hairline, Heading, Screen } from '@/components/ui';
import { deleteMyData } from '@/lib/api';
import { askPermission, cancelDaily, scheduleDaily } from '@/lib/notifications';
import { restore } from '@/lib/purchases';
import { InstallSheet, useInstall } from '@/components/Banners';
import { promptInstall } from '@/lib/pwa';
import { disablePush, enablePush, pushState, type PushState } from '@/lib/webpush';
import { openBillingPortal } from '@/lib/webBilling';
import { useApp } from '@/lib/state';
import { market } from '@/markets';
import { colors, fonts, space } from '@/theme';

export default function Settings() {
  const s = market.strings.settings;
  const { profile, premium, updateProfile, refreshPremium } = useApp();
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const install = useInstall();
  const [webPush, setWebPush] = useState<PushState | null>(null);
  useEffect(() => {
    pushState().then(setWebPush);
  }, []);
  const [installSheet, setInstallSheet] = useState(false);

  const toggleNotifications = async () => {
    if (profile.notifications) {
      await cancelDaily();
      await updateProfile({ notifications: false });
    } else {
      const ok = await askPermission();
      if (ok) await scheduleDaily(profile.name);
      await updateProfile({ notifications: ok });
    }
  };

  return (
    <Screen>
      <Heading size={26}>{s.disclaimerTitle}</Heading>
      <Body>{s.disclaimer}</Body>
      <Body>{s.support}</Body>
      <Hairline />

      {Platform.OS !== 'web' ? (
        <Row label={s.notifications} value={profile.notifications ? s.notificationsOn : s.notificationsOff} onPress={toggleNotifications} />
      ) : webPush !== 'unsupported' && webPush !== null ? (
        <Row
          label={s.notifications}
          value={webPush === 'on' ? s.notificationsOn : s.notificationsOff}
          onPress={async () => {
            if (webPush === 'on') {
              await disablePush();
              setWebPush('off');
            } else if (webPush === 'install-first') {
              setMsg(market.strings.push.iosFirst);
              setInstallSheet(true);
            } else {
              const st = await enablePush('settings');
              setWebPush(st);
              if (st === 'denied') setMsg(market.strings.push.denied);
            }
          }}
        />
      ) : null}
      <Row
        label={s.manage}
        onPress={async () => {
          if (!premium) {
            setMsg(s.noSubscription);
            return;
          }
          if (Platform.OS === 'web') {
            if (!(await openBillingPortal())) setMsg(market.strings.paywall.nothingToRestore);
          } else {
            Linking.openURL('https://play.google.com/store/account/subscriptions');
          }
        }}
      />
      {msg === s.noSubscription ? (
        <View style={{ gap: space(1) }}>
          <Body>{s.noSubscription}</Body>
          <Button label={s.seePremium} variant="link" onPress={() => router.push('/paywall')} />
        </View>
      ) : null}
      {Platform.OS !== 'web' ? (
        <Row
          label={s.restore}
          onPress={async () => {
            const ok = await restore();
            await refreshPremium();
            setMsg(ok ? market.strings.paywall.restored : market.strings.paywall.nothingToRestore);
          }}
        />
      ) : null}
      {install.mode ? (
        <Row
          label={market.strings.install.settings}
          onPress={async () => {
            if (install.mode === 'prompt') {
              await promptInstall();
              install.refresh();
            } else setInstallSheet(true);
          }}
        />
      ) : null}
      <InstallSheet mode={install.mode} visible={installSheet} onClose={() => setInstallSheet(false)} />
      <Row label={s.privacy} onPress={() => Linking.openURL(market.links.privacy)} />
      <Row label={s.terms} onPress={() => Linking.openURL(market.links.terms)} />
      {msg && msg !== s.noSubscription ? <Body muted italic>{msg}</Body> : null}

      <Hairline />
      <Button
        label={confirmDelete ? s.deleteConfirm : s.deleteData}
        variant="link"
        onPress={async () => {
          if (!confirmDelete) return setConfirmDelete(true);
          const ok = await deleteMyData();
          setConfirmDelete(false);
          if (ok) await updateProfile({ onboarded: false, name: undefined, birthDate: undefined, focus: undefined, relationship: undefined });
          setMsg(ok ? s.deleted : market.strings.errors.generic);
        }}
      />
      <Text style={styles.version}>
        {s.version} {Constants.expoConfig?.version}
      </Text>
    </Screen>
  );
}

function Row({ label, value, onPress }: { label: string; value?: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={{ flexDirection: 'row', gap: space(2), alignItems: 'center' }}>
        {value ? <Text style={styles.rowValue}>{value}</Text> : null}
        <Text style={styles.chev}>›</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: space(3) },
  rowLabel: { fontFamily: fonts.body, fontSize: 19, color: colors.ink },
  rowValue: { fontFamily: fonts.bodyItalic, fontSize: 17, color: colors.inkSoft },
  chev: { fontFamily: fonts.body, fontSize: 24, color: colors.inkFaint },
  version: { fontFamily: fonts.body, color: colors.inkFaint, textAlign: 'center', fontSize: 14 },
});

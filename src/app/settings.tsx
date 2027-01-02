import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ADDRESS_ORDER, addressLabels, useSetAddress } from '@/components/AddressCard';
import { Body, Button, Choice, Hairline, Heading, Screen } from '@/components/ui';
import { deleteMyData } from '@/lib/api';
import { askPermission, cancelDaily, scheduleDaily } from '@/lib/notifications';
import { restore } from '@/lib/purchases';
import { InstallSheet, useInstall } from '@/components/Banners';
import { TransferCode } from '@/components/TransferCode';
import { promptInstall } from '@/lib/pwa';
import { disablePush, enablePush, pushState, type PushState } from '@/lib/webpush';
import { redeemPremiumCode } from '@/lib/premiumComp';
import { invalidateWebStatus, openBillingPortal } from '@/lib/webBilling';
import { useApp } from '@/lib/state';
import { supportLine } from '@/lib/crisisCopy';
import { useUsVisitor } from '@/lib/visitorCountry';
import { market } from '@/markets';
import { colors, fonts, space } from '@/theme';

export default function Settings() {
  const s = market.strings.settings;
  useUsVisitor();
  const { profile, premium, updateProfile, refreshPremium } = useApp();
  const [msg, setMsg] = useState<string | null>(null);
  const [compMsg, setCompMsg] = useState<string | null>(null);
  const [compCode, setCompCode] = useState('');
  const [compBusy, setCompBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const install = useInstall();
  const setAddress = useSetAddress();
  const [addressOpen, setAddressOpen] = useState(false);
  const [webPush, setWebPush] = useState<PushState | null>(null);
  useEffect(() => {
    pushState().then(setWebPush);
  }, []);
  const [installSheet, setInstallSheet] = useState(false);

  const submitComp = async () => {
    if (compBusy || !compCode.trim()) return;
    setCompBusy(true);
    try {
      const result = await redeemPremiumCode(compCode);
      setCompMsg(result.message);
      if (result.ok) {
        setCompCode('');
        invalidateWebStatus();
        await refreshPremium();
      }
    } catch {
      setCompMsg(market.strings.errors.generic);
    } finally {
      setCompBusy(false);
    }
  };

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
      <Body>{supportLine()}</Body>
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
      <Row label={market.strings.address.settings} value={market.strings.address.values[profile.address ?? 'n']} onPress={() => setAddressOpen(!addressOpen)} />
      {addressOpen ? (
        <View style={{ gap: space(2), paddingBottom: space(2) }}>
          <Body muted italic>{market.strings.address.hint}</Body>
          {ADDRESS_ORDER.map((k) => (
            <Choice
              key={k}
              label={addressLabels()[k]}
              selected={(profile.address ?? 'n') === k}
              onPress={async () => {
                await setAddress(k, 'settings');
                setAddressOpen(false);
              }}
            />
          ))}
        </View>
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
      <View style={styles.comp}>
        <Text style={styles.rowLabel}>{market.id === 'es-MX' ? 'Tengo un código' : 'Tenho um código'}</Text>
        <View style={styles.compRow}>
          <TextInput
            value={compCode}
            onChangeText={setCompCode}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            placeholder={market.id === 'es-MX' ? 'Pega tu código' : 'Cole seu código'}
            placeholderTextColor={colors.inkFaint}
            style={styles.compInput}
            editable={!compBusy}
            accessibilityLabel={market.id === 'es-MX' ? 'Tengo un código' : 'Tenho um código'}
            onSubmitEditing={submitComp}
          />
          <Pressable accessibilityRole="button" onPress={submitComp} disabled={compBusy || !compCode.trim()} hitSlop={8} style={styles.compHit}>
            <Text style={[styles.compGo, (compBusy || !compCode.trim()) && { opacity: 0.4 }]}>{compBusy ? '…' : 'Usar'}</Text>
          </Pressable>
        </View>
      </View>
      {compMsg ? <Body italic style={{ color: colors.oxblood }}>{compMsg}</Body> : null}
      {Platform.OS === 'web' ? <TransferCode /> : null}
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
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: space(3), minHeight: 44 },
  rowLabel: { fontFamily: fonts.body, fontSize: 19, color: colors.ink },
  rowValue: { fontFamily: fonts.bodyItalic, fontSize: 17, color: colors.inkSoft },
  chev: { fontFamily: fonts.body, fontSize: 24, color: colors.inkFaint },
  version: { fontFamily: fonts.body, color: colors.inkFaint, textAlign: 'center', fontSize: 14 },
  comp: { gap: space(2), paddingVertical: space(2) },
  compRow: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  compInput: {
    flex: 1, fontFamily: fonts.body, fontSize: 18, color: colors.ink,
    borderBottomWidth: 1, borderBottomColor: colors.ink, paddingVertical: space(2),
  },
  compGo: { fontFamily: fonts.body, fontSize: 18, color: colors.oxblood },
  compHit: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' },
});

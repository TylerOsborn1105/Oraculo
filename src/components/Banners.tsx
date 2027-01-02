import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { cardByKey } from '@/decks';
import { hasCompletedReading, installSnoozed, snoozeInstall } from '@/lib/installGate';
import { chromeIntentUrl, installHandoffUrl, installMode, isAndroid, onInstallAvailable, promptInstall, type InstallMode } from '@/lib/pwa';
import { enablePush, pushState, shouldAsk, snoozeAsk, type PushState } from '@/lib/webpush';
import { reportPwaInstall } from '@/lib/api';
import { askPermission, scheduleDaily } from '@/lib/notifications';
import { useApp } from '@/lib/state';
import { track } from '@/lib/track';
import { getTransferCode } from '@/lib/webBilling';
import { market } from '@/markets';
import { colors, fonts, lift, radius, space } from '@/theme';
import { Body, Button, Heading } from './ui';

const ICON = market.id === 'es-MX' ? require('../../assets/dona-lupe-mark.png') : require('../../assets/icon-mark.png');

// ---------- Seasons ----------

function mmdd(d: Date) {
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function inWindow(today: string, from: string, to: string) {
  return from <= to ? today >= from && today <= to : today >= from || today <= to;
}

/** Gregorian Easter (Anonymous algorithm). Carnaval Tuesday is 47 days before it. */
function easter(y: number) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, month - 1, day);
}

const atMidnight = (y: number, m: number, d: number) => new Date(y, m, d).getTime();

/** Moving holidays: Carnaval (12 days before through Ash Wednesday) and Dia das Mães (May 1 to 2nd Sunday of May). */
function inRule(rule: 'carnaval' | 'maes', now: Date) {
  const y = now.getFullYear();
  const t = atMidnight(y, now.getMonth(), now.getDate());
  if (rule === 'carnaval') {
    const e = easter(y); // calendar arithmetic via setDate-style constructor, so DST can't shift a day
    return t >= atMidnight(y, e.getMonth(), e.getDate() - 58) && t <= atMidnight(y, e.getMonth(), e.getDate() - 46);
  }
  const firstSunday = 1 + ((7 - new Date(y, 4, 1).getDay()) % 7);
  return t >= atMidnight(y, 4, 1) && t <= atMidnight(y, 4, firstSunday + 7);
}

/** Within a week either side of the birthday (ignoring the year). */
function nearBirthday(iso?: string) {
  if (!iso) return false;
  const [, m, d] = iso.split('-').map(Number);
  const now = new Date();
  for (const y of [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1]) {
    const diff = (new Date(y, m - 1, d).getTime() - now.getTime()) / 86400000;
    if (diff > -7 && diff < 7) return true;
  }
  return false;
}

/** The one seasonal card to show today: the person's birthday wins, then the calendar. */
export function SeasonBanner({ name, birthDate }: { name?: string; birthDate?: string }) {
  const now = new Date();
  const year = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();
  let item: { id: string; specialId?: string; question?: string; cardKey?: string; kicker: string; title: string; body: string } | undefined;
  if (nearBirthday(birthDate)) {
    const b = market.strings.birthday;
    item = { id: 'birthday', specialId: 'ano', kicker: b.kicker, title: b.title(name?.split(' ')[0]), body: b.body };
  } else {
    const s = market.seasons.find((x) => (x.rule ? inRule(x.rule, now) : x.from && x.to && inWindow(mmdd(now), x.from, x.to)));
    // The dedicated 2027 forecast card covers the New Year window, so the older virada banner stays off.
    if (s && s.id !== 'virada') item = { ...s, title: s.title.replace('{year}', String(year)) };
  }
  if (!item) return null;
  const sp = item.specialId ? market.specials.find((x) => x.id === item.specialId) : undefined;
  // Question-only seasons (Dia das Mães) show The Empress, the mother card.
  const thumb = cardByKey(sp ? sp.cardKey : item.cardKey ?? 'major_03');
  return (
    <Pressable
      onPress={() => {
        track('season_tap', { id: item.id });
        if (item.specialId) router.push({ pathname: '/special/[id]', params: { id: item.specialId } });
        else router.push({ pathname: '/ask', params: { q: item.question ?? '' } });
      }}
      style={({ pressed }) => [styles.season, pressed && { opacity: 0.85 }]}
    >
      {thumb ? <Image source={thumb.image} style={styles.seasonThumb} contentFit="cover" /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.seasonKicker}>{item.kicker.toUpperCase()}</Text>
        <Text style={styles.seasonTitle}>{item.title}</Text>
        <Text style={styles.seasonBody}>{item.body}</Text>
      </View>
      <Text style={styles.chev}>›</Text>
    </Pressable>
  );
}

// ---------- Add to home screen ----------

export function useInstall() {
  const [mode, setMode] = useState<InstallMode>(installMode());
  useEffect(() => onInstallAvailable(() => setMode(installMode())), []);
  return { mode, refresh: () => setMode(installMode()) };
}

/** Steps sheet (iPhone, Android menu, or "open in your browser" for Instagram/TikTok). */
export function InstallSheet({ mode, visible, onClose }: { mode: InstallMode; visible: boolean; onClose: () => void }) {
  const t = market.strings.install;
  const [copied, setCopied] = useState(false);
  const inApp = mode === 'inapp';
  const androidInApp = inApp && isAndroid();
  // Fetched ahead: iOS only lets the copy happen straight from the tap, not after a network wait.
  const [transfer, setTransfer] = useState<string | null>(null);
  useEffect(() => {
    if (visible && inApp) getTransferCode().then(setTransfer).catch(() => {});
  }, [visible, inApp]);
  const steps = inApp ? t.inAppSteps : mode === 'ios' ? t.iosSteps : t.androidSteps;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <Heading size={26} style={{ textAlign: 'center' }}>{inApp ? t.inAppTitle : t.title}</Heading>
          {androidInApp ? <Body style={{ textAlign: 'center' }}>{t.openInChromeHint}</Body> : null}
          {steps.map((step, i) => (
            <View key={i} style={styles.step}>
              <View style={styles.stepNum}><Text style={styles.stepNumText}>{i + 1}</Text></View>
              <Body style={{ flex: 1 }}>{step}</Body>
            </View>
          ))}
          {androidInApp ? (
            <Button
              label={t.openInChrome}
              onPress={() => {
                try {
                  const url = installHandoffUrl(transfer);
                  if (url) window.location.href = chromeIntentUrl(url);
                } catch {
                  /* ignore */
                }
              }}
            />
          ) : null}
          {inApp ? (
            <Button
              label={copied ? t.copied : t.copyLink}
              variant="secondary"
              onPress={async () => {
                try {
                  // Keep the creator's code on the link, so the move to the real browser stays attributed.
                  // …and her transfer code, so what she bought here follows her (redeemed on arrival).
                  await navigator.clipboard.writeText(installHandoffUrl(transfer));
                  setCopied(true);
                } catch {
                  /* ignore */
                }
              }}
            />
          ) : null}
          <Button label="OK" variant={androidInApp ? 'secondary' : 'primary'} onPress={onClose} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** Big, obvious banner on home until the app is on the home screen (snoozes 3 days when dismissed). */
export function InstallBanner({ ready = false }: { ready?: boolean }) {
  const t = market.strings.install;
  const { mode, refresh } = useInstall();
  const [hidden, setHidden] = useState(true);
  const [hadReading, setHadReading] = useState(false);
  const [sheet, setSheet] = useState(false);

  useEffect(() => {
    let cancel = false;
    Promise.all([installSnoozed(), hasCompletedReading()]).then(([snoozed, done]) => {
      if (cancel) return;
      setHidden(snoozed);
      setHadReading(done);
    }).catch(() => {
      if (!cancel) setHidden(false);
    });
    return () => { cancel = true; };
  }, [ready]);

  if (!mode || hidden || !(ready || hadReading)) return null;

  const install = async () => {
    track('install_tap', { mode });
    if (mode === 'prompt') {
      const ok = await promptInstall();
      track('install_result', { ok });
      if (ok) await reportPwaInstall().catch(() => null);
      refresh();
      return;
    }
    setSheet(true);
  };

  return (
    <View style={styles.install}>
      <View style={{ flexDirection: 'row', gap: space(3), alignItems: 'center' }}>
        {/* The icon she'll see on her home screen. */}
        <Image source={ICON} style={styles.icon} contentFit="cover" />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.installTitle}>{t.title}</Text>
          <Text style={styles.installBody}>{t.body}</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: space(3), alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Button label={t.now} onPress={install} />
        </View>
        <Pressable
          hitSlop={10}
          onPress={() => {
            snoozeInstall();
            setHidden(true);
          }}
          style={styles.laterHit}
        >
          <Text style={styles.later}>{t.later}</Text>
        </Pressable>
      </View>
      <InstallSheet mode={mode} visible={sheet} onClose={() => setSheet(false)} />
    </View>
  );
}


// ---------- "Shall I remind you?" (web push) ----------

/** Shown right after the daily card is revealed: the moment people most want tomorrow's. */
export function NotifyCard({ moment = 'daily' }: { moment?: 'daily' | 'reading' }) {
  const t = market.strings.push;
  const [state, setState] = useState<PushState | null>(null);
  const [ask, setAsk] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const { mode } = useInstall();
  const title = moment === 'reading' ? t.afterReadingTitle : t.afterDailyTitle;
  const body = moment === 'reading' ? t.afterReadingBody : t.afterDailyBody;

  useEffect(() => {
    Promise.all([pushState(), shouldAsk()]).then(([st, ok]) => {
      setState(st);
      // iPhone Safari cannot subscribe until the site is on the home screen. Show the short guide
      // here instead of staying silent. A "not now" hides it for the rest of the day.
      setAsk(ok && (st === 'off' || st === 'install-first'));
    });
  }, []);

  if (done) return <Body muted italic style={{ textAlign: 'center' }}>{done}</Body>;
  if (!ask || !state) return null;

  const installFirst = state === 'install-first';
  const yes = async () => {
    if (installFirst) return setSheet(true);
    const st = await enablePush(moment === 'reading' ? 'reading' : 'daily');
    setState(st);
    if (st === 'on') setDone(t.enabled);
    else if (st === 'denied') setDone(t.denied);
    else setAsk(false);
  };

  return (
    <View style={styles.notify}>
      <Text style={styles.installTitle}>{installFirst ? t.iosGuideTitle : title}</Text>
      <Text style={styles.installBody}>{installFirst ? t.iosGuideBody : body}</Text>
      <View style={{ flexDirection: 'row', gap: space(3), alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Button label={installFirst ? market.strings.install.now : t.yes} onPress={yes} />
        </View>
        <Pressable hitSlop={10} onPress={() => { snoozeAsk(); setAsk(false); }} style={styles.laterHit}>
          <Text style={styles.later}>{t.later}</Text>
        </Pressable>
      </View>
      <InstallSheet mode={mode ?? 'ios'} visible={sheet} onClose={() => setSheet(false)} />
    </View>
  );
}

/** After the daily card, on the web or in the native app. A dismissal lasts the rest of the local day. */
export function ReminderPrompt({ moment = 'daily' }: { moment?: 'daily' | 'reading' }) {
  const t = market.strings.push;
  const { profile, updateProfile } = useApp();
  const [ask, setAsk] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const title = moment === 'reading' ? t.afterReadingTitle : t.afterDailyTitle;
  const body = moment === 'reading' ? t.afterReadingBody : t.afterDailyBody;

  useEffect(() => {
    if (Platform.OS === 'web') return;
    shouldAsk().then((ok) => setAsk(ok && !profile.notifications));
  }, [profile.notifications]);

  if (Platform.OS === 'web') return <NotifyCard moment={moment} />;
  if (done) return <Body muted italic style={{ textAlign: 'center' }}>{done}</Body>;
  if (!ask) return null;

  return (
    <View style={styles.notify}>
      <Text style={styles.installTitle}>{title}</Text>
      <Text style={styles.installBody}>{body}</Text>
      <View style={{ flexDirection: 'row', gap: space(3), alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Button
            label={t.yes}
            onPress={async () => {
              const ok = await askPermission();
              await updateProfile({ notifications: ok });
              if (ok) await scheduleDaily(profile.name);
              else await snoozeAsk();
              setDone(ok ? t.enabled : t.denied);
              setAsk(false);
            }}
          />
        </View>
        <Pressable hitSlop={10} onPress={() => { snoozeAsk(); setAsk(false); }} style={styles.laterHit}>
          <Text style={styles.later}>{t.later}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  notify: { gap: space(3), padding: space(4), borderRadius: radius, borderWidth: 1, borderColor: colors.ink, backgroundColor: 'rgba(233,221,200,0.78)' },
  season: {
    flexDirection: 'row', alignItems: 'center', gap: space(4), padding: space(3),
    backgroundColor: colors.ink, borderRadius: radius,
  },
  seasonThumb: { width: 58, height: 58 * 1.68, borderRadius: 3 },
  seasonKicker: { fontFamily: fonts.caps, color: colors.brass, fontSize: 13, letterSpacing: 1.4 },
  seasonTitle: { fontFamily: fonts.display, color: colors.paper, fontSize: 22, lineHeight: 26 },
  seasonBody: { fontFamily: fonts.body, color: colors.paperEdge, fontSize: 15, lineHeight: 20 },
  chev: { fontFamily: fonts.body, fontSize: 28, color: colors.paperEdge },
  install: {
    gap: space(3), padding: space(4), borderRadius: radius, borderWidth: 1, borderColor: colors.oxblood,
    backgroundColor: 'rgba(126,42,38,0.06)',
  },
  icon: { width: 52, height: 52, borderRadius: 12 },
  installTitle: { fontFamily: fonts.display, fontSize: 21, color: colors.ink },
  installBody: { fontFamily: fonts.body, fontSize: 15, color: colors.inkSoft, lineHeight: 20 },
  later: { fontFamily: fonts.bodyItalic, fontSize: 16, color: colors.inkSoft, textDecorationLine: 'underline' },
  laterHit: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  backdrop: { flex: 1, backgroundColor: 'rgba(33,27,23,0.6)', justifyContent: 'center', padding: space(5) },
  sheet: {
    backgroundColor: '#FBF6EE', borderRadius: radius, borderWidth: 1, borderColor: colors.ink, padding: space(6),
    gap: space(4), width: '100%', maxWidth: 460, alignSelf: 'center', ...lift.sheet,
  },
  step: { flexDirection: 'row', gap: space(3), alignItems: 'flex-start' },
  stepNum: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.oxblood, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  stepNumText: { fontFamily: fonts.caps, color: colors.paper, fontSize: 15 },
});

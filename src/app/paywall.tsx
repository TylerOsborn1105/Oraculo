import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Body, Button, Screen, Title } from '@/components/ui';
import { buyPlan, getPlans, restore, type Plan } from '@/lib/purchases';
import { useApp } from '@/lib/state';
import { market } from '@/markets';
import { colors, radius, space } from '@/theme';

export default function Paywall() {
  const s = market.strings.paywall;
  const { refreshPremium } = useApp();
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [selected, setSelected] = useState<Plan['id']>('yearly');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    getPlans().then((p) => {
      setPlans(p);
      if (p.length && !p.find((x) => x.id === 'yearly')) setSelected(p[0].id);
    });
  }, []);

  const buy = async () => {
    const plan = plans?.find((p) => p.id === selected);
    if (!plan) return setMsg(s.unavailable);
    setBusy(true);
    const ok = await buyPlan(plan);
    setBusy(false);
    if (ok) {
      await refreshPremium();
      router.back();
    }
  };

  const doRestore = async () => {
    setBusy(true);
    const ok = await restore();
    await refreshPremium();
    setBusy(false);
    setMsg(ok ? s.restored : s.nothingToRestore);
    if (ok) router.back();
  };

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: space(2), marginTop: space(8) }}>
        <Text style={{ fontSize: 52 }}>{market.persona.emoji}</Text>
        <Title>{s.title}</Title>
        <Body muted center>{s.subtitle}</Body>
      </View>
      <View style={{ gap: space(2) }}>
        {s.bullets.map((b) => (
          <Text key={b} style={styles.bullet}>✦  {b}</Text>
        ))}
      </View>
      {plans === null ? null : plans.length === 0 ? (
        <Body muted center>{s.unavailable}</Body>
      ) : (
        <View style={{ gap: space(3) }}>
          {plans.map((p) => (
            <Pressable key={p.id} onPress={() => setSelected(p.id)} style={[styles.plan, selected === p.id && styles.planOn]}>
              <View>
                <Text style={styles.planName}>{p.id === 'yearly' ? s.yearly : s.monthly}</Text>
                {p.id === 'yearly' ? <Text style={styles.best}>{s.bestValue}</Text> : null}
              </View>
              <Text style={styles.planPrice}>{p.price}</Text>
            </Pressable>
          ))}
          <Button label={s.title} onPress={buy} loading={busy} />
        </View>
      )}
      {msg ? <Body muted center>{msg}</Body> : null}
      <Button label={s.restore} variant="ghost" onPress={doRestore} disabled={busy} />
      <Button label={s.close} variant="ghost" onPress={() => router.back()} />
      <Text style={styles.legal}>{s.legal}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  bullet: { color: colors.text, fontSize: 16, lineHeight: 24 },
  plan: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: space(4),
    borderRadius: radius.md, borderWidth: 1, borderColor: '#3a2c5e', backgroundColor: colors.surface,
  },
  planOn: { borderColor: colors.gold, borderWidth: 2 },
  planName: { color: colors.text, fontSize: 17, fontWeight: '700' },
  best: { color: colors.gold, fontSize: 12, marginTop: 2 },
  planPrice: { color: colors.text, fontSize: 17 },
  legal: { color: colors.muted, fontSize: 12, textAlign: 'center', lineHeight: 18 },
});

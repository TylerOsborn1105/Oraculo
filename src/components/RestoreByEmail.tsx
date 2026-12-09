import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useApp } from '@/lib/state';
import { restoreConfirm, restoreStart } from '@/lib/webBilling';
import { market } from '@/markets';
import { colors, fonts, space } from '@/theme';
import { Body } from './ui';

const T = {
  'pt-BR': {
    title: 'Já paguei em outro navegador',
    hint: 'Digite o e-mail que você usou no pagamento. Eu mando um código para ele.',
    email: 'seu@email.com', code: 'Código de 6 números', send: 'Enviar', confirm: 'Confirmar',
    sent: 'Se houver uma compra com esse e-mail, o código chega em instantes. Olhe também o spam.',
    ok: 'Pronto, minha flor: seu Premium está aqui.', okNone: 'Código certo, mas não achei Premium ativo nesse e-mail.',
    bad: 'Código errado. Confira e tente de novo.', expired: 'Esse código venceu. Peça outro.',
    rate: 'Muitos pedidos. Tente de novo daqui a uma hora.', badEmail: 'Esse e-mail não parece certo.',
    error: 'Não consegui agora. Tente de novo em alguns minutos.',
  },
  'es-MX': {
    title: 'Ya pagué en otro navegador',
    hint: 'Escribe el correo con el que pagaste. Te mando un código.',
    email: 'tu@correo.com', code: 'Código de 6 números', send: 'Enviar', confirm: 'Confirmar',
    sent: 'Si hay una compra con ese correo, el código llega en un momento. Revisa también el spam.',
    ok: 'Listo, corazón: tu Premium está aquí.', okNone: 'Código correcto, pero no encontré Premium activo con ese correo.',
    bad: 'Código incorrecto. Revísalo e inténtalo otra vez.', expired: 'Ese código venció. Pide otro.',
    rate: 'Demasiados intentos. Inténtalo en una hora.', badEmail: 'Ese correo no parece correcto.',
    error: 'No pude ahora. Inténtalo en unos minutos.',
  },
};

/** Web purchases live on one browser's anonymous account; this moves them to the browser she's using now. */
export function RestoreByEmail() {
  const t = T[market.id as keyof typeof T] ?? T['pt-BR'];
  const { refreshPremium } = useApp();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [stage, setStage] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const send = async () => {
    if (busy || !email.trim()) return;
    setBusy(true);
    const r = await restoreStart(email.trim());
    setBusy(false);
    if (r === 'sent') {
      setStage('code');
      setMsg(t.sent);
    } else setMsg(r === 'rate' ? t.rate : r === 'bad_email' ? t.badEmail : t.error);
  };

  const confirm = async () => {
    if (busy || code.replace(/\D/g, '').length !== 6) return;
    setBusy(true);
    const r = await restoreConfirm(email.trim(), code);
    setBusy(false);
    if (r.ok) {
      await refreshPremium();
      setMsg(r.premium ? t.ok : t.okNone);
      setCode('');
    } else setMsg(r.error === 'bad_code' ? t.bad : r.error === 'expired' ? t.expired : t.error);
  };

  const ready = stage === 'email' ? !!email.trim() : code.replace(/\D/g, '').length === 6;
  return (
    <View style={styles.box}>
      <Text style={styles.label}>{t.title}</Text>
      {stage === 'email' ? <Body muted>{t.hint}</Body> : null}
      <View style={styles.row}>
        {stage === 'email' ? (
          <TextInput
            value={email} onChangeText={setEmail} placeholder={t.email} placeholderTextColor={colors.inkFaint}
            autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email"
            style={styles.input} editable={!busy} accessibilityLabel={t.email} onSubmitEditing={send}
          />
        ) : (
          <TextInput
            value={code} onChangeText={setCode} placeholder={t.code} placeholderTextColor={colors.inkFaint}
            keyboardType="number-pad" autoComplete="one-time-code" maxLength={7}
            style={styles.input} editable={!busy} accessibilityLabel={t.code} onSubmitEditing={confirm}
          />
        )}
        <Pressable accessibilityRole="button" onPress={stage === 'email' ? send : confirm} disabled={busy || !ready} hitSlop={8}>
          <Text style={[styles.go, (busy || !ready) && { opacity: 0.4 }]}>{busy ? '…' : stage === 'email' ? t.send : t.confirm}</Text>
        </Pressable>
      </View>
      {msg ? <Body italic style={{ color: colors.oxblood }}>{msg}</Body> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: space(2), paddingVertical: space(2) },
  label: { fontFamily: fonts.body, fontSize: 18, color: colors.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  input: {
    flex: 1, fontFamily: fonts.body, fontSize: 18, color: colors.ink,
    borderBottomWidth: 1, borderBottomColor: colors.ink, paddingVertical: space(2),
  },
  go: { fontFamily: fonts.body, fontSize: 18, color: colors.oxblood },
});

import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useApp } from '@/lib/state';
import { getTransferCode, redeemTransfer } from '@/lib/webBilling';
import { market } from '@/markets';
import { colors, fonts, space } from '@/theme';
import { Body } from './ui';

const T = {
  'pt-BR': {
    mine: 'Seu código de recuperação', mineHint: 'Guarde este código. Se você abrir a Dona Cida em outro navegador ou no ícone da tela inicial, ele leva seu Premium junto.',
    copy: 'Copiar', copied: 'Copiado!',
    other: 'Já paguei em outro navegador', placeholder: 'Cole o código (ex.: ABCD-2345)', use: 'Usar',
    ok: 'Pronto, minha flor: o que você comprou está aqui.', okNone: 'Código certo, mas não havia Premium nessa conta.',
    bad: 'Não achei esse código. Confira e tente de novo.', own: 'Esse é o código desta mesma conta.',
    rate: 'Muitas tentativas. Tente de novo daqui a uma hora.', error: 'Não consegui agora. Tente de novo em alguns minutos.',
  },
  'es-MX': {
    mine: 'Tu código de recuperación', mineHint: 'Guarda este código. Si abres la app en otro navegador o desde el ícono de inicio, lleva tu Premium contigo.',
    copy: 'Copiar', copied: '¡Copiado!',
    other: 'Ya pagué en otro navegador', placeholder: 'Pega el código (ej.: ABCD-2345)', use: 'Usar',
    ok: 'Listo, corazón: lo que compraste está aquí.', okNone: 'Código correcto, pero esa cuenta no tenía Premium.',
    bad: 'No encontré ese código. Revísalo e inténtalo otra vez.', own: 'Ese es el código de esta misma cuenta.',
    rate: 'Demasiados intentos. Inténtalo en una hora.', error: 'No pude ahora. Inténtalo en unos minutos.',
  },
};

/** Web purchases live on one browser's anonymous account; the code moves them to another. */
export function TransferCode() {
  const t = T[market.id as keyof typeof T] ?? T['pt-BR'];
  const { refreshPremium } = useApp();
  const [mine, setMine] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    getTransferCode().then(setMine);
  }, []);

  const copy = async () => {
    if (!mine) return;
    try {
      await navigator.clipboard.writeText(mine);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* the code is on screen to copy by hand */
    }
  };

  const ready = code.replace(/[^A-Za-z0-9]/g, '').length === 8;
  const use = async () => {
    if (busy || !ready) return;
    setBusy(true);
    const r = await redeemTransfer(code);
    setBusy(false);
    if (r.ok) {
      await refreshPremium();
      setMsg(r.premium ? t.ok : t.okNone);
      setCode('');
    } else setMsg(r.error === 'bad_code' ? t.bad : r.error === 'own_code' ? t.own : r.error === 'rate' ? t.rate : t.error);
  };

  return (
    <View style={styles.box}>
      {mine ? (
        <View style={{ gap: space(1) }}>
          <Text style={styles.label}>{t.mine}</Text>
          <View style={styles.row}>
            <Text selectable style={styles.code}>{mine}</Text>
            <Pressable accessibilityRole="button" onPress={copy} hitSlop={8} style={styles.hit}>
              <Text style={styles.go}>{copied ? t.copied : t.copy}</Text>
            </Pressable>
          </View>
          <Body muted>{t.mineHint}</Body>
        </View>
      ) : null}
      <Text style={styles.label}>{t.other}</Text>
      <View style={styles.row}>
        <TextInput
          value={code} onChangeText={setCode} placeholder={t.placeholder} placeholderTextColor={colors.inkFaint}
          autoCapitalize="characters" autoCorrect={false} spellCheck={false} maxLength={12}
          style={styles.input} editable={!busy} accessibilityLabel={t.other} onSubmitEditing={use}
        />
        <Pressable accessibilityRole="button" onPress={use} disabled={busy || !ready} hitSlop={8} style={styles.hit}>
          <Text style={[styles.go, (busy || !ready) && { opacity: 0.4 }]}>{busy ? '…' : t.use}</Text>
        </Pressable>
      </View>
      {msg ? <Body italic style={{ color: colors.oxblood }}>{msg}</Body> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: space(3), paddingVertical: space(2) },
  label: { fontFamily: fonts.body, fontSize: 18, color: colors.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  code: { flex: 1, fontFamily: fonts.bodyMedium, fontSize: 22, letterSpacing: 2, color: colors.oxblood },
  input: {
    flex: 1, fontFamily: fonts.body, fontSize: 18, color: colors.ink,
    borderBottomWidth: 1, borderBottomColor: colors.ink, paddingVertical: space(2),
  },
  go: { fontFamily: fonts.body, fontSize: 18, color: colors.oxblood },
  hit: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' },
});

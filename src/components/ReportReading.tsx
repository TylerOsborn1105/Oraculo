import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { reportReading, REPORT_REASONS, type ReportReason } from '@/lib/api';
import { market } from '@/markets';
import { colors, fonts, radius, space } from '@/theme';
import { Body, Button, Choice, Heading } from './ui';

/** Small link under an AI reading. Opens a sheet and stores the report for this anonymous account. */
export function ReportReading({ readingId }: { readingId?: string }) {
  const t = market.strings.report;
  const { height } = useWindowDimensions();
  const [visible, setVisible] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [failed, setFailed] = useState(false);
  const openedAt = useRef(0);

  const close = () => setVisible(false);
  const open = () => {
    openedAt.current = Date.now();
    setReason(null);
    setNote('');
    setSending(false);
    setSent(false);
    setFailed(false);
    setVisible(true);
  };
  // The opening tap can land on the backdrop once the sheet appears. Ignore that one.
  const closeFromBackdrop = () => {
    if (Date.now() - openedAt.current < 500) return;
    close();
  };

  const submit = async () => {
    if (!reason || sending) return;
    setSending(true);
    setFailed(false);
    const ok = await reportReading({ readingId, reason, text: note });
    setSending(false);
    if (ok) setSent(true);
    else setFailed(true);
  };

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={t.link} onPress={open} hitSlop={8} style={styles.linkHit}>
        <Text style={styles.link}>{t.link}</Text>
      </Pressable>
      <Modal visible={visible} transparent animationType="none" onRequestClose={close} accessibilityViewIsModal>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={styles.backdrop} onPress={closeFromBackdrop} accessibilityLabel={t.close}>
            <Pressable style={styles.sheet} onPress={() => {}}>
              <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: height * 0.8 }} contentContainerStyle={{ gap: space(3) }}>
                <Heading size={26} style={{ textAlign: 'center' }}>{t.title}</Heading>
                {sent ? (
                  <View style={{ gap: space(4) }}>
                    <Body style={{ textAlign: 'center' }}>{t.thanks}</Body>
                    <Button label={t.close} onPress={close} />
                  </View>
                ) : (
                  <View style={{ gap: space(3) }}>
                    <Body muted style={{ textAlign: 'center' }}>{t.intro}</Body>
                    {REPORT_REASONS.map((id) => (
                      <Choice key={id} label={t.reasons[id]} selected={reason === id} onPress={() => setReason(id)} />
                    ))}
                    <TextInput
                      value={note}
                      onChangeText={setNote}
                      placeholder={t.placeholder}
                      placeholderTextColor={colors.inkFaint}
                      multiline
                      maxLength={2000}
                      accessibilityLabel={t.placeholder}
                      style={styles.note}
                    />
                    {failed ? <Text style={styles.error}>{t.error}</Text> : null}
                    <Button label={t.send} onPress={submit} disabled={!reason} loading={sending} />
                    <Button label={t.close} variant="link" onPress={close} />
                  </View>
                )}
              </ScrollView>
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  linkHit: { alignSelf: 'center', paddingVertical: space(1) },
  link: { fontFamily: fonts.bodyItalic, fontSize: 14, color: colors.inkFaint, textDecorationLine: 'underline' },
  backdrop: { flex: 1, backgroundColor: 'rgba(33,27,23,0.6)', justifyContent: 'center', padding: space(5) },
  sheet: {
    backgroundColor: colors.paper, borderRadius: radius, borderWidth: 1, borderColor: colors.ink,
    padding: space(5), width: '100%', maxWidth: 460, alignSelf: 'center',
  },
  note: {
    fontFamily: fonts.body, fontSize: 17, color: colors.ink, minHeight: 88, borderWidth: 1, borderColor: colors.ink,
    borderRadius: radius, padding: space(3), textAlignVertical: 'top', backgroundColor: 'rgba(255,255,255,0.35)',
  },
  error: { fontFamily: fonts.bodyItalic, color: colors.danger, fontSize: 16, textAlign: 'center' },
});

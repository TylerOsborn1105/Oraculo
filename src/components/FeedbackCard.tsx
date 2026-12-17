import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { readFeedbackGate, snoozeFeedback, submitFeedback, subscribeFeedback } from '@/lib/feedback';
import { feedbackEligible, feedbackIssue, feedbackPayload, type FeedbackDraft } from '@/lib/feedbackGate';
import { track } from '@/lib/track';
import { market } from '@/markets';
import { colors, fonts, radius, space } from '@/theme';
import { Body, Button, Frame, Heading, Kicker } from './ui';

const EMPTY: FeedbackDraft = { liked: '', confusing: '', comeBack: '', rating: null, email: '', consent: false };

/**
 * A short, optional note on the home screen. Hidden during onboarding, until the 2nd session
 * or the 2nd reading, and for 30 days after it is dismissed or sent.
 */
export function FeedbackCard({ onboarded }: { onboarded: boolean }) {
  const s = market.strings.feedback;
  const [mode, setMode] = useState<'hidden' | 'form' | 'thanks'>('hidden');
  const [draft, setDraft] = useState<FeedbackDraft>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const shown = useRef(false);
  const thanked = useRef(false);

  useEffect(() => {
    if (!onboarded) return;
    let cancel = false;
    const check = async () => {
      const gate = await readFeedbackGate();
      if (cancel) return;
      const eligible = feedbackEligible({ ...gate, onboarded, now: Date.now() });
      setMode((current) => {
        if (current === 'thanks' || thanked.current) return 'thanks';
        return eligible ? 'form' : 'hidden';
      });
    };
    void check();
    const unsub = subscribeFeedback(() => { void check(); });
    return () => {
      cancel = true;
      unsub();
    };
  }, [onboarded]);

  useEffect(() => {
    if (mode !== 'form' || shown.current) return;
    shown.current = true;
    track('feedback_shown');
  }, [mode]);

  if (!onboarded || mode === 'hidden') return null;

  const dismiss = () => {
    if (mode === 'form') {
      track('feedback_dismissed');
      void snoozeFeedback();
    }
    setMode('hidden');
  };

  if (mode === 'thanks') {
    return (
      <View testID="feedback-card">
        <Frame padding={space(4)}>
          <View style={{ gap: space(2) }}>
            <View style={styles.head}>
              <Kicker style={{ flex: 1 }}>{s.kicker}</Kicker>
              <Close label={s.dismiss} onPress={dismiss} />
            </View>
            <Heading size={26}>{s.thanksTitle}</Heading>
            <Body>{s.thanksBody}</Body>
          </View>
        </Frame>
      </View>
    );
  }

  const patch = (partial: Partial<FeedbackDraft>) => {
    setDraft((current) => ({ ...current, ...partial }));
    setError(null);
  };

  const send = async () => {
    const issue = feedbackIssue(draft);
    if (issue === 'email') return setError(s.emailInvalid);
    if (issue === 'consent') return setError(s.emailNeedsConsent);
    if (issue === 'empty') return setError(s.empty);
    const payload = feedbackPayload(draft);
    setSending(true);
    const ok = await submitFeedback(payload);
    setSending(false);
    if (!ok) return setError(s.error);
    thanked.current = true;
    setMode('thanks');
    void snoozeFeedback();
    track('feedback_submitted', {
      rating: payload.rating ?? undefined,
      has_email: payload.email != null,
      liked: payload.answers.liked != null,
      confusing: payload.answers.confusing != null,
      come_back: payload.answers.return != null,
    });
  };

  return (
    <View testID="feedback-card">
        <Frame padding={space(4)}>
      <View style={styles.form}>
        <View style={styles.head}>
          <Kicker style={{ flex: 1 }}>{s.kicker}</Kicker>
          <Close label={s.dismiss} onPress={dismiss} />
        </View>
        <Heading size={26}>{s.title}</Heading>
        <Body muted>{s.body}</Body>

        <Field label={s.liked} value={draft.liked} placeholder={s.placeholder} onChangeText={(liked) => patch({ liked })} />
        <Field label={s.confusing} value={draft.confusing} placeholder={s.placeholder} onChangeText={(confusing) => patch({ confusing })} />
        <Field label={s.comeBack} value={draft.comeBack} placeholder={s.placeholder} onChangeText={(comeBack) => patch({ comeBack })} />

        <View style={{ gap: space(2) }}>
          <Text style={styles.label}>{s.rating}</Text>
          <View style={styles.ratingRow} accessibilityRole="radiogroup">
            {[1, 2, 3, 4, 5].map((n) => {
              const on = draft.rating === n;
              return (
                <Pressable
                  key={n}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={String(n)}
                  onPress={() => patch({ rating: on ? null : n })}
                  style={[styles.rate, on ? styles.rateOn : null]}
                >
                  <Text style={[styles.rateText, on ? styles.rateTextOn : null]}>{n}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Field
          label={s.emailLabel}
          value={draft.email}
          placeholder={s.emailPlaceholder}
          onChangeText={(email) => patch({ email })}
          email
        />
        <View style={styles.consentRow}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: draft.consent }}
            accessibilityLabel={`${s.consentBefore}${s.consentLink}${s.consentAfter}`}
            onPress={() => patch({ consent: !draft.consent })}
            hitSlop={8}
          >
            <View style={[styles.tickBox, draft.consent ? styles.tickBoxOn : null]}>
              {draft.consent ? <Text style={styles.tick}>✓</Text> : null}
            </View>
          </Pressable>
          <Text style={styles.consent}>
            <Text onPress={() => patch({ consent: !draft.consent })}>{s.consentBefore}</Text>
            <ConsentLink href={s.consentHref}>{s.consentLink}</ConsentLink>
            <Text onPress={() => patch({ consent: !draft.consent })}>{s.consentAfter}</Text>
          </Text>
        </View>

        {error ? <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text> : null}
        <Button label={s.submit} onPress={() => { void send(); }} loading={sending} />
        <Button label={s.dismiss} variant="link" onPress={dismiss} />
      </View>
      </Frame>
    </View>
  );
}

/** Same-origin privacy page. On the web the anchor stays in this window, including an installed PWA. */
function ConsentLink({ href, children }: { href: string; children: string }) {
  const native = () => {
    const site = market.links.site.replace(/\/$/, '');
    Linking.openURL(`${site}${href}`).catch(() => {});
  };
  return (
    <Text
      accessibilityRole="link"
      style={styles.consentLink}
      {...(Platform.OS === 'web'
        ? { href }
        : { onPress: native })}
    >
      {children}
    </Text>
  );
}

function Close({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8} style={styles.closeHit}>
      <Text style={styles.close}>×</Text>
    </Pressable>
  );
}

function Field({
  label, value, placeholder, onChangeText, email,
}: {
  label: string;
  value: string;
  placeholder: string;
  onChangeText: (value: string) => void;
  email?: boolean;
}) {
  return (
    <View style={{ gap: space(1) }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.inkFaint}
        accessibilityLabel={label}
        maxLength={email ? 254 : 600}
        multiline={!email}
        autoCapitalize={email ? 'none' : 'sentences'}
        autoCorrect={false}
        spellCheck={false}
        keyboardType={email ? 'email-address' : 'default'}
        inputMode={email ? 'email' : 'text'}
        autoComplete={email ? 'email' : 'off'}
        textContentType={email ? 'emailAddress' : 'none'}
        style={[styles.input, email ? null : styles.inputMulti]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space(2) },
  form: { gap: space(3), paddingBottom: space(5) },
  closeHit: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  close: { fontFamily: fonts.body, fontSize: 28, lineHeight: 30, color: colors.inkSoft },
  label: { fontFamily: fonts.body, fontSize: 17, lineHeight: 22, color: colors.ink },
  input: {
    fontFamily: fonts.body, fontSize: 17, color: colors.ink, borderWidth: 1, borderColor: colors.ink,
    borderRadius: radius, paddingHorizontal: space(3), paddingVertical: space(2), minHeight: 44,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  inputMulti: { minHeight: 64, textAlignVertical: 'top' },
  ratingRow: { flexDirection: 'row', gap: space(2) },
  rate: {
    flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: colors.ink, borderRadius: radius,
  },
  rateOn: { backgroundColor: colors.oxblood, borderColor: colors.oxblood },
  rateText: { fontFamily: fonts.body, fontSize: 22, color: colors.ink },
  rateTextOn: { color: colors.paper },
  consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space(3) },
  tickBox: {
    width: 22, height: 22, marginTop: 2, borderWidth: 1, borderColor: colors.ink, borderRadius: radius,
    alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.35)',
  },
  tickBoxOn: { backgroundColor: colors.oxblood, borderColor: colors.oxblood },
  tick: { color: colors.paper, fontSize: 14, lineHeight: 16 },
  consent: { flex: 1, fontFamily: fonts.bodyItalic, fontSize: 16, lineHeight: 22, color: colors.inkSoft },
  consentLink: { fontFamily: fonts.bodyItalic, fontSize: 16, lineHeight: 22, color: colors.oxblood, textDecorationLine: 'underline' },
  error: { fontFamily: fonts.bodyItalic, color: colors.danger, fontSize: 16, lineHeight: 22 },
});

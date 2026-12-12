/**
 * The voice layer (M3, conversational): a microphone on student Home. The student says
 * "Is Dr. Noura in?", "Book with Dr. Khalid" or "راسل د. هدى" and gets the answer as text (and
 * aloud, unless turned off), with one button for the next move. Commands are parsed by rules
 * (commands.ts) against the professor list; the recognizer is the browser's own (useSpeech.ts).
 *
 * When the app is not sure it says so and lets the student correct it: what it heard is always
 * shown; two professors with the same score give "Which professor did you mean?"; no match gives
 * "Try again" and "Type instead"; a professor it picked can be rejected with "Not this
 * professor". Nothing happens without a tap, so a wrong guess costs one tap. The microphone is
 * hidden where the browser has no recognizer (Firefox, Expo Go) or when voice is off in Settings.
 *
 * Owner requests 2026-12-12: the small microphone in the app bar was easy to miss, so the button
 * is now a large one right under Home's search field: a filled circle with the microphone, "Ask
 * by voice" and an example question, outlined in the primary colour, as wide as the column on
 * phones.
 */
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import Mic from 'lucide-react-native/icons/mic';

import { useOpenConversation, usePinToggle, useProfessorSearch } from '@/api/queries';
import type { ProfessorSummary } from '@/api/types';
import { BottomSheet } from '@/components/BottomSheet';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Door } from '@/components/Door';
import { statusSentence } from '@/components/StatusLabel';
import { Text } from '@/components/Text';
import { useToast } from '@/components/Toast';
import { recordHabit } from '@/features/adaptive/habits';
import { errorKey } from '@/lib/errors';
import { useNow } from '@/lib/hooks';
import { officeText, professorName } from '@/lib/names';
import { useSettings } from '@/settings/SettingsProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { pressScale, radii, space, touchTarget, type Language } from '@/theme/tokens';
import { parseAlternatives, type VoiceIntent } from './commands';
import { voiceNextMove } from './nextMove';
import { speak, useSpeech, useSpeechSupported } from './useSpeech';

interface VoiceAssistantProps {
  /** Stretch to the column (phones); on desktop it keeps its own width. */
  block?: boolean;
  /** "Type instead": close and put the cursor in Home's search field. */
  onTypeInstead: () => void;
}

export function VoiceAssistant({ block = false, onTypeInstead }: VoiceAssistantProps) {
  const { t, i18n } = useTranslation();
  const appLanguage: Language = i18n.language === 'ar' ? 'ar' : 'en';
  const { colors } = useTheme();
  const { assist } = useSettings();
  const [open, setOpen] = useState(false);
  const [listenIn, setListenIn] = useState<Language>(appLanguage);
  const speech = useSpeech();
  const supported = useSpeechSupported();

  if (!assist.voice || !supported) return null;

  const listen = (language: Language = listenIn) => {
    setListenIn(language);
    speech.start(language);
  };
  const close = () => {
    speech.reset();
    setOpen(false);
  };

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('voice.open')}
        accessibilityHint={t('voice.button_hint')}
        onPress={() => {
          setOpen(true);
          // Started from the tap itself: browsers ask for the microphone only after a gesture.
          listen(appLanguage);
        }}
        style={(state) => {
          // `focused` is reported on the web build (keyboard navigation).
          const focused = 'focused' in state && (state as { focused?: boolean }).focused;
          return [
            styles.voice,
            block ? styles.voiceBlock : styles.voiceSelf,
            {
              backgroundColor: state.pressed ? colors.tint : colors.surface,
              borderColor: colors.primary,
              transform: [{ scale: state.pressed ? pressScale : 1 }],
            },
            focused && {
              outlineColor: colors.primary,
              outlineWidth: 2,
              outlineStyle: 'solid',
              outlineOffset: 2,
            },
          ];
        }}
      >
        <View style={[styles.mic, { backgroundColor: colors.primary }]}>
          <Mic color={colors.onPrimary} size={26} strokeWidth={2} />
        </View>
        <View style={styles.voiceText}>
          <Text weight="semibold" color="primary">
            {t('voice.open')}
          </Text>
          <Text variant="caption" color="muted">
            {t('voice.button_hint')}
          </Text>
        </View>
      </Pressable>
      <BottomSheet visible={open} title={t('voice.title')} onClose={close}>
        {open ? (
          <VoicePanel
            speech={speech}
            listenIn={listenIn}
            onListen={listen}
            onClose={close}
            onTypeInstead={() => {
              close();
              onTypeInstead();
            }}
          />
        ) : null}
      </BottomSheet>
    </>
  );
}

interface VoicePanelProps {
  speech: ReturnType<typeof useSpeech>;
  listenIn: Language;
  onListen: (language?: Language) => void;
  onClose: () => void;
  onTypeInstead: () => void;
}

function VoicePanel({ speech, listenIn, onListen, onClose, onTypeInstead }: VoicePanelProps) {
  const { t, i18n } = useTranslation();
  const language: Language = i18n.language === 'ar' ? 'ar' : 'en';
  const { assist } = useSettings();
  const now = useNow();
  const toast = useToast();
  const openChat = useOpenConversation();
  const pinToggle = usePinToggle();
  // Every professor (the Search tab's list), to match names against.
  const directory = useProfessorSearch({ query: '' }, language, true);
  const [picked, setPicked] = useState<ProfessorSummary | null>(null);
  const { state } = speech;

  const result = useMemo(
    () =>
      state.phase === 'heard' && directory.data
        ? parseAlternatives(state.transcripts, directory.data)
        : null,
    [state, directory.data],
  );
  const heard = state.phase === 'heard' ? (state.transcripts[0] ?? '') : '';
  const professor = picked ?? (result?.kind === 'match' ? result.professor : null);
  const intent: VoiceIntent = result && result.kind !== 'not_understood' ? result.intent : 'status';
  const answer = professor ? statusSentence(professor.status, now, language, t) : null;
  const name = professor ? professorName(professor, language, t) : '';
  // For "Is … in?" only: book or pin her as the main button, "Open profile" second (M3 fix F3).
  // While a pin is saving, the list already shows her pinned: keep the Pin button until it ends.
  const move =
    professor && intent === 'status'
      ? pinToggle.isPending
        ? 'pin'
        : voiceNextMove(professor, assist.tips)
      : 'open';

  // A new attempt forgets the professor chosen from the last one (the panel opens with none).
  const listen = (language?: Language) => {
    setPicked(null);
    onListen(language);
  };

  // Say the answer to "Is … in?" aloud, in the interface language.
  const spoken = professor && answer && intent === 'status' ? `${name}: ${answer.sentence}` : null;
  useEffect(() => {
    if (spoken && assist.readAloud) speak(spoken, language);
  }, [spoken, assist.readAloud, language]);

  // Close the sheet, then move on.
  const leave = (navigate: () => void) => {
    onClose();
    navigate();
  };
  const message = (target: ProfessorSummary) => {
    recordHabit('message');
    openChat.mutate(
      { professor_id: target.professor_id },
      {
        onSuccess: (conversation) =>
          leave(() => router.push(`/conversations/${conversation.conversation_id}`)),
        onError: (error) => toast(t(errorKey(error))),
      },
    );
  };
  const book = (target: ProfessorSummary) => {
    recordHabit('book');
    leave(() =>
      router.push({
        pathname: '/professors/[id]',
        params: { id: String(target.professor_id), book: '1' },
      }),
    );
  };
  const openProfile = (target: ProfessorSummary) =>
    leave(() => router.push(`/professors/${target.professor_id}`));
  // Pinned professors stand in Home's corridor, so the student sees when she comes back.
  const pin = (target: ProfessorSummary, targetName: string) =>
    pinToggle.mutate(
      { professor: target, pin: true },
      {
        onSuccess: () => {
          toast(t('home.pinned', { name: targetName }));
          onClose();
        },
        onError: () => toast(t('home.pin_failed')),
      },
    );

  const languageChips = (
    <View style={styles.row}>
      <Text variant="caption" color="muted">
        {t('voice.listen_in')}
      </Text>
      {(['ar', 'en'] as const).map((option) => (
        <Chip
          key={option}
          label={t(`settings.language_${option}`)}
          selected={listenIn === option}
          onPress={() => listen(option)}
        />
      ))}
    </View>
  );

  const retry = (
    <Button variant="secondary" label={t('voice.try_again')} onPress={() => listen()} />
  );
  const typeInstead = (
    <Button variant="quiet" label={t('voice.type_instead')} onPress={onTypeInstead} />
  );

  let body: React.ReactNode;
  if (state.phase === 'listening') {
    body = (
      <>
        <Text variant="title" accessibilityLiveRegion="polite">
          {t('voice.listening')}
        </Text>
        <Text color="muted">{t('voice.example')}</Text>
        <Button variant="secondary" label={t('voice.stop')} onPress={speech.reset} />
      </>
    );
  } else if (state.phase === 'error') {
    body = (
      <>
        <Text accessibilityLiveRegion="polite">{t(`voice.error_${state.error}`)}</Text>
        <View style={styles.row}>
          {state.error === 'denied' ? null : retry}
          {typeInstead}
        </View>
      </>
    );
  } else if (state.phase === 'idle') {
    body = (
      <>
        <Text color="muted">{t('voice.example')}</Text>
        <Button label={t('voice.speak')} onPress={() => listen()} />
      </>
    );
  } else if (!result) {
    body = <Text color="muted">{t('voice.matching')}</Text>;
  } else if (professor && answer) {
    body = (
      <>
        <Text variant="caption" color="muted">
          {t('voice.heard', { text: heard })}
        </Text>
        <View style={styles.answer} accessible accessibilityLiveRegion="polite">
          <Door status={answer.door} size={40} />
          <View style={styles.grow}>
            <Text variant="title">{name}</Text>
            <Text weight="semibold">{answer.sentence}</Text>
            <Text variant="caption" color="muted">
              {officeText(professor.office, t)}
            </Text>
          </View>
        </View>
        {move !== 'open' ? (
          <Text variant="caption" color="muted">
            {t('voice.next_step')}
          </Text>
        ) : null}
        <View style={styles.row}>
          {intent === 'book' ? (
            <Button label={t('voice.book', { name })} onPress={() => book(professor)} />
          ) : intent === 'message' ? (
            <Button
              label={t('voice.message', { name })}
              disabled={openChat.isPending}
              onPress={() => message(professor)}
            />
          ) : move === 'book' ? (
            <Button label={t('voice.book', { name })} onPress={() => book(professor)} />
          ) : move === 'pin' ? (
            <Button
              label={t('home.pin', { name })}
              disabled={pinToggle.isPending}
              onPress={() => pin(professor, name)}
            />
          ) : null}
          {intent === 'status' ? (
            <Button
              variant={move === 'open' ? 'primary' : 'secondary'}
              label={t('voice.open_profile')}
              onPress={() => openProfile(professor)}
            />
          ) : null}
          <Button variant="quiet" label={t('voice.not_this')} onPress={() => listen()} />
        </View>
      </>
    );
  } else if (result.kind === 'choose') {
    body = (
      <>
        <Text variant="caption" color="muted">
          {t('voice.heard', { text: heard })}
        </Text>
        <Text variant="title" role="heading">
          {t('voice.which')}
        </Text>
        {result.options.map((option) => (
          <Button
            key={option.professor_id}
            variant="secondary"
            label={professorName(option, language, t)}
            onPress={() => setPicked(option)}
          />
        ))}
        <View style={styles.row}>
          {retry}
          {typeInstead}
        </View>
      </>
    );
  } else {
    body = (
      <>
        <Text accessibilityLiveRegion="polite">{t('voice.not_understood', { text: heard })}</Text>
        <Text color="muted">{t('voice.example')}</Text>
        <View style={styles.row}>
          {retry}
          {typeInstead}
        </View>
      </>
    );
  }

  return (
    <View style={styles.panel}>
      {languageChips}
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  voice: {
    minHeight: touchTarget + space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: 1.5,
    borderRadius: radii.pill,
    paddingVertical: space.xs,
    paddingStart: space.xs,
    paddingEnd: space.lg,
  },
  voiceBlock: { alignSelf: 'stretch' },
  voiceSelf: { alignSelf: 'flex-start' },
  mic: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: touchTarget / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceText: { flexShrink: 1, gap: 2 },
  panel: { gap: space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.xs },
  answer: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  grow: { flex: 1 },
});

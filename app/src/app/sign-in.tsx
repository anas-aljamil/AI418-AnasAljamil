/**
 * Sign in with a university email (DESIGN.md 7.1), inside the band frame shared with sign-up
 * (features/auth/AuthFrame.tsx). The role comes from the account.
 * The first screen a newcomer sees, so it also says what Mawjood is (2026-12-09, owner request):
 * the band asks the question the app answers over a corridor of doors that wakes up once
 * (features/auth/SignInCorridor.tsx), and the rows under the form say what it does
 * (features/auth/AboutMawjood.tsx).
 * Return on the email field moves to the password; return on the password signs in.
 * Errors say what happened and how to fix it, and are announced to screen readers.
 * New users go to Create an account (sign-up.tsx).
 *
 * M3 usability study, findings F1 and F2: participants did not know which email to use and the
 * error did not say why. So the email field says which address each role uses before anything
 * is typed, an address outside the university domain is stopped here with the same sentence as
 * sign-up, and a refused sign-in also reminds students that their email is their number.
 */
import { useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View, type TextInputInstance } from 'react-native';
import { Redirect, router, useLocalSearchParams, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import Languages from 'lucide-react-native/icons/languages';

import { ApiError } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { Button } from '@/components/Button';
import { Text } from '@/components/Text';
import { TextField } from '@/components/TextField';
import { AboutMawjood } from '@/features/auth/AboutMawjood';
import { AuthFrame } from '@/features/auth/AuthFrame';
import { demoAccounts } from '@/features/auth/demo';
import { SignInCorridor } from '@/features/auth/SignInCorridor';
import { currentLanguage, switchLanguage } from '@/i18n';
import { errorKey } from '@/lib/errors';
import { useLayout } from '@/lib/layout';
import { safeNext } from '@/lib/nav';
import { canSignInWith, UNIVERSITY_DOMAIN } from '@/lib/validation';
import { useTheme } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';

// Four doors in a row; each column is the door plus room for its status word.
const SCENE_DOORS = 4;
const SCENE_ROOM = space.lg;

export default function SignInScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { state, signIn } = useAuth();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Shown under the email field: an address outside the university domain.
  const [emailError, setEmailError] = useState<string | null>(null);
  // Shown after a refused sign-in: how a student's email is made.
  const [studentHint, setStudentHint] = useState(false);
  const passwordRef = useRef<TextInputInstance>(null);
  const desktop = useLayout() === 'desktop';
  const { width } = useWindowDimensions();
  // As large as fits the band (44 at 320 px, 56 from about 400 px); larger beside the form.
  const doorSize = desktop
    ? 88
    : Math.max(40, Math.min(56, Math.floor((width - 2 * space.md) / SCENE_DOORS) - SCENE_ROOM));

  // A visitor who opened a link while signed out goes on to it; otherwise to the role's home.
  const destination = (safeNext(next) ?? '/') as Href;
  if (state.status === 'signedIn') return <Redirect href={destination} />;

  const enter = async (asEmail: string, withPassword: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setStudentHint(false);
    try {
      await signIn(asEmail, withPassword);
      router.replace(destination);
    } catch (caught) {
      setError(t(errorKey(caught)));
      // Only a wrong email or password; the hint would not help with a limit or a lost connection.
      setStudentHint(caught instanceof ApiError && caught.code === 'INVALID_CREDENTIALS');
      setBusy(false);
    }
  };

  const submit = () => {
    setEmailError(null);
    if (!email.trim() || !password) {
      setError(t('signin.missing'));
      setStudentHint(false);
      return;
    }
    // Real accounts are at the university domain, so say so without asking the server. Owner
    // decision 2026-11-30: this also stops the fictional seed addresses (university.example)
    // typed here, except the admin's (2026-12-04), which has no demo button; the demo buttons
    // call enter() directly. What was typed stays in the field.
    if (!canSignInWith(email.trim().toLowerCase())) {
      setError(null);
      setStudentHint(false);
      setEmailError(t('signup.email_domain', { domain: UNIVERSITY_DOMAIN }));
      return;
    }
    enter(email, password);
  };
  const demo = demoAccounts(process.env.EXPO_PUBLIC_DEMO);

  const otherLanguage = currentLanguage() === 'ar' ? 'en' : 'ar';

  return (
    <AuthFrame
      title={t('signin.hero_title')}
      subtitle={t('signin.hero_body')}
      scene={<SignInCorridor doorSize={doorSize} />}
      // The app opens here; the language switch sits in the top corner (owner, 2026-11-10).
      action={
        <Button
          variant="onBand"
          label={t(`settings.language_${otherLanguage}`)}
          accessibilityLabel={t('signin.language', {
            language: t(`settings.language_${otherLanguage}`),
          })}
          icon={<Languages color={colors.onBand} size={20} strokeWidth={1.75} />}
          onPress={() => switchLanguage(otherLanguage)}
        />
      }
    >
      <View style={styles.form}>
        <View style={styles.formHead}>
          <Text variant="title" role="heading">
            {t('signin.title')}
          </Text>
          <Text color="muted">{t('signin.subtitle')}</Text>
        </View>
        <TextField
          label={t('signin.email')}
          helper={t('signin.email_helper', { domain: UNIVERSITY_DOMAIN })}
          error={emailError ?? undefined}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="username"
          inputMode="email"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => passwordRef.current?.focus()}
        />
        <TextField
          ref={passwordRef}
          label={t('signin.password')}
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!showPassword}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        <View style={styles.reveal}>
          <Button
            variant="quiet"
            label={showPassword ? t('signin.hide_password') : t('signin.show_password')}
            onPress={() => setShowPassword((shown) => !shown)}
          />
          {/* A link by email (owner request 2026-11-18). */}
          <Button
            variant="quiet"
            label={t('signin.forgot')}
            onPress={() => router.push('/forgot-password')}
          />
        </View>

        {/* Announced when it appears (live region on Android and web, alert role on iOS). */}
        <View accessibilityLiveRegion="polite" role={error || emailError ? 'alert' : undefined}>
          {/* The domain error shows under the field; here it is only read out, since the web
              build does not tie a field's error to the input. */}
          {emailError ? <Text style={styles.visuallyHidden}>{emailError}</Text> : null}
          {error ? <Text color="danger">{error}</Text> : null}
          {studentHint ? (
            <Text>{t('signup.email_student', { domain: UNIVERSITY_DOMAIN })}</Text>
          ) : null}
        </View>

        <Button
          label={busy ? t('signin.submitting') : t('signin.submit')}
          onPress={submit}
          disabled={busy}
          block
        />
        <Button variant="quiet" label={t('signup.link')} onPress={() => router.push('/sign-up')} />
        {demo ? (
          // Only in a build made for showing the app (EXPO_PUBLIC_DEMO=1).
          <View style={styles.demo}>
            <Text variant="label" role="heading">
              {t('signin.demo_title')}
            </Text>
            <Text variant="caption" color="muted">
              {t('signin.demo_body')}
            </Text>
            <View style={styles.demoButtons}>
              <Button
                variant="secondary"
                label={t('signin.demo_student')}
                disabled={busy}
                onPress={() => enter(demo.student, demo.password)}
              />
              <Button
                variant="secondary"
                label={t('signin.demo_professor')}
                disabled={busy}
                onPress={() => enter(demo.professor, demo.password)}
              />
            </View>
          </View>
        ) : null}
        <AboutMawjood />
        <Button variant="quiet" label={t('help.title')} onPress={() => router.push('/help')} />
      </View>
    </AuthFrame>
  );
}

const styles = StyleSheet.create({
  form: { gap: space.sm },
  formHead: { gap: space.xxs, marginBottom: space.xs },
  // Show password and Forgot password? share one line, and wrap when the text is large.
  reveal: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  visuallyHidden: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
  demo: { gap: space.xs, marginTop: space.md },
  demoButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
});

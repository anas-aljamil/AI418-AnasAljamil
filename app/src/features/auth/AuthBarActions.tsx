/**
 * The two buttons in the top corner of sign-in and sign-up (owner requests 2026-11-10 and
 * 2026-12-12): the light or dark theme, then the language. The theme button shows the theme it
 * switches to (a moon in the light theme, a sun in the dark one) and saves the choice like
 * Settings > Theme does; it is icon-only so both fit beside the app's name at 320 px. The
 * language button names the other language and stays in the corner, where it always was.
 */
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Languages from 'lucide-react-native/icons/languages';
import Moon from 'lucide-react-native/icons/moon';
import Sun from 'lucide-react-native/icons/sun';

import { Button } from '@/components/Button';
import { currentLanguage, switchLanguage } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';

export function AuthBarActions() {
  const { t } = useTranslation();
  const { colors, scheme, setPreference } = useTheme();
  const otherLanguage = currentLanguage() === 'ar' ? 'en' : 'ar';
  const otherScheme = scheme === 'dark' ? 'light' : 'dark';
  const ThemeIcon = otherScheme === 'dark' ? Moon : Sun;

  return (
    <View style={styles.row}>
      <Button
        variant="onBand"
        iconOnly
        label={t(`signin.theme_${otherScheme}`)}
        icon={<ThemeIcon color={colors.onBand} size={20} strokeWidth={1.75} />}
        onPress={() => setPreference(otherScheme)}
      />
      <Button
        variant="onBand"
        label={t(`settings.language_${otherLanguage}`)}
        accessibilityLabel={t('signin.language', {
          language: t(`settings.language_${otherLanguage}`),
        })}
        icon={<Languages color={colors.onBand} size={20} strokeWidth={1.75} />}
        onPress={() => switchLanguage(otherLanguage)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
});

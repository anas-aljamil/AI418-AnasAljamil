/**
 * What Mawjood does, under the sign-in form (DESIGN.md Section 11, 2026-12-09): the three things
 * a student comes for, each a flat row with its mark on the brand tint (the app's own door for
 * "see who is in"), then one line for professors. Plain rows, not cards: they are a short
 * explanation, not objects to open.
 */
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import CalendarClock from 'lucide-react-native/icons/calendar-clock';
import MessageCircle from 'lucide-react-native/icons/message-circle';

import { Door } from '@/components/Door';
import { Text } from '@/components/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { radii, space } from '@/theme/tokens';

const MARK = 40;

export function AboutMawjood() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const icon = { color: colors.primary, size: 20, strokeWidth: 1.75 };
  const rows = [
    { key: 'see', mark: <Door status="in_office" size={24} /> },
    { key: 'book', mark: <CalendarClock {...icon} /> },
    { key: 'message', mark: <MessageCircle {...icon} /> },
  ];
  return (
    <View style={[styles.about, { borderTopColor: colors.line }]}>
      <Text variant="title" role="heading">
        {t('signin.about_title')}
      </Text>
      {rows.map(({ key, mark }) => (
        <View key={key} style={styles.row}>
          <View
            style={[styles.mark, { backgroundColor: colors.tint }]}
            importantForAccessibility="no-hide-descendants"
            aria-hidden
          >
            {mark}
          </View>
          <View style={styles.text}>
            <Text weight="semibold">{t(`signin.about_${key}_title`)}</Text>
            <Text color="muted">{t(`signin.about_${key}_body`)}</Text>
          </View>
        </View>
      ))}
      <Text color="muted" style={styles.professors}>
        {t('signin.about_professors')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  about: {
    gap: space.md,
    paddingTop: space.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  mark: {
    width: MARK,
    height: MARK,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: 2 },
  professors: { marginTop: space.xxs },
});

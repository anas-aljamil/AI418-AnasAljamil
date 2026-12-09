/**
 * Notifications (DESIGN.md 7.9): today's and earlier ones, newest first, each opening its
 * source (the appointment list, the "Move earlier" sheet when time opened before an
 * appointment, or the conversation) and marked read when opened. The
 * settings filter (appointments, messages) decides what this phone shows.
 */
import { SectionList, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import CalendarCheck from 'lucide-react-native/icons/calendar-check';
import CalendarClock from 'lucide-react-native/icons/calendar-clock';
import CalendarX from 'lucide-react-native/icons/calendar-x';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import BellRing from 'lucide-react-native/icons/bell-ring';
import MessageCircle from 'lucide-react-native/icons/message-circle';

import { useColumn } from '@/lib/layout';
import { useMarkNotificationsRead } from '@/api/queries';
import type { AppNotification } from '@/api/types';
import { useUser } from '@/auth/AuthProvider';
import { RequireSignIn } from '@/auth/RequireSignIn';
import { IconCircle, type IconComponent } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { EmptyState, SkeletonRow } from '@/components/Placeholders';
import { IconButton, ListRow, Pill } from '@/components/Surfaces';
import { Text } from '@/components/Text';
import { appointmentWhen } from '@/features/appointments/AppointmentCard';
import { SectionError } from '@/features/home/HomeParts';
import { useVisibleNotifications } from '@/features/notifications/useVisibleNotifications';
import { errorKey } from '@/lib/errors';
import { riyadhDayDifference, shortWhen } from '@/lib/format';
import { useNow } from '@/lib/hooks';
import { participantName, spokenList } from '@/lib/names';
import { useTheme } from '@/theme/ThemeProvider';
import { space, type Language } from '@/theme/tokens';

/** What happened, as a picture: a message, a professor now in, an appointment that went ahead, one
 * that did not. */
function iconFor(type: AppNotification['type']): IconComponent {
  if (type === 'new_message') return MessageCircle;
  if (type === 'professor_in') return BellRing;
  if (type === 'appointment_approved' || type === 'proposal_accepted') return CalendarCheck;
  if (type === 'appointment_declined' || type === 'appointment_cancelled') return CalendarX;
  return CalendarClock;
}

export default function NotificationsScreen() {
  return (
    <RequireSignIn>
      <Notifications />
    </RequireSignIn>
  );
}

function Notifications() {
  const { t, i18n } = useTranslation();
  const language: Language = i18n.language === 'ar' ? 'ar' : 'en';
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const column = useColumn();
  const now = useNow();
  const user = useUser();
  const { query, visible, hidden, unread } = useVisibleNotifications();
  const markRead = useMarkNotificationsRead();
  // Icons are drawings: layout direction moves them but never mirrors them, so the back
  // arrow is flipped for Arabic on every platform.
  const flip = language === 'ar';

  const text = (n: AppNotification) => {
    const name = n.actor ? participantName(n.actor, language, t) : '';
    const when = n.starts_at ? appointmentWhen({ starts_at: n.starts_at }, now, t) : '';
    return t(`notifications.${n.type}`, { name, when });
  };

  const open = (n: AppNotification) => {
    if (!n.read_at) markRead.mutate([n.notification_id]);
    if (n.type === 'new_message' && n.conversation_id) {
      router.push(`/conversations/${n.conversation_id}`);
    } else if (n.type === 'professor_in' && n.actor) {
      router.push(`/professors/${n.actor.user_id}`);
    } else if (n.type === 'slot_freed' && n.appointment_id) {
      // Opens the "Move earlier" sheet for that appointment.
      router.navigate({ pathname: '/appointments', params: { move: String(n.appointment_id) } });
    } else {
      router.navigate(user.role === 'professor' ? '/staff/requests' : '/appointments');
    }
  };

  const sections = [
    {
      title: t('notifications.today'),
      data: visible.filter((n) => riyadhDayDifference(new Date(n.created_at), now) === 0),
    },
    {
      title: t('notifications.earlier'),
      data: visible.filter((n) => riyadhDayDifference(new Date(n.created_at), now) !== 0),
    },
  ].filter((section) => section.data.length > 0);

  return (
    <View style={[styles.fill, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { paddingTop: insets.top + space.xs }]}>
        <IconButton
          label={t('prof.back')}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          icon={
            <View style={flip ? styles.flipped : undefined}>
              <ChevronLeft color={colors.text} size={26} strokeWidth={1.75} />
            </View>
          }
        />
        <Text variant="heading" role="heading" style={styles.grow}>
          {t('notifications.title')}
        </Text>
        {unread ? (
          <Button
            variant="quiet"
            label={t('notifications.mark_all')}
            onPress={() => markRead.mutate(null)}
          />
        ) : null}
      </View>
      <SectionList
        contentContainerStyle={[styles.page, column, { paddingBottom: insets.bottom + space.xl }]}
        sections={sections}
        keyExtractor={(n) => String(n.notification_id)}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <Text variant="title" role="heading" style={styles.sectionTitle}>
            {section.title}
          </Text>
        )}
        renderItem={({ item }) => {
          const title = text(item);
          const when = shortWhen(new Date(item.created_at), now, t);
          const fresh = !item.read_at;
          return (
            <ListRow
              leading={<IconCircle icon={iconFor(item.type)} muted={!fresh} />}
              title={title}
              // The title is the whole news; cut short it would lose who or when.
              titleLines={0}
              subtitle={when}
              trailing={fresh ? <Pill label={t('notifications.new')} tone="primary" /> : null}
              accessibilityLabel={spokenList(
                [fresh ? t('notifications.new') : null, title, when],
                t,
              )}
              onPress={() => open(item)}
            />
          );
        }}
        ListFooterComponent={
          hidden > 0 ? (
            <Text variant="caption" color="muted" style={styles.footer}>
              {t('notifications.hidden')}
            </Text>
          ) : undefined
        }
        ListEmptyComponent={
          query.data === undefined && !query.error ? (
            <View>
              <SkeletonRow />
              <SkeletonRow />
            </View>
          ) : query.error && !query.data ? (
            <SectionError message={t(errorKey(query.error))} onRetry={() => query.refetch()} />
          ) : (
            <EmptyState title={t('notifications.empty')} />
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flex: 1 },
  flipped: { transform: [{ scaleX: -1 }] },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.sm,
  },
  page: { paddingHorizontal: space.md },
  sectionTitle: { marginTop: space.md, marginBottom: space.xs },
  footer: { marginTop: space.md },
});

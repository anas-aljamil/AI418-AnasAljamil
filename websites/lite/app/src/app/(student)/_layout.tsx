/**
 * Student tabs (DESIGN.md Section 6): Home, Search, Appointments and Profile. Only signed-in
 * students get here.
 */
import { Redirect, Tabs, usePathname, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import CalendarDays from 'lucide-react-native/icons/calendar-days';
import House from 'lucide-react-native/icons/house';
import Search from 'lucide-react-native/icons/search';
import UserRound from 'lucide-react-native/icons/user-round';

import { useAuth } from '@/auth/AuthProvider';
import { signInHref } from '@/lib/nav';
import { tabIcon, useTabOptions } from '@/components/tabs';

export default function StudentTabs() {
  const { t } = useTranslation();
  const { state } = useAuth();
  const pathname = usePathname();
  const options = useTabOptions();
  // Not signed in: to sign-in, and back here afterwards. Another role: to its own home.
  if (state.status !== 'signedIn') return <Redirect href={signInHref(pathname) as Href} />;
  if (state.user.role !== 'student') return <Redirect href="/" />;

  return (
    <Tabs screenOptions={options}>
      <Tabs.Screen name="home" options={{ title: t('tabs.home'), tabBarIcon: tabIcon(House) }} />
      <Tabs.Screen
        name="search"
        options={{ title: t('tabs.search'), tabBarIcon: tabIcon(Search) }}
      />
      <Tabs.Screen
        name="appointments"
        options={{ title: t('tabs.appointments'), tabBarIcon: tabIcon(CalendarDays) }}
      />
      <Tabs.Screen
        name="profile"
        options={{ title: t('tabs.profile'), tabBarIcon: tabIcon(UserRound) }}
      />
    </Tabs>
  );
}

import { useTranslation } from 'react-i18next';

import { usePinToggle } from '@/api/queries';
import type { ProfessorSummary } from '@/api/types';
import { useToast } from '@/components/Toast';
import { professorName } from '@/lib/names';
import { playPinSound } from '@/lib/sound';
import { useSettings } from '@/settings/SettingsProvider';
import type { Language } from '@/theme/tokens';

/**
 * Pin or unpin a professor and confirm it with a toast (or say it failed). The pin's sound
 * plays at once, inside the tap (browsers allow sound only then), unless Settings turned it off.
 */
export function usePinWithToast() {
  const { t, i18n } = useTranslation();
  const language: Language = i18n.language === 'ar' ? 'ar' : 'en';
  const toast = useToast();
  const pinToggle = usePinToggle();
  const { sounds } = useSettings();
  return (professor: ProfessorSummary, pin: boolean) => {
    const name = professorName(professor, language, t);
    if (sounds) playPinSound(pin);
    pinToggle.mutate(
      { professor, pin },
      {
        onSuccess: () => toast(t(pin ? 'home.pinned' : 'home.unpinned', { name })),
        onError: () => toast(t('home.pin_failed')),
      },
    );
  };
}

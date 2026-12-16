import type { ProfessorSummary } from '@/api/types';
import type { StatusKey } from '@/theme/tokens';
import { voiceNextMove } from './nextMove';

function huda(status: StatusKey, is_pinned?: boolean | null): ProfessorSummary {
  return {
    professor_id: 3,
    full_name_ar: 'هدى القحطاني',
    full_name_en: 'Huda Al-Qahtani',
    honorific: 'dr',
    department: {
      department_id: 2,
      code: 'CYB',
      name_ar: 'الأمن السيبراني',
      name_en: 'Cybersecurity',
      college: { college_id: 1, code: 'CCCS', name_ar: 'كلية', name_en: 'College' },
    },
    office: null,
    status: {
      status,
      confirmed: true,
      source: 'override',
      note: null,
      until: null,
      updated_at: null,
    },
    has_office_hours_today: true,
    is_pinned,
  };
}

describe('the next step after "Is Dr. Huda in?"', () => {
  it('keeps today\'s "Open profile" when tips are off, whatever the status', () => {
    expect(voiceNextMove(huda('in_office'), false)).toBe('open');
    expect(voiceNextMove(huda('away', false), false)).toBe('open');
  });

  it('suggests booking when she is in her office, pinned or not', () => {
    expect(voiceNextMove(huda('in_office', false), true)).toBe('book');
    expect(voiceNextMove(huda('in_office', true), true)).toBe('book');
  });

  it('suggests pinning when she is not in and not pinned', () => {
    for (const status of ['away', 'in_class', 'busy', 'unknown'] as const) {
      expect(voiceNextMove(huda(status, false), true)).toBe('pin');
    }
    // A summary without the pin flag counts as not pinned.
    expect(voiceNextMove(huda('away', null), true)).toBe('pin');
    expect(voiceNextMove(huda('away'), true)).toBe('pin');
  });

  it('suggests booking when she is not in but already pinned', () => {
    for (const status of ['away', 'in_class', 'busy', 'unknown'] as const) {
      expect(voiceNextMove(huda(status, true), true)).toBe('book');
    }
  });
});

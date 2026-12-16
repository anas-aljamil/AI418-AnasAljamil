/**
 * Asking in writing (the Expo Go app and browsers without a recognizer): the Ask button opens
 * a question field, and a typed "Is Dr. Huda in?" gets the same answer and "What next?" buttons
 * as a spoken one (M3 fix F3). Jest runs as a phone, so there is no recognizer here.
 */
import { fireEvent, screen } from '@testing-library/react-native';

import { api } from '@/api/client';
import type { ProfessorSummary } from '@/api/types';
import { renderWithProviders } from '@/test-utils';
import { VoiceAssistant } from './VoiceAssistant';

jest.mock('@/api/client', () => ({ ...jest.requireActual('@/api/client'), api: jest.fn() }));
const mockApi = api as jest.MockedFunction<typeof api>;

const huda: ProfessorSummary = {
  professor_id: 3,
  full_name_ar: 'هدى القحطاني',
  full_name_en: 'Huda Al-Qahtani',
  honorific: 'dr',
  department: {
    department_id: 1,
    code: 'AI',
    name_ar: 'الذكاء الاصطناعي',
    name_en: 'Artificial Intelligence',
    college: { college_id: 1, code: 'CCCS', name_ar: 'كلية', name_en: 'College' },
  },
  office: null,
  status: {
    status: 'away',
    confirmed: true,
    source: 'override',
    note: null,
    until: null,
    updated_at: null,
  },
  has_office_hours_today: false,
  is_pinned: false,
};

beforeEach(() => {
  mockApi.mockReset();
  mockApi.mockImplementation(async (path: string, method = 'GET') => {
    if (path.startsWith('/professors?')) return { items: [huda], total: 1, limit: 50, offset: 0 };
    if (path === '/me/pins/3' && method === 'PUT') return undefined;
    throw new Error(`unexpected ${method} ${path}`);
  });
});

it('answers a typed question and offers the next step', async () => {
  await renderWithProviders(<VoiceAssistant onTypeInstead={() => undefined} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Ask about a professor' }));
  // No listening and no language chips: a question field and an Ask button.
  expect(screen.queryByText('Listening…')).toBeNull();
  expect(screen.getByRole('button', { name: 'Ask' })).toBeDisabled();

  await fireEvent.changeText(screen.getByLabelText('Your question'), 'Is Dr. Huda in?');
  await fireEvent.press(screen.getByRole('button', { name: 'Ask' }));

  expect(await screen.findByText('You asked: “Is Dr. Huda in?”')).toBeTruthy();
  expect(screen.getByText('What next?')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Open profile' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Pin Dr. Huda Al-Qahtani' }));
  expect(mockApi).toHaveBeenCalledWith('/me/pins/3', 'PUT');
});

it('goes back to the question, kept, when the answer is not the right professor', async () => {
  await renderWithProviders(<VoiceAssistant onTypeInstead={() => undefined} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Ask about a professor' }));
  await fireEvent.changeText(screen.getByLabelText('Your question'), 'Is Dr. Zainab in?');
  await fireEvent.press(screen.getByRole('button', { name: 'Ask' }));

  expect(
    await screen.findByText("“Is Dr. Zainab in?” doesn't match a professor's name."),
  ).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Type instead' })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Change the question' }));
  expect(screen.getByLabelText('Your question').props.value).toBe('Is Dr. Zainab in?');
});

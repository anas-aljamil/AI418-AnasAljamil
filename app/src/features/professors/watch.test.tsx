/**
 * "Tell me when they're in" (2026-12-09): the card offers the watch, shows it waiting with the
 * date it ends and Stop, and a refused watch (the professor came in meanwhile) says why.
 */
import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { api, ApiError } from '@/api/client';
import type { ProfessorDetail } from '@/api/types';
import { renderWithProviders, testDepartment } from '@/test-utils';
import { WatchCard } from './WatchCard';

jest.mock('@/api/client', () => ({ ...jest.requireActual('@/api/client'), api: jest.fn() }));
const mockApi = api as jest.MockedFunction<typeof api>;

const noura = {
  professor_id: 1,
  full_name_ar: 'نورة الحربي',
  full_name_en: 'Noura Al-Harbi',
  honorific: 'dr',
  academic_rank: 'assistant_professor',
  department: testDepartment(1, 'SE', 'هندسة البرمجيات', 'Software Engineering'),
  office: null,
  status: {
    status: 'away',
    confirmed: true,
    source: 'schedule',
    note: null,
    until: null,
    updated_at: null,
  },
  has_office_hours_today: true,
  is_pinned: false,
  today: { date: '2026-10-05', day_of_week: 1, now_local_time: '10:00', blocks: [] },
  week: [],
  booking_periods: [],
  booking_days: [],
  messages_closed_until: null,
  watching_until: null,
} as ProfessorDetail;

beforeEach(() => mockApi.mockReset());

test('offers to tell the student when the professor is in, and asks the API', async () => {
  mockApi.mockResolvedValue(undefined);
  await renderWithProviders(<WatchCard professor={noura} />);
  expect(screen.getByText('Not in right now. Want to know when Dr. Noura is?')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Tell me when Dr. Noura is in' }));
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith('/me/watches/1', 'PUT'));
  expect(await screen.findByText("We'll tell you when Dr. Noura is in.")).toBeTruthy();
});

test('a waiting watch says until when, and Stop ends it', async () => {
  mockApi.mockResolvedValue(undefined);
  await renderWithProviders(
    <WatchCard professor={{ ...noura, watching_until: '2026-10-12T07:00:00Z' }} />,
  );
  expect(screen.getByText("We'll tell you when Dr. Noura is in")).toBeTruthy();
  expect(screen.getByText(/^Waiting until /)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Stop waiting for Dr. Noura' }));
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith('/me/watches/1', 'DELETE'));
});

test('a refused watch says the professor is in now', async () => {
  mockApi.mockRejectedValue(new ApiError(409, 'PROFESSOR_IN', 'in'));
  await renderWithProviders(<WatchCard professor={noura} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Tell me when Dr. Noura is in' }));
  expect(await screen.findByText('They are in their office now.')).toBeTruthy();
});

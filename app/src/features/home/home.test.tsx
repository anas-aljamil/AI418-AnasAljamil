/**
 * Student home (DESIGN.md 7.2) with the API mocked: pinned professors as doors in the corridor,
 * visible without a tap, the next appointment, the department list, and the empty, error and
 * search states.
 */
import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { api, ApiError } from '@/api/client';
import type { Appointment, Me, ProfessorSummary } from '@/api/types';
import HomeScreen from '@/app/(student)/home';
import { renderWithProviders, testDepartment } from '@/test-utils';

jest.mock('@/api/client', () => ({ ...jest.requireActual('@/api/client'), api: jest.fn() }));
const softwareEngineering = testDepartment(1, 'SE', 'هندسة البرمجيات', 'Software Engineering');
const mockUser = {
  user_id: 9,
  role: 'student',
  full_name_ar: 'سعد المطيري',
  full_name_en: 'Saad Al-Mutairi',
  student: { university_no: 'S1001', study_year: 3, department: softwareEngineering },
} as Me;
jest.mock('@/auth/AuthProvider', () => ({
  useUser: () => mockUser,
  useAuth: () => ({ state: { status: 'signedIn', user: mockUser } }),
}));

const mockApi = api as jest.MockedFunction<typeof api>;
const minutesAgo = (m: number) => new Date(Date.now() - m * 60000).toISOString();

function professor(
  id: number,
  name: string,
  status: ProfessorSummary['status']['status'],
  extra: Partial<ProfessorSummary> = {},
): ProfessorSummary {
  return {
    professor_id: id,
    full_name_ar: name,
    full_name_en: name,
    honorific: 'dr',
    department: softwareEngineering,
    office: { office_id: 1, building_code: 'A', floor: 2, room_number: '214' },
    status: {
      status,
      confirmed: true,
      source: 'override',
      note: null,
      until: null,
      updated_at: minutesAgo(3),
    },
    has_office_hours_today: true,
    is_pinned: false,
    ...extra,
  };
}

const noura = professor(1, 'Noura Al-Harbi', 'in_office', { is_pinned: true });
const khalid = professor(2, 'Khalid Al-Otaibi', 'away');
const appointment: Appointment = {
  appointment_id: 7,
  status: 'pending',
  starts_at: new Date(Date.now() + 2 * 86_400_000).toISOString(),
  ends_at: new Date(Date.now() + 2 * 86_400_000 + 900_000).toISOString(),
  cancel_deadline: new Date(Date.now() + 2 * 86_400_000 - 3_600_000).toISOString(),
  topic: null,
  note: null,
  decline_reason: null,
  student: { user_id: 9, full_name_ar: 'سعد المطيري', full_name_en: 'Saad Al-Mutairi' },
  professor: {
    user_id: 1,
    full_name_ar: 'نورة الحربي',
    full_name_en: 'Noura Al-Harbi',
    honorific: 'dr',
    office: { office_id: 1, building_code: 'A', floor: 2, room_number: '214' },
  },
};

type Routes = Record<string, unknown | (() => unknown)>;
function serve(routes: Routes) {
  mockApi.mockImplementation(async (path: string, method = 'GET') => {
    const match = Object.keys(routes).find((prefix) => `${method} ${path}`.startsWith(prefix));
    if (!match) throw new Error(`unexpected ${method} ${path}`);
    const answer = routes[match];
    return typeof answer === 'function' ? (answer as () => unknown)() : answer;
  });
}
const page = (items: unknown[]) => ({ items, total: items.length, limit: 50, offset: 0 });
const standard: Routes = {
  'GET /me/pins': page([noura]),
  'GET /professors?department_id=1': page([noura, khalid]),
  'GET /appointments': page([appointment]),
  'GET /notifications': page([]),
};

beforeEach(() => mockApi.mockReset());

it('shows pinned statuses, the next appointment and the department with no taps', async () => {
  serve(standard);
  await renderWithProviders(<HomeScreen />);
  // The corridor: one door per pinned professor, and the answer in words above it.
  expect(await screen.findByRole('button', { name: 'Dr. Noura, In office' })).toBeTruthy();
  expect(screen.getByText('One of your professors is in the office now')).toBeTruthy();
  expect(screen.getByText(/Good (morning|afternoon|evening), Saad/)).toBeTruthy();
  expect(await screen.findByText('Waiting for approval')).toBeTruthy();
  expect(screen.getByText('Building A, room 214')).toBeTruthy();
  expect(
    // Every row here is the student's department, so the row does not repeat it.
    await screen.findByLabelText('Dr. Khalid Al-Otaibi, Away'),
  ).toBeTruthy();
});

it('invites the student to search and pin when nothing is pinned', async () => {
  serve({ ...standard, 'GET /me/pins': page([]) });
  await renderWithProviders(<HomeScreen />);
  expect(await screen.findByText('No professors pinned yet')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Search professors' })).toBeTruthy();
});

it('says when the department has no professors yet, not that nobody is in', async () => {
  serve({ ...standard, 'GET /professors?department_id=1': page([]) });
  await renderWithProviders(<HomeScreen />);
  expect(
    await screen.findByText(
      'Your department has no professors in Mawjood yet. Use Search to find professors in other departments.',
    ),
  ).toBeTruthy();
  expect(screen.queryByText('Nobody in your department is in their office right now.')).toBeNull();
});

it('says what went wrong when a section cannot load, and retries', async () => {
  let pinsFail = true;
  serve({
    ...standard,
    'GET /me/pins': () => {
      if (pinsFail) throw new ApiError(0, 'NETWORK', 'unreachable');
      return page([noura]);
    },
  });
  await renderWithProviders(<HomeScreen />);
  expect(
    await screen.findByText(
      "Can't reach the Mawjood server. Check your connection, then try again.",
    ),
  ).toBeTruthy();
  pinsFail = false;
  await fireEvent.press(screen.getAllByRole('button', { name: 'Try again' })[0]!);
  expect(await screen.findByRole('button', { name: 'Dr. Noura, In office' })).toBeTruthy();
});

it('searches as you type and pins from the results', async () => {
  serve({
    ...standard,
    'GET /professors?lang=en&limit=50&q=khalid': page([khalid]),
    'PUT /me/pins/2': undefined,
  });
  await renderWithProviders(<HomeScreen />);
  await fireEvent.changeText(screen.getByLabelText('Search professors'), 'khalid');
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith(expect.stringContaining('q=khalid')));
  expect(screen.getByText('Results')).toBeTruthy();
  await fireEvent.press(await screen.findByRole('button', { name: 'Pin Dr. Khalid Al-Otaibi' }));
  await waitFor(() => expect(mockApi).toHaveBeenCalledWith('/me/pins/2', 'PUT'));
  expect(await screen.findByText('Dr. Khalid Al-Otaibi is pinned')).toBeTruthy();
});

it('says so when no professor matches', async () => {
  serve({ ...standard, 'GET /professors?lang=en&limit=50&q=zzz': page([]) });
  await renderWithProviders(<HomeScreen />);
  await fireEvent.changeText(screen.getByLabelText('Search professors'), 'zzz');
  expect(await screen.findByText(/No professor matches “zzz”/)).toBeTruthy();
});

it('when nobody is in, names who is back first, with a button to their profile', async () => {
  const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
  const away = (id: number, name: string, hours: number | null) =>
    professor(id, name, 'away', {
      status: { ...khalid.status, next_in_office: hours === null ? null : at(hours) },
    });
  const later = away(3, 'Reem Al-Dosari', 50);
  const sooner = away(4, 'Faisal Al-Shammari', 26);
  const unknown = away(5, 'Omar Al-Zahrani', null);
  serve({ ...standard, 'GET /professors?department_id=1': page([later, unknown, sooner]) });
  await renderWithProviders(<HomeScreen />);
  expect(await screen.findByText(/^Dr\. Faisal Al-Shammari is back first: /)).toBeTruthy();
  // The list: whoever is back soonest first, nobody-due last.
  const rows = screen
    .getAllByRole('button')
    .map((b) => b.props.accessibilityLabel as string | undefined)
    .filter((label) => label?.startsWith('Dr. ') && label.includes('Al-'));
  expect(rows.map((label) => label?.split(',')[0])).toEqual([
    'Dr. Faisal Al-Shammari',
    'Dr. Reem Al-Dosari',
    'Dr. Omar Al-Zahrani',
  ]);
  expect(screen.getByRole('button', { name: 'See Dr. Faisal' })).toBeTruthy();
});

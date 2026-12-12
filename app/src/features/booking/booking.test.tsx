/**
 * Booking sheet (DESIGN.md 7.5): the start and the end are each chosen on an hour wheel and a
 * minute wheel (start 2026-11-18, end 2026-12-12), the day's first free start to begin with,
 * ending 15 minutes later; unavailable starts stay, cannot be chosen and say why; the end
 * wheel lists every 5-minute end that fits and nothing past it; an error never loses the topic or note (a time someone else just took moves to
 * the first free one), and success shows the "Booked with ..." moment.
 */
import { screen, waitFor, fireEvent, within } from '@testing-library/react-native';

import { api, ApiError } from '@/api/client';
import type { ProfessorDetail } from '@/api/types';
import i18n from '@/i18n';
import { dateText } from '@/lib/dates';
import { bookingDays } from '@/lib/format';
import { renderWithProviders, testDepartment } from '@/test-utils';
import { BookingSheet } from './BookingSheet';

jest.mock('@/api/client', () => ({ ...jest.requireActual('@/api/client'), api: jest.fn() }));
const mockApi = api as jest.MockedFunction<typeof api>;

const department = testDepartment(1, 'SE', 'هندسة البرمجيات', 'Software Engineering');
const noura = {
  professor_id: 1,
  full_name_ar: 'نورة الحربي',
  full_name_en: 'Noura Al-Harbi',
  honorific: 'dr',
  academic_rank: 'assistant_professor',
  department,
  office: { office_id: 1, building_code: 'A', floor: 2, room_number: '214' },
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
  booking_periods: [
    {
      period_id: 1,
      day_of_week: 3,
      on_date: null,
      ends_on: null,
      skipped_dates: [],
      start_time: '10:00',
      end_time: '12:00',
    },
  ],
  // Every day of the booking window has a booking time here (the slots below are mocked).
  booking_days: bookingDays(new Date()).map((day) => day.date),
  messages_closed_until: null,
} as ProfessorDetail;

const inTwoDays = Date.now() + 2 * 86_400_000;
const at = (minutes: number) => new Date(inTwoDays + minutes * 60_000).toISOString();
const slots = {
  professor_id: 1,
  date: '2026-10-07',
  default_minutes: 15,
  step_minutes: 5,
  slots: [
    { starts_at: at(0), local_time: '10:00', available: true, reason: null, max_minutes: 15 },
    { starts_at: at(5), local_time: '10:05', available: true, reason: null, max_minutes: 10 },
    { starts_at: at(10), local_time: '10:10', available: true, reason: null, max_minutes: 5 },
    { starts_at: at(15), local_time: '10:15', available: false, reason: 'taken', max_minutes: 0 },
    { starts_at: at(60), local_time: '11:00', available: true, reason: null, max_minutes: 60 },
  ],
};

function serve(onBook: () => unknown) {
  mockApi.mockImplementation(async (path: string, method = 'GET') => {
    if (path.startsWith('/professors/1/slots')) return slots;
    if (path === '/appointments' && method === 'POST') return onBook();
    throw new Error(`unexpected ${method} ${path}`);
  });
}

/** One wheel, by its name ("Start hour", "End minutes"), to find its rows in. */
const wheel = async (name: string) => within(await screen.findByLabelText(name));

/** Turns a pair of wheels to a time: the hour first when it is another one, then the minutes.
 * Each wheel row is a radio, so a tap chooses it, as a screen reader would. */
async function turn(side: 'Start' | 'End', time: string, hour?: string) {
  if (hour) await fireEvent.press((await wheel(`${side} hour`)).getByRole('radio', { name: hour }));
  await fireEvent.press((await wheel(`${side} minutes`)).getByRole('radio', { name: time }));
}
const chooseStart = (time: string, hour?: string) => turn('Start', time, hour);
const chooseEnd = (time: string, hour?: string) => turn('End', time, hour);

async function chooseTimeAndTopic() {
  await renderWithProviders(<BookingSheet professor={noura} visible onClose={() => undefined} />);
  await chooseStart('10:00 AM');
  await fireEvent.press(screen.getByRole('button', { name: 'Advising' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Book 10:00 AM, 15 min' }));
}

beforeEach(() => mockApi.mockReset());

it('keeps the time, topic and note when the API refuses the booking', async () => {
  serve(() => {
    throw new ApiError(409, 'BOOKING_LIMIT', 'raw');
  });
  await chooseTimeAndTopic();
  expect(
    await screen.findByText(
      'You already have 2 upcoming appointments with this professor. Cancel one to book another.',
    ),
  ).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Book 10:00 AM, 15 min' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Advising' })).toBeSelected();
});

it('moves a time someone else just took to the first free one, and reloads the times', async () => {
  serve(() => {
    throw new ApiError(409, 'SLOT_TAKEN', 'raw');
  });
  await renderWithProviders(<BookingSheet professor={noura} visible onClose={() => undefined} />);
  await chooseStart('10:05 AM');
  await fireEvent.press(screen.getByRole('button', { name: 'Advising' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Book 10:05 AM, 10 min' }));
  expect(
    await screen.findByText('This time was just booked by someone else. Choose another time.'),
  ).toBeTruthy();
  // The wheel is back on the day's first free start; the topic stays.
  expect((await wheel('Start minutes')).getByRole('radio', { name: '10:00 AM' })).toBeChecked();
  expect(screen.getByRole('button', { name: 'Book 10:00 AM, 15 min' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Advising' })).toBeSelected();
  await waitFor(() =>
    expect(
      mockApi.mock.calls.filter(([path]) => String(path).includes('/slots')).length,
    ).toBeGreaterThan(1),
  );
});

it('shows the booked moment: the professor, the time, and the new ticket', async () => {
  serve(() => ({
    starts_at: at(0),
    ends_at: at(15),
    appointment_id: 7,
    status: 'pending',
    professor: {
      user_id: 1,
      full_name_ar: 'نورة الحربي',
      full_name_en: 'Noura Al-Harbi',
      honorific: 'dr',
      office: { office_id: 1, building_code: 'A', floor: 2, room_number: '214' },
    },
  }));
  await chooseTimeAndTopic();
  expect(await screen.findByText(/^Booked with Dr\. Noura Al-Harbi, /)).toBeTruthy();
  // The appointment as its ticket, with the state stamped on, and where to go next.
  expect(screen.getByText('Your appointment')).toBeTruthy();
  expect(screen.getByText('Building A, room 214')).toBeTruthy();
  expect(screen.getByText('Waiting for approval')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'See my appointments' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Done' })).toBeNull(); // the sheet's Close does it
  expect(mockApi).toHaveBeenCalledWith('/appointments', 'POST', {
    professor_id: 1,
    starts_at: slots.slots[0]!.starts_at,
    minutes: 15,
    topic: 'advising',
    note: null,
  });
});

it('shows the free stretches and lets the student choose any end that fits', async () => {
  serve(() => {
    throw new ApiError(409, 'BOOKING_LIMIT', 'raw'); // only the request body matters here
  });
  await renderWithProviders(<BookingSheet professor={noura} visible onClose={() => undefined} />);
  expect(await screen.findByText('Free: 10:00 AM–10:15 AM, 11:00 AM–12:00 PM')).toBeTruthy();
  await chooseStart('11:00 AM', '11 AM');
  // The end starts 15 minutes after the start.
  expect(screen.getByText('11:15 AM')).toBeTruthy();
  expect(screen.getByText('15 minutes')).toBeTruthy();
  await chooseEnd('11:25 AM');
  expect(screen.getByText('25 minutes')).toBeTruthy();
  // Ends go up to the end of the free stretch, 12:00 PM, and no further.
  await chooseEnd('12:00 PM', '12 PM');
  expect((await wheel('End minutes')).queryByRole('radio', { name: '12:05 PM' })).toBeNull();
  await chooseEnd('11:55 AM', '11 AM');
  await fireEvent.press(screen.getByRole('button', { name: 'Book 11:00 AM, 55 min' }));
  expect(mockApi).toHaveBeenCalledWith('/appointments', 'POST', {
    professor_id: 1,
    starts_at: at(60),
    minutes: 55,
    topic: null,
    note: null,
  });
});

it('fits the length to a start with less free time', async () => {
  serve(() => {
    throw new Error('not booked in this test');
  });
  await renderWithProviders(<BookingSheet professor={noura} visible onClose={() => undefined} />);
  await chooseStart('10:10 AM');
  expect(screen.getByText('5 minutes')).toBeTruthy();
  // The only end left is 10:15, where the next booking begins.
  const ends = await wheel('End minutes');
  expect(ends.getAllByRole('radio').map((row) => row.props.accessibilityLabel)).toEqual([
    '10:15 AM',
  ]);
});

it('starts on the first free time of the day, with hours and minutes on two wheels', async () => {
  serve(() => {
    throw new Error('not booked in this test');
  });
  await renderWithProviders(<BookingSheet professor={noura} visible onClose={() => undefined} />);
  // The hour wheel and the minute wheel each have the band's row checked.
  const hours = await wheel('Start hour');
  expect(hours.getByRole('radio', { name: '10 AM' })).toBeChecked();
  expect(hours.getByRole('radio', { name: '11 AM' })).not.toBeChecked();
  expect((await wheel('Start minutes')).getByRole('radio', { name: '10:00 AM' })).toBeChecked();
  expect((await wheel('End minutes')).getByRole('radio', { name: '10:15 AM' })).toBeChecked();
  expect(screen.getByText('Starts')).toBeTruthy();
  expect(screen.getByText('Ends')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Book 10:00 AM, 15 min' })).toBeEnabled();
});

it('dims a taken start, says why, and skips it; another hour keeps a free minute', async () => {
  serve(() => {
    throw new Error('not booked in this test');
  });
  await renderWithProviders(<BookingSheet professor={noura} visible onClose={() => undefined} />);
  const taken = await screen.findByRole('radio', { name: '10:15 AM, booked' });
  expect(taken).toBeDisabled();
  await fireEvent.press(taken);
  expect(screen.getByRole('button', { name: 'Book 10:00 AM, 15 min' })).toBeTruthy();
  await chooseStart('10:05 AM');
  expect(screen.getByRole('button', { name: 'Book 10:05 AM, 10 min' })).toBeEnabled();
  // 11:05 is not a start, so the 11 o'clock hour opens on its first free minute.
  await chooseStart('11:00 AM', '11 AM');
  expect((await wheel('Start minutes')).getByRole('radio', { name: '11:00 AM' })).toBeChecked();
  expect(screen.getByRole('button', { name: 'Book 11:00 AM, 15 min' })).toBeEnabled();
});

it('opens the calendar on the first day with a booking time and dims the others', async () => {
  serve(() => {
    throw new Error('not booked in this test');
  });
  const days = bookingDays(new Date());
  const only = days[days.length - 1]!.date; // just the last day of next week
  await renderWithProviders(
    <BookingSheet
      professor={{ ...noura, booking_days: [only] }}
      visible
      onClose={() => undefined}
    />,
  );
  const t = i18n.t.bind(i18n);
  expect(await screen.findByRole('radio', { name: dateText(only, t) })).toBeChecked();
  const first = days[0]!.date;
  const name = new RegExp(`^${dateText(first, t)}, .*unavailable$`);
  expect(screen.getByRole('radio', { name })).toBeDisabled();
});

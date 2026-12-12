/** Sign-in, the screen the app opens on, with its language switch (DESIGN.md 7.1). */
import { StyleSheet } from 'react-native';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { ApiError } from '@/api/client';
import SignInScreen from '@/app/sign-in';
import { switchLanguage } from '@/i18n';
import { renderWithProviders } from '@/test-utils';

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  router: { replace: (href: string) => mockReplace(href) },
  Redirect: () => null,
  useLocalSearchParams: () => ({}),
}));
jest.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'ar' }] }));
jest.mock('@/i18n', () => ({
  __esModule: true,
  ...jest.requireActual('@/i18n'),
  switchLanguage: jest.fn(async () => undefined),
}));
const mockSignIn = jest.fn();
jest.mock('@/auth/AuthProvider', () => ({
  useAuth: () => ({ state: { status: 'signedOut', user: null }, signIn: mockSignIn }),
}));

beforeEach(() => {
  mockReplace.mockReset();
  mockSignIn.mockReset();
  (switchLanguage as jest.Mock).mockClear();
});

describe('language switch on sign-in', () => {
  it('sits at the top, before the title, and names the other language', async () => {
    await renderWithProviders(<SignInScreen />, 'en');
    const button = screen.getByRole('button', { name: 'Change the language to العربية' });
    expect(button).toHaveTextContent('العربية');
    const order = screen
      .getAllByRole(/button|header/)
      .map((el) => el.props.accessibilityLabel ?? '');
    // The theme button, then the language button in the corner, both before the title.
    expect(order.indexOf('Switch to the dark theme')).toBe(0);
    expect(order.indexOf('Change the language to العربية')).toBe(1);
  });
  it('switches to Arabic in one tap', async () => {
    await renderWithProviders(<SignInScreen />, 'en');
    await fireEvent.press(screen.getByRole('button', { name: 'Change the language to العربية' }));
    expect(switchLanguage).toHaveBeenCalledWith('ar');
  });

  it('in Arabic, offers English', async () => {
    await renderWithProviders(<SignInScreen />, 'ar');
    await fireEvent.press(screen.getByRole('button', { name: 'غيّر اللغة إلى English' }));
    expect(switchLanguage).toHaveBeenCalledWith('en');
  });
});

describe('theme switch on sign-in', () => {
  it('switches to the other theme in one tap and offers the way back', async () => {
    await renderWithProviders(<SignInScreen />, 'en');
    await fireEvent.press(screen.getByRole('button', { name: 'Switch to the dark theme' }));
    expect(await screen.findByRole('button', { name: 'Switch to the light theme' })).toBeTruthy();
  });

  it('names the action in Arabic', async () => {
    await renderWithProviders(<SignInScreen />, 'ar');
    // The theme saved by the test above may still be in the mocked storage.
    expect(screen.getByRole('button', { name: /^بدّل إلى المظهر (الداكن|الفاتح)$/ })).toBeTruthy();
  });
});

describe('sign-in screen', () => {
  it('labels both fields and asks for what is missing', async () => {
    await renderWithProviders(<SignInScreen />, 'en');
    expect(screen.getByLabelText('University email')).toBeTruthy();
    expect(screen.getByLabelText('Password')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter your email and password.')).toBeTruthy();
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it.each([
    ['INVALID_CREDENTIALS', 401, 'The email or password is incorrect.'],
    ['RATE_LIMITED', 429, 'Too many attempts. Wait a minute, then try again.'],
    ['NETWORK', 0, "Can't reach the Mawjood server. Check your connection, then try again."],
    ['SOMETHING_ELSE', 500, 'Something went wrong on the server. Try again in a moment.'],
  ])('explains %s', async (code, status, message) => {
    mockSignIn.mockRejectedValueOnce(new ApiError(status, code, 'raw server text'));
    await renderWithProviders(<SignInScreen />, 'en');
    await fireEvent.changeText(screen.getByLabelText('University email'), '4412345@upm.edu.sa');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'wrong');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText(message)).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('signs in and lets the start route pick the home for the role', async () => {
    mockSignIn.mockResolvedValueOnce({ role: 'student' });
    await renderWithProviders(<SignInScreen />, 'ar');
    await fireEvent.changeText(screen.getByLabelText('البريد الجامعي'), '4412345@upm.edu.sa');
    await fireEvent.changeText(screen.getByLabelText('كلمة المرور'), 'Mawjood-Demo-2026');
    await fireEvent.press(screen.getByRole('button', { name: 'تسجيل الدخول' }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
    expect(mockSignIn).toHaveBeenCalledWith('4412345@upm.edu.sa', 'Mawjood-Demo-2026');
  });
});

/** M3 usability study, findings F1 and F2: which email to use, and why sign-in failed. */
describe('sign-in email help (M3 F1, F2)', () => {
  const HINT =
    'Students: your university number, then @upm.edu.sa. Professors: your university email.';
  const DOMAIN_ERROR = 'Use your university email, ending in @upm.edu.sa.';
  const STUDENT_HINT =
    'Students use their university number as the email, for example #######@upm.edu.sa.';

  it('shows which email to use before anything is typed', async () => {
    await renderWithProviders(<SignInScreen />, 'en');
    expect(screen.getByText(HINT)).toBeTruthy();
    expect(screen.getByLabelText('University email')).toHaveProp('accessibilityHint', HINT);
  });

  it('shows the hint in Arabic with the address kept left to right', async () => {
    await renderWithProviders(<SignInScreen />, 'ar');
    expect(
      screen.getByText('الطلاب: رقمك الجامعي ثم ⁦@upm.edu.sa⁩. أعضاء هيئة التدريس: بريدك الجامعي.'),
    ).toBeTruthy();
  });

  it('stops a personal address under the field without calling the server', async () => {
    await renderWithProviders(<SignInScreen />, 'en');
    const email = screen.getByLabelText('University email');
    await fireEvent.changeText(email, '4412345@gmail.com');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'Some-Password-1');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    // Shown under the field, and read out once from the alert region.
    const copies = await screen.findAllByText(DOMAIN_ERROR);
    expect(copies).toHaveLength(2);
    const hidden = copies.filter((copy) => StyleSheet.flatten(copy.props.style)?.opacity === 0);
    expect(hidden).toHaveLength(1);
    expect(screen.queryByText(HINT)).toBeNull(); // the error takes the hint's place
    expect(email).toHaveProp('aria-invalid', true);
    expect(email).toHaveProp('value', '4412345@gmail.com');
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it("lets the admin's address through, but not the other seed addresses", async () => {
    mockSignIn.mockResolvedValueOnce({ role: 'admin' });
    await renderWithProviders(<SignInScreen />, 'en');
    const email = screen.getByLabelText('University email');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'Admin-Private-1');
    await fireEvent.changeText(email, 's.almutairi@university.example');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect((await screen.findAllByText(DOMAIN_ERROR)).length).toBeGreaterThan(0);
    expect(mockSignIn).not.toHaveBeenCalled();

    await fireEvent.changeText(email, 'Admin@university.example');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() =>
      expect(mockSignIn).toHaveBeenCalledWith('Admin@university.example', 'Admin-Private-1'),
    );
  });

  it('after a refused sign-in, also says how a student email is made', async () => {
    mockSignIn.mockRejectedValueOnce(new ApiError(401, 'INVALID_CREDENTIALS', 'raw server text'));
    await renderWithProviders(<SignInScreen />, 'en');
    await fireEvent.changeText(screen.getByLabelText('University email'), 'ahmed@upm.edu.sa');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'wrong');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('The email or password is incorrect.')).toBeTruthy();
    expect(screen.getByText(STUDENT_HINT)).toBeTruthy();
    expect(mockSignIn).toHaveBeenCalledWith('ahmed@upm.edu.sa', 'wrong');
  });

  it('does not add the student hint when the problem is not the email', async () => {
    mockSignIn.mockRejectedValueOnce(new ApiError(429, 'RATE_LIMITED', 'raw server text'));
    await renderWithProviders(<SignInScreen />, 'en');
    await fireEvent.changeText(screen.getByLabelText('University email'), '4412345@upm.edu.sa');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'wrong');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(
      await screen.findByText('Too many attempts. Wait a minute, then try again.'),
    ).toBeTruthy();
    expect(screen.queryByText(STUDENT_HINT)).toBeNull();
  });
});

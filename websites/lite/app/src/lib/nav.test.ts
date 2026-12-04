import { markSignedIn, pageTitle, pageTitleKey, resetNavMemory, safeNext, signInHref } from './nav';

beforeEach(() => resetNavMemory());

describe('safeNext', () => {
  it.each(['/professors/2', '/help', '/appointments?scope=past'])('keeps %s', (path) =>
    expect(safeNext(path)).toBe(path),
  );
  it.each([
    'https://example.com',
    '//example.com',
    '/\\example.com',
    'professors/2',
    '/',
    '/sign-in',
    '/sign-up',
    '/sign-in?next=/home',
    undefined,
    ['/home'],
  ])('refuses %s', (value) => expect(safeNext(value)).toBeNull());
});

describe('signInHref', () => {
  it('remembers the screen a signed-out visitor asked for', () => {
    expect(signInHref('/professors/2')).toBe('/sign-in?next=%2Fprofessors%2F2');
    expect(signInHref('/')).toBe('/sign-in');
  });

  it('forgets it after a sign-out in the same visit', () => {
    markSignedIn();
    expect(signInHref('/profile')).toBe('/sign-in');
  });
});

describe('pageTitleKey', () => {
  it.each([
    ['/home', 'tabs.home'],
    ['/search', 'tabs.search'],
    ['/sign-up', 'signup.title'],
    ['/admin/account', 'tabs.account'],
    ['/professors/12/', 'titles.professor'],
    ['/messages', 'not_found.title'],
    ['/no-such-page', 'not_found.title'],
  ])('names %s', (path, key) => expect(pageTitleKey(path)).toBe(key));

  it('leaves the start route and My status alone', () => {
    expect(pageTitleKey('/')).toBeNull();
    expect(pageTitleKey('/staff/status')).toBeNull();
  });
});

describe('pageTitle', () => {
  it('puts the screen before the app name', () => {
    expect(pageTitle('Search', 'Mawjood')).toBe('Search | Mawjood');
    expect(pageTitle(null, 'Mawjood')).toBe('Mawjood');
  });
});

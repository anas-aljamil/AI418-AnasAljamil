import { isLiteBuild, LITE, liteKey } from './edition';

describe('the lite build switch', () => {
  it('is on only for EXPO_PUBLIC_LITE=1', () => {
    expect(isLiteBuild('1')).toBe(true);
    expect(isLiteBuild(undefined)).toBe(false);
    expect(isLiteBuild('0')).toBe(false);
    expect(isLiteBuild('true')).toBe(false);
  });

  it('is off in the tests, which check the full app', () => {
    expect(LITE).toBe(false);
  });

  it('picks the lite sentence only in the lite build', () => {
    expect(liteKey('help.a4', true)).toBe('help.a4_lite');
    expect(liteKey('help.a4', false)).toBe('help.a4');
  });
});

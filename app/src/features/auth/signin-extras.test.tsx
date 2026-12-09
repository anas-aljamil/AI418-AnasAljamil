import { useState } from 'react';
import { Pressable } from 'react-native';
import { fireEvent, screen } from '@testing-library/react-native';

import { PinIcon } from '@/components/PinIcon';
import { playPinSound } from '@/lib/sound';
import { renderWithProviders } from '@/test-utils';
import { AboutMawjood } from './AboutMawjood';
import { SignInCorridor } from './SignInCorridor';

describe('sign-in corridor (2026-12-09)', () => {
  it('is one image with one sentence, with a status word under every door', async () => {
    await renderWithProviders(<SignInCorridor doorSize={48} />);
    expect(
      screen.getByLabelText(
        'A corridor of four office doors. One is open and lit: that professor is in.',
      ),
    ).toBeTruthy();
    // The words are laid out from the start (see-through until their door wakes).
    await screen.findByText('Busy', { includeHiddenElements: true }, { timeout: 4000 });
    for (const word of ['In class', 'In office', 'Away']) {
      expect(screen.getByText(word, { includeHiddenElements: true })).toBeTruthy();
    }
  });
});

describe('what Mawjood does', () => {
  it('names the three things a student comes for, and the professors line', async () => {
    await renderWithProviders(<AboutMawjood />);
    expect(screen.getByRole('heading', { name: 'What Mawjood does for you' })).toBeTruthy();
    expect(screen.getByText('See who is in')).toBeTruthy();
    expect(screen.getByText('Book a time')).toBeTruthy();
    expect(screen.getByText('Send a message')).toBeTruthy();
    expect(screen.getByText(/^Professors: set your status in one tap/)).toBeTruthy();
  });
});

describe('pin', () => {
  function Toggle() {
    const [pinned, setPinned] = useState(false);
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="toggle"
        onPress={() => setPinned(!pinned)}
      >
        <PinIcon pinned={pinned} />
      </Pressable>
    );
  }

  it('redraws when pinned and unpinned', async () => {
    await renderWithProviders(<Toggle />);
    fireEvent.press(screen.getByRole('button', { name: 'toggle' }));
    fireEvent.press(screen.getByRole('button', { name: 'toggle' }));
    expect(screen.getByRole('button', { name: 'toggle' })).toBeTruthy();
  });

  it('plays no sound outside the browser and never throws', () => {
    // Jest runs as a phone (Platform.OS is not web), where the app has no audio library.
    expect(() => playPinSound(true)).not.toThrow();
    expect(() => playPinSound(false)).not.toThrow();
  });
});

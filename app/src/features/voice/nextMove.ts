/**
 * The next step offered after a voice answer to "Is Dr. X in?" (M3 fix F3, usability study
 * task T3: a student who heard the answer did not know what to do next). Pure, so it is tested
 * on its own (nextMove.test.ts); VoicePanel turns the result into buttons.
 *
 * Owner report 2026-12-16 ("nothing changed", a screenshot of Dr. Noura, pinned and away, with
 * only Open profile): a pinned professor who is not in now gets Book too, so every answer to
 * "Is … in?" has a next step while tips are on.
 */
import type { ProfessorSummary } from '@/api/types';

/**
 * book: in the office now, or not in but already pinned (book a time instead of waiting at the
 * door); pin: not in and not pinned, so follow her status from Home; open: only Open profile.
 */
export type VoiceNextMove = 'book' | 'pin' | 'open';

/** `tips` is the Next-step tips setting; with it off the answer keeps only "Open profile". */
export function voiceNextMove(professor: ProfessorSummary, tips: boolean): VoiceNextMove {
  if (!tips) return 'open';
  if (professor.status.status === 'in_office') return 'book';
  return professor.is_pinned === true ? 'book' : 'pin';
}

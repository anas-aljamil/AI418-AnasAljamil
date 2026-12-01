/**
 * The next step offered after a voice answer to "Is Dr. X in?" (M3 fix F3, usability study
 * task T3: a student who heard the answer did not know what to do next). Pure, so it is tested
 * on its own (nextMove.test.ts); VoicePanel turns the result into buttons.
 */
import type { ProfessorSummary } from '@/api/types';

/** book: in the office now; pin: not in, so follow her status from Home; open: today's buttons. */
export type VoiceNextMove = 'book' | 'pin' | 'open';

/** `tips` is the Next-step tips setting; with it off the answer keeps only "Open profile". */
export function voiceNextMove(professor: ProfessorSummary, tips: boolean): VoiceNextMove {
  if (!tips) return 'open';
  if (professor.status.status === 'in_office') return 'book';
  return professor.is_pinned === true ? 'open' : 'pin';
}

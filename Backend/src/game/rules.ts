import crypto from 'crypto';
import { normalizeWord, parseWordSequence } from './parser';
import type {
  AnswerValidationOptions,
  AnswerValidationResult,
  TurnPlayer,
  TurnResolution,
} from './types';

/**
 * Validates a player's submitted sequence against the stored game sequence (FR-06).
 * Players must repeat all previous words in exact order and add exactly one new word.
 */
export function validateAnswer(
  currentSequence: string[],
  rawAnswer: string,
  options: AnswerValidationOptions = {}
): AnswerValidationResult {
  const submittedWords = parseWordSequence(rawAnswer);
  const expectedCount = currentSequence.length + 1;

  if (submittedWords.length === 0) {
    return {
      valid: false,
      reason: 'EMPTY_ANSWER',
      submittedWords,
      expectedCount,
    };
  }

  if (submittedWords.length < expectedCount) {
    return {
      valid: false,
      reason: 'TOO_FEW_WORDS',
      submittedWords,
      expectedCount,
    };
  }

  if (submittedWords.length > expectedCount) {
    return {
      valid: false,
      reason: 'TOO_MANY_WORDS',
      submittedWords,
      expectedCount,
    };
  }

  for (let i = 0; i < currentSequence.length; i++) {
    const expected = currentSequence[i]!;
    const actual = submittedWords[i]!;
    if (normalizeWord(expected) !== normalizeWord(actual)) {
      return {
        valid: false,
        reason: 'SEQUENCE_MISMATCH',
        submittedWords,
        expectedCount,
        mismatchIndex: i,
        expectedWord: expected,
        actualWord: actual,
      };
    }
  }

  const newWord = submittedWords[submittedWords.length - 1]!;
  if (options.rejectDuplicateWords) {
    const normalizedNew = normalizeWord(newWord);
    const alreadyExists = currentSequence.some((word) => normalizeWord(word) === normalizedNew);
    if (alreadyExists) {
      return {
        valid: false,
        reason: 'DUPLICATE_WORD',
        submittedWords,
        expectedCount,
        duplicateWord: newWord,
      };
    }
  }

  return {
    valid: true,
    submittedWords,
    newWord,
    updatedSequence: [...currentSequence, newWord],
  };
}

/**
 * Determines the next active player (wraps around turnOrder) or resolves the winner (FR-05, FR-08, FR-09).
 */
export function resolveNextTurn(players: TurnPlayer[], currentTurnOrder: number): TurnResolution {
  const activePlayers = players
    .filter((player) => player.status === 'active')
    .sort((a, b) => a.turnOrder - b.turnOrder);

  if (activePlayers.length === 0) {
    return { type: 'no_winner' };
  }

  if (activePlayers.length === 1) {
    return { type: 'winner', winner: activePlayers[0]! };
  }

  const afterCurrent = activePlayers.find((player) => player.turnOrder > currentTurnOrder);
  return {
    type: 'continue',
    nextPlayer: afterCurrent ?? activePlayers[0]!,
  };
}

/**
 * Returns a new array in shuffled order using crypto.randomInt (Fisher-Yates).
 */
export function shuffleItems<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const temp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = temp;
  }
  return copy;
}

/**
 * Generates a URL-safe random invitation token for Telegram deep links (FR-12).
 * Length fits comfortably inside Telegram's 64-character start parameter limit (with "join_" prefix).
 */
export function generateInviteToken(): string {
  return crypto.randomBytes(18).toString('base64url');
}

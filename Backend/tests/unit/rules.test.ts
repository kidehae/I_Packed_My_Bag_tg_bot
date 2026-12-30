import { describe, expect, it } from 'vitest';
import { generateInviteToken, resolveNextTurn, shuffleItems, validateAnswer } from '../../src/game/rules';

describe('validateAnswer', () => {
  it('accepts a single word on the first turn', () => {
    const result = validateAnswer([], 'Apple');
    expect(result).toEqual({
      valid: true,
      submittedWords: ['Apple'],
      newWord: 'Apple',
      updatedSequence: ['Apple'],
    });
  });

  it('accepts exact sequence plus one new word (case-insensitive)', () => {
    const result = validateAnswer(['Apple', 'Banana'], 'apple,  BANANA, Mango');
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.newWord).toBe('Mango');
      expect(result.updatedSequence).toEqual(['Apple', 'Banana', 'Mango']);
    }
  });

  it('rejects wrong order (SRS example)', () => {
    const result = validateAnswer(['Apple', 'Banana'], 'Apple, Mango, Orange');
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.reason).toBe('SEQUENCE_MISMATCH');
      expect(result.mismatchIndex).toBe(1);
      expect(result.expectedWord).toBe('Banana');
      expect(result.actualWord).toBe('Mango');
    }
  });

  it('rejects incomplete sequences', () => {
    const result = validateAnswer(['Apple', 'Banana'], 'Apple, Banana');
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.reason).toBe('TOO_FEW_WORDS');
      expect(result.expectedCount).toBe(3);
    }
  });

  it('rejects sequences with more than one new word', () => {
    const result = validateAnswer(['Apple'], 'Apple, Banana, Mango');
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.reason).toBe('TOO_MANY_WORDS');
      expect(result.expectedCount).toBe(2);
    }
  });

  it('rejects empty input', () => {
    const result = validateAnswer(['Apple'], '   ,  ');
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.reason).toBe('EMPTY_ANSWER');
    }
  });

  it('rejects duplicate words when rejectDuplicateWords is enabled', () => {
    const result = validateAnswer(['Apple', 'Banana'], 'Apple, Banana, apple', {
      rejectDuplicateWords: true,
    });
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.reason).toBe('DUPLICATE_WORD');
    }
  });

  it('allows duplicate words when rejectDuplicateWords is disabled', () => {
    const result = validateAnswer(['Apple', 'Banana'], 'Apple, Banana, apple', {
      rejectDuplicateWords: false,
    });
    expect(result.valid).toBe(true);
  });
});

describe('resolveNextTurn', () => {
  it('moves sequentially and wraps around active players', () => {
    const players = [
      { id: 'p0', turnOrder: 0, status: 'active' as const },
      { id: 'p1', turnOrder: 1, status: 'eliminated' as const },
      { id: 'p2', turnOrder: 2, status: 'active' as const },
    ];
    expect(resolveNextTurn(players, 0)).toEqual({ type: 'continue', nextPlayer: players[2] });
    expect(resolveNextTurn(players, 2)).toEqual({ type: 'continue', nextPlayer: players[0] });
  });

  it('declares the last remaining active player as winner', () => {
    const players = [
      { id: 'p0', turnOrder: 0, status: 'eliminated' as const },
      { id: 'p1', turnOrder: 1, status: 'active' as const },
    ];
    expect(resolveNextTurn(players, 0)).toEqual({ type: 'winner', winner: players[1] });
  });

  it('handles zero remaining active players', () => {
    const players = [
      { id: 'p0', turnOrder: 0, status: 'eliminated' as const },
      { id: 'p1', turnOrder: 1, status: 'eliminated' as const },
    ];
    expect(resolveNextTurn(players, 0)).toEqual({ type: 'no_winner' });
  });
});

describe('helpers', () => {
  it('shuffles without losing or duplicating elements', () => {
    const items = [1, 2, 3, 4, 5, 6];
    const shuffled = shuffleItems(items);
    expect(shuffled).toHaveLength(items.length);
    expect([...shuffled].sort((a, b) => a - b)).toEqual(items);
    expect(items).toEqual([1, 2, 3, 4, 5, 6]); // original untouched
  });

  it('generates URL-safe unique invite tokens fitting Telegram start param limits', () => {
    const a = generateInviteToken();
    const b = generateInviteToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(`join_${a}`.length).toBeLessThanOrEqual(64);
  });
});

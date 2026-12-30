import { describe, expect, it } from 'vitest';
import { cleanWord, normalizeWord, parseWordSequence } from '../../src/game/parser';

describe('game parser', () => {
  it('cleans extra whitespace cleanly', () => {
    expect(cleanWord('  ice   cream  ')).toBe('ice cream');
    expect(normalizeWord('  Apple  ')).toBe('apple');
  });

  it('parses comma-separated sequences', () => {
    expect(parseWordSequence('Apple, Banana, Mango')).toEqual(['Apple', 'Banana', 'Mango']);
  });

  it('parses newline-separated sequences and ignores trailing commas/blank lines', () => {
    expect(parseWordSequence('Apple,\n Banana\n\nMango,')).toEqual(['Apple', 'Banana', 'Mango']);
  });

  it('returns empty array for blank input', () => {
    expect(parseWordSequence('   ,  \n  ')).toEqual([]);
  });
});

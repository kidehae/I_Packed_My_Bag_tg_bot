/**
 * Cleans a single word/phrase token for storage and display.
 * Trims surrounding whitespace and collapses internal whitespace.
 */
export function cleanWord(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

/**
 * Normalizes a word/phrase for case-insensitive comparison.
 */
export function normalizeWord(raw: string): string {
  return cleanWord(raw).toLowerCase();
}

/**
 * Parses a player's submitted answer into an ordered list of words/items.
 *
 * Accepts comma-separated and/or newline-separated lists (matching the SRS example:
 * "Apple, Banana, Mango"). Drops empty entries caused by trailing commas or blank lines.
 */
export function parseWordSequence(rawInput: string): string[] {
  const trimmed = rawInput.trim();
  if (!trimmed) return [];

  return trimmed
    .split(/[,\n\r]+/)
    .map(cleanWord)
    .filter((word) => word.length > 0);
}

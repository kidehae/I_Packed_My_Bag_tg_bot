import type {
  GamePlayer,
  GameSession,
  GameSettings,
  PlayerProfile,
  RoundEvent,
  ValidationResult,
} from '../types/game';

export const BOT_ROSTER: Array<{ firstName: string; username: string }> = [
  { firstName: 'Maya', username: 'maya_pack' },
  { firstName: 'Leo', username: 'leo_mem' },
  { firstName: 'Zara', username: 'zara_bag' },
  { firstName: 'Noah', username: 'noah_chain' },
  { firstName: 'Sora', username: 'sora_loop' },
  { firstName: 'Kai', username: 'kai_rush' },
];

export const BOT_WORD_BANK = [
  'Compass',
  'Passport',
  'Sunglasses',
  'Headphones',
  'Camera',
  'Notebook',
  'Map',
  'Blanket',
  'Thermos',
  'Lantern',
  'Jacket',
  'Sneakers',
  'Charger',
  'Apples',
  'Guitar',
  'Binoculars',
  'Sketchbook',
  'Hoodie',
  'Sandals',
  'Umbrella',
  'Matches',
  'Pillow',
  'Scarf',
  'Lemon',
  'Mango',
  'Backpack',
  'Tickets',
  'Whistle',
  'Chocolate',
  'Canteen',
];

export function cleanWord(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

export function normalizeWord(raw: string): string {
  return cleanWord(raw).toLowerCase();
}

export function parseWordSequence(rawInput: string): string[] {
  const trimmed = rawInput.trim();
  if (!trimmed) return [];
  return trimmed
    .split(/[,\n\r]+/)
    .map(cleanWord)
    .filter((word) => word.length > 0);
}

export function validateAnswer(
  currentSequence: string[],
  rawAnswer: string,
  rejectDuplicateWords = true
): ValidationResult {
  const submittedWords = parseWordSequence(rawAnswer);
  const expectedCount = currentSequence.length + 1;

  if (submittedWords.length === 0) {
    return {
      valid: false,
      reason: 'EMPTY_ANSWER',
      submittedWords,
      expectedCount,
      message: 'Submitted an empty answer.',
    };
  }

  if (submittedWords.length < expectedCount) {
    return {
      valid: false,
      reason: 'TOO_FEW_WORDS',
      submittedWords,
      expectedCount,
      message: `Too few words (got ${submittedWords.length}, expected ${expectedCount}).`,
    };
  }

  if (submittedWords.length > expectedCount) {
    return {
      valid: false,
      reason: 'TOO_MANY_WORDS',
      submittedWords,
      expectedCount,
      message: `Too many words (got ${submittedWords.length}, expected ${expectedCount}).`,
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
        message: `Missed word #${i + 1}: expected "${expected}", got "${actual}".`,
      };
    }
  }

  const newWord = submittedWords[submittedWords.length - 1]!;
  if (rejectDuplicateWords) {
    const exists = currentSequence.some((w) => normalizeWord(w) === normalizeWord(newWord));
    if (exists) {
      return {
        valid: false,
        reason: 'DUPLICATE_WORD',
        submittedWords,
        expectedCount,
        message: `"${newWord}" is already in the bag!`,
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

export function shuffleArray<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

export function randomToken(length = 12): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars[Math.floor(Math.random() * chars.length)];
  }
  return result;
}

export function buildInviteUrl(token: string, botUsername: string): string {
  const cleanBot = botUsername.trim().replace(/^@/, '');
  if (cleanBot) {
    return `https://t.me/${cleanBot}?start=join_${token}`;
  }
  return `${window.location.origin}?invite=${encodeURIComponent(token)}`;
}

export function extractInviteToken(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/(?:start=join_|invite=)([A-Za-z0-9_-]+)/);
  if (urlMatch?.[1]) return urlMatch[1];
  if (trimmed.startsWith('join_')) return trimmed.slice(5);
  if (/^[A-Za-z0-9_-]{4,64}$/.test(trimmed)) return trimmed;
  return null;
}

export function createEvent(
  partial: Omit<RoundEvent, 'id' | 'timestamp'>
): RoundEvent {
  return {
    ...partial,
    id: `evt_${Math.random().toString(36).slice(2, 9)}`,
    timestamp: Date.now(),
  };
}

export function createLocalGameSession(
  host: PlayerProfile,
  settings: GameSettings,
  botUsername: string,
  chatTitle = 'Pack Squad Lobby'
): GameSession {
  const token = randomToken(16);
  const hostPlayer: GamePlayer = {
    id: `gp_${host.id}`,
    userId: host.id,
    firstName: host.firstName,
    username: host.username,
    turnOrder: null,
    status: 'active',
    eliminatedReason: null,
    joinedVia: 'web',
    isBot: false,
    isHost: true,
  };

  return {
    id: `game_${Math.random().toString(36).slice(2, 10)}`,
    code: token.slice(0, 6).toUpperCase(),
    inviteToken: token,
    inviteLink: buildInviteUrl(token, botUsername),
    chatTitle,
    hostId: host.id,
    status: 'waiting',
    players: [hostPlayer],
    currentTurnOrder: null,
    wordSequence: [],
    turnDeadline: null,
    settings,
    winnerId: null,
    events: [
      createEvent({
        type: 'info',
        playerName: host.firstName,
        message: `${host.firstName} opened the lobby.`,
      }),
    ],
    createdAt: Date.now(),
    finishedAt: null,
  };
}

export function getNextTurnPlayer(
  players: GamePlayer[],
  currentTurnOrder: number
): { type: 'continue'; player: GamePlayer } | { type: 'winner'; player: GamePlayer } | { type: 'no_winner' } {
  const active = players
    .filter((p) => p.status === 'active' && p.turnOrder !== null)
    .sort((a, b) => (a.turnOrder ?? 0) - (b.turnOrder ?? 0));

  if (active.length === 0) return { type: 'no_winner' };
  if (active.length === 1) return { type: 'winner', player: active[0]! };

  const after = active.find((p) => (p.turnOrder ?? 0) > currentTurnOrder);
  return { type: 'continue', player: after ?? active[0]! };
}

export function generateBotAnswer(currentSequence: string[]): {
  action: 'answer' | 'timeout';
  rawAnswer: string;
} {
  const length = currentSequence.length;
  // Slightly increasing mistake/timeout probability on longer chains so games feel fun & fair
  const mistakeChance = length < 2 ? 0.04 : Math.min(0.42, 0.08 + length * 0.055);
  const roll = Math.random();

  const used = new Set(currentSequence.map(normalizeWord));
  const candidates = BOT_WORD_BANK.filter((w) => !used.has(normalizeWord(w)));
  const newWord =
    candidates[Math.floor(Math.random() * candidates.length)] ?? `Item${length + 1}`;

  if (roll < mistakeChance * 0.25) {
    return { action: 'timeout', rawAnswer: '' };
  }

  if (roll < mistakeChance && length >= 1) {
    if (length >= 2) {
      // Swap two items in the chain
      const wrong = [...currentSequence];
      const idx = Math.floor(Math.random() * (wrong.length - 1));
      [wrong[idx], wrong[idx + 1]] = [wrong[idx + 1]!, wrong[idx]!];
      return { action: 'answer', rawAnswer: [...wrong, newWord].join(', ') };
    }
    // Forget the first item
    return { action: 'answer', rawAnswer: newWord };
  }

  return { action: 'answer', rawAnswer: [...currentSequence, newWord].join(', ') };
}

export function startLocalGame(session: GameSession): GameSession {
  const ordered = session.settings.randomizeTurnOrder
    ? shuffleArray(session.players)
    : [...session.players];

  const assigned = ordered.map((p, idx) => ({
    ...p,
    turnOrder: idx,
    status: 'active' as const,
    eliminatedReason: null,
  }));

  const first = assigned[0]!;
  return {
    ...session,
    status: 'playing',
    players: assigned,
    currentTurnOrder: 0,
    wordSequence: [],
    turnDeadline: Date.now() + session.settings.turnDurationSeconds * 1000,
    events: [
      createEvent({
        type: 'info',
        message: `Game started! ${first.firstName} goes first.`,
      }),
      ...session.events,
    ],
  };
}

export function applyTurnSubmission(
  session: GameSession,
  playerId: string,
  rawAnswer: string,
  isTimeout = false
): GameSession {
  if (session.status !== 'playing' || session.currentTurnOrder === null) {
    return session;
  }

  const player = session.players.find((p) => p.userId === playerId);
  if (!player || player.status !== 'active' || player.turnOrder !== session.currentTurnOrder) {
    return session;
  }

  const expired =
    isTimeout || (session.turnDeadline !== null && Date.now() > session.turnDeadline);

  if (expired) {
    return eliminatePlayer(session, player, 'timeout', 'Ran out of time!');
  }

  const validation = validateAnswer(
    session.wordSequence,
    rawAnswer,
    session.settings.rejectDuplicateWords
  );

  if (!validation.valid) {
    return eliminatePlayer(session, player, 'wrong_answer', validation.message);
  }

  const next = getNextTurnPlayer(session.players, session.currentTurnOrder);
  if (next.type !== 'continue') {
    const winner = next.type === 'winner' ? next.player : player;
    return {
      ...session,
      status: 'finished',
      wordSequence: validation.updatedSequence,
      currentTurnOrder: null,
      turnDeadline: null,
      winnerId: winner.userId,
      finishedAt: Date.now(),
      players: session.players.map((p) =>
        p.userId === winner.userId ? { ...p, status: 'winner' } : p
      ),
      events: [
        createEvent({
          type: 'winner',
          playerName: winner.firstName,
          message: `${winner.firstName} wins with a ${validation.updatedSequence.length}-word bag!`,
        }),
        ...session.events,
      ],
    };
  }

  return {
    ...session,
    wordSequence: validation.updatedSequence,
    currentTurnOrder: next.player.turnOrder,
    turnDeadline: Date.now() + session.settings.turnDurationSeconds * 1000,
    events: [
      createEvent({
        type: 'valid',
        playerName: player.firstName,
        message: `${player.firstName} packed "${validation.newWord}"`,
        detail: `Next up: ${next.player.firstName}`,
      }),
      ...session.events,
    ],
  };
}

function eliminatePlayer(
  session: GameSession,
  player: GamePlayer,
  reason: 'wrong_answer' | 'timeout',
  detail: string
): GameSession {
  const updatedPlayers = session.players.map((p) =>
    p.userId === player.userId
      ? { ...p, status: 'eliminated' as const, eliminatedReason: reason }
      : p
  );

  const next = getNextTurnPlayer(updatedPlayers, session.currentTurnOrder ?? 0);
  if (next.type === 'continue') {
    return {
      ...session,
      players: updatedPlayers,
      currentTurnOrder: next.player.turnOrder,
      turnDeadline: Date.now() + session.settings.turnDurationSeconds * 1000,
      events: [
        createEvent({
          type: 'eliminated',
          playerName: player.firstName,
          message: `${player.firstName} eliminated`,
          detail: `${detail} Next up: ${next.player.firstName}.`,
        }),
        ...session.events,
      ],
    };
  }

  if (next.type === 'winner') {
    return {
      ...session,
      status: 'finished',
      currentTurnOrder: null,
      turnDeadline: null,
      winnerId: next.player.userId,
      finishedAt: Date.now(),
      players: updatedPlayers.map((p) =>
        p.userId === next.player.userId ? { ...p, status: 'winner' } : p
      ),
      events: [
        createEvent({
          type: 'winner',
          playerName: next.player.firstName,
          message: `${next.player.firstName} wins the round!`,
          detail: `${player.firstName} was eliminated (${detail})`,
        }),
        ...session.events,
      ],
    };
  }

  return {
    ...session,
    status: 'finished',
    currentTurnOrder: null,
    turnDeadline: null,
    winnerId: null,
    finishedAt: Date.now(),
    players: updatedPlayers,
    events: [
      createEvent({
        type: 'no_winner',
        message: 'Game over — no players remaining.',
        detail,
      }),
      ...session.events,
    ],
  };
}

import type { GamePlayerWithUserRow } from '../../db/types';
import type { AnswerValidationFailure } from '../../game/types';
import type { LobbySnapshot, StartedGameResult } from '../../services/gameService';
import type { LeaderboardEntry } from '../../services/leaderboardService';

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatPlayerMention(player: {
  telegram_id: string | number;
  first_name: string;
  username?: string | null;
}): string {
  const safeName = escapeHtml(player.first_name);
  return `<a href="tg://user?id=${encodeURIComponent(String(player.telegram_id))}">${safeName}</a>`;
}

export function formatPlayerName(player: {
  first_name: string;
  username?: string | null;
}): string {
  const safeName = escapeHtml(player.first_name);
  return player.username ? `${safeName} (@${escapeHtml(player.username)})` : safeName;
}

export function formatSequence(sequence: string[]): string {
  if (sequence.length === 0) return '<i>(empty)</i>';
  return sequence.map((word) => escapeHtml(word)).join(', ');
}

export function formatWelcomeMessage(): string {
  return [
    '🎒 <b>Welcome to I Packed My Bag!</b>',
    '',
    'A multiplayer memory-chain game for Telegram groups. Take turns repeating every previous item in exact order and adding one new item!',
    '',
    '<b>Available Commands:</b>',
    '/newgame — Create a new game in a group',
    '/join — Join the waiting game in this group',
    '/startgame — Start the game (host only)',
    '/leave — Leave a waiting game',
    '/cancel — Cancel a waiting game (host only)',
    '/leaderboard — View rankings (add <code>global</code> for all groups)',
    '/rules — View game rules and examples',
    '',
    'Add me to a group and send /newgame to start playing!',
  ].join('\n');
}

export function formatRulesMessage(turnDurationSeconds: number): string {
  return [
    '📜 <b>I Packed My Bag — Rules</b>',
    '',
    '1. A host creates a game in a Telegram group with /newgame.',
    '2. Players join with /join, the Join button, or the invite link.',
    '3. The host starts the game with /startgame.',
    '4. The first player sends <b>one word</b>.',
    '5. Each next player must repeat <b>all previous words in exact order</b> and add <b>one new word</b>, separated by commas.',
    `6. You have <b>${turnDurationSeconds} seconds</b> per turn.`,
    '7. Wrong sequence, missing word, extra word, duplicate word, or timeout = <b>eliminated!</b>',
    '8. The last remaining player wins!',
    '',
    '<b>Example:</b>',
    '• Player 1: <code>Apple</code> ✅',
    '• Player 2: <code>Apple, Banana</code> ✅',
    '• Player 3: <code>Apple, Banana, Mango</code> ✅',
    '• Player 4: <code>Apple, Mango, Orange</code> ❌ (eliminated)',
  ].join('\n');
}

export function formatLobbyMessage(lobby: LobbySnapshot): string {
  const playerLines = lobby.players.map((p, index) => {
    const hostBadge = p.user_id === lobby.game.host_id ? ' 👑' : '';
    const viaBadge = p.joined_via === 'invite' ? ' <i>(via invite)</i>' : '';
    return `${index + 1}. ${formatPlayerName(p)}${hostBadge}${viaBadge}`;
  });

  const lines = [
    '🎒 <b>I Packed My Bag — Game Lobby</b>',
    '',
    `<b>Session ID:</b> <code>${escapeHtml(lobby.game.id.slice(0, 8))}</code>`,
    `<b>Host:</b> ${formatPlayerName(lobby.host)}`,
    `<b>Players (${lobby.players.length}/${lobby.game.max_players}):</b>`,
    ...playerLines,
    '',
    `Minimum to start: <b>${lobby.game.min_players}</b> | Turn timer: <b>${lobby.game.turn_duration_seconds}s</b>`,
  ];

  if (lobby.inviteLink) {
    lines.push('', `🔗 <b>Invite Link:</b>\n${escapeHtml(lobby.inviteLink)}`);
  }

  lines.push('', 'Host can run /startgame when ready, or /cancel to close the lobby.');
  return lines.join('\n');
}

export function formatStartedGameMessage(started: StartedGameResult): string {
  const orderLines = started.players.map((p, index) => {
    return `${index + 1}. ${formatPlayerName(p)}`;
  });

  return [
    '🚀 <b>Game Started!</b>',
    '',
    '<b>Playing Order:</b>',
    ...orderLines,
    '',
    `It's ${formatPlayerMention(started.currentPlayer)}'s turn first!`,
    `Send <b>1 word</b> within <b>${started.game.turn_duration_seconds} seconds</b>.`,
  ].join('\n');
}

export function formatValidTurnMessage(params: {
  player: GamePlayerWithUserRow;
  newWord: string;
  wordSequence: string[];
  nextPlayer: GamePlayerWithUserRow;
  turnDurationSeconds: number;
}): string {
  const expectedCount = params.wordSequence.length + 1;
  return [
    `✅ ${formatPlayerName(params.player)} added <b>${escapeHtml(params.newWord)}</b>!`,
    '',
    `<b>Current chain (${params.wordSequence.length}):</b> ${formatSequence(params.wordSequence)}`,
    '',
    `⏭ Next up: ${formatPlayerMention(params.nextPlayer)}`,
    `Repeat all ${params.wordSequence.length} word(s) in order + add 1 new word (${expectedCount} total, comma-separated) within <b>${params.turnDurationSeconds}s</b>!`,
  ].join('\n');
}

export function formatValidationFailureReason(failure?: AnswerValidationFailure): string {
  if (!failure) return 'invalid sequence';
  switch (failure.reason) {
    case 'EMPTY_ANSWER':
      return 'submitted an empty answer';
    case 'TOO_FEW_WORDS':
      return `submitted too few words (got ${failure.submittedWords.length}, expected ${failure.expectedCount})`;
    case 'TOO_MANY_WORDS':
      return `submitted too many words (got ${failure.submittedWords.length}, expected ${failure.expectedCount})`;
    case 'SEQUENCE_MISMATCH':
      return `missed word #${(failure.mismatchIndex ?? 0) + 1} (expected "${escapeHtml(failure.expectedWord ?? '')}", got "${escapeHtml(failure.actualWord ?? '')}")`;
    case 'DUPLICATE_WORD':
      return `repeated an existing word ("${escapeHtml(failure.duplicateWord ?? '')}")`;
  }
}

export function formatEliminationContinueMessage(params: {
  eliminatedPlayer: GamePlayerWithUserRow;
  reason: 'wrong_answer' | 'timeout';
  validationFailure?: AnswerValidationFailure;
  wordSequence: string[];
  nextPlayer: GamePlayerWithUserRow;
  turnDurationSeconds: number;
}): string {
  const cause =
    params.reason === 'timeout'
      ? 'ran out of time!'
      : `${formatValidationFailureReason(params.validationFailure)}.`;

  const expectedCount = params.wordSequence.length + 1;
  const prompt =
    params.wordSequence.length === 0
      ? `Send <b>1 word</b> within <b>${params.turnDurationSeconds}s</b>!`
      : `Repeat all ${params.wordSequence.length} word(s) in order + add 1 new word (${expectedCount} total, comma-separated) within <b>${params.turnDurationSeconds}s</b>!`;

  return [
    `❌ ${formatPlayerName(params.eliminatedPlayer)} is eliminated — ${cause}`,
    '',
    `<b>Chain remains (${params.wordSequence.length}):</b> ${formatSequence(params.wordSequence)}`,
    '',
    `⏭ Next up: ${formatPlayerMention(params.nextPlayer)}`,
    prompt,
  ].join('\n');
}

export function formatWinnerMessage(params: {
  eliminatedPlayer: GamePlayerWithUserRow;
  reason: 'wrong_answer' | 'timeout';
  validationFailure?: AnswerValidationFailure;
  winner: GamePlayerWithUserRow;
  wordSequence: string[];
  totalPlayers: number;
}): string {
  const cause =
    params.reason === 'timeout'
      ? 'ran out of time!'
      : `${formatValidationFailureReason(params.validationFailure)}.`;

  return [
    `❌ ${formatPlayerName(params.eliminatedPlayer)} is eliminated — ${cause}`,
    '',
    `🏆 <b>We have a winner!</b>`,
    `Congratulations ${formatPlayerMention(params.winner)}!`,
    '',
    `<b>Players:</b> ${params.totalPlayers}`,
    `<b>Final chain (${params.wordSequence.length} words):</b> ${formatSequence(params.wordSequence)}`,
    '',
    'Run /newgame to play again or /leaderboard to see rankings.',
  ].join('\n');
}

export function formatNoWinnerMessage(params: {
  eliminatedPlayer: GamePlayerWithUserRow | null;
  reason: 'wrong_answer' | 'timeout';
  validationFailure?: AnswerValidationFailure;
  wordSequence: string[];
  totalPlayers: number;
}): string {
  const lines: string[] = [];
  if (params.eliminatedPlayer) {
    const cause =
      params.reason === 'timeout'
        ? 'ran out of time!'
        : `${formatValidationFailureReason(params.validationFailure)}.`;
    lines.push(`❌ ${formatPlayerName(params.eliminatedPlayer)} is eliminated — ${cause}`, '');
  }
  lines.push(
    '🏁 <b>Game Over — No Remaining Players</b>',
    `<b>Players:</b> ${params.totalPlayers}`,
    `<b>Final chain (${params.wordSequence.length} words):</b> ${formatSequence(params.wordSequence)}`,
    '',
    'Run /newgame to play again!'
  );
  return lines.join('\n');
}

export function formatLeaderboardMessage(
  entries: LeaderboardEntry[],
  scope: 'group' | 'global'
): string {
  const title =
    scope === 'group' ? '🏆 <b>Group Leaderboard</b>' : '🌍 <b>Global Leaderboard</b>';

  if (entries.length === 0) {
    return `${title}\n\nNo completed games recorded yet. Play a round with /newgame!`;
  }

  const medals = ['🥇', '🥈', '🥉'];
  const lines = entries.map((entry, idx) => {
    const rankIcon = medals[idx] ?? `${entry.rank}.`;
    const name = formatPlayerName({ first_name: entry.firstName, username: entry.username });
    return `${rankIcon} ${name} — <b>${entry.wins}</b> win(s) / ${entry.gamesPlayed} game(s)`;
  });

  return [title, '', ...lines].join('\n');
}

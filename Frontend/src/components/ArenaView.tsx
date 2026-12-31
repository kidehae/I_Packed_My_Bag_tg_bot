import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Backpack,
  Bot,
  CheckCircle2,
  Clock,
  Crown,
  Eye,
  EyeOff,
  Home,
  Plus,
  RotateCcw,
  Send,
  Skull,
  Trophy,
  X,
} from 'lucide-react';
import { parseWordSequence } from '../services/localGameEngine';
import type { GameSession } from '../types/game';

interface ArenaViewProps {
  session: GameSession;
  currentUserId: string;
  currentTelegramId?: string | null;
  isLiveBackend: boolean;
  onSubmitAnswer: (rawAnswer: string) => void;
  onPlayAgain: () => void;
  onOpenLeaderboard: () => void;
  onExitHome: () => void;
}

export function ArenaView({
  session,
  currentUserId,
  currentTelegramId,
  isLiveBackend,
  onSubmitAnswer,
  onPlayAgain,
  onOpenLeaderboard,
  onExitHome,
}: ArenaViewProps) {
  const [inputMode, setInputMode] = useState<'comma' | 'chips'>('comma');
  const [commaInput, setCommaInput] = useState('');
  const [chipWords, setChipWords] = useState<string[]>([]);
  const [chipDraft, setChipDraft] = useState('');
  const [remainingMs, setRemainingMs] = useState(session.settings.turnDurationSeconds * 1000);
  const [peekMemory, setPeekMemory] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  const currentPlayer =
    session.currentTurnOrder !== null
      ? session.players.find((p) => p.turnOrder === session.currentTurnOrder) ?? null
      : null;

  const isMe = (player: { userId: string; telegramId?: string } | null) => {
    if (!player) return false;
    return isLiveBackend && currentTelegramId && player.telegramId
      ? player.telegramId === currentTelegramId
      : player.userId === currentUserId;
  };

  const isMyTurn = session.status === 'playing' && isMe(currentPlayer);

  const expectedCount = session.wordSequence.length + 1;
  const winner = session.winnerId
    ? session.players.find((p) => p.userId === session.winnerId) ?? null
    : null;

  // Live smooth countdown timer
  useEffect(() => {
    if (session.status !== 'playing' || !session.turnDeadline) {
      setRemainingMs(0);
      return;
    }

    const tick = () => {
      setRemainingMs(Math.max(0, (session.turnDeadline ?? 0) - Date.now()));
    };

    tick();
    const id = window.setInterval(tick, 100);
    return () => window.clearInterval(id);
  }, [session.status, session.turnDeadline, session.currentTurnOrder]);

  // Clear inputs whenever turn changes
  useEffect(() => {
    setCommaInput('');
    setChipWords([]);
    setChipDraft('');
    setPeekMemory(false);
    if (isMyTurn) {
      inputRef.current?.focus();
    }
  }, [session.currentTurnOrder, session.wordSequence.length, isMyTurn]);

  const totalDurationMs = session.settings.turnDurationSeconds * 1000;
  const progressPct = totalDurationMs > 0 ? (remainingMs / totalDurationMs) * 100 : 0;
  const remainingSeconds = Math.ceil(remainingMs / 1000);
  const isUrgent = session.status === 'playing' && remainingSeconds <= 5;

  const submittedList =
    inputMode === 'comma'
      ? parseWordSequence(commaInput)
      : [...chipWords, ...(chipDraft.trim() ? [chipDraft.trim()] : [])];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isMyTurn) return;
    const payload =
      inputMode === 'comma' ? commaInput : submittedList.join(', ');
    if (!payload.trim()) return;
    onSubmitAnswer(payload);
  };

  const addChipWord = () => {
    const cleaned = chipDraft.trim().replace(/,/g, '');
    if (!cleaned) return;
    setChipWords((prev) => [...prev, cleaned]);
    setChipDraft('');
    inputRef.current?.focus();
  };

  const hideChain =
    session.settings.memoryMode && session.status === 'playing' && isMyTurn && !peekMemory;

  const sortedPlayers = [...session.players].sort(
    (a, b) => (a.turnOrder ?? 99) - (b.turnOrder ?? 99)
  );

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Finished Game Winner Banner */}
      {session.status === 'finished' && (
        <section className="surface-card relative overflow-hidden border-lime/45 p-6 text-center shadow-lime">
          <div className="pointer-events-none absolute -left-16 -top-16 h-48 w-48 rounded-full bg-lime/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-16 -right-16 h-48 w-48 rounded-full bg-violet/25 blur-3xl" />

          <div className="relative z-10 mx-auto max-w-lg space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-lime text-obsidian shadow-lime">
              <Trophy className="h-7 w-7" strokeWidth={2.5} />
            </div>

            {winner ? (
              <>
                <div className="space-y-1">
                  <span className="chip-lime">Game Complete</span>
                  <h1 className="text-2xl font-bold text-ink sm:text-3xl">
                    {isMe(winner) ? 'You won the round!' : `${winner.firstName} wins!`}
                  </h1>
                  <p className="text-xs text-ink/65">
                    Outlasted {session.players.length - 1} rival(s) with a{' '}
                    <span className="font-mono font-bold text-lime">
                      {session.wordSequence.length}
                    </span>
                    -word bag.
                  </p>
                </div>
              </>
            ) : (
              <div className="space-y-1">
                <span className="chip-violet">Game Over</span>
                <h1 className="text-2xl font-bold text-ink">No Players Remaining</h1>
                <p className="text-xs text-ink/65">
                  Everyone was eliminated before completing the chain.
                </p>
              </div>
            )}

            {/* Final Stats */}
            <div className="grid grid-cols-3 gap-2 pt-1">
              <div className="rounded-xl border border-white/10 bg-obsidian/75 p-3">
                <div className="font-mono text-lg font-bold text-lime">
                  {session.wordSequence.length}
                </div>
                <div className="text-[11px] text-ink/55">Words Packed</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-obsidian/75 p-3">
                <div className="font-mono text-lg font-bold text-violet-bright">
                  {session.players.length}
                </div>
                <div className="text-[11px] text-ink/55">Players</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-obsidian/75 p-3">
                <div className="font-mono text-lg font-bold text-ink">
                  {session.settings.turnDurationSeconds}s
                </div>
                <div className="text-[11px] text-ink/55">Turn Timer</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <button type="button" onClick={onPlayAgain} className="btn-primary">
                <RotateCcw className="h-4 w-4" />
                Play Again
              </button>
              <button type="button" onClick={onOpenLeaderboard} className="btn-secondary">
                <Trophy className="h-4 w-4" />
                Leaderboard
              </button>
              <button type="button" onClick={onExitHome} className="btn-ghost">
                <Home className="h-4 w-4" />
                Home
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Countdown + Turn Bar */}
      {session.status === 'playing' && currentPlayer && (
        <section
          className={`surface-card p-5 transition-all ${
            isMyTurn ? 'border-lime/60 shadow-lime' : 'border-violet/35'
          }`}
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div
                className={`flex h-9 w-9 items-center justify-center rounded-xl text-xs font-bold ${
                  isMyTurn
                    ? 'bg-lime text-obsidian animate-pulse-ring'
                    : 'bg-violet/25 text-violet-bright'
                }`}
              >
                {currentPlayer.isBot ? (
                  <Bot className="h-4 w-4" />
                ) : (
                  currentPlayer.firstName.charAt(0).toUpperCase()
                )}
              </div>
              <div>
                <div className="text-sm font-bold text-ink">
                  {isMyTurn ? "It's YOUR turn!" : `${currentPlayer.firstName}'s turn`}
                </div>
                <div className="text-xs text-ink/60">
                  {session.wordSequence.length === 0
                    ? 'Start the bag with 1 word'
                    : `Repeat ${session.wordSequence.length} word(s) + add 1 new (${expectedCount} total)`}
                </div>
              </div>
            </div>

            <div
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-base font-bold ${
                isUrgent
                  ? 'border-red-400/70 bg-red-500/15 text-red-300 animate-pulse'
                  : isMyTurn
                  ? 'border-lime/50 bg-lime/15 text-lime'
                  : 'border-violet/40 bg-violet/15 text-violet-bright'
              }`}
            >
              <Clock className="h-4 w-4" />
              {String(remainingSeconds).padStart(2, '0')}s
            </div>
          </div>

          <div className="h-2.5 w-full overflow-hidden rounded-full bg-obsidian">
            <div
              className={`h-full rounded-full transition-[width] duration-100 ease-linear ${
                isUrgent
                  ? 'bg-red-400'
                  : 'bg-gradient-to-r from-violet via-lime to-lime-bright'
              }`}
              style={{ width: `${Math.max(0, Math.min(100, progressPct))}%` }}
            />
          </div>
        </section>
      )}

      {/* Playing Order Strip */}
      <section className="flex gap-2 overflow-x-auto pb-1">
        {sortedPlayers.map((player) => {
          const isTurn =
            session.status === 'playing' && player.turnOrder === session.currentTurnOrder;
          const isEliminated = player.status === 'eliminated';
          const isWinner = player.status === 'winner';

          return (
            <div
              key={player.userId}
              className={`flex min-w-[140px] flex-1 items-center gap-2.5 rounded-xl border px-3.5 py-2.5 transition-all ${
                isWinner
                  ? 'border-lime bg-lime/15 shadow-lime'
                  : isTurn
                  ? 'border-lime/80 bg-surface shadow-lime'
                  : isEliminated
                  ? 'border-white/5 bg-surface/40 opacity-55'
                  : 'border-white/10 bg-surface'
              }`}
            >
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                  isWinner
                    ? 'bg-lime text-obsidian'
                    : isEliminated
                    ? 'bg-red-500/20 text-red-300'
                    : player.isBot
                    ? 'bg-violet/25 text-violet-bright'
                    : 'bg-lime/15 text-lime'
                }`}
              >
                {isWinner ? (
                  <Crown className="h-4 w-4" />
                ) : isEliminated ? (
                  <Skull className="h-4 w-4" />
                ) : player.isBot ? (
                  <Bot className="h-4 w-4" />
                ) : (
                  (player.turnOrder ?? 0) + 1
                )}
              </div>
              <div className="min-w-0">
                <div
                  className={`truncate text-xs font-bold ${
                    isEliminated ? 'text-ink/60 line-through' : 'text-ink'
                  }`}
                >
                  {player.firstName}
                  {isMe(player) ? ' (You)' : ''}
                </div>
                <div className="text-[10px] font-medium text-ink/50">
                  {isWinner
                    ? 'Winner!'
                    : isEliminated
                    ? player.eliminatedReason === 'timeout'
                      ? 'Timed out'
                      : 'Wrong order'
                    : isTurn
                    ? 'Thinking…'
                    : 'Waiting'}
                </div>
              </div>
            </div>
          );
        })}
      </section>

      <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        {/* Left: Bag Visualizer + Answer Box */}
        <div className="space-y-4">
          {/* The Bag (Current Chain) */}
          <section className="surface-card space-y-3 p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Backpack className="h-4 w-4 text-lime" />
                <h2 className="text-sm font-bold text-ink">
                  The Bag ({session.wordSequence.length}{' '}
                  {session.wordSequence.length === 1 ? 'word' : 'words'})
                </h2>
              </div>

              {session.settings.memoryMode && session.status === 'playing' && isMyTurn && (
                <button
                  type="button"
                  onClick={() => setPeekMemory((p) => !p)}
                  className="inline-flex items-center gap-1 rounded-lg border border-violet/40 bg-violet/15 px-2.5 py-1 text-[11px] font-semibold text-violet-bright hover:bg-violet/25"
                >
                  {peekMemory ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  {peekMemory ? 'Hide' : 'Peek'}
                </button>
              )}
            </div>

            {session.wordSequence.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/15 bg-obsidian/60 px-4 py-6 text-center text-xs text-ink/55">
                The bag is empty. First player sets the opening item!
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {session.wordSequence.map((word, idx) => (
                  <span
                    key={`${word}_${idx}`}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold animate-pop-in ${
                      hideChain
                        ? 'border-violet/30 bg-violet/10 text-violet-bright/80 select-none'
                        : 'border-white/10 bg-obsidian text-ink'
                    }`}
                  >
                    <span className="font-mono text-[10px] font-bold text-lime">{idx + 1}</span>
                    {hideChain ? '••••' : word}
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* Answer Input Area (during active game) */}
          {session.status === 'playing' && (
            <section className="surface-card space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-obsidian p-1">
                  <button
                    type="button"
                    onClick={() => setInputMode('comma')}
                    className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                      inputMode === 'comma'
                        ? 'bg-violet text-ink'
                        : 'text-ink/55 hover:text-ink'
                    }`}
                  >
                    Comma Input
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode('chips')}
                    className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                      inputMode === 'chips'
                        ? 'bg-violet text-ink'
                        : 'text-ink/55 hover:text-ink'
                    }`}
                  >
                    Word Builder
                  </button>
                </div>

                <span
                  className={`font-mono text-xs font-bold ${
                    submittedList.length === expectedCount
                      ? 'text-lime'
                      : submittedList.length > expectedCount
                      ? 'text-red-400'
                      : 'text-ink/60'
                  }`}
                >
                  {submittedList.length} / {expectedCount} words
                </span>
              </div>

              <form onSubmit={handleSubmit} className="space-y-3">
                {inputMode === 'comma' ? (
                  <div className="space-y-2">
                    <input
                      ref={inputRef}
                      type="text"
                      disabled={!isMyTurn}
                      value={commaInput}
                      onChange={(e) => setCommaInput(e.target.value)}
                      placeholder={
                        !isMyTurn
                          ? `Waiting for ${currentPlayer?.firstName ?? 'opponent'}…`
                          : session.wordSequence.length === 0
                          ? 'Type 1 word (e.g. Apple)'
                          : `e.g. ${session.wordSequence.join(', ')}, YourNewWord`
                      }
                      className="input-field py-3.5 text-sm disabled:opacity-50"
                      autoComplete="off"
                    />
                    <p className="text-[11px] text-ink/50">
                      Separate items with commas (matches the Telegram bot rules). Case-insensitive.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {chipWords.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 rounded-xl border border-white/10 bg-obsidian/70 p-2.5">
                        {chipWords.map((w, i) => (
                          <span
                            key={`${w}_${i}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-lime/15 px-2.5 py-1 text-xs font-semibold text-lime"
                          >
                            <span className="font-mono text-[10px] opacity-75">{i + 1}</span>
                            {w}
                            <button
                              type="button"
                              onClick={() =>
                                setChipWords((prev) => prev.filter((_, idx) => idx !== i))
                              }
                              className="ml-0.5 text-lime/70 hover:text-red-300"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <input
                        ref={inputRef}
                        type="text"
                        disabled={!isMyTurn}
                        value={chipDraft}
                        onChange={(e) => setChipDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ',') {
                            e.preventDefault();
                            addChipWord();
                          }
                        }}
                        placeholder={
                          isMyTurn
                            ? 'Type a word and press Enter / + Add'
                            : `Waiting for ${currentPlayer?.firstName ?? 'opponent'}…`
                        }
                        className="input-field text-sm disabled:opacity-50"
                        autoComplete="off"
                      />
                      <button
                        type="button"
                        disabled={!isMyTurn || !chipDraft.trim()}
                        onClick={addChipWord}
                        className="btn-ghost shrink-0 px-3"
                      >
                        <Plus className="h-4 w-4" />
                        Add
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!isMyTurn || submittedList.length === 0}
                  className="btn-primary w-full py-3.5 text-sm"
                >
                  <Send className="h-4 w-4" />
                  Pack It! ({submittedList.length}/{expectedCount})
                </button>
              </form>
            </section>
          )}
        </div>

        {/* Right: Live Round Feed */}
        <section className="surface-card flex flex-col p-5">
          <h2 className="mb-3 text-sm font-bold text-ink">Round Feed</h2>
          <div className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
            {session.events.map((event) => {
              const style =
                event.type === 'valid'
                  ? 'border-lime/25 bg-lime/10 text-ink'
                  : event.type === 'eliminated'
                  ? 'border-red-400/25 bg-red-500/10 text-ink'
                  : event.type === 'winner'
                  ? 'border-lime/50 bg-lime/15 text-ink'
                  : 'border-white/10 bg-obsidian/65 text-ink/80';

              const Icon =
                event.type === 'valid'
                  ? CheckCircle2
                  : event.type === 'eliminated'
                  ? AlertTriangle
                  : event.type === 'winner'
                  ? Trophy
                  : Backpack;

              const iconColor =
                event.type === 'valid' || event.type === 'winner'
                  ? 'text-lime'
                  : event.type === 'eliminated'
                  ? 'text-red-300'
                  : 'text-violet-bright';

              return (
                <div
                  key={event.id}
                  className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-xs ${style}`}
                >
                  <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${iconColor}`} />
                  <div className="min-w-0">
                    <div className="font-semibold">{event.message}</div>
                    {event.detail && (
                      <div className="mt-0.5 text-[11px] text-ink/60">{event.detail}</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

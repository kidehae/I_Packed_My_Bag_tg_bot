import { useState } from 'react';
import {
  Bot,
  Brain,
  Check,
  Copy,
  Crown,
  Play,
  Settings2,
  Share2,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { shareInviteLink, triggerHaptic } from '../telegram/webapp';
import type { GameSession, GameSettings } from '../types/game';

interface LobbyViewProps {
  session: GameSession;
  currentUserId: string;
  currentTelegramId?: string | null;
  isLiveBackend: boolean;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onAddBot: () => void;
  onJoinGame?: () => void;
  onLeaveGame?: () => void;
  onRemovePlayer: (userId: string) => void;
  onStartGame: () => void;
  onCancelGame: () => void;
}

export function LobbyView({
  session,
  currentUserId,
  currentTelegramId,
  isLiveBackend,
  onUpdateSettings,
  onAddBot,
  onJoinGame,
  onLeaveGame,
  onRemovePlayer,
  onStartGame,
  onCancelGame,
}: LobbyViewProps) {
  const [copied, setCopied] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  const isMe = (player: { userId: string; telegramId?: string }) =>
    isLiveBackend && currentTelegramId && player.telegramId
      ? player.telegramId === currentTelegramId
      : player.userId === currentUserId;

  const isHost =
    isLiveBackend && currentTelegramId && session.hostTelegramId
      ? session.hostTelegramId === currentTelegramId
      : session.hostId === currentUserId;
  const isJoined = session.players.some((p) => isMe(p));
  const canStart = isHost && session.players.length >= session.settings.minPlayers;
  const isFull = session.players.length >= session.settings.maxPlayers;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(session.inviteLink);
    triggerHaptic('success');
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleShare = async () => {
    const result = await shareInviteLink(
      session.inviteLink,
      `Join my I Packed My Bag game lobby (${session.code})!`
    );
    triggerHaptic('tap');
    setShareFeedback(result === 'copied' ? 'Link copied!' : 'Shared!');
    setTimeout(() => setShareFeedback(null), 1800);
  };

  const hostPlayer = session.players.find((p) => p.isHost);
  const hostLabel = hostPlayer?.username
    ? `@${hostPlayer.username}`
    : hostPlayer?.firstName ?? 'the host';

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Header banner */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="chip-lime">Waiting Lobby</span>
            {session.source === 'telegram' && (
              <span className="chip-violet">Telegram Group</span>
            )}
            <span className="rounded-full border border-white/10 bg-obsidian px-2.5 py-0.5 font-mono text-xs font-bold text-ink">
              #{session.code}
            </span>
          </div>
          <h1 className="text-xl font-bold text-ink sm:text-2xl">{session.chatTitle}</h1>
          <p className="text-xs text-ink/60">
            Minimum {session.settings.minPlayers} players required to start • {session.players.length}/
            {session.settings.maxPlayers} joined
          </p>
          {!isHost && (
            <p className="pt-0.5 text-xs font-medium text-violet-bright">
              Only the host ({hostLabel}) can start this game. Open in Telegram to start as host.
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {!isJoined && isLiveBackend && onJoinGame && (
            <button
              type="button"
              disabled={isFull}
              onClick={onJoinGame}
              className="btn-secondary text-sm"
            >
              <UserPlus className="h-4 w-4" />
              Join Lobby
            </button>
          )}
          {isJoined && !isHost && isLiveBackend && onLeaveGame && (
            <button
              type="button"
              onClick={onLeaveGame}
              className="btn-ghost text-xs hover:border-red-400/60 hover:text-red-300"
            >
              <UserMinus className="h-4 w-4" />
              Leave
            </button>
          )}
          {isHost && (
            <>
              <button
                type="button"
                onClick={onCancelGame}
                className="btn-ghost text-xs hover:border-red-400/60 hover:text-red-300"
              >
                <XCircle className="h-4 w-4" />
                Cancel
              </button>
              <button
                type="button"
                disabled={!canStart}
                onClick={onStartGame}
                className="btn-primary text-sm"
              >
                <Play className="h-4 w-4 fill-obsidian" />
                Start Game
              </button>
            </>
          )}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        {/* Players Roster */}
        <section className="surface-card space-y-4 p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-lime" />
              <h2 className="text-sm font-bold text-ink">
                Players ({session.players.length}/{session.settings.maxPlayers})
              </h2>
            </div>
            {isHost && !isLiveBackend && (
              <button
                type="button"
                disabled={isFull}
                onClick={onAddBot}
                className="btn-ghost py-1.5 text-xs"
              >
                <UserPlus className="h-3.5 w-3.5 text-lime" />
                Add Bot Rival
              </button>
            )}
          </div>

          <ul className="space-y-2">
            {session.players.map((player) => (
              <li
                key={player.userId}
                className="flex items-center justify-between rounded-xl border border-white/10 bg-obsidian/70 px-4 py-3 animate-pop-in"
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-xl text-xs font-bold ${
                      player.isBot
                        ? 'bg-violet/25 text-violet-bright'
                        : 'bg-lime/20 text-lime'
                    }`}
                  >
                    {player.isBot ? <Bot className="h-4 w-4" /> : player.firstName.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                      {player.firstName}
                      {player.isHost && <Crown className="h-3.5 w-3.5 text-lime" />}
                      {isMe(player) && (
                        <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-ink/70">
                          YOU
                        </span>
                      )}
                      {player.isBot && (
                        <span className="rounded bg-violet/20 px-1.5 py-0.5 text-[10px] font-semibold text-violet-bright">
                          BOT
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-ink/50">
                      {player.username ? `@${player.username}` : 'Ready to play'} • via{' '}
                      {player.joinedVia}
                    </div>
                  </div>
                </div>

                {isHost && !isLiveBackend && !isMe(player) && (
                  <button
                    type="button"
                    onClick={() => onRemovePlayer(player.userId)}
                    aria-label={`Remove ${player.firstName}`}
                    className="rounded-lg p-2 text-ink/45 transition hover:bg-red-500/15 hover:text-red-300"
                  >
                    {player.isBot ? (
                      <Trash2 className="h-4 w-4" />
                    ) : (
                      <UserMinus className="h-4 w-4" />
                    )}
                  </button>
                )}
              </li>
            ))}

            {session.players.length < session.settings.minPlayers && (
              <li className="rounded-xl border border-dashed border-lime/40 bg-lime/5 px-4 py-3 text-center text-xs font-medium text-lime">
                {isLiveBackend
                  ? `Waiting for ${session.settings.minPlayers - session.players.length} more player(s) to join via the real invite link!`
                  : `Add at least ${session.settings.minPlayers - session.players.length} more player(s) or tap "Add Bot Rival" to begin!`}
              </li>
            )}
          </ul>
        </section>

        {/* Invite + Settings column */}
        <div className="space-y-4">
          {/* Invite card */}
          <section className="surface-card space-y-3 border-violet/30 p-5">
            <h2 className="text-sm font-bold text-ink">Share Invitation Link</h2>
            <div className="rounded-xl border border-white/10 bg-obsidian px-3 py-2.5 font-mono text-[11px] text-ink/80 break-all">
              {session.inviteLink}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={handleCopy} className="btn-ghost text-xs">
                {copied ? <Check className="h-3.5 w-3.5 text-lime" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied!' : 'Copy Link'}
              </button>
              <button type="button" onClick={handleShare} className="btn-secondary text-xs">
                <Share2 className="h-3.5 w-3.5" />
                {shareFeedback ?? 'Share'}
              </button>
            </div>
          </section>

          {/* Settings card (editable only in local practice mode) */}
          <section className="surface-card space-y-4 p-5">
            <div className="flex items-center gap-2">
              <Settings2 className="h-4 w-4 text-violet-bright" />
              <h2 className="text-sm font-bold text-ink">Game Rules</h2>
            </div>

            {isLiveBackend ? (
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl border border-white/10 bg-obsidian/70 p-3">
                  <div className="font-mono text-base font-bold text-lime">
                    {session.settings.turnDurationSeconds}s
                  </div>
                  <div className="text-[10px] text-ink/55">Turn Timer</div>
                </div>
                <div className="rounded-xl border border-white/10 bg-obsidian/70 p-3">
                  <div className="font-mono text-base font-bold text-ink">
                    {session.settings.minPlayers}
                  </div>
                  <div className="text-[10px] text-ink/55">Min Players</div>
                </div>
                <div className="rounded-xl border border-white/10 bg-obsidian/70 p-3">
                  <div className="font-mono text-base font-bold text-violet-bright">
                    {session.settings.maxPlayers}
                  </div>
                  <div className="text-[10px] text-ink/55">Max Players</div>
                </div>
              </div>
            ) : (
              <>
                {/* Turn timer selector */}
                <div className="space-y-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-ink/70">Turn Duration</span>
                    <span className="font-mono font-bold text-lime">
                      {session.settings.turnDurationSeconds}s
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[10, 15, 20, 30].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        disabled={!isHost}
                        onClick={() => onUpdateSettings({ turnDurationSeconds: sec })}
                        className={`rounded-lg border py-1.5 font-mono text-xs font-bold transition ${
                          session.settings.turnDurationSeconds === sec
                            ? 'border-lime bg-lime text-obsidian'
                            : 'border-white/10 bg-obsidian text-ink/70 hover:border-lime/50'
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                </div>

                {/* Toggle switches */}
                <div className="space-y-2.5 pt-1">
                  <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/10 bg-obsidian/60 px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <Brain className="h-4 w-4 text-violet-bright" />
                      <div>
                        <div className="text-xs font-semibold text-ink">Memory Mode</div>
                        <div className="text-[11px] text-ink/50">Hide previous words on your turn</div>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={session.settings.memoryMode}
                      onChange={(e) => onUpdateSettings({ memoryMode: e.target.checked })}
                      className="h-4 w-4 accent-[#C6F432]"
                    />
                  </label>

                  <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/10 bg-obsidian/60 px-3 py-2.5">
                    <div>
                      <div className="text-xs font-semibold text-ink">Reject Duplicate Words</div>
                      <div className="text-[11px] text-ink/50">Every new item must be unique</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={session.settings.rejectDuplicateWords}
                      onChange={(e) => onUpdateSettings({ rejectDuplicateWords: e.target.checked })}
                      className="h-4 w-4 accent-[#C6F432]"
                    />
                  </label>

                  <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/10 bg-obsidian/60 px-3 py-2.5">
                    <div>
                      <div className="text-xs font-semibold text-ink">Shuffle Turn Order</div>
                      <div className="text-[11px] text-ink/50">Randomize sequence when starting</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={session.settings.randomizeTurnOrder}
                      onChange={(e) => onUpdateSettings({ randomizeTurnOrder: e.target.checked })}
                      className="h-4 w-4 accent-[#C6F432]"
                    />
                  </label>
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

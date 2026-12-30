import { useState } from 'react';
import {
  ArrowRight,
  Bot,
  Brain,
  Link2,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Timer,
  Trophy,
  Users,
} from 'lucide-react';
import { BOT_USERNAME } from '../services/api';
import { extractInviteToken } from '../services/localGameEngine';
import type { LeaderboardEntry } from '../types/game';

interface HomeViewProps {
  onCreateLobby: () => void;
  onQuickPlay: () => void;
  onJoinInvite: (token: string) => void;
  onOpenLeaderboard: () => void;
  onOpenRules: () => void;
  topEntry?: LeaderboardEntry;
  activeSessionCode?: string | null;
  onResumeSession?: () => void;
}

export function HomeView({
  onCreateLobby,
  onQuickPlay,
  onJoinInvite,
  onOpenLeaderboard,
  onOpenRules,
  topEntry,
  activeSessionCode,
  onResumeSession,
}: HomeViewProps) {
  const [inviteInput, setInviteInput] = useState('');
  const [inviteError, setInviteError] = useState<string | null>(null);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const token = extractInviteToken(inviteInput);
    if (!token) {
      setInviteError('Enter a valid invite link or lobby code (e.g. join_abc123).');
      return;
    }
    setInviteError(null);
    onJoinInvite(token);
  };

  const features = [
    {
      icon: Timer,
      title: '15s Rapid Turns',
      desc: 'Beat the countdown or get eliminated instantly.',
      accent: 'text-lime bg-lime/10 border-lime/25',
    },
    {
      icon: Brain,
      title: 'Memory Chain Mode',
      desc: 'Optionally hide the bag to test pure recall.',
      accent: 'text-violet-bright bg-violet/15 border-violet/30',
    },
    {
      icon: Users,
      title: '2–10 Player Lobbies',
      desc: 'Play with Telegram friends or smart bot rivals.',
      accent: 'text-lime bg-lime/10 border-lime/25',
    },
    {
      icon: ShieldCheck,
      title: 'Instant Validation',
      desc: 'Exact order checked case-insensitively every turn.',
      accent: 'text-violet-bright bg-violet/15 border-violet/30',
    },
  ];

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Resume banner if a game is active */}
      {activeSessionCode && onResumeSession && (
        <div className="surface-card flex flex-wrap items-center justify-between gap-3 border-lime/40 bg-lime/10 px-4 py-3">
          <div className="flex items-center gap-2.5 text-sm">
            <span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-lime" />
            <span className="font-semibold text-ink">
              Active session <span className="font-mono text-lime">{activeSessionCode}</span> in
              progress
            </span>
          </div>
          <button type="button" onClick={onResumeSession} className="btn-primary py-2 text-xs">
            Resume Match
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Hero Section */}
      <section className="surface-card relative overflow-hidden p-6 sm:p-9">
        <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-violet/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-16 h-60 w-60 rounded-full bg-lime/15 blur-3xl" />

        <div className="relative z-10 grid gap-8 lg:grid-cols-[1.25fr_0.75fr] lg:items-center">
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="chip-lime">
                <Sparkles className="h-3 w-3" />
                Live Memory Arena
              </span>
              <span className="chip-violet">Telegram + Web</span>
            </div>

            <h1 className="text-3xl font-bold leading-[1.08] tracking-tight text-ink sm:text-5xl">
              Remember every word.{' '}
              <span className="text-lime">Outlast the bag.</span>
            </h1>

            <p className="max-w-xl text-sm leading-relaxed text-ink/70 sm:text-base">
              Repeat the exact chain of items packed before you, add one new word before the
              countdown hits zero, and survive until you&apos;re the last player standing.
            </p>

            <div className="flex flex-wrap gap-3 pt-1">
              <button type="button" onClick={onCreateLobby} className="btn-primary px-6 py-3.5">
                <Plus className="h-4 w-4" strokeWidth={2.75} />
                Create Lobby
              </button>
              <button type="button" onClick={onQuickPlay} className="btn-secondary px-6 py-3.5">
                <Bot className="h-4 w-4" />
                Quick Play vs Bots
              </button>
              <button type="button" onClick={onOpenRules} className="btn-ghost px-5 py-3.5">
                How to Play
              </button>
            </div>
          </div>

          {/* Interactive-looking preview card */}
          <div className="animate-float rounded-2xl border border-white/10 bg-obsidian/90 p-5 shadow-card">
            <div className="mb-3 flex items-center justify-between text-xs font-medium text-ink/60">
              <span>Example Chain</span>
              <span className="font-mono font-bold text-lime">00:11s</span>
            </div>
            <div className="mb-4 h-1.5 w-full overflow-hidden rounded-full bg-surface">
              <div className="h-full w-3/4 rounded-full bg-gradient-to-r from-violet to-lime" />
            </div>
            <div className="flex flex-wrap gap-2">
              {['Apple', 'Banana', 'Mango'].map((word, idx) => (
                <span
                  key={word}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-surface px-3 py-1.5 text-xs font-semibold text-ink"
                >
                  <span className="font-mono text-[10px] text-lime">{idx + 1}</span>
                  {word}
                </span>
              ))}
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-lime/60 bg-lime/10 px-3 py-1.5 text-xs font-semibold text-lime">
                + Your word
              </span>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-[11px] text-ink/55">
              <span>4th item required</span>
              <span className="font-mono text-violet-bright">exact order</span>
            </div>
          </div>
        </div>
      </section>

      {/* Join by invite + Top rank row */}
      <div className="grid gap-4 md:grid-cols-2">
        <form onSubmit={handleJoinSubmit} className="surface-card space-y-3 p-5">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet/20 text-violet-bright">
              <Link2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-ink">Join via Invite Link or Code</h2>
              <p className="text-xs text-ink/55">Paste a Telegram deep link or lobby token</p>
            </div>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={inviteInput}
              onChange={(e) => {
                setInviteInput(e.target.value);
                if (inviteError) setInviteError(null);
              }}
              placeholder="join_abc123 or t.me/..."
              className="input-field font-mono text-xs"
            />
            <button type="submit" className="btn-primary shrink-0 px-4">
              Join
            </button>
          </div>
          {inviteError && <p className="text-xs font-medium text-red-400">{inviteError}</p>}
        </form>

        <div className="surface-card flex flex-col justify-between gap-4 p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-lime/15 text-lime">
                <Trophy className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-ink">Leaderboard Spotlight</h2>
                <p className="text-xs text-ink/55">Top memory champion right now</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenLeaderboard}
              className="text-xs font-semibold text-lime hover:underline"
            >
              View all
            </button>
          </div>

          {topEntry ? (
            <div className="flex items-center justify-between rounded-xl border border-white/10 bg-obsidian/70 px-4 py-3">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-lime text-xs font-bold text-obsidian">
                  #1
                </span>
                <div>
                  <div className="text-sm font-bold text-ink">{topEntry.firstName}</div>
                  <div className="text-xs text-ink/50">
                    Best chain: <span className="font-mono text-violet-bright">{topEntry.bestChain}</span> words
                  </div>
                </div>
              </div>
              <div className="text-right">
                <div className="font-mono text-lg font-bold text-lime">{topEntry.wins}</div>
                <div className="text-[11px] text-ink/50">wins</div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-white/10 bg-obsidian/70 px-4 py-3 text-xs text-ink/55">
              Play your first match to claim #1!
            </div>
          )}
        </div>
      </div>

      {/* Feature cards */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {features.map((feat) => {
          const Icon = feat.icon;
          return (
            <div key={feat.title} className="surface-card space-y-2.5 p-4">
              <div
                className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border ${feat.accent}`}
              >
                <Icon className="h-4 w-4" />
              </div>
              <h3 className="text-sm font-bold text-ink">{feat.title}</h3>
              <p className="text-xs leading-relaxed text-ink/60">{feat.desc}</p>
            </div>
          );
        })}
      </section>

      {/* Open in Telegram Bot strip */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 border-violet/30 bg-violet/10 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet text-ink">
            <Send className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-bold text-ink">Prefer playing in a Telegram Group?</div>
            <div className="text-xs text-ink/65">
              Add <span className="font-mono text-lime">@{BOT_USERNAME}</span> to your chat and run{' '}
              <span className="font-mono text-ink">/newgame</span>
            </div>
          </div>
        </div>
        <a
          href={`https://t.me/${BOT_USERNAME}`}
          target="_blank"
          rel="noreferrer"
          className="btn-ghost border-violet/45 text-xs hover:border-lime hover:text-lime"
        >
          Open @{BOT_USERNAME}
          <ArrowRight className="h-3.5 w-3.5" />
        </a>
      </div>
    </div>
  );
}

import { Award, Flame, Globe, Trophy, Users } from 'lucide-react';
import type { LeaderboardEntry } from '../types/game';

interface LeaderboardViewProps {
  scope: 'group' | 'global';
  onScopeChange: (scope: 'group' | 'global') => void;
  entries: LeaderboardEntry[];
  currentUserId: string;
}

export function LeaderboardView({
  scope,
  onScopeChange,
  entries,
  currentUserId,
}: LeaderboardViewProps) {
  const topThree = entries.slice(0, 3);
  const yourEntry = entries.find((e) => e.userId === currentUserId);

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Header + Scope Toggle */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-lime text-obsidian shadow-lime">
            <Trophy className="h-5 w-5" strokeWidth={2.5} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-ink">Leaderboard</h1>
            <p className="text-xs text-ink/60">Ranked by completed game wins & best bag chain</p>
          </div>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-obsidian p-1">
          <button
            type="button"
            onClick={() => onScopeChange('group')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              scope === 'group' ? 'bg-lime text-obsidian' : 'text-ink/65 hover:text-ink'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Group
          </button>
          <button
            type="button"
            onClick={() => onScopeChange('global')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              scope === 'global' ? 'bg-violet text-ink' : 'text-ink/65 hover:text-ink'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            Global
          </button>
        </div>
      </div>

      {/* Top 3 Podium */}
      {topThree.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-3">
          {topThree.map((entry, idx) => {
            const isFirst = idx === 0;
            const isSecond = idx === 1;
            const cardBorder = isFirst
              ? 'border-lime/55 bg-lime/10 shadow-lime'
              : isSecond
              ? 'border-violet/45 bg-violet/10 shadow-violet'
              : 'border-white/15 bg-surface';
            const badgeBg = isFirst
              ? 'bg-lime text-obsidian'
              : isSecond
              ? 'bg-violet text-ink'
              : 'bg-white/15 text-ink';

            return (
              <div
                key={entry.userId}
                className={`surface-card flex flex-col items-center gap-2 p-5 text-center ${cardBorder}`}
              >
                <div className={`flex h-9 w-9 items-center justify-center rounded-xl font-mono text-sm font-bold ${badgeBg}`}>
                  #{entry.rank}
                </div>
                <div>
                  <div className="text-base font-bold text-ink">
                    {entry.firstName}
                    {entry.isYou && (
                      <span className="ml-1.5 rounded bg-lime/20 px-1.5 py-0.5 text-[10px] text-lime">
                        YOU
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-ink/50">
                    {entry.username ? `@${entry.username}` : 'Local Player'}
                  </div>
                </div>
                <div className="mt-1 flex items-center gap-4 text-xs">
                  <div>
                    <span className="font-mono text-lg font-bold text-lime">{entry.wins}</span>
                    <div className="text-[10px] text-ink/55">wins</div>
                  </div>
                  <div className="h-6 w-px bg-white/10" />
                  <div>
                    <span className="font-mono text-lg font-bold text-violet-bright">
                      {entry.bestChain}
                    </span>
                    <div className="text-[10px] text-ink/55">best chain</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Your Summary */}
      {yourEntry && (
        <div className="surface-card flex flex-wrap items-center justify-between gap-3 border-lime/35 px-5 py-3.5">
          <div className="flex items-center gap-2.5 text-sm">
            <Award className="h-4 w-4 text-lime" />
            <span className="font-semibold text-ink">
              Your Current Standing: <span className="font-mono text-lime">#{yourEntry.rank}</span>
            </span>
          </div>
          <div className="flex items-center gap-4 text-xs text-ink/70">
            <span>
              <strong className="font-mono text-ink">{yourEntry.wins}</strong> wins
            </span>
            <span>
              <strong className="font-mono text-ink">{yourEntry.gamesPlayed}</strong> played
            </span>
            <span className="inline-flex items-center gap-1">
              <Flame className="h-3.5 w-3.5 text-violet-bright" />
              <strong className="font-mono text-ink">{yourEntry.bestChain}</strong> max
            </span>
          </div>
        </div>
      )}

      {/* Full Table */}
      <section className="surface-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/10 bg-obsidian/70 text-[11px] uppercase tracking-wider text-ink/55">
              <tr>
                <th className="px-4 py-3 font-semibold">Rank</th>
                <th className="px-4 py-3 font-semibold">Player</th>
                <th className="px-4 py-3 text-right font-semibold">Wins</th>
                <th className="px-4 py-3 text-right font-semibold">Games</th>
                <th className="px-4 py-3 text-right font-semibold">Win Rate</th>
                <th className="px-4 py-3 text-right font-semibold">Best Chain</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {entries.map((entry) => {
                const winRate =
                  entry.gamesPlayed > 0
                    ? Math.round((entry.wins / entry.gamesPlayed) * 100)
                    : 0;
                return (
                  <tr
                    key={entry.userId}
                    className={`transition hover:bg-white/5 ${
                      entry.isYou ? 'bg-lime/10' : ''
                    }`}
                  >
                    <td className="px-4 py-3 font-mono font-bold text-ink/80">
                      #{entry.rank}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-ink">
                        {entry.firstName}
                        {entry.isYou && (
                          <span className="ml-1.5 rounded bg-lime px-1.5 py-0.5 text-[10px] font-bold text-obsidian">
                            YOU
                          </span>
                        )}
                      </div>
                      {entry.username && (
                        <div className="text-[11px] text-ink/45">@{entry.username}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-lime">
                      {entry.wins}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-ink/75">
                      {entry.gamesPlayed}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-ink/75">{winRate}%</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-violet-bright">
                      {entry.bestChain}
                    </td>
                  </tr>
                );
              })}
              {entries.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-ink/50">
                    No completed matches yet. Start playing to climb the board!
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

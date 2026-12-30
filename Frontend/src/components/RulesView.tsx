import { BookOpen, CheckCircle2, Terminal, XCircle } from 'lucide-react';

const EXAMPLE_ROUNDS = [
  { player: 'Player 1', answer: 'Apple', ok: true, note: 'Starts the bag with 1 word.' },
  { player: 'Player 2', answer: 'Apple, Banana', ok: true, note: 'Repeats Apple + adds Banana.' },
  {
    player: 'Player 3',
    answer: 'Apple, Banana, Mango',
    ok: true,
    note: 'Repeats exact sequence + adds Mango.',
  },
  {
    player: 'Player 4',
    answer: 'Apple, Mango, Orange',
    ok: false,
    note: 'Eliminated! Swapped Banana for Mango.',
  },
];

const COMMANDS = [
  { cmd: '/newgame', desc: 'Create a new game lobby inside a Telegram group' },
  { cmd: '/join', desc: 'Join the active waiting game in the group' },
  { cmd: '/startgame', desc: 'Start the game (host only, min 2 players)' },
  { cmd: '/leave', desc: 'Leave a waiting lobby before it begins' },
  { cmd: '/cancel', desc: 'Cancel a waiting game & revoke its invite link (host only)' },
  { cmd: '/leaderboard', desc: 'View group rankings (or /leaderboard global)' },
  { cmd: '/rules', desc: 'Show game rules and example turn' },
];

export function RulesView() {
  return (
    <div className="space-y-5 animate-fade-up">
      <div className="surface-card flex items-center gap-3 p-5">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet text-ink shadow-violet">
          <BookOpen className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-ink">How to Play</h1>
          <p className="text-xs text-ink/60">
            Simple rules, fierce memory pressure. One mistake ends your run!
          </p>
        </div>
      </div>

      {/* Step cards */}
      <div className="grid gap-3 sm:grid-cols-2">
        {[
          {
            num: '01',
            title: 'Create or Join a Lobby',
            body: 'Start a game with 2–10 players via group chat, invite link, or add bot rivals in the web arena.',
          },
          {
            num: '02',
            title: 'Repeat Every Previous Word',
            body: 'On your turn, list all previously packed items in exact order, separated by commas (e.g. Apple, Banana).',
          },
          {
            num: '03',
            title: 'Add Exactly One New Word',
            body: 'Append one unique item at the end before the 15-second countdown hits zero. Capitalization is ignored.',
          },
          {
            num: '04',
            title: 'Last Player Standing Wins',
            body: 'Missing a word, reordering items, repeating an existing item, or timing out eliminates you immediately.',
          },
        ].map((step) => (
          <div key={step.num} className="surface-card space-y-2 p-5">
            <span className="font-mono text-xs font-bold text-lime">{step.num}</span>
            <h2 className="text-sm font-bold text-ink">{step.title}</h2>
            <p className="text-xs leading-relaxed text-ink/65">{step.body}</p>
          </div>
        ))}
      </div>

      {/* SRS Example Walkthrough */}
      <section className="surface-card space-y-3 p-5">
        <h2 className="text-sm font-bold text-ink">Example Round</h2>
        <div className="space-y-2">
          {EXAMPLE_ROUNDS.map((round) => (
            <div
              key={round.player}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 ${
                round.ok
                  ? 'border-lime/25 bg-lime/5'
                  : 'border-red-400/30 bg-red-500/10'
              }`}
            >
              <div className="flex items-center gap-3">
                {round.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-lime" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0 text-red-300" />
                )}
                <div>
                  <div className="text-xs font-bold text-ink">{round.player}</div>
                  <div className="font-mono text-xs text-ink/85">{round.answer}</div>
                </div>
              </div>
              <span
                className={`text-[11px] font-semibold ${
                  round.ok ? 'text-lime' : 'text-red-300'
                }`}
              >
                {round.note}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Telegram Command Cheatsheet */}
      <section className="surface-card space-y-3 p-5">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-violet-bright" />
          <h2 className="text-sm font-bold text-ink">Telegram Bot Commands</h2>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {COMMANDS.map((item) => (
            <div
              key={item.cmd}
              className="rounded-xl border border-white/10 bg-obsidian/70 px-3.5 py-2.5"
            >
              <div className="font-mono text-xs font-bold text-lime">{item.cmd}</div>
              <div className="mt-0.5 text-[11px] text-ink/60">{item.desc}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

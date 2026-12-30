import { BookOpen, Gamepad2, Trophy, Users } from 'lucide-react';
import type { GameStatus, ViewId } from '../types/game';

interface BottomNavProps {
  activeView: ViewId;
  onNavigate: (view: ViewId) => void;
  hasActiveGame: boolean;
  gameStatus?: GameStatus;
}

export function BottomNav({ activeView, onNavigate, hasActiveGame, gameStatus }: BottomNavProps) {
  const matchView: ViewId =
    gameStatus === 'playing' || gameStatus === 'finished' ? 'arena' : 'lobby';

  const items: Array<{ id: ViewId; label: string; icon: typeof Gamepad2; show?: boolean }> = [
    { id: 'home', label: 'Play', icon: Gamepad2 },
    {
      id: matchView,
      label: gameStatus === 'playing' ? 'Match' : 'Lobby',
      icon: Users,
      show: hasActiveGame,
    },
    { id: 'leaderboard', label: 'Ranks', icon: Trophy },
    { id: 'rules', label: 'Rules', icon: BookOpen },
  ];

  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-obsidian/92 px-3 pt-2 backdrop-blur-xl md:hidden">
      <div className="mx-auto flex max-w-md items-center justify-around gap-1">
        {items
          .filter((item) => item.show !== false)
          .map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex flex-1 flex-col items-center gap-1 rounded-xl py-2 text-[11px] font-semibold transition ${
                  isActive ? 'bg-lime/15 text-lime' : 'text-ink/55 hover:text-ink'
                }`}
              >
                <Icon className="h-4 w-4" strokeWidth={isActive ? 2.5 : 2} />
                {item.label}
              </button>
            );
          })}
      </div>
    </nav>
  );
}

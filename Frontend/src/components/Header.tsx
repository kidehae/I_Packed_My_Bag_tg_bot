import { useState } from 'react';
import { Backpack, BookOpen, Check, Edit3, Gamepad2, Trophy, Users } from 'lucide-react';
import type { GameStatus, PlayerProfile, ViewId } from '../types/game';

interface HeaderProps {
  activeView: ViewId;
  onNavigate: (view: ViewId) => void;
  profile: PlayerProfile;
  onRename: (name: string) => void;
  isTelegram: boolean;
  isBackendConnected: boolean;
  hasActiveGame: boolean;
  gameStatus?: GameStatus;
}

export function Header({
  activeView,
  onNavigate,
  profile,
  onRename,
  isTelegram,
  isBackendConnected,
  hasActiveGame,
  gameStatus,
}: HeaderProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(profile.firstName);

  const commitName = () => {
    const cleaned = draft.trim().slice(0, 24);
    if (cleaned) {
      onRename(cleaned);
    } else {
      setDraft(profile.firstName);
    }
    setEditing(false);
  };

  const navItems: Array<{ id: ViewId; label: string; icon: typeof Gamepad2; show?: boolean }> = [
    { id: 'home', label: 'Play', icon: Gamepad2 },
    {
      id: gameStatus === 'playing' || gameStatus === 'finished' ? 'arena' : 'lobby',
      label: gameStatus === 'playing' ? 'Live Match' : 'Lobby',
      icon: Users,
      show: hasActiveGame,
    },
    { id: 'leaderboard', label: 'Rankings', icon: Trophy },
    { id: 'rules', label: 'Rules', icon: BookOpen },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-obsidian/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="group flex items-center gap-2.5 text-left"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-lime text-obsidian shadow-lime transition-transform group-hover:scale-105">
            <Backpack className="h-5 w-5" strokeWidth={2.5} />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-bold tracking-tight text-ink sm:text-base">
              I Packed My Bag
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-medium">
              <span
                className={`inline-block h-1.5 w-1.5 rounded-full ${
                  isBackendConnected ? 'bg-lime' : 'bg-ink/35'
                }`}
              />
              <span className={isBackendConnected ? 'text-ink/70' : 'text-ink/45'}>
                {isBackendConnected
                  ? isTelegram
                    ? 'Telegram Mini App'
                    : 'Online'
                  : 'Offline'}
              </span>
            </div>
          </div>
        </button>

        {/* Desktop navigation */}
        <nav className="hidden items-center gap-1 rounded-xl border border-white/10 bg-surface/80 p-1 md:flex">
          {navItems
            .filter((item) => item.show !== false)
            .map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all ${
                    isActive
                      ? 'bg-lime text-obsidian shadow-sm'
                      : 'text-ink/75 hover:bg-white/5 hover:text-ink'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
        </nav>

        {/* Profile pill */}
        <div className="flex items-center gap-2">
          {editing ? (
            <div className="flex items-center gap-1 rounded-xl border border-lime/50 bg-surface px-2 py-1">
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitName();
                  if (e.key === 'Escape') {
                    setDraft(profile.firstName);
                    setEditing(false);
                  }
                }}
                maxLength={24}
                autoFocus
                className="w-24 bg-transparent text-xs font-semibold text-ink outline-none sm:w-28"
              />
              <button
                type="button"
                onClick={commitName}
                aria-label="Save nickname"
                className="rounded-md bg-lime p-1 text-obsidian hover:bg-lime-bright"
              >
                <Check className="h-3 w-3" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (!profile.isTelegramUser) {
                  setDraft(profile.firstName);
                  setEditing(true);
                }
              }}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-surface px-2.5 py-1.5 transition hover:border-violet/60"
              title={profile.isTelegramUser ? 'Synced from Telegram' : 'Click to edit nickname'}
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-violet/25 text-xs font-bold text-violet-bright">
                {profile.firstName.charAt(0).toUpperCase()}
              </span>
              <span className="max-w-[96px] truncate text-xs font-semibold text-ink">
                {profile.firstName}
              </span>
              {!profile.isTelegramUser && <Edit3 className="h-3 w-3 text-ink/40" />}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

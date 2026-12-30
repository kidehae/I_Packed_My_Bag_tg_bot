import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArenaView } from './components/ArenaView';
import { BottomNav } from './components/BottomNav';
import { Header } from './components/Header';
import { HomeView } from './components/HomeView';
import { LeaderboardView } from './components/LeaderboardView';
import { LobbyView } from './components/LobbyView';
import { RulesView } from './components/RulesView';
import { BOT_USERNAME } from './services/api';
import {
  BOT_ROSTER,
  applyTurnSubmission,
  createEvent,
  createLocalGameSession,
  extractInviteToken,
  generateBotAnswer,
  startLocalGame,
} from './services/localGameEngine';
import {
  getLeaderboardEntries,
  loadGuestProfile,
  recordCompletedGame,
  saveGuestProfile,
} from './services/storage';
import { initTelegramMiniApp, triggerHaptic } from './telegram/webapp';
import type { GameSession, GameSettings, PlayerProfile, ViewId } from './types/game';

const DEFAULT_SETTINGS: GameSettings = {
  turnDurationSeconds: 15,
  minPlayers: 2,
  maxPlayers: 10,
  memoryMode: false,
  rejectDuplicateWords: true,
  randomizeTurnOrder: true,
};

export function App() {
  const [isTelegram, setIsTelegram] = useState(false);
  const [profile, setProfile] = useState<PlayerProfile>(() => loadGuestProfile());
  const [activeView, setActiveView] = useState<ViewId>('home');
  const [session, setSession] = useState<GameSession | null>(null);
  const [leaderboardScope, setLeaderboardScope] = useState<'group' | 'global'>('group');
  const [leaderboardRevision, setLeaderboardRevision] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const recordedGameIds = useRef<Set<string>>(new Set());

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 2800);
  }, []);

  // Initialize Telegram Mini App SDK (or browser query param fallback)
  useEffect(() => {
    const init = initTelegramMiniApp();
    setIsTelegram(init.isTelegram);
    if (init.user) {
      setProfile(init.user);
    }
    if (init.startParam) {
      const token = extractInviteToken(init.startParam);
      if (token) {
        const activeProfile = init.user ?? loadGuestProfile();
        const joined = createLocalGameSession(
          activeProfile,
          DEFAULT_SETTINGS,
          BOT_USERNAME,
          `Invited Lobby`
        );
        joined.inviteToken = token;
        joined.code = token.slice(0, 6).toUpperCase();
        joined.events = [
          createEvent({
            type: 'info',
            message: `Joined invite session #${joined.code}! Add bots or wait for players.`,
          }),
        ];
        setSession(joined);
        setActiveView('lobby');
        showToast(`Joined invite #${joined.code}`);
      }
    }
  }, [showToast]);

  // Persist completed game into local leaderboard once per game ID
  useEffect(() => {
    if (
      session &&
      session.status === 'finished' &&
      !recordedGameIds.current.has(session.id)
    ) {
      recordedGameIds.current.add(session.id);
      recordCompletedGame(session);
      setLeaderboardRevision((r) => r + 1);
      if (session.winnerId === profile.id) {
        triggerHaptic('success');
      } else {
        triggerHaptic('warning');
      }
    }
  }, [session, profile.id]);

  // Active-turn timeout enforcer (local playable engine)
  useEffect(() => {
    if (!session || session.status !== 'playing' || !session.turnDeadline || session.currentTurnOrder === null) {
      return;
    }

    const activePlayer = session.players.find(
      (p) => p.turnOrder === session.currentTurnOrder && p.status === 'active'
    );
    if (!activePlayer) return;

    const msLeft = Math.max(0, session.turnDeadline - Date.now());
    const timer = window.setTimeout(() => {
      triggerHaptic('error');
      setSession((prev) => {
        if (!prev || prev.status !== 'playing') return prev;
        return applyTurnSubmission(prev, activePlayer.userId, '', true);
      });
    }, msLeft + 40);

    return () => window.clearTimeout(timer);
  }, [session?.id, session?.status, session?.currentTurnOrder, session?.turnDeadline]);

  // Simulated smart Bot rival turns
  useEffect(() => {
    if (!session || session.status !== 'playing' || session.currentTurnOrder === null) {
      return;
    }

    const activePlayer = session.players.find(
      (p) => p.turnOrder === session.currentTurnOrder && p.status === 'active'
    );
    if (!activePlayer?.isBot) return;

    const thinkDelayMs = Math.min(
      session.settings.turnDurationSeconds * 1000 - 1500,
      1400 + Math.random() * 2200 + session.wordSequence.length * 180
    );

    const decision = generateBotAnswer(session.wordSequence);
    if (decision.action === 'timeout') {
      // Let the main timeout enforcer eliminate the bot naturally!
      return;
    }

    const timer = window.setTimeout(() => {
      setSession((prev) => {
        if (!prev || prev.status !== 'playing') return prev;
        return applyTurnSubmission(prev, activePlayer.userId, decision.rawAnswer, false);
      });
    }, Math.max(900, thinkDelayMs));

    return () => window.clearTimeout(timer);
  }, [session?.id, session?.status, session?.currentTurnOrder, session?.wordSequence.length]);

  const handleRename = (newName: string) => {
    const updated: PlayerProfile = { ...profile, firstName: newName };
    setProfile(updated);
    saveGuestProfile(updated);
    setSession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        players: prev.players.map((p) =>
          p.userId === profile.id ? { ...p, firstName: newName } : p
        ),
      };
    });
  };

  const addBotToSession = (target: GameSession): GameSession => {
    if (target.players.length >= target.settings.maxPlayers) return target;
    const usedNames = new Set(target.players.map((p) => p.firstName));
    const candidate =
      BOT_ROSTER.find((b) => !usedNames.has(b.firstName)) ?? {
        firstName: `Bot${target.players.length}`,
        username: `bot_${target.players.length}`,
      };
    const botId = `bot_${Math.random().toString(36).slice(2, 8)}`;
    return {
      ...target,
      players: [
        ...target.players,
        {
          id: `gp_${botId}`,
          userId: botId,
          firstName: candidate.firstName,
          username: candidate.username,
          turnOrder: null,
          status: 'active',
          eliminatedReason: null,
          joinedVia: 'web',
          isBot: true,
        },
      ],
      events: [
        createEvent({
          type: 'info',
          playerName: candidate.firstName,
          message: `${candidate.firstName} (bot) joined the lobby.`,
        }),
        ...target.events,
      ],
    };
  };

  const handleCreateLobby = () => {
    triggerHaptic('tap');
    const created = createLocalGameSession(
      profile,
      DEFAULT_SETTINGS,
      BOT_USERNAME,
      `${profile.firstName}'s Lobby`
    );
    setSession(created);
    setActiveView('lobby');
  };

  const handleQuickPlay = () => {
    triggerHaptic('tap');
    let quick = createLocalGameSession(
      profile,
      DEFAULT_SETTINGS,
      BOT_USERNAME,
      'Quick Play Arena'
    );
    quick = addBotToSession(quick);
    quick = addBotToSession(quick);
    quick = startLocalGame(quick);
    setSession(quick);
    setActiveView('arena');
  };

  const handleJoinInvite = (token: string) => {
    triggerHaptic('tap');
    let joined = createLocalGameSession(
      profile,
      DEFAULT_SETTINGS,
      BOT_USERNAME,
      'Invited Lobby'
    );
    joined.inviteToken = token;
    joined.code = token.slice(0, 6).toUpperCase();
    joined = addBotToSession(joined);
    joined.events = [
      createEvent({
        type: 'info',
        message: `Joined lobby #${joined.code} via invite token.`,
      }),
      ...joined.events,
    ];
    setSession(joined);
    setActiveView('lobby');
    showToast(`Joined lobby #${joined.code}`);
  };

  const handleUpdateSettings = (patch: Partial<GameSettings>) => {
    setSession((prev) =>
      prev ? { ...prev, settings: { ...prev.settings, ...patch } } : prev
    );
  };

  const handleAddBot = () => {
    triggerHaptic('tap');
    setSession((prev) => (prev ? addBotToSession(prev) : prev));
  };

  const handleRemovePlayer = (userId: string) => {
    triggerHaptic('tap');
    setSession((prev) =>
      prev
        ? { ...prev, players: prev.players.filter((p) => p.userId !== userId) }
        : prev
    );
  };

  const handleStartGame = () => {
    if (!session || session.players.length < session.settings.minPlayers) return;
    triggerHaptic('success');
    setSession(startLocalGame(session));
    setActiveView('arena');
  };

  const handleCancelGame = () => {
    triggerHaptic('warning');
    setSession(null);
    setActiveView('home');
    showToast('Lobby cancelled.');
  };

  const handleSubmitAnswer = (rawAnswer: string) => {
    if (!session) return;
    const updated = applyTurnSubmission(session, profile.id, rawAnswer, false);
    const myPlayer = updated.players.find((p) => p.userId === profile.id);
    if (myPlayer?.status === 'eliminated') {
      triggerHaptic('error');
    } else {
      triggerHaptic('success');
    }
    setSession(updated);
  };

  const handlePlayAgain = () => {
    if (!session) {
      handleCreateLobby();
      return;
    }
    triggerHaptic('tap');
    const resetPlayers = session.players.map((p) => ({
      ...p,
      turnOrder: null,
      status: 'active' as const,
      eliminatedReason: null,
    }));
    const restarted: GameSession = {
      ...createLocalGameSession(profile, session.settings, BOT_USERNAME, session.chatTitle),
      players: resetPlayers,
    };
    setSession(restarted);
    setActiveView('lobby');
  };

  const leaderboardEntries = useMemo(
    () => getLeaderboardEntries(leaderboardScope, profile.id),
    [leaderboardScope, profile.id, leaderboardRevision]
  );

  const topEntry = useMemo(
    () => getLeaderboardEntries('group', profile.id)[0],
    [profile.id, leaderboardRevision]
  );

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        activeView={activeView}
        onNavigate={setActiveView}
        profile={profile}
        onRename={handleRename}
        isTelegram={isTelegram}
        hasActiveGame={session !== null}
        gameStatus={session?.status}
      />

      {/* Floating toast */}
      {toast && (
        <div className="fixed right-4 top-20 z-50 rounded-xl border border-lime/50 bg-surface px-4 py-2.5 text-xs font-semibold text-lime shadow-lime animate-pop-in">
          {toast}
        </div>
      )}

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-24 pt-6 sm:px-6 md:pb-12">
        {activeView === 'home' && (
          <HomeView
            onCreateLobby={handleCreateLobby}
            onQuickPlay={handleQuickPlay}
            onJoinInvite={handleJoinInvite}
            onOpenLeaderboard={() => setActiveView('leaderboard')}
            onOpenRules={() => setActiveView('rules')}
            topEntry={topEntry}
            activeSessionCode={session?.status !== 'finished' ? session?.code : null}
            onResumeSession={() =>
              setActiveView(session?.status === 'playing' ? 'arena' : 'lobby')
            }
          />
        )}

        {activeView === 'lobby' && session && (
          <LobbyView
            session={session}
            currentUserId={profile.id}
            onUpdateSettings={handleUpdateSettings}
            onAddBot={handleAddBot}
            onRemovePlayer={handleRemovePlayer}
            onStartGame={handleStartGame}
            onCancelGame={handleCancelGame}
          />
        )}

        {activeView === 'arena' && session && (
          <ArenaView
            session={session}
            currentUserId={profile.id}
            onSubmitAnswer={handleSubmitAnswer}
            onPlayAgain={handlePlayAgain}
            onOpenLeaderboard={() => setActiveView('leaderboard')}
            onExitHome={() => setActiveView('home')}
          />
        )}

        {activeView === 'leaderboard' && (
          <LeaderboardView
            scope={leaderboardScope}
            onScopeChange={setLeaderboardScope}
            entries={leaderboardEntries}
            currentUserId={profile.id}
          />
        )}

        {activeView === 'rules' && <RulesView />}
      </main>

      <footer className="hidden border-t border-white/10 py-5 text-center text-[11px] text-ink/40 md:block">
        I Packed My Bag • Telegram Mini App &amp; Web Frontend
      </footer>

      <BottomNav
        activeView={activeView}
        onNavigate={setActiveView}
        hasActiveGame={session !== null}
        gameStatus={session?.status}
      />
    </div>
  );
}

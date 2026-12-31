import { useCallback, useEffect, useRef, useState } from 'react';
import { ArenaView } from './components/ArenaView';
import { BottomNav } from './components/BottomNav';
import { Header } from './components/Header';
import { HomeView } from './components/HomeView';
import { LeaderboardView } from './components/LeaderboardView';
import { LobbyView } from './components/LobbyView';
import { RulesView } from './components/RulesView';
import {
  ApiError,
  BOT_USERNAME,
  backendApi,
  isRemoteApiConfigured,
  toGameSession,
  type ApiGamePayload,
} from './services/api';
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
import type {
  GameSession,
  GameSettings,
  LeaderboardEntry,
  PlayerProfile,
  RoundEvent,
  ViewId,
} from './types/game';

const DEFAULT_SETTINGS: GameSettings = {
  turnDurationSeconds: 15,
  minPlayers: 2,
  maxPlayers: 10,
  memoryMode: false,
  rejectDuplicateWords: true,
  randomizeTurnOrder: true,
};

function diffGameEvents(prev: GameSession | null, next: ApiGamePayload): RoundEvent[] {
  const events = prev ? [...prev.events] : [];
  if (!prev || prev.id !== next.id) {
    return [
      createEvent({
        type: next.status === 'finished' ? 'winner' : 'info',
        message:
          next.source === 'telegram'
            ? `Synced with Telegram group "${next.chatTitle}".`
            : `Connected to live lobby #${next.code}.`,
      }),
    ];
  }

  // New players joined
  if (next.players.length > prev.players.length) {
    const prevIds = new Set(prev.players.map((p) => p.userId));
    for (const p of next.players) {
      if (!prevIds.has(p.userId)) {
        events.unshift(
          createEvent({
            type: 'info',
            playerName: p.firstName,
            message: `${p.firstName} joined the game!`,
          })
        );
      }
    }
  }

  // Status transitioned to playing
  if (prev.status === 'waiting' && next.status === 'playing') {
    const first = next.players.find((p) => p.turnOrder === next.currentTurnOrder);
    events.unshift(
      createEvent({
        type: 'info',
        message: first ? `Game started! ${first.firstName} goes first.` : 'Game started!',
      })
    );
  }

  // New word packed
  if (next.wordSequence.length > prev.wordSequence.length) {
    const newWord = next.wordSequence[next.wordSequence.length - 1]!;
    const prevTurnPlayer = prev.players.find((p) => p.turnOrder === prev.currentTurnOrder);
    const nextTurnPlayer = next.players.find((p) => p.turnOrder === next.currentTurnOrder);
    events.unshift(
      createEvent({
        type: 'valid',
        playerName: prevTurnPlayer?.firstName,
        message: prevTurnPlayer
          ? `${prevTurnPlayer.firstName} packed "${newWord}"`
          : `Added "${newWord}"`,
        detail: nextTurnPlayer ? `Next up: ${nextTurnPlayer.firstName}` : undefined,
      })
    );
  }

  // Eliminations
  for (const p of next.players) {
    const oldP = prev.players.find((op) => op.userId === p.userId);
    if (oldP && oldP.status !== 'eliminated' && p.status === 'eliminated') {
      events.unshift(
        createEvent({
          type: 'eliminated',
          playerName: p.firstName,
          message: `${p.firstName} eliminated`,
          detail: p.eliminatedReason === 'timeout' ? 'Ran out of time!' : 'Invalid sequence.',
        })
      );
    }
  }

  // Winner / Game finished
  if (prev.status !== 'finished' && next.status === 'finished') {
    const winner = next.players.find((p) => p.status === 'winner');
    events.unshift(
      createEvent({
        type: winner ? 'winner' : 'no_winner',
        playerName: winner?.firstName,
        message: winner
          ? `${winner.firstName} wins with ${next.wordSequence.length} word(s)!`
          : 'Game over — no players remaining.',
      })
    );
  }

  return events.slice(0, 40);
}

export function App() {
  const [isTelegram, setIsTelegram] = useState(false);
  const [isBackendConnected, setIsBackendConnected] = useState(false);
  const [viewerTelegramId, setViewerTelegramId] = useState<string | null>(null);
  const [profile, setProfile] = useState<PlayerProfile>(() => loadGuestProfile());
  const [activeView, setActiveView] = useState<ViewId>('home');
  const [session, setSession] = useState<GameSession | null>(null);
  const [liveGames, setLiveGames] = useState<ApiGamePayload[]>([]);
  const [leaderboardScope, setLeaderboardScope] = useState<'group' | 'global'>('global');
  const [leaderboardEntries, setLeaderboardEntries] = useState<LeaderboardEntry[]>([]);
  const [topEntry, setTopEntry] = useState<LeaderboardEntry | undefined>(undefined);
  const [leaderboardRevision, setLeaderboardRevision] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const recordedGameIds = useRef<Set<string>>(new Set());
  const isLiveSession = session !== null && session.source !== 'local';

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3200);
  }, []);

  // 1. Check backend connectivity (and retry periodically when offline)
  const checkBackend = useCallback(async () => {
    if (!isRemoteApiConfigured()) {
      setIsBackendConnected(false);
      return false;
    }
    try {
      const status = await backendApi.getStatus();
      const connected = Boolean(status.ok && status.dbConnected);
      setIsBackendConnected(connected);
      return connected;
    } catch {
      setIsBackendConnected(false);
      return false;
    }
  }, []);

  useEffect(() => {
    void checkBackend();
    const interval = window.setInterval(() => {
      void checkBackend();
    }, 10_000);
    return () => window.clearInterval(interval);
  }, [checkBackend]);

  // 2. Refresh real Neon leaderboard (fallback to local only when backend is offline)
  const refreshLeaderboard = useCallback(async () => {
    const activeTelegramId = viewerTelegramId ?? profile.telegramId;
    if (isBackendConnected) {
      try {
        const groupChatId =
          leaderboardScope === 'group' && session?.source === 'telegram'
            ? session.chatId
            : undefined;
        const rows = await backendApi.getLeaderboard(
          groupChatId ? 'group' : 'global',
          activeTelegramId,
          groupChatId
        );
        setLeaderboardEntries(rows);
        if (groupChatId === undefined) {
          setTopEntry(rows[0]);
        } else {
          const globalRows = await backendApi.getLeaderboard('global', activeTelegramId);
          setTopEntry(globalRows[0]);
        }
        return;
      } catch {
        // Fall through to local cache
      }
    }

    const fallback = getLeaderboardEntries(leaderboardScope, profile.id);
    setLeaderboardEntries(fallback);
    setTopEntry(getLeaderboardEntries('group', profile.id)[0]);
  }, [isBackendConnected, leaderboardScope, profile.id, profile.telegramId, session?.chatId, session?.source, viewerTelegramId]);

  useEffect(() => {
    void refreshLeaderboard();
  }, [refreshLeaderboard, leaderboardRevision]);

  // 3. Poll real active/recent games from Neon while on Home
  useEffect(() => {
    if (!isBackendConnected) {
      setLiveGames([]);
      return;
    }
    const fetchGames = () => {
      backendApi
        .listGames(12)
        .then((games) => setLiveGames(games))
        .catch(() => undefined);
    };
    fetchGames();
    const id = window.setInterval(fetchGames, 4000);
    return () => window.clearInterval(id);
  }, [isBackendConnected, activeView]);

  // 4. Handle Telegram Mini App SDK init & deep-link invite param
  useEffect(() => {
    const init = initTelegramMiniApp();
    setIsTelegram(init.isTelegram);
    if (init.user) {
      setProfile(init.user);
      setViewerTelegramId(init.user.telegramId);
    }
    if (init.startParam) {
      const token = extractInviteToken(init.startParam);
      if (token) {
        const activeProfile = init.user ?? loadGuestProfile();
        void (async () => {
          const connected = await checkBackend();
          if (connected) {
            try {
              const res = await backendApi.joinByInvite(activeProfile, token);
              setViewerTelegramId(res.viewerTelegramId);
              setSession(toGameSession(res.game, diffGameEvents(null, res.game)));
              setActiveView(res.game.status === 'waiting' ? 'lobby' : 'arena');
              showToast(`Joined live game #${res.game.code}!`);
              return;
            } catch (err) {
              if (err instanceof ApiError && err.code === 'ALREADY_JOINED') {
                showToast('You are already in that game!');
              } else {
                showToast(err instanceof Error ? err.message : 'Could not join invite.');
              }
              return;
            }
          }
          showToast('Start the backend server to join live invite links.');
        })();
      }
    }
  }, [checkBackend, showToast]);

  // 5. Real-time sync polling for active live Neon game
  useEffect(() => {
    if (!isBackendConnected || !session || session.source === 'local') return;
    if (session.status !== 'waiting' && session.status !== 'playing') return;

    const id = window.setInterval(async () => {
      try {
        const latest = await backendApi.getGame(session.id);
        setSession((prev) => {
          if (!prev || prev.id !== latest.id) return prev;
          const nextEvents = diffGameEvents(prev, latest);
          return toGameSession(latest, nextEvents);
        });
        if (latest.status === 'playing' && activeView === 'lobby') {
          setActiveView('arena');
        }
        if (latest.status === 'finished') {
          setLeaderboardRevision((r) => r + 1);
        }
      } catch {
        // Silently retry next tick
      }
    }, 1500);

    return () => window.clearInterval(id);
  }, [isBackendConnected, session?.id, session?.source, session?.status, activeView]);

  // 6. Local offline practice timeout & bot turns (ONLY runs for local practice mode)
  useEffect(() => {
    if (!session || session.source !== 'local') return;
    if (session.status === 'finished' && !recordedGameIds.current.has(session.id)) {
      recordedGameIds.current.add(session.id);
      recordCompletedGame(session);
      setLeaderboardRevision((r) => r + 1);
    }
  }, [session]);

  useEffect(() => {
    if (!session || session.source !== 'local') return;
    if (session.status !== 'playing' || !session.turnDeadline || session.currentTurnOrder === null) {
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
        if (!prev || prev.status !== 'playing' || prev.source !== 'local') return prev;
        return applyTurnSubmission(prev, activePlayer.userId, '', true);
      });
    }, msLeft + 40);

    return () => window.clearTimeout(timer);
  }, [session?.id, session?.source, session?.status, session?.currentTurnOrder, session?.turnDeadline]);

  useEffect(() => {
    if (!session || session.source !== 'local') return;
    if (session.status !== 'playing' || session.currentTurnOrder === null) return;

    const activePlayer = session.players.find(
      (p) => p.turnOrder === session.currentTurnOrder && p.status === 'active'
    );
    if (!activePlayer?.isBot) return;

    const thinkDelayMs = Math.min(
      session.settings.turnDurationSeconds * 1000 - 1500,
      1400 + Math.random() * 2200 + session.wordSequence.length * 180
    );

    const decision = generateBotAnswer(session.wordSequence);
    if (decision.action === 'timeout') return;

    const timer = window.setTimeout(() => {
      setSession((prev) => {
        if (!prev || prev.status !== 'playing' || prev.source !== 'local') return prev;
        return applyTurnSubmission(prev, activePlayer.userId, decision.rawAnswer, false);
      });
    }, Math.max(900, thinkDelayMs));

    return () => window.clearTimeout(timer);
  }, [session?.id, session?.source, session?.status, session?.currentTurnOrder, session?.wordSequence.length]);

  const handleRename = (newName: string) => {
    const updated: PlayerProfile = { ...profile, firstName: newName };
    setProfile(updated);
    saveGuestProfile(updated);
    setSession((prev) => {
      if (!prev || prev.source !== 'local') return prev;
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
          message: `${candidate.firstName} (bot) joined the practice lobby.`,
        }),
        ...target.events,
      ],
    };
  };

  // Create REAL Neon lobby when backend is connected, otherwise local practice lobby
  const handleCreateLobby = async () => {
    triggerHaptic('tap');
    if (isBackendConnected) {
      try {
        const res = await backendApi.createGame(profile, `${profile.firstName}'s Lobby`);
        setViewerTelegramId(res.viewerTelegramId);
        setSession(toGameSession(res.game, diffGameEvents(null, res.game)));
        setActiveView('lobby');
        showToast(`Created lobby #${res.game.code}!`);
        return;
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to create live lobby.');
        return;
      }
    }

    const created = createLocalGameSession(
      profile,
      DEFAULT_SETTINGS,
      BOT_USERNAME,
      `${profile.firstName}'s Practice Lobby`
    );
    created.source = 'local';
    setSession(created);
    setActiveView('lobby');
    showToast('Backend offline — opened local practice lobby.');
  };

  // Always available solo practice vs AI bots
  const handleQuickPlay = () => {
    triggerHaptic('tap');
    let quick = createLocalGameSession(
      profile,
      DEFAULT_SETTINGS,
      BOT_USERNAME,
      'Practice vs Bots'
    );
    quick.source = 'local';
    quick = addBotToSession(quick);
    quick = addBotToSession(quick);
    quick = startLocalGame(quick);
    setSession(quick);
    setActiveView('arena');
  };

  // Open an existing real Neon game from the Home live games list
  const handleOpenLiveGame = async (game: ApiGamePayload) => {
    triggerHaptic('tap');
    try {
      const latest = await backendApi.getGame(game.id);
      setSession(toGameSession(latest, diffGameEvents(null, latest)));
      setActiveView(latest.status === 'waiting' ? 'lobby' : 'arena');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load game session.');
    }
  };

  // Join REAL Telegram or Web game via invite link / token
  const handleJoinInvite = async (token: string) => {
    triggerHaptic('tap');
    if (!isBackendConnected) {
      showToast('Backend is offline — start the backend server to join real invite links.');
      return;
    }

    try {
      const res = await backendApi.joinByInvite(profile, token);
      setViewerTelegramId(res.viewerTelegramId);
      setSession(toGameSession(res.game, diffGameEvents(null, res.game)));
      setActiveView(res.game.status === 'waiting' ? 'lobby' : 'arena');
      showToast(`Joined live game #${res.game.code}!`);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ALREADY_JOINED') {
        try {
          const existing = await backendApi.getGame(token);
          setSession(toGameSession(existing, diffGameEvents(null, existing)));
          setActiveView(existing.status === 'waiting' ? 'lobby' : 'arena');
        } catch {
          // ignore
        }
        showToast('You already joined this lobby.');
      } else {
        showToast(err instanceof Error ? err.message : 'Invalid or expired invite link.');
      }
    }
  };

  const handleJoinCurrentLobby = async () => {
    if (!session || !isLiveSession) return;
    try {
      const res = await backendApi.joinGame(profile, session.id);
      setViewerTelegramId(res.viewerTelegramId);
      setSession(toGameSession(res.game, diffGameEvents(session, res.game)));
      triggerHaptic('success');
      showToast(`Joined #${res.game.code}!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not join lobby.');
    }
  };

  const handleLeaveCurrentLobby = async () => {
    if (!session || !isLiveSession) return;
    try {
      await backendApi.leaveGame(profile, session.id);
      setSession(null);
      setActiveView('home');
      showToast('Left lobby.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not leave lobby.');
    }
  };

  const handleUpdateSettings = (patch: Partial<GameSettings>) => {
    setSession((prev) =>
      prev ? { ...prev, settings: { ...prev.settings, ...patch } } : prev
    );
  };

  const handleAddBot = () => {
    triggerHaptic('tap');
    setSession((prev) => (prev && prev.source === 'local' ? addBotToSession(prev) : prev));
  };

  const handleRemovePlayer = (userId: string) => {
    triggerHaptic('tap');
    setSession((prev) =>
      prev && prev.source === 'local'
        ? { ...prev, players: prev.players.filter((p) => p.userId !== userId) }
        : prev
    );
  };

  const handleStartGame = async () => {
    if (!session || session.players.length < session.settings.minPlayers) return;
    if (isLiveSession) {
      try {
        const started = await backendApi.startGame(profile, session.id);
        setSession(toGameSession(started, diffGameEvents(session, started)));
        setActiveView('arena');
        triggerHaptic('success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not start game.');
      }
      return;
    }

    triggerHaptic('success');
    setSession(startLocalGame(session));
    setActiveView('arena');
  };

  const handleCancelGame = async () => {
    if (!session) return;
    if (isLiveSession) {
      try {
        await backendApi.cancelGame(profile, session.id);
        setSession(null);
        setActiveView('home');
        showToast('Live lobby cancelled.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not cancel game.');
      }
      return;
    }

    triggerHaptic('warning');
    setSession(null);
    setActiveView('home');
    showToast('Practice lobby cancelled.');
  };

  const handleSubmitAnswer = async (rawAnswer: string) => {
    if (!session) return;
    if (isLiveSession) {
      try {
        const res = await backendApi.submitTurn(profile, session.id, rawAnswer);
        setSession(toGameSession(res.game, diffGameEvents(session, res.game)));
        if (res.outcome === 'valid') {
          triggerHaptic('success');
        } else if (res.outcome.startsWith('eliminated')) {
          triggerHaptic('error');
          setLeaderboardRevision((r) => r + 1);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not submit answer.');
      }
      return;
    }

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
    if (!session || isLiveSession) {
      void handleCreateLobby();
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
      source: 'local',
      players: resetPlayers,
    };
    setSession(restarted);
    setActiveView('lobby');
  };

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        activeView={activeView}
        onNavigate={setActiveView}
        profile={profile}
        onRename={handleRename}
        isTelegram={isTelegram}
        isBackendConnected={isBackendConnected}
        hasActiveGame={session !== null}
        gameStatus={session?.status}
      />

      {toast && (
        <div className="fixed right-4 top-20 z-50 rounded-xl border border-lime/50 bg-surface px-4 py-2.5 text-xs font-semibold text-lime shadow-lime animate-pop-in">
          {toast}
        </div>
      )}

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-24 pt-6 sm:px-6 md:pb-12">
        {activeView === 'home' && (
          <HomeView
            onCreateLobby={() => void handleCreateLobby()}
            onQuickPlay={handleQuickPlay}
            onJoinInvite={(token) => void handleJoinInvite(token)}
            onOpenLeaderboard={() => setActiveView('leaderboard')}
            onOpenRules={() => setActiveView('rules')}
            onOpenLiveGame={(game) => void handleOpenLiveGame(game)}
            topEntry={topEntry}
            liveGames={liveGames}
            isBackendConnected={isBackendConnected}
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
            currentTelegramId={viewerTelegramId}
            isLiveBackend={isLiveSession}
            onUpdateSettings={handleUpdateSettings}
            onAddBot={handleAddBot}
            onJoinGame={() => void handleJoinCurrentLobby()}
            onLeaveGame={() => void handleLeaveCurrentLobby()}
            onRemovePlayer={handleRemovePlayer}
            onStartGame={() => void handleStartGame()}
            onCancelGame={() => void handleCancelGame()}
          />
        )}

        {activeView === 'arena' && session && (
          <ArenaView
            session={session}
            currentUserId={profile.id}
            currentTelegramId={viewerTelegramId}
            isLiveBackend={isLiveSession}
            onSubmitAnswer={(ans) => void handleSubmitAnswer(ans)}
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
            currentUserId={
              isBackendConnected
                ? leaderboardEntries.find((e) => e.isYou)?.userId ?? profile.id
                : profile.id
            }
          />
        )}

        {activeView === 'rules' && <RulesView />}
      </main>

      <footer className="hidden border-t border-white/10 py-5 text-center text-[11px] text-ink/40 md:block">
        I Packed My Bag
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

import type { GameSession, LeaderboardEntry, PlayerProfile } from '../types/game';

const PROFILE_KEY = 'ipmb_player_profile_v1';
const STATS_KEY = 'ipmb_leaderboard_stats_v1';

interface StoredStat {
  userId: string;
  firstName: string;
  username: string | null;
  wins: number;
  gamesPlayed: number;
  totalWords: number;
  bestChain: number;
  scope: 'group' | 'global';
}

const DEFAULT_SEED_STATS: StoredStat[] = [
  {
    userId: 'seed_maya',
    firstName: 'Maya',
    username: 'maya_pack',
    wins: 7,
    gamesPlayed: 11,
    totalWords: 78,
    bestChain: 12,
    scope: 'group',
  },
  {
    userId: 'seed_leo',
    firstName: 'Leo',
    username: 'leo_mem',
    wins: 5,
    gamesPlayed: 9,
    totalWords: 54,
    bestChain: 9,
    scope: 'group',
  },
  {
    userId: 'seed_zara',
    firstName: 'Zara',
    username: 'zara_bag',
    wins: 4,
    gamesPlayed: 8,
    totalWords: 45,
    bestChain: 8,
    scope: 'group',
  },
  {
    userId: 'seed_kai',
    firstName: 'Kai',
    username: 'kai_rush',
    wins: 14,
    gamesPlayed: 21,
    totalWords: 168,
    bestChain: 15,
    scope: 'global',
  },
  {
    userId: 'seed_sora',
    firstName: 'Sora',
    username: 'sora_loop',
    wins: 11,
    gamesPlayed: 19,
    totalWords: 133,
    bestChain: 13,
    scope: 'global',
  },
  {
    userId: 'seed_noah',
    firstName: 'Noah',
    username: 'noah_chain',
    wins: 8,
    gamesPlayed: 14,
    totalWords: 89,
    bestChain: 10,
    scope: 'global',
  },
];

export function loadGuestProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PlayerProfile;
      // Clear previously auto-generated "Player123" placeholder names
      if (!parsed.isTelegramUser && /^Player\d{3}$/.test(parsed.firstName)) {
        parsed.firstName = 'Guest';
        saveGuestProfile(parsed);
      }
      return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  const profile: PlayerProfile = {
    id: `guest_${Date.now().toString(36)}`,
    telegramId: '0',
    firstName: 'Guest',
    username: null,
    isTelegramUser: false,
  };
  saveGuestProfile(profile);
  return profile;
}

export function saveGuestProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage errors
  }
}

function loadRawStats(): StoredStat[] {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (raw) {
      return JSON.parse(raw) as StoredStat[];
    }
  } catch {
    // Ignore storage errors
  }
  return [...DEFAULT_SEED_STATS];
}

function saveRawStats(stats: StoredStat[]): void {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage errors
  }
}

export function recordCompletedGame(session: GameSession): void {
  const stats = loadRawStats();
  const chainLength = session.wordSequence.length;

  for (const player of session.players) {
    if (player.isBot) continue;
    let existing = stats.find((s) => s.userId === player.userId);
    if (!existing) {
      existing = {
        userId: player.userId,
        firstName: player.firstName,
        username: player.username,
        wins: 0,
        gamesPlayed: 0,
        totalWords: 0,
        bestChain: 0,
        scope: 'group',
      };
      stats.push(existing);
    }
    existing.firstName = player.firstName;
    existing.username = player.username;
    existing.gamesPlayed += 1;
    existing.totalWords += chainLength;
    existing.bestChain = Math.max(existing.bestChain, chainLength);
    if (session.winnerId === player.userId) {
      existing.wins += 1;
    }
  }

  saveRawStats(stats);
}

export function getLeaderboardEntries(
  scope: 'group' | 'global',
  currentUserId: string
): LeaderboardEntry[] {
  const stats = loadRawStats();
  const filtered =
    scope === 'group'
      ? stats.filter((s) => s.scope === 'group' || s.userId === currentUserId)
      : stats;

  return filtered
    .sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.bestChain !== a.bestChain) return b.bestChain - a.bestChain;
      return a.firstName.localeCompare(b.firstName);
    })
    .map((stat, idx) => ({
      rank: idx + 1,
      userId: stat.userId,
      firstName: stat.firstName,
      username: stat.username,
      wins: stat.wins,
      gamesPlayed: stat.gamesPlayed,
      bestChain: stat.bestChain,
      avgWords: stat.gamesPlayed > 0 ? Number((stat.totalWords / stat.gamesPlayed).toFixed(1)) : 0,
      scope: stat.scope,
      isYou: stat.userId === currentUserId,
    }));
}

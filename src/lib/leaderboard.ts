import { LeaderboardEntry } from '@/types/tracking';

const LEADERBOARD_KEY = 'jcmkec_campus_top10_v1';

const DEFAULT_SEED_ENTRIES: LeaderboardEntry[] = [
  {
    id: 'seed-1',
    playerName: '學生會長 曉彤',
    avatarName: 'JCMKEC 女同學 (運動服)',
    score: 1680,
    maxCombo: 6,
    grade: 'S',
    createdAt: Date.now() - 3600_000 * 3,
  },
  {
    id: 'seed-2',
    playerName: '體育股長 阿杰',
    avatarName: 'JCMKEC 男同學 (運動服)',
    score: 1320,
    maxCombo: 5,
    grade: 'S',
    createdAt: Date.now() - 3600_000 * 2,
  },
  {
    id: 'seed-3',
    playerName: '資訊社 小宇',
    avatarName: 'JCMKEC 男同學 (運動服)',
    score: 860,
    maxCombo: 3,
    grade: 'A',
    createdAt: Date.now() - 3600_000,
  },
];

export function computeCampusGrade(score: number): string {
  if (score >= 2200) return 'S+';
  if (score >= 1300) return 'S';
  if (score >= 650) return 'A';
  return 'B';
}

export function loadLeaderboard(): LeaderboardEntry[] {
  if (typeof window === 'undefined') return DEFAULT_SEED_ENTRIES;
  try {
    const raw = window.localStorage.getItem(LEADERBOARD_KEY);
    if (!raw) {
      window.localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(DEFAULT_SEED_ENTRIES));
      return DEFAULT_SEED_ENTRIES;
    }
    const parsed = JSON.parse(raw) as LeaderboardEntry[];
    if (!Array.isArray(parsed)) return DEFAULT_SEED_ENTRIES;
    return parsed.sort((a, b) => b.score - a.score).slice(0, 10);
  } catch {
    return DEFAULT_SEED_ENTRIES;
  }
}

export function addLeaderboardEntry(input: {
  playerName: string;
  avatarName: string;
  score: number;
  maxCombo: number;
}): { entries: LeaderboardEntry[]; rank: number; entryId: string } {
  const current = loadLeaderboard();
  const entry: LeaderboardEntry = {
    id: `lb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    playerName: input.playerName.trim().slice(0, 20) || 'JCMKEC 挑戰同學',
    avatarName: input.avatarName,
    score: input.score,
    maxCombo: input.maxCombo,
    grade: computeCampusGrade(input.score),
    createdAt: Date.now(),
  };

  const merged = [...current, entry]
    .sort((a, b) => b.score - a.score || a.createdAt - b.createdAt)
    .slice(0, 10);

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(merged));
    } catch {
      // ignore
    }
  }

  const idx = merged.findIndex((e) => e.id === entry.id);
  return {
    entries: merged,
    rank: idx >= 0 ? idx + 1 : 0,
    entryId: entry.id,
  };
}

export function clearLeaderboard(): LeaderboardEntry[] {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LEADERBOARD_KEY, JSON.stringify([]));
    } catch {
      // ignore
    }
  }
  return [];
}

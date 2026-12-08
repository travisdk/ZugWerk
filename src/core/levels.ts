/** The player's level as Lichess' rating groups (the explorer takes group starts: 1600 means 1600 to 1799). */
export type LevelId = 'beginner' | 'club' | 'strong' | 'expert';

export interface Level {
  id: LevelId;
  ratings: number[];
  /** Shown to the user, e.g. "1400–1799". */
  range: string;
}

export const LEVELS: Level[] = [
  { id: 'beginner', ratings: [0, 1000, 1200], range: '0–1399' },
  { id: 'club', ratings: [1400, 1600], range: '1400–1799' },
  { id: 'strong', ratings: [1800, 2000], range: '1800–2199' },
  { id: 'expert', ratings: [2200, 2500], range: '2200+' },
];

export const levelOf = (id: LevelId): Level => LEVELS.find((l) => l.id === id) ?? LEVELS[1]!;

export const DEFAULT_SPEEDS = ['blitz', 'rapid', 'classical'];
/** Games of strong players, used for the user's own moves when the masters database has too few. */
export const STRONG_RATINGS = [2000, 2200, 2500];

export type CoverageId = 'light' | 'normal' | 'thorough';
export const COVERAGES: { id: CoverageId; share: number }[] = [
  { id: 'light', share: 0.7 },
  { id: 'normal', share: 0.85 },
  { id: 'thorough', share: 0.95 },
];

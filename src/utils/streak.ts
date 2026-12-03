import { localDateKey } from './dates';

/** Streak lengths worth celebrating (and counting in usage statistics). */
export const STREAK_MILESTONES = [3, 7, 30] as const;

/** The calendar day before a `YYYY-MM-DD` key, in local time (noon avoids DST edges). */
export function previousDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number) as [number, number, number];
  return localDateKey(new Date(y, m - 1, d - 1, 12));
}

/**
 * Days in a row the Card of the Day was revealed, ending today. If today's card isn't revealed
 * yet, a run that ended yesterday still counts, so the streak doesn't vanish each morning.
 */
export function dailyStreak(dateKeys: Iterable<string>, todayKey: string): number {
  const days = new Set(dateKeys);
  let day = days.has(todayKey) ? todayKey : previousDateKey(todayKey);
  let count = 0;
  while (days.has(day)) {
    count++;
    day = previousDateKey(day);
  }
  return count;
}

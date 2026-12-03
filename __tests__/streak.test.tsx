import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import Constants from 'expo-constants';
import * as StoreReview from 'expo-store-review';

import { setAnalyticsService } from '@/analytics';
import type { AnalyticsService } from '@/analytics/service';
import { getJournalRepo, resetJournalRepo } from '@/db';
import * as review from '@/services/review';
import { useAdPacing } from '@/store/adPacing';
import { useDaily } from '@/store/daily';
import { useJournal } from '@/store/journal';
import { useReviewPrompt } from '@/store/reviewPrompt';
import { DEFAULT_SETTINGS, useSettings } from '@/store/settings';
import { localDateKey } from '@/utils/dates';
import { dailyStreak, previousDateKey } from '@/utils/streak';

const DAY = 24 * 3600 * 1000;
const keyDaysAgo = (n: number) => localDateKey(new Date(Date.now() - n * DAY));

async function seedDraws(daysAgo: number[]) {
  const repo = await getJournalRepo();
  for (const n of daysAgo) {
    await repo.saveDailyDraw({ dateKey: keyDaysAgo(n), cardId: 'major-00-fool', reversed: false, revealedAt: Date.now() - n * DAY });
  }
}

function fakeAnalytics() {
  const events: { event: string; props: unknown }[] = [];
  const service: AnalyticsService = {
    capture: (event: string, props?: unknown) => void events.push({ event, props }),
    screen: () => undefined,
    register: () => undefined,
    captureException: () => undefined,
    setEnabled: () => undefined,
    reset: () => undefined,
  };
  setAnalyticsService(service);
  return events;
}

beforeEach(() => {
  resetJournalRepo();
  useJournal.setState({ readings: [], loaded: false });
  useDaily.setState({ dateKey: null, draw: null, loading: false, streak: 0 });
  useSettings.setState({ ...DEFAULT_SETTINGS, language: 'en', hasOnboarded: true, haptics: false, deviceSeed: 'seed-s' });
  useReviewPrompt.setState({ askedVersion: null, askedAt: null });
  useAdPacing.setState({ lastShownAt: null });
  jest.mocked(StoreReview.requestReview).mockClear();
  jest.mocked(StoreReview.isAvailableAsync).mockResolvedValue(true);
});

afterEach(() => {
  setAnalyticsService(undefined);
  jest.restoreAllMocks();
});

describe('dailyStreak', () => {
  it('is 0 with no reveals', () => {
    expect(dailyStreak([], '2026-12-03')).toBe(0);
  });

  it('counts consecutive days ending today', () => {
    expect(dailyStreak(['2026-12-01', '2026-12-02', '2026-12-03'], '2026-12-03')).toBe(3);
  });

  it('stops at a gap', () => {
    expect(dailyStreak(['2026-11-29', '2026-12-01', '2026-12-02', '2026-12-03'], '2026-12-03')).toBe(3);
  });

  it("keeps yesterday's run before today's card is revealed", () => {
    expect(dailyStreak(['2026-12-01', '2026-12-02'], '2026-12-03')).toBe(2);
  });

  it('is 0 when the last reveal was two days ago', () => {
    expect(dailyStreak(['2026-12-01'], '2026-12-03')).toBe(0);
  });

  it('crosses month and year boundaries', () => {
    expect(dailyStreak(['2026-12-30', '2026-12-31', '2027-01-01'], '2027-01-01')).toBe(3);
    expect(previousDateKey('2027-03-01')).toBe('2027-02-28');
    expect(previousDateKey('2028-03-01')).toBe('2028-02-29');
  });
});

describe('daily streak', () => {
  it('counts the streak on reveal, records the milestone and asks for a review soon', async () => {
    const events = fakeAnalytics();
    const ask = jest.spyOn(review, 'askForReviewSoon').mockImplementation(() => undefined);
    await seedDraws([1, 2]);
    await useDaily.getState().load();
    expect(useDaily.getState().streak).toBe(2);

    await useDaily.getState().reveal();
    expect(useDaily.getState().streak).toBe(3);
    expect(events).toContainEqual({ event: 'streak_milestone', props: { days: 3 } });
    expect(ask).toHaveBeenCalledWith('streak');
  });

  it("doesn't ask for a review below three days", async () => {
    const ask = jest.spyOn(review, 'askForReviewSoon').mockImplementation(() => undefined);
    await seedDraws([1]);
    await useDaily.getState().reveal();
    expect(useDaily.getState().streak).toBe(2);
    expect(ask).not.toHaveBeenCalled();
  });

  it('shows the streak on Home once it reaches two days, in Burmese digits when chosen', async () => {
    jest.spyOn(review, 'askForReviewSoon').mockImplementation(() => undefined);
    await seedDraws([1, 2]);
    useSettings.setState({ burmeseNumerals: true });
    await renderRouter('./app', { initialUrl: '/home' });
    expect(await screen.findByTestId('daily-streak')).toHaveTextContent('🔥 ၂ days in a row');
    await fireEvent.press(screen.getByTestId('daily-reveal'));
    await waitFor(() => expect(screen.getByTestId('daily-streak')).toHaveTextContent('🔥 ၃ days in a row'));
  });

  it('hides the streak line for a single day', async () => {
    jest.spyOn(review, 'askForReviewSoon').mockImplementation(() => undefined);
    await renderRouter('./app', { initialUrl: '/home' });
    await fireEvent.press(await screen.findByTestId('daily-reveal'));
    expect(await screen.findByTestId('daily-name')).toBeTruthy();
    expect(screen.queryByTestId('daily-streak')).toBeNull();
  });
});

describe('review prompt', () => {
  it('asks once per app version and records the moment', async () => {
    const events = fakeAnalytics();
    expect(await review.maybeAskForReview('streak')).toBe(true);
    expect(StoreReview.requestReview).toHaveBeenCalledTimes(1);
    expect(useReviewPrompt.getState().askedVersion).toBe(Constants.expoConfig?.version ?? '');
    expect(events).toContainEqual({ event: 'review_prompted', props: { moment: 'streak' } });

    expect(await review.maybeAskForReview('readings')).toBe(false);
    expect(StoreReview.requestReview).toHaveBeenCalledTimes(1);
  });

  it('asks again after an update', async () => {
    useReviewPrompt.setState({ askedVersion: '0.9.0', askedAt: 1 });
    expect(await review.maybeAskForReview('readings')).toBe(true);
  });

  it('waits when a full-screen ad was just shown', async () => {
    const now = Date.now();
    useAdPacing.setState({ lastShownAt: now - 30_000 });
    expect(await review.maybeAskForReview('streak', now)).toBe(false);
    expect(StoreReview.requestReview).not.toHaveBeenCalled();
    expect(await review.maybeAskForReview('streak', now + 5 * 60_000)).toBe(true);
  });

  it('does nothing where the store sheet is unavailable', async () => {
    jest.mocked(StoreReview.isAvailableAsync).mockResolvedValue(false);
    expect(await review.maybeAskForReview('streak')).toBe(false);
    expect(useReviewPrompt.getState().askedVersion).toBeNull();
  });

  it('asks a moment later, not on top of the reveal', async () => {
    jest.useFakeTimers();
    const ask = jest.spyOn(review, 'maybeAskForReview');
    review.askForReviewSoon('readings');
    expect(ask).not.toHaveBeenCalled();
    jest.advanceTimersByTime(review.REVIEW_DELAY_MS);
    jest.useRealTimers();
    await waitFor(() => expect(StoreReview.requestReview).toHaveBeenCalledTimes(1));
  });
});

import Constants from 'expo-constants';
import * as StoreReview from 'expo-store-review';

import { track } from '@/analytics';
import { useAdPacing } from '@/store/adPacing';
import { useReviewPrompt } from '@/store/reviewPrompt';
import { logError } from '@/utils/log';

export type ReviewMoment = 'streak' | 'readings';

/** Don't ask straight after a full-screen ad: the moment should feel good, not interrupted. */
const AFTER_AD_MS = 2 * 60 * 1000;
/** Let the user see the card or reading first. */
export const REVIEW_DELAY_MS = 2500;

/**
 * Asks the store's own rating sheet after a good moment (a 3-day streak, the 3rd saved reading).
 * At most once per app version; the OS adds its own limits and may show nothing.
 * Returns true when it asked.
 */
export async function maybeAskForReview(moment: ReviewMoment, now = Date.now()): Promise<boolean> {
  const version = Constants.expoConfig?.version ?? '';
  const { askedVersion, recordAsked } = useReviewPrompt.getState();
  if (askedVersion === version) return false;
  const lastAd = useAdPacing.getState().lastShownAt;
  if (lastAd !== null && now - lastAd < AFTER_AD_MS) return false;
  try {
    if (!(await StoreReview.isAvailableAsync())) return false;
    recordAsked(version, now);
    await StoreReview.requestReview();
    track('review_prompted', { moment });
    return true;
  } catch (e) {
    logError('review.request', e);
    return false;
  }
}

/** Fire-and-forget after a short pause, so the prompt doesn't cover what was just revealed. */
export function askForReviewSoon(moment: ReviewMoment): void {
  setTimeout(() => void maybeAskForReview(moment), REVIEW_DELAY_MS);
}

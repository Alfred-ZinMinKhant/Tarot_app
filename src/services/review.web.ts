/** The web preview has no store to rate the app in. */
export type ReviewMoment = 'streak' | 'readings';

export const REVIEW_DELAY_MS = 0;

export async function maybeAskForReview(_moment: ReviewMoment): Promise<boolean> {
  return false;
}

export function askForReviewSoon(_moment: ReviewMoment): void {}

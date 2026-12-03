/**
 * RevenueCat error codes (PURCHASES_ERROR_CODE) that are normal for some devices or moments and
 * say nothing about a bug: the store refusing this device or account (Play pre-launch robots have
 * no Google account), no network, the user cancelling, or a payment still pending. The app already
 * shows these as a gentle state, so they are not reported as errors.
 *
 * Plain strings rather than the enum, so this file doesn't load the native module (web, tests).
 */
const EXPECTED_CODES = new Set([
  '1', // PURCHASE_CANCELLED_ERROR
  '2', // STORE_PROBLEM_ERROR
  '3', // PURCHASE_NOT_ALLOWED_ERROR
  '10', // NETWORK_ERROR
  '15', // OPERATION_ALREADY_IN_PROGRESS_ERROR
  '20', // PAYMENT_PENDING_ERROR
  '32', // PRODUCT_REQUEST_TIMED_OUT_ERROR
  '35', // OFFLINE_CONNECTION_ERROR
]);

export function isExpectedPurchaseError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const { code, userCancelled } = error as { code?: unknown; userCancelled?: unknown };
  if (userCancelled === true) return true;
  return typeof code === 'string' && EXPECTED_CODES.has(code);
}

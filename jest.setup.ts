import mockAsyncStorage from '@react-native-async-storage/async-storage/jest/async-storage-mock';

jest.mock('@react-native-async-storage/async-storage', () => mockAsyncStorage);

// expo-sqlite has no native module under Jest; back it with sql.js so the real SQL and migrations run.
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: () => jest.requireActual('./src/db/sqljsAdapter').openSqlJsDatabase(),
}));

// expo-notifications needs native code; use an in-memory fake (see test/mocks).
jest.mock('expo-notifications', () => jest.requireActual('./test/mocks/expoNotifications'));

// expo-audio needs native players; record what would have played instead.
jest.mock('expo-audio', () => jest.requireActual('./test/mocks/expoAudio'));

// react-native-purchases needs its native module; tests inject a fake PurchasesService instead.
jest.mock('react-native-purchases', () => ({
  __esModule: true,
  default: {},
  PACKAGE_TYPE: { MONTHLY: 'MONTHLY', ANNUAL: 'ANNUAL', LIFETIME: 'LIFETIME' },
}));

// PostHog needs native modules; analytics are off in tests unless a fake service is injected.
jest.mock('posthog-react-native', () => ({ __esModule: true, default: jest.fn() }));

// The ad SDK and iOS tracking prompt need native code; ads are off in tests unless one is injected.
jest.mock('react-native-google-mobile-ads', () => ({
  __esModule: true,
  default: () => ({ setRequestConfiguration: jest.fn(), initialize: jest.fn() }),
  AdEventType: {},
  AdsConsent: {},
  AdsConsentPrivacyOptionsRequirementStatus: { REQUIRED: 'REQUIRED' },
  BannerAd: () => null,
  InterstitialAd: {},
  BannerAdSize: {},
  MaxAdContentRating: { PG: 'PG' },
  RewardedAd: {},
  RewardedAdEventType: {},
  TestIds: { ADAPTIVE_BANNER: 'test-banner', REWARDED: 'test-rewarded', INTERSTITIAL: 'test-interstitial' },
}));
jest.mock('expo-tracking-transparency', () => ({ requestTrackingPermissionsAsync: jest.fn() }));

// The store rating sheet is native; record requests instead.
jest.mock('expo-store-review', () => ({
  isAvailableAsync: jest.fn(async () => true),
  requestReview: jest.fn(async () => undefined),
}));

// expo-media-library needs native code; saving to photos is faked.
jest.mock('expo-media-library/legacy', () => ({
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  saveToLibraryAsync: jest.fn(async () => undefined),
}));

// expo-document-picker needs the native file chooser; tests mock getDocumentAsync themselves.
// expo-video needs native code; the moving-portrait clips are not played in tests.
jest.mock('expo-video', () => ({ VideoView: () => null, useVideoPlayer: () => ({}) }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));

// The reading and home screens render a lot of SVG; give slow or busy machines room.
jest.setTimeout(20000);

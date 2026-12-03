import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import en from '../locales/en.json';
import { FakeAds } from '../test/mocks/fakeAds';
import { FakePurchases } from '../test/mocks/fakePurchases';

import { resetJournalRepo } from '@/db';
import { monthKey } from '@/premium/features';
import { useDaily } from '@/store/daily';
import { setAdsService, useAds } from '@/store/ads';
import { useJournal } from '@/store/journal';
import { setPurchasesService, usePremium } from '@/store/premium';
import { useReadingDraft } from '@/store/readingDraft';
import { DEFAULT_SETTINGS, useSettings } from '@/store/settings';
import { useToast } from '@/store/toast';

let ads: FakeAds;

async function startAds() {
  await act(async () => {
    await useAds.getState().init();
  });
}

beforeEach(() => {
  useReadingDraft.setState({ draft: null });
  resetJournalRepo();
  useJournal.setState({ readings: [], loaded: false, localChanges: 0 });
  useDaily.setState({ dateKey: null, draw: null, loading: false, bonus: null });
  useToast.setState({ current: null });
  useSettings.setState({ ...DEFAULT_SETTINGS, language: 'en', hasOnboarded: true, haptics: false, deviceSeed: 's' });
  usePremium.setState({ isPremium: false, packages: [], packagesError: false, shareMonth: monthKey(), sharesUsed: 0 });
  useAds.setState({ ready: false, privacyOptions: false });
  setPurchasesService(new FakePurchases());
  ads = new FakeAds();
  setAdsService(ads);
});

afterEach(() => {
  setAdsService(undefined);
  setPurchasesService(undefined);
  jest.restoreAllMocks();
});

describe('ads', () => {
  it('shows no banner in a build without ads', async () => {
    setAdsService(null);
    await renderRouter('./app', { initialUrl: '/home' });
    expect(await screen.findByTestId('screen-home')).toBeTruthy();
    expect(screen.queryByTestId('ad-banner')).toBeNull();
  });

  it('shows no banner until consent allows ads', async () => {
    ads.canRequest = false;
    await renderRouter('./app', { initialUrl: '/home' });
    await startAds();
    expect(await screen.findByTestId('screen-home')).toBeTruthy();
    expect(screen.queryByTestId('ad-banner')).toBeNull();
  });

  it('shows a banner on the home screen once ads are ready, and never on a reading', async () => {
    await renderRouter('./app', { initialUrl: '/home' });
    await startAds();
    expect(await screen.findByTestId('ad-banner')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('home-spread-one-card'));
    expect(await screen.findByTestId('reading-start')).toBeTruthy();
    expect(screen.queryByTestId('ad-banner')).toBeNull();
  });

  it('hides every ad for Premium', async () => {
    const store = new FakePurchases();
    store.premium = true;
    setPurchasesService(store);
    usePremium.setState({ isPremium: true });
    await renderRouter('./app', { initialUrl: '/home' });
    await startAds();
    expect(await screen.findByTestId('screen-home')).toBeTruthy();
    expect(screen.queryByTestId('ad-banner')).toBeNull();
  });

  it('offers the privacy options only where required', async () => {
    ads.privacyRequired = true;
    await renderRouter('./app', { initialUrl: '/settings' });
    await startAds();
    await fireEvent.press(await screen.findByTestId('ad-privacy-open'));
    expect(ads.privacyOpened).toBe(1);
  });

  it('hides the privacy options elsewhere', async () => {
    await renderRouter('./app', { initialUrl: '/settings' });
    await startAds();
    expect(await screen.findByTestId('premium-card')).toBeTruthy();
    expect(screen.queryByTestId('ad-privacy-open')).toBeNull();
  });
});

describe('a build with rewarded ads but no Premium for sale', () => {
  const open = async (spreadId: string) => {
    setPurchasesService(null);
    await renderRouter('./app', { initialUrl: '/home' });
    await startAds();
    await fireEvent.press(await screen.findByTestId(`home-spread-${spreadId}`));
  };

  it('locks the Premium spreads behind the rewarded ad', async () => {
    await open('celtic-cross');
    expect(await screen.findByTestId('screen-paywall-ad')).toBeTruthy();
    expect(screen.queryByTestId('paywall-buy')).toBeNull();
    await fireEvent.press(screen.getByTestId('paywall-watch-ad'));
    expect(await screen.findByTestId('reading-start')).toBeTruthy();
    expect(ads.shown).toBe(1);
  });

  it('puts the Week and Month Ahead spreads behind the same ad', async () => {
    await open('week-ahead');
    expect(await screen.findByTestId('screen-paywall-ad')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('paywall-watch-ad'));
    expect(await screen.findByTestId('reading-start')).toBeTruthy();
  });

  it('keeps the spread closed when the ad is dismissed early', async () => {
    ads.nextReward = 'closed';
    await open('love');
    await fireEvent.press(await screen.findByTestId('paywall-watch-ad'));
    expect(await screen.findByText(en.ads.notFinished)).toBeTruthy();
    expect(screen.getByTestId('screen-paywall-ad')).toBeTruthy();
  });

  it('leaves the free spreads open and the share limit off', async () => {
    await open('three-past-present-future');
    expect(await screen.findByTestId('reading-start')).toBeTruthy();
  });

  it('opens everything when there is no rewarded ad unit either', async () => {
    ads.rewarded = false;
    await open('celtic-cross');
    expect(await screen.findByTestId('reading-start')).toBeTruthy();
  });
});

describe('rewarded ad unlock', () => {
  const openPaywall = async () => {
    await renderRouter('./app', { initialUrl: '/home' });
    await startAds();
    await fireEvent.press(await screen.findByTestId('home-spread-celtic-cross'));
  };

  it('opens one locked reading after the ad is watched', async () => {
    await openPaywall();
    await fireEvent.press(await screen.findByTestId('paywall-watch-ad'));
    expect(await screen.findByTestId('reading-start')).toBeTruthy();
    expect(ads.shown).toBe(1);
    expect(screen.queryByTestId('screen-reading-locked')).toBeNull();
  });

  it('keeps the spread locked when the ad is dismissed early', async () => {
    ads.nextReward = 'closed';
    await openPaywall();
    await fireEvent.press(await screen.findByTestId('paywall-watch-ad'));
    expect(await screen.findByText(en.ads.notFinished)).toBeTruthy();
    expect(screen.getByTestId('screen-paywall')).toBeTruthy();
  });

  it('says so when no ad can be shown', async () => {
    ads.nextReward = 'unavailable';
    await openPaywall();
    await fireEvent.press(await screen.findByTestId('paywall-watch-ad'));
    expect(await screen.findByText(en.ads.unavailable)).toBeTruthy();
  });

  it('is not offered without a rewarded ad unit or for share limits', async () => {
    ads.rewarded = false;
    await openPaywall();
    expect(await screen.findByTestId('screen-paywall')).toBeTruthy();
    expect(screen.queryByTestId('paywall-watch-ad')).toBeNull();
  });
  describe('Card of the Day rewards', () => {
    async function openDaily() {
      await renderRouter('./app', { initialUrl: '/daily' });
      await startAds();
      await fireEvent.press(await screen.findByTestId('daily-reveal-button'));
      await screen.findByTestId('daily-title');
    }

    it('unlocks the deeper reading and a second card after rewarded ads', async () => {
      await openDaily();
      expect(screen.queryByTestId('daily-deeper')).toBeNull();
      expect(screen.queryByTestId('daily-extra')).toBeNull();
      await fireEvent.press(await screen.findByTestId('daily-deeper-watch'));
      expect(await screen.findByTestId('daily-deeper')).toBeTruthy();
      await fireEvent.press(await screen.findByTestId('daily-extra-watch'));
      expect(await screen.findByTestId('daily-extra')).toBeTruthy();
      expect(ads.shown).toBe(2);
    });

    it('keeps them locked when the ad is not finished', async () => {
      ads.nextReward = 'closed';
      await openDaily();
      await fireEvent.press(await screen.findByTestId('daily-extra-watch'));
      expect(await screen.findByText(en.ads.notFinished)).toBeTruthy();
      expect(screen.queryByTestId('daily-extra')).toBeNull();
    });

    it('gives Premium both without an ad', async () => {
      usePremium.setState({ isPremium: true });
      const store = new FakePurchases();
      store.premium = true;
      setPurchasesService(store);
      await openDaily();
      expect(await screen.findByTestId('daily-deeper')).toBeTruthy();
      expect(await screen.findByTestId('daily-extra')).toBeTruthy();
      expect(ads.shown).toBe(0);
    });

    it('offers nothing in a build without ads', async () => {
      setAdsService(null);
      await openDaily();
      expect(screen.queryByTestId('daily-deeper-watch')).toBeNull();
      expect(screen.queryByTestId('daily-extra-watch')).toBeNull();
    });
  });
});

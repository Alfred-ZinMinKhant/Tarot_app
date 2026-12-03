import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { track } from '@/analytics';
import { isExpectedPurchaseError } from '@/premium/errors';
import { FREE_SHARES_PER_MONTH, monthKey } from '@/premium/features';
import { rewardedConfigured } from '@/store/ads';
import type { PremiumPackage, PurchaseOutcome, PurchasesService } from '@/premium/service';
import { logError } from '@/utils/log';

type PremiumState = {
  /** Last known entitlement, cached so Premium stays unlocked offline and at startup. */
  isPremium: boolean;
  packages: PremiumPackage[];
  loadingPackages: boolean;
  packagesError: boolean;
  /** Image shares used this month on the free plan. */
  shareMonth: string;
  sharesUsed: number;
  /** Extra shares this month earned by watching rewarded ads. */
  bonusShares: number;
  init: () => Promise<void>;
  loadPackages: () => Promise<void>;
  purchase: (packageId: string) => Promise<PurchaseOutcome>;
  restore: () => Promise<boolean | null>;
  redeemCode: () => Promise<void>;
  recordShare: (now?: Date) => void;
  grantShares: (n: number, now?: Date) => void;
};

/** Reports a store error, unless it is an expected one (no account, offline, cancelled, …). */
function reportStoreError(scope: string, error: unknown): void {
  if (!isExpectedPurchaseError(error)) logError(scope, error);
}

/** undefined = not wired yet; null = this build has no in-app purchases (everything unlocked). */
let service: PurchasesService | null | undefined;

export function setPurchasesService(next: PurchasesService | null | undefined): void {
  service = next;
}

export function ensurePurchasesService(create: () => PurchasesService | null): void {
  if (service === undefined) {
    try {
      service = create();
    } catch (e) {
      logError('premium.create', e);
      service = null;
    }
  }
}

/** True when this build sells Premium (a RevenueCat key is configured). */
export const purchasesAvailable = (): boolean => !!service;

export const usePremium = create<PremiumState>()(
  persist(
    (set, get) => ({
      isPremium: false,
      packages: [],
      loadingPackages: false,
      packagesError: false,
      shareMonth: monthKey(),
      sharesUsed: 0,
      bonusShares: 0,
      init: async () => {
        if (!service) return;
        service.onChange((isPremium) => set({ isPremium }));
        try {
          set({ isPremium: await service.isPremium() });
        } catch (e) {
          // Offline and no store cache yet: keep the last known value.
          reportStoreError('premium.init', e);
        }
      },
      loadPackages: async () => {
        if (!service) return;
        set({ loadingPackages: true, packagesError: false });
        try {
          set({ packages: await service.packages(), loadingPackages: false });
        } catch (e) {
          reportStoreError('premium.loadPackages', e);
          set({ loadingPackages: false, packagesError: true });
        }
      },
      purchase: async (packageId) => {
        if (!service) return 'failed';
        try {
          const { outcome, premium } = await service.purchase(packageId);
          if (premium) set({ isPremium: true });
          if (outcome === 'purchased') {
            track('purchase_completed', { package: get().packages.find((p) => p.id === packageId)?.kind ?? 'other' });
          }
          return outcome;
        } catch (e) {
          reportStoreError('premium.purchase', e);
          return 'failed';
        }
      },
      restore: async () => {
        if (!service) return null;
        try {
          const isPremium = await service.restore();
          set({ isPremium });
          track('purchase_restored', { premium: isPremium });
          return isPremium;
        } catch (e) {
          reportStoreError('premium.restore', e);
          return null;
        }
      },
      redeemCode: async () => {
        await service?.redeemCode().catch((e) => reportStoreError('premium.redeemCode', e));
      },
      recordShare: (now = new Date()) => {
        const month = monthKey(now);
        const same = get().shareMonth === month;
        set({ shareMonth: month, sharesUsed: (same ? get().sharesUsed : 0) + 1, bonusShares: same ? get().bonusShares : 0 });
      },
      grantShares: (n, now = new Date()) => {
        const month = monthKey(now);
        const same = get().shareMonth === month;
        set({ shareMonth: month, sharesUsed: same ? get().sharesUsed : 0, bonusShares: (same ? get().bonusShares : 0) + n });
      },
    }),
    {
      name: 'nat-tarot.premium',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ isPremium: s.isPremium, shareMonth: s.shareMonth, sharesUsed: s.sharesUsed, bonusShares: s.bonusShares }),
    },
  ),
);

/** Premium features are open when the user has Premium, or when this build doesn't sell it. */
export function useUnlocked(): boolean {
  const isPremium = usePremium((s) => s.isPremium);
  return isPremium || !purchasesAvailable();
}

/** Free image shares left this month, or null when unlimited. */
export function useSharesLeft(now = new Date()): number | null {
  const isPremium = usePremium((s) => s.isPremium);
  const shareMonth = usePremium((s) => s.shareMonth);
  const sharesUsed = usePremium((s) => s.sharesUsed);
  const bonusShares = usePremium((s) => s.bonusShares);
  // Open for Premium, and for a build that sells neither Premium nor rewarded ads.
  if (isPremium || (!purchasesAvailable() && !rewardedConfigured())) return null;
  const current = shareMonth === monthKey(now);
  return Math.max(0, FREE_SHARES_PER_MONTH + (current ? bonusShares : 0) - (current ? sharesUsed : 0));
}

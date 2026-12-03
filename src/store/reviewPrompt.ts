import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

type ReviewPromptState = {
  /** App version we last asked for a rating in (we ask at most once per version). */
  askedVersion: string | null;
  askedAt: number | null;
  recordAsked: (version: string, now?: number) => void;
};

/** Device-only: never synced, so a second phone doesn't inherit "already asked". */
export const useReviewPrompt = create<ReviewPromptState>()(
  persist(
    (set) => ({
      askedVersion: null,
      askedAt: null,
      recordAsked: (version, now = Date.now()) => set({ askedVersion: version, askedAt: now }),
    }),
    {
      name: 'nat-tarot.review-prompt',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ askedVersion: s.askedVersion, askedAt: s.askedAt }),
    },
  ),
);

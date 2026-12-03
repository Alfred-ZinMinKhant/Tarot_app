import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';

import en from '../locales/en.json';

import { CARDS, getCard } from '@/data/cards';
import { getJournalRepo, resetJournalRepo } from '@/db';
import { dailyCard } from '@/engine';
import { useDaily } from '@/store/daily';
import { useJournal } from '@/store/journal';
import { useReadingDraft } from '@/store/readingDraft';
import { DEFAULT_SETTINGS, useSettings } from '@/store/settings';
import { useToast } from '@/store/toast';
import { localDateKey } from '@/utils/dates';
import { filterReadings } from '@/utils/readings';
import { stripZwsp } from '@/utils/myanmar';

jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn(async () => 'file:///tmp/reading.png') }));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
}));

const normalizer = (s: string) => stripZwsp(s).trim();

beforeEach(() => {
  useReadingDraft.setState({ draft: null });
  resetJournalRepo();
  useJournal.setState({ readings: [], loaded: false });
  useDaily.setState({ dateKey: null, draw: null, loading: false });
  useToast.setState({ current: null });
  useSettings.setState({ ...DEFAULT_SETTINGS, language: 'en', hasOnboarded: true, haptics: false, deviceSeed: 'seed-x' });
});

async function finishOneCardReading(question = '') {
  await renderRouter('./app', { initialUrl: '/reading/one-card' });
  if (question) await fireEvent.changeText(await screen.findByTestId('reading-question-input'), question);
  await fireEvent.press(await screen.findByTestId('reading-start'));
  await fireEvent.press(await screen.findByTestId('reading-shuffle'));
  await fireEvent.press(await screen.findByTestId('fan-card-5'));
  await fireEvent.press(await screen.findByTestId('reading-reveal-all', {}, { timeout: 2000 }));
  await screen.findByTestId('reading-summary');
  await waitFor(() => expect(useJournal.getState().readings).toHaveLength(1));
  return useJournal.getState().readings[0]!;
}

describe('journal', () => {
  it('saves finished readings automatically and keeps them after a restart', async () => {
    const saved = await finishOneCardReading('What do I need to hear?');
    expect(await screen.findByText(en.journal.saved)).toBeTruthy();
    expect(saved).toMatchObject({ kind: 'spread', spreadId: 'one-card', topic: 'general', question: 'What do I need to hear?' });
    expect(saved.cards).toHaveLength(1);

    // Simulate an app restart: drop in-memory state, reload from SQLite.
    useJournal.setState({ readings: [], loaded: false });
    await act(() => useJournal.getState().refresh());
    expect(useJournal.getState().readings.map((r) => r.id)).toEqual([saved.id]);
  });

  it('lists readings, opens one, edits notes and deletes it', async () => {
    const saved = await finishOneCardReading();
    const card = getCard(saved.cards[0]!.cardId)!;
    await fireEvent.press(screen.getByTestId('reading-home'));
    await fireEvent.press(await screen.findByTestId('tab-journal'));
    const row = await screen.findByTestId(`journal-row-${saved.id}`);
    expect(within(row).getByText(card.en.name, { normalizer })).toBeTruthy();

    await fireEvent.press(row);
    expect(await screen.findByTestId('screen-journal-entry')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('journal-notes-input'), 'ဒီနေ့ စိတ်အေးချမ်းပါတယ်။');
    await fireEvent.press(screen.getByTestId('journal-save-notes'));
    // The store updates only after SQLite has the notes. Keep waitFor's callback synchronous: an async
    // one under expo-router's fake timers leaves the tree mounted after the test (RNTL 14).
    await waitFor(() =>
      expect(useJournal.getState().readings.find((r) => r.id === saved.id)?.notes).toBe('ဒီနေ့ စိတ်အေးချမ်းပါတယ်။'),
    );
    expect((await (await getJournalRepo()).getReading(saved.id))!.notes).toBe('ဒီနေ့ စိတ်အေးချမ်းပါတယ်။');

    await fireEvent.press(screen.getByTestId('journal-delete'));
    await fireEvent.press(await screen.findByTestId('journal-delete-confirm'));
    await waitFor(() => expect(useJournal.getState().readings).toHaveLength(0));
    const repo = await getJournalRepo();
    expect(await repo.getReading(saved.id)).toBeNull();
  });

  it('shows an empty state with no readings', async () => {
    await renderRouter('./app', { initialUrl: '/journal' });
    expect(await screen.findByTestId('journal-empty')).toBeTruthy();
  });

  it('filters by topic and date', () => {
    const now = Date.UTC(2026, 9, 15);
    const day = 86400000;
    const base = { kind: 'spread' as const, spreadId: 'one-card', question: '', notes: '', cards: [], dateKey: '', updatedAt: 0 };
    const rows = [
      { ...base, id: 'a', topic: 'love' as const, createdAt: now - day },
      { ...base, id: 'b', topic: 'career' as const, createdAt: now - 10 * day },
      { ...base, id: 'c', topic: 'love' as const, createdAt: now - 100 * day },
    ];
    expect(filterReadings(rows, 'all', 'all', now).map((r) => r.id)).toEqual(['a', 'b', 'c']);
    expect(filterReadings(rows, 'love', 'all', now).map((r) => r.id)).toEqual(['a', 'c']);
    expect(filterReadings(rows, 'all', '7', now).map((r) => r.id)).toEqual(['a']);
    expect(filterReadings(rows, 'all', '30', now).map((r) => r.id)).toEqual(['a', 'b']);
    expect(filterReadings(rows, 'career', '7', now)).toEqual([]);
  });

  describe('search', () => {
    const base = { kind: 'spread' as const, spreadId: 'one-card', topic: 'general' as const, dateKey: '', updatedAt: 0, createdAt: 1 };
    const fool = { positionId: 'one', cardId: 'major-00-fool', reversed: false };
    const ace = { positionId: 'one', cardId: 'wands-01-ace', reversed: false };
    const rows = [
      { ...base, id: 'a', question: 'Should I change jobs?', notes: '', cards: [fool] },
      { ...base, id: 'b', question: '', notes: 'Felt a spark of hope', cards: [ace] },
    ];
    const ids = (q: string) => filterReadings(rows, 'all', 'all', undefined, q).map((r) => r.id);

    it('matches the question, notes, card names and keywords, ignoring case', () => {
      expect(ids('JOBS')).toEqual(['a']);
      expect(ids('hope')).toEqual(['b']);
      expect(ids('the fool')).toEqual(['a']);
      expect(ids('inspiration')).toEqual(['b']); // a keyword of the Ace of Wands
    });

    it('matches a Burmese card name and requires every word to match', () => {
      expect(ids(getCard('major-00-fool')!.my.name)).toEqual(['a']);
      expect(ids('spark hope')).toEqual(['b']);
      expect(ids('spark jobs')).toEqual([]);
    });

    it('returns everything for a blank query', () => {
      expect(ids('   ')).toEqual(['a', 'b']);
    });

    it('filters the Journal tab as you type and can be cleared', async () => {
      // The app shell reloads the (empty) database on start, so keep the seeded rows in place.
      const realRefresh = useJournal.getState().refresh;
      useJournal.setState({ readings: rows, loaded: true, refresh: async () => undefined });
      await renderRouter('./app', { initialUrl: '/journal' });
      expect(await screen.findByTestId('journal-row-a')).toBeTruthy();
      await fireEvent.changeText(screen.getByTestId('journal-search'), 'hope');
      await waitFor(() => expect(screen.queryByTestId('journal-row-a')).toBeNull());
      expect(screen.getByTestId('journal-row-b')).toBeTruthy();
      await fireEvent.changeText(screen.getByTestId('journal-search'), 'zzz');
      expect(await screen.findByText(en.journal.noMatchTitle)).toBeTruthy();
      await fireEvent.press(screen.getByTestId('journal-search-clear'));
      expect(await screen.findByTestId('journal-row-a')).toBeTruthy();
      useJournal.setState({ refresh: realRefresh });
    });
  });

  it('shares a reading as an image', async () => {
    await finishOneCardReading();
    await fireEvent.press(screen.getByTestId('reading-share'));
    expect(await screen.findByTestId('share-card')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('share-confirm'));
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledWith('file:///tmp/reading.png', expect.objectContaining({ mimeType: 'image/png' })));
    expect(captureRef).toHaveBeenCalled();
  });
});

describe('card of the day', () => {
  it('is revealed once per day, stays the same after a restart and can be saved', async () => {
    const expected = dailyCard('seed-x', localDateKey(new Date()));
    const card = CARDS.find((c) => c.id === expected.cardId)!;

    await renderRouter('./app', { initialUrl: '/home' });
    await fireEvent.press(await screen.findByTestId('daily-reveal'));
    expect(await screen.findByTestId('daily-name')).toHaveTextContent(card.en.name);

    // Restart: the stored draw is loaded again.
    await act(() => useDaily.setState({ dateKey: null, draw: null }));
    await act(() => useDaily.getState().load());
    expect(useDaily.getState().draw).toMatchObject({ cardId: expected.cardId, reversed: expected.reversed });

    // Left open past midnight: the next day's refresh drops yesterday's card.
    const tomorrow = new Date(Date.now() + 36 * 3600 * 1000);
    await act(() => useDaily.getState().refreshIfNewDay(tomorrow));
    expect(useDaily.getState().dateKey).toBe(localDateKey(tomorrow));
    expect(useDaily.getState().draw).toBeNull();
    await act(() => useDaily.getState().refreshIfNewDay(new Date()));
    expect(useDaily.getState().draw).toMatchObject({ cardId: expected.cardId });

    await renderRouter('./app', { initialUrl: '/daily' });
    const meaning = await screen.findByTestId('daily-meaning');
    expect(normalizer(String(meaning.props.children))).toBe(expected.reversed ? card.en.reversed : card.en.upright);

    await fireEvent.press(screen.getByTestId('daily-save'));
    expect(await screen.findByTestId('daily-open-journal')).toBeTruthy();
    expect(useJournal.getState().readings[0]).toMatchObject({ kind: 'daily', cards: [{ cardId: card.id }] });
  });
});

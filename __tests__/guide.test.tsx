import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { resetJournalRepo } from '@/db';
import { useJournal } from '@/store/journal';
import { useReadingDraft } from '@/store/readingDraft';
import { DEFAULT_SETTINGS, useSettings } from '@/store/settings';

beforeEach(() => {
  useReadingDraft.setState({ draft: null });
  resetJournalRepo();
  useJournal.setState({ readings: [], loaded: false, localChanges: 0 });
  useSettings.setState({ ...DEFAULT_SETTINGS, language: 'en', hasOnboarded: true, haptics: false, deviceSeed: 's' });
});

describe('guided reading chooser', () => {
  it('opens from the home screen', async () => {
    await renderRouter('./app', { initialUrl: '/home' });
    await fireEvent.press(await screen.findByTestId('home-guide-open'));
    expect(await screen.findByTestId('screen-guide')).toBeTruthy();
  });

  it('suggests a spread for an answer, lets you go back, and starts the reading', async () => {
    await renderRouter('./app', { initialUrl: '/guide' });
    await fireEvent.press(await screen.findByTestId('guide-answer-quick'));
    expect((await screen.findByTestId('guide-spread-name')).props.children).toBe('One Card');

    await fireEvent.press(screen.getByTestId('guide-back'));
    await fireEvent.press(await screen.findByTestId('guide-answer-situation'));
    expect((await screen.findByTestId('guide-spread-name')).props.children).toBe('Situation · Challenge · Advice');

    await fireEvent.press(screen.getByTestId('guide-start'));
    expect(await screen.findByTestId('screen-reading')).toBeTruthy();
  });

  it('offers work, money, week and month choices that map to a matching spread', async () => {
    await renderRouter('./app', { initialUrl: '/guide' });
    await fireEvent.press(await screen.findByTestId('guide-answer-career'));
    expect((await screen.findByTestId('guide-spread-name')).props.children).toBe('Situation · Challenge · Advice');
    await fireEvent.press(screen.getByTestId('guide-back'));
    await fireEvent.press(await screen.findByTestId('guide-answer-week'));
    expect((await screen.findByTestId('guide-spread-name')).props.children).toBe('Week Ahead');
    await fireEvent.press(screen.getByTestId('guide-back'));
    await fireEvent.press(await screen.findByTestId('guide-answer-month'));
    expect((await screen.findByTestId('guide-spread-name')).props.children).toBe('Month Ahead');
  });

  it('suggests a matching topic when the typed question is about work', async () => {
    await renderRouter('./app', { initialUrl: '/reading/one-card' });
    expect(screen.queryByTestId('reading-topic-suggest')).toBeNull();
    await fireEvent.changeText(await screen.findByTestId('reading-question-input'), 'Should I quit my job?');
    await fireEvent.press(await screen.findByTestId('reading-topic-suggest'));
    expect(screen.queryByTestId('reading-topic-suggest')).toBeNull();
  });
});

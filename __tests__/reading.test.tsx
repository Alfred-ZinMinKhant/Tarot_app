import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';

import en from '../locales/en.json';

import { CARDS } from '@/data/cards';
import { getSpread } from '@/engine';
import { useJournal } from '@/store/journal';
import { DRAFT_TTL_MS, usableDraft, useReadingDraft } from '@/store/readingDraft';
import { DEFAULT_SETTINGS, useSettings } from '@/store/settings';
import { useToast } from '@/store/toast';
import { stripZwsp } from '@/utils/myanmar';

const normalizer = (s: string) => stripZwsp(s).trim();

beforeEach(() => {
  useReadingDraft.setState({ draft: null });
  useSettings.setState({ ...DEFAULT_SETTINGS, language: 'en', hasOnboarded: true, haptics: false });
});

/** Card names shown inside an element (to find out which cards were drawn). */
function cardsIn(testID: string) {
  const el = screen.getByTestId(testID);
  return CARDS.filter((c) => within(el).queryAllByText(c.en.name, { normalizer }).length > 0);
}

const getSpreadPosition = (i: number) => getSpread('three-past-present-future')!.positions[i]!.en.name;

async function startAndPick(spreadId: string, pickIndices: number[] | 'auto') {
  await renderRouter('./app', { initialUrl: '/home' });
  await fireEvent.press(await screen.findByTestId(`home-spread-${spreadId}`));
  await fireEvent.press(await screen.findByTestId('reading-start'));
  await fireEvent.press(await screen.findByTestId('reading-shuffle'));
  await screen.findByTestId('fan-deck');
  if (pickIndices === 'auto') await fireEvent.press(screen.getByTestId('reading-pick-for-me'));
  else {
    // Picked cards are hidden from screen readers, so include hidden elements when re-tapping.
    for (const i of pickIndices)
      await fireEvent.press(screen.getByTestId(`fan-card-${i}`, { includeHiddenElements: true }));
  }
}

/** Waits for the reveal step (the face-down cards in the picking step are not tappable). */
const revealStep = () =>
  screen.findByText(en.reading.revealTitle, { normalizer }, { timeout: 2000 });

describe('reading flow', () => {
  it('runs a one-card reading from Home to summary', async () => {
    await startAndPick('one-card', [3]);
    await revealStep();
    await fireEvent.press(screen.getByTestId('spread-card-0'));
    expect(await screen.findByTestId('reading-position-0')).toBeTruthy();
    const [card] = cardsIn('reading-position-0');
    expect(card).toBeDefined();
    expect(await screen.findByTestId('reading-summary')).toBeTruthy();
    // The advice follows the card's orientation, which is random.
    const reversed = within(screen.getByTestId('reading-position-0')).queryAllByText(en.card.reversed, { normalizer }).length > 0;
    const advice = reversed ? card!.en.adviceReversed : card!.en.advice;
    expect(screen.getByText(`What to keep in mind as this unfolds: ${advice}`, { normalizer })).toBeTruthy();
    expect(screen.getByTestId('reading-disclaimer')).toHaveTextContent(en.disclaimer.short);
  });

  it('announces each card by position and state for screen readers', async () => {
    await startAndPick('three-past-present-future', [0, 1, 2]);
    await revealStep();
    const first = getSpreadPosition(0);
    const turnOver = en.reading.turnOverA11y.replace('{{position}}', first);
    const faceDown = screen.getByLabelText(turnOver);
    expect(faceDown.props.accessibilityRole).toBe('button');
    await fireEvent.press(faceDown);
    await screen.findByTestId('reading-position-0');
    const [card] = cardsIn('reading-position-0');
    const upright = en.reading.faceA11y.replace('{{position}}', first).replace('{{card}}', card!.en.name);
    const reversed = en.reading.faceReversedA11y.replace('{{position}}', first).replace('{{card}}', card!.en.name);
    const face = screen.getByTestId('spread-card-0');
    expect([upright, reversed]).toContain(face.props.accessibilityLabel);
    expect(face.props.accessibilityRole).toBe('image');
    // The number badge is decoration; the label already names the position.
    expect(screen.queryByLabelText(turnOver)).toBeNull();
  });

  it('labels face-down fan cards by number and disables them once picked', async () => {
    await startAndPick('one-card', []);
    const open = screen.getByLabelText(en.reading.pickA11y.replace('{{number}}', '4'));
    expect(open.props.accessibilityState).toMatchObject({ disabled: false });
    await fireEvent.press(open);
    const taken = screen.getByTestId('fan-card-3', { includeHiddenElements: true });
    expect(taken.props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('ignores taps on a card that was already picked', async () => {
    await startAndPick('three-past-present-future', [0, 0, 0]);
    expect(screen.getByTestId('reading-pick-title')).toHaveTextContent(/2 to go/);
  });

  it('draws ten different cards for the Celtic Cross and summarises them', async () => {
    await startAndPick('celtic-cross', 'auto');
    await fireEvent.press(await screen.findByTestId('reading-reveal-all', {}, { timeout: 2000 }));
    for (let i = 0; i < 10; i++)
      expect(await screen.findByTestId(`reading-position-${i}`)).toBeTruthy();
    const names = Array.from({ length: 10 }, (_, i) => cardsIn(`reading-position-${i}`)[0]!.id);
    expect(new Set(names).size).toBe(10);
    expect(await screen.findByTestId('reading-summary')).toBeTruthy();
  });

  it('locks touch while "Choose for me" deals the cards and the board settles', async () => {
    await startAndPick('celtic-cross', 'auto');
    expect(screen.getByTestId('touch-lock')).toBeTruthy();
    await revealStep();
    expect(screen.getByTestId('touch-lock')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('touch-lock')).toBeNull(), { timeout: 3000 });
  });

  it('uses the topic reading for the chosen topic', async () => {
    await renderRouter('./app', { initialUrl: '/reading/one-card' });
    await fireEvent.press(await screen.findByTestId('topic-love'));
    await fireEvent.press(screen.getByTestId('reading-start'));
    await fireEvent.press(await screen.findByTestId('reading-shuffle'));
    await fireEvent.press(await screen.findByTestId('fan-card-10'));
    await revealStep();
    await fireEvent.press(screen.getByTestId('spread-card-0'));
    await screen.findByTestId('reading-position-0');
    const [card] = cardsIn('reading-position-0');
    const reversed =
      within(screen.getByTestId('reading-position-0')).queryByText(en.card.reversed) !== null;
    const expected = reversed ? card!.en.love.reversed : card!.en.love.upright;
    expect(
      within(screen.getByTestId('reading-position-0')).getByText(expected, { normalizer }),
    ).toBeTruthy();
  });

  it('never shows reversed cards when reversals are off', async () => {
    useSettings.setState({ reversedCards: false });
    await startAndPick('celtic-cross', 'auto');
    await fireEvent.press(await screen.findByTestId('reading-reveal-all', {}, { timeout: 2000 }));
    await screen.findByTestId('reading-summary');
    expect(screen.queryAllByText(en.card.reversed)).toHaveLength(0);
  });

  it('shows a caring message instead of a reading for crisis questions', async () => {
    await renderRouter('./app', { initialUrl: '/reading/three-situation-challenge-advice' });
    await fireEvent.press(await screen.findByTestId('topic-question'));
    await fireEvent.changeText(screen.getByTestId('reading-question-input'), 'I want to die');
    await fireEvent.press(screen.getByTestId('reading-start'));
    expect(await screen.findByTestId('reading-crisis')).toBeTruthy();
    expect(screen.getByText(en.reading.crisisBody, { normalizer })).toBeTruthy();
    expect(screen.queryByTestId('reading-shuffle')).toBeNull();
    expect(screen.queryByTestId('reading-crisis-call')).toBeNull(); // no helpline configured

    await fireEvent.press(screen.getByTestId('reading-crisis-edit'));
    expect(await screen.findByTestId('reading-question-input')).toBeTruthy();
  });

  it('shows the question with the reading', async () => {
    await renderRouter('./app', { initialUrl: '/reading/one-card' });
    await fireEvent.changeText(
      await screen.findByTestId('reading-question-input'),
      'What should I focus on?',
    );
    await fireEvent.press(screen.getByTestId('reading-start'));
    expect(await screen.findByTestId('reading-question')).toHaveTextContent(
      'Your question: What should I focus on?',
    );
  });

  describe('answering the question', () => {
    async function readWithQuestion(question: string, topic?: string) {
      await renderRouter('./app', { initialUrl: '/reading/one-card' });
      if (topic) await fireEvent.press(await screen.findByTestId(topic));
      await fireEvent.changeText(await screen.findByTestId('reading-question-input'), question);
      await fireEvent.press(screen.getByTestId('reading-start'));
      await fireEvent.press(await screen.findByTestId('reading-shuffle'));
      await fireEvent.press(await screen.findByTestId('fan-card-10'));
      await revealStep();
      await fireEvent.press(screen.getByTestId('spread-card-0'));
      await screen.findByTestId('reading-summary');
    }

    it('gives a yes/no leaning for a yes/no question', async () => {
      await readWithQuestion('Should I take the job?');
      const answer = screen.getByTestId('reading-answer');
      expect(within(answer).getByText(en.reading.answer.title)).toBeTruthy();
      expect(within(answer).getByText('“Should I take the job?”')).toBeTruthy();
      expect(screen.getByTestId('reading-answer-verdict')).toBeTruthy();
      expect(screen.queryByTestId('reading-answer-timing')).toBeNull();
    });

    it('gives a timing hint for a "when" question', async () => {
      await readWithQuestion('When will I meet someone?');
      expect(screen.getByTestId('reading-answer-timing')).toBeTruthy();
      expect(screen.queryByTestId('reading-answer-verdict')).toBeNull();
    });

    it('gives no verdict for health questions and shows the health note', async () => {
      await readWithQuestion('Should I stop my medication?', 'topic-health');
      const answer = screen.getByTestId('reading-answer');
      expect(screen.queryByTestId('reading-answer-verdict')).toBeNull();
      expect(within(answer).getByText(en.reading.answer.healthNote, { normalizer })).toBeTruthy();
    });

    it('shows no answer card without a question', async () => {
      await startAndPick('one-card', [3]);
      await revealStep();
      await fireEvent.press(screen.getByTestId('spread-card-0'));
      await screen.findByTestId('reading-summary');
      expect(screen.queryByTestId('reading-answer')).toBeNull();
    });
  });

  it('handles an unknown spread', async () => {
    await renderRouter('./app', { initialUrl: '/reading/nope' });
    expect(await screen.findByText(en.reading.notFound)).toBeTruthy();
  });

  it('tells the user when saving fails, and saves on retry', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const realSave = useJournal.getState().save;
    const failingSave = jest.fn().mockRejectedValueOnce(new Error('disk full')).mockImplementation(realSave);
    useJournal.setState({ save: failingSave });
    useToast.setState({ current: null });
    try {
      await startAndPick('one-card', [3]);
      await revealStep();
      await fireEvent.press(screen.getByTestId('spread-card-0'));
      await screen.findByTestId('reading-summary');

      await waitFor(() => expect(useToast.getState().current?.text).toBe(en.journal.saveFailed));
      expect(useToast.getState().current?.actionLabel).toBe(en.common.errorRetry);

      await act(() => useToast.getState().current?.onAction?.());
      await waitFor(() => expect(useToast.getState().current?.text).toBe(en.journal.saved));
      expect(failingSave).toHaveBeenCalledTimes(2);
    } finally {
      await act(() => useJournal.setState({ save: realSave }));
      jest.restoreAllMocks();
    }
  });

  describe('resuming an unfinished reading', () => {
    /** Leaves the reading half-done (back to Home) and opens the spread again. */
    const leaveAndReopen = async (spreadId: string) => {
      await act(() => router.replace('/home'));
      await fireEvent.press(await screen.findByTestId(`home-spread-${spreadId}`));
    };

    it('offers to continue where you left off, with the same cards', async () => {
      await startAndPick('three-past-present-future', [2, 7]);
      const { draft } = useReadingDraft.getState();
      expect(draft?.picks).toEqual([2, 7]);

      await leaveAndReopen('three-past-present-future');
      expect(await screen.findByTestId('reading-resume')).toBeTruthy();
      await fireEvent.press(screen.getByTestId('reading-resume-continue'));
      expect(await screen.findByTestId('reading-pick-title')).toHaveTextContent(/1 to go/);
      expect(screen.queryByTestId('reading-resume')).toBeNull();
    });

    it('lets you start fresh', async () => {
      await startAndPick('three-past-present-future', [2]);
      await leaveAndReopen('three-past-present-future');
      await fireEvent.press(await screen.findByTestId('reading-resume-discard'));
      expect(useReadingDraft.getState().draft).toBeNull();
      expect(screen.queryByTestId('reading-resume')).toBeNull();
      expect(screen.getByTestId('reading-start')).toBeTruthy();
    });

    it('clears the draft once the reading is finished', async () => {
      await startAndPick('one-card', [3]);
      await revealStep();
      await fireEvent.press(screen.getByTestId('spread-card-0'));
      await screen.findByTestId('reading-summary');
      expect(useReadingDraft.getState().draft).toBeNull();
    });

    it('does not offer a draft of a different spread or one older than a day', () => {
      const spread = getSpread('three-past-present-future')!;
      const draft = {
        spreadId: spread.id,
        topic: 'general' as const,
        question: '',
        deck: Array.from({ length: 21 }, () => ({ cardId: 'major-00-fool', reversed: false })),
        picks: [1],
        revealed: [false, false, false],
        savedAt: 1_000,
      };
      expect(usableDraft(draft, spread, 2_000)).toBe(draft);
      expect(usableDraft(draft, getSpread('one-card'), 2_000)).toBeNull();
      expect(usableDraft(draft, spread, 1_000 + DRAFT_TTL_MS + 1)).toBeNull();
      expect(usableDraft({ ...draft, picks: [99] }, spread, 2_000)).toBeNull();
      expect(usableDraft({ ...draft, revealed: [false] }, spread, 2_000)).toBeNull();
    });
  });
});

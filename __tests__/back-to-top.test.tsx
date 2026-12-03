import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { ScrollView } from 'react-native';

import { DEFAULT_SETTINGS, useSettings } from '@/store/settings';

const scrollTo = (y: number) =>
  fireEvent.scroll(screen.getByTestId('screen-scroll'), { nativeEvent: { contentOffset: { y } } });

beforeEach(() => {
  useSettings.setState({ ...DEFAULT_SETTINGS, language: 'en', hasOnboarded: true, haptics: false, deviceSeed: 's' });
});

describe('back to top', () => {
  it('appears after scrolling down a screen and hides again near the top', async () => {
    await renderRouter('./app', { initialUrl: '/about' });
    expect(await screen.findByTestId('screen-about')).toBeTruthy();
    expect(screen.queryByTestId('back-to-top')).toBeNull();
    await scrollTo(900);
    expect(await screen.findByTestId('back-to-top')).toBeTruthy();
    await scrollTo(100);
    expect(screen.queryByTestId('back-to-top')).toBeNull();
  });

  it('scrolls the screen back to the top when pressed', async () => {
    await renderRouter('./app', { initialUrl: '/about' });
    await screen.findByTestId('screen-about');
    // RN's jest mock of ScrollView puts scrollTo on the class prototype.
    const proto = (ScrollView as unknown as { prototype: { scrollTo: (o: object) => void } }).prototype;
    const spy = jest.spyOn(proto, 'scrollTo').mockImplementation(() => undefined);
    await scrollTo(900);
    await fireEvent.press(await screen.findByTestId('back-to-top'));
    expect(spy).toHaveBeenCalledWith({ y: 0, animated: true });
  });
});

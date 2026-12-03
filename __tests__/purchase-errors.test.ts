import { FakePurchases } from '../test/mocks/fakePurchases';

import { isExpectedPurchaseError } from '@/premium/errors';
import { setPurchasesService, usePremium } from '@/store/premium';
import { setErrorSink } from '@/utils/log';

const rcError = (code: string, extra: object = {}) => Object.assign(new Error(`rc ${code}`), { code, ...extra });

describe('isExpectedPurchaseError', () => {
  it.each([
    ['purchase not allowed (no store account)', rcError('3')],
    ['network', rcError('10')],
    ['offline', rcError('35')],
    ['store problem', rcError('2')],
    ['cancelled by code', rcError('1')],
    ['cancelled by flag', { userCancelled: true }],
    ['payment pending', rcError('20')],
  ])('%s is expected', (_, e) => {
    expect(isExpectedPurchaseError(e)).toBe(true);
  });

  it.each([
    ['unknown backend error', rcError('16')],
    ['configuration error', rcError('23')],
    ['invalid credentials', rcError('11')],
    ['plain Error', new Error('boom')],
    ['numeric code', { code: 3 }],
    ['null', null],
    ['string', 'oops'],
  ])('%s is reported', (_, e) => {
    expect(isExpectedPurchaseError(e)).toBe(false);
  });
});

describe('premium store error reporting', () => {
  const sink = jest.fn();
  let store: FakePurchases;

  beforeEach(() => {
    sink.mockReset();
    setErrorSink(sink);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    store = new FakePurchases();
    setPurchasesService(store);
    usePremium.setState({ packages: [], packagesError: false, loadingPackages: false });
  });

  afterEach(() => {
    setErrorSink(null);
    setPurchasesService(undefined);
    jest.restoreAllMocks();
  });

  it('does not report "purchase not allowed" when loading packages, but still shows the error state', async () => {
    jest.spyOn(store, 'packages').mockRejectedValue(rcError('3'));
    await usePremium.getState().loadPackages();
    expect(usePremium.getState().packagesError).toBe(true);
    expect(sink).not.toHaveBeenCalled();
  });

  it('reports an unexpected error when loading packages', async () => {
    const e = rcError('16');
    jest.spyOn(store, 'packages').mockRejectedValue(e);
    await usePremium.getState().loadPackages();
    expect(usePremium.getState().packagesError).toBe(true);
    expect(sink).toHaveBeenCalledWith('premium.loadPackages', e);
  });

  it('does not report an offline restore, and returns null', async () => {
    jest.spyOn(store, 'restore').mockRejectedValue(rcError('35'));
    await expect(usePremium.getState().restore()).resolves.toBeNull();
    expect(sink).not.toHaveBeenCalled();
  });
});

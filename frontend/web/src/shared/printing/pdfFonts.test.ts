import { afterEach, describe, expect, it, vi } from 'vitest';
import { interfaceText } from '../localization/interfaceText';
import regularUrl from './fonts/NotoSans-Regular.ttf?url';
import boldUrl from './fonts/NotoSans-Bold.ttf?url';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('loadPdfFonts', () => {
  it.each([
    ['regular', 'completed', 'HTTP'],
    ['regular', 'pending', 'body'],
    ['bold', 'completed', 'body'],
    ['bold', 'pending', 'HTTP'],
  ] as const)('reuses %s when its body is %s after a %s failure', async (style, state, failure) => {
    const regularBytes = Uint8Array.of(0, 128, 255);
    const boldBytes = Uint8Array.of(1, 200, 254, 0);
    const regularSurvives = style === 'regular';
    const survivingBytes = regularSurvives ? regularBytes : boldBytes;
    const retryBytes = regularSurvives ? boldBytes : regularBytes;
    const failedUrl = regularSurvives ? boldUrl : regularUrl;

    const survivingBody = deferred<ArrayBuffer>();
    const firstFailure = deferred<Response>();
    const survivingResponse = new Response();
    const readSurvivingBody = vi
      .spyOn(survivingResponse, 'arrayBuffer')
      .mockReturnValue(survivingBody.promise);
    const bodyError = new Error('font body unavailable');
    const failedResponse = new Response(null, { status: failure === 'HTTP' ? 503 : 200 });
    const readFailedBody = vi.spyOn(failedResponse, 'arrayBuffer').mockRejectedValue(bodyError);

    const fetchFont = vi
      .fn()
      .mockImplementationOnce(() =>
        regularSurvives ? Promise.resolve(survivingResponse) : firstFailure.promise,
      )
      .mockImplementationOnce(() =>
        regularSurvives ? firstFailure.promise : Promise.resolve(survivingResponse),
      )
      .mockResolvedValueOnce(new Response(retryBytes));
    vi.stubGlobal('fetch', fetchFont);
    const { loadPdfFonts } = await import('./pdfFonts');

    const initial = loadPdfFonts();
    const concurrent = loadPdfFonts();
    const expectedError = failure === 'HTTP' ? interfaceText('print.fontFailed') : bodyError;
    const rejected = Promise.all([
      expect(initial).rejects.toThrow(expectedError),
      expect(concurrent).rejects.toThrow(expectedError),
    ]);
    await Promise.resolve();
    expect(readSurvivingBody).toHaveBeenCalledOnce();
    if (state === 'completed') {
      survivingBody.resolve(survivingBytes.buffer);
      await survivingBody.promise;
    }

    firstFailure.resolve(failedResponse);
    await rejected;
    expect(readFailedBody).toHaveBeenCalledTimes(failure === 'HTTP' ? 0 : 1);
    expect(fetchFont.mock.calls).toEqual([[regularUrl], [boldUrl]]);

    const retry = loadPdfFonts();
    const concurrentRetry = loadPdfFonts();
    expect(fetchFont.mock.calls).toEqual([[regularUrl], [boldUrl], [failedUrl]]);
    if (state === 'pending') survivingBody.resolve(survivingBytes.buffer);

    const expected = { regular: 'AID/', bold: 'Acj+AA==' };
    await expect(retry).resolves.toEqual(expected);
    await expect(concurrentRetry).resolves.toEqual(expected);
    await expect(loadPdfFonts()).resolves.toEqual(expected);
    expect(fetchFont).toHaveBeenCalledTimes(3);
    expect(readSurvivingBody).toHaveBeenCalledOnce();
  });
});

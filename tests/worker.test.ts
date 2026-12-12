import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ParseWorkerRequest, ParseWorkerResponse } from '../src/worker/parser.worker';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function loadWorkerHarness() {
  vi.resetModules();
  let listener: ((event: MessageEvent<ParseWorkerRequest>) => Promise<void> | void) | null = null;
  const posted: ParseWorkerResponse[] = [];

  vi.stubGlobal('self', {
    addEventListener: (
      type: string,
      fn: (event: MessageEvent<ParseWorkerRequest>) => Promise<void> | void
    ) => {
      if (type === 'message') listener = fn;
    },
    postMessage: (msg: ParseWorkerResponse) => {
      posted.push(msg);
    },
  });

  await import('../src/worker/parser.worker');
  return {
    dispatch: (data: unknown) => listener?.({ data } as MessageEvent<ParseWorkerRequest>),
    posted,
  };
}

describe('parser.worker', () => {
  it('ignores non-parse messages', async () => {
    const { dispatch, posted } = await loadWorkerHarness();
    await dispatch(null);
    await dispatch({ type: 'ping' });
    expect(posted).toEqual([]);
  });

  it('emits progress stages and parsed report on valid JSON buffer', async () => {
    const { dispatch, posted } = await loadWorkerHarness();
    const payload = {
      reports: [
        {
          process: 'Main Process (pid 1)',
          path: 'explicit/storage/sqlite/cache',
          kind: 1,
          units: 0,
          amount: 1024,
        },
      ],
    };
    const bytes = new TextEncoder().encode(JSON.stringify(payload));

    await dispatch({
      type: 'parse',
      id: 7,
      fileName: 'report.json',
      buffer: bytes.buffer,
    });

    expect(posted).toHaveLength(3);
    expect(posted[0]).toEqual({
      type: 'progress',
      id: 7,
      stage: 'Decompressing & parsing report…',
    });
    expect(posted[1]).toEqual({
      type: 'progress',
      id: 7,
      stage: 'Analyzing processes & explicit memory…',
    });
    expect(posted[2]).toMatchObject({
      type: 'result',
      id: 7,
    });
    if (posted[2].type === 'result') {
      expect(posted[2].report.fileName).toBe('report.json');
      expect(posted[2].report.totalExplicitBytes).toBe(1024);
    }
  });

  it('emits error response on malformed report buffers', async () => {
    const { dispatch, posted } = await loadWorkerHarness();
    const bad = new TextEncoder().encode('not valid json');

    await dispatch({
      type: 'parse',
      id: 9,
      fileName: 'bad.json',
      buffer: bad.buffer,
    });

    expect(posted.some((m) => m.type === 'error' && m.id === 9)).toBe(true);
    const errMsg = posted.find((m) => m.type === 'error');
    if (errMsg?.type === 'error') {
      expect(errMsg.message).toMatch(/Invalid JSON/i);
    }
  });
});

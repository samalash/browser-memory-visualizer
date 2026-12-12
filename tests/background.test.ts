import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('background action listener', () => {
  it('opens index.html in a new tab when browser action is clicked', async () => {
    vi.resetModules();
    let clickHandler: (() => void) | null = null;
    const create = vi.fn();

    vi.stubGlobal('browser', {
      action: {
        onClicked: {
          addListener: (fn: () => void) => {
            clickHandler = fn;
          },
        },
      },
      runtime: {
        getURL: (path: string) => `moz-extension://test-uuid/${path}`,
      },
      tabs: { create },
    });

    await import('../src/background');
    expect(clickHandler).not.toBeNull();
    clickHandler!();
    expect(create).toHaveBeenCalledWith({ url: 'moz-extension://test-uuid/index.html' });
  });

  it('falls back to chrome global and exits cleanly when neither global exists', async () => {
    vi.resetModules();
    let clickHandler: (() => void) | null = null;
    const create = vi.fn();

    vi.stubGlobal('browser', undefined);
    vi.stubGlobal('chrome', {
      action: {
        onClicked: {
          addListener: (fn: () => void) => {
            clickHandler = fn;
          },
        },
      },
      runtime: {
        getURL: (path: string) => `chrome-extension://test/${path}`,
      },
      tabs: { create },
    });

    await import('../src/background');
    clickHandler!();
    expect(create).toHaveBeenCalledWith({ url: 'chrome-extension://test/index.html' });

    vi.resetModules();
    vi.stubGlobal('browser', undefined);
    vi.stubGlobal('chrome', undefined);
    await expect(import('../src/background')).resolves.toBeDefined();
  });
});

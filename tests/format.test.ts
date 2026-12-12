import { describe, expect, it } from 'vitest';
import {
  formatBytes,
  formatPercent,
  formatReadablePath,
  formatSignedBytes,
  formatTabDisplayLabel,
} from '../src/format';

describe('format helpers', () => {
  it('formats byte sizes cleanly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(0.5)).toBe('1 B');
    expect(formatBytes(NaN)).toBe('0 B');
    expect(formatBytes(Infinity)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1.00 KB');
    expect(formatBytes(1.5 * 1024 * 1024)).toBe('1.50 MB');
    expect(formatBytes(2.25 * 1024 * 1024 * 1024)).toBe('2.25 GB');
    expect(formatBytes(-2048)).toBe('-2.00 KB');
  });

  it('formats signed byte deltas', () => {
    expect(formatSignedBytes(0)).toBe('0 B');
    expect(formatSignedBytes(NaN)).toBe('0 B');
    expect(formatSignedBytes(1024 * 1024)).toBe('+1.00 MB');
    expect(formatSignedBytes(-512 * 1024)).toBe('-512.00 KB');
  });

  it('formats percentages safely', () => {
    expect(formatPercent(0, 100)).toBe('0.0%');
    expect(formatPercent(10, 0)).toBe('0%');
    expect(formatPercent(10, -5)).toBe('0%');
    expect(formatPercent(NaN, 100)).toBe('0%');
    expect(formatPercent(1, 5000)).toBe('<0.1%');
    expect(formatPercent(25, 100)).toBe('25.0%');
  });

  it('strips www. only from tab domains', () => {
    expect(formatTabDisplayLabel('www.example.com')).toBe('example.com');
    expect(formatTabDisplayLabel('outlook.live.com')).toBe('outlook.live.com');
    expect(formatTabDisplayLabel('EN.WIKIPEDIA.ORG')).toBe('en.wikipedia.org');
  });

  it('formats Firefox about:memory paths into concise readable paths', () => {
    expect(
      formatReadablePath(
        'explicit/window-objects/top(https:\\\\example.com\\app, id=10)/active/window(https:\\\\example.com\\app)/js-realm(https:\\\\example.com\\app)/classes/class(ArrayBuffer)/objects/non-heap/elements/wasm'
      )
    ).toBe('js-realm › ArrayBuffer › elements › wasm');

    expect(
      formatReadablePath(
        'explicit/window-objects/top(https:\\\\en.wikipedia.org\\wiki\\Memory_(computing)?id=42, id=901)/active/window(https:\\\\en.wikipedia.org\\wiki\\Memory_(computing)?id=42)/dom/element-nodes'
      )
    ).toBe('dom › element-nodes');

    expect(
      formatReadablePath(
        'explicit/window-objects/top(none)/ghost/window(https:\\\\leak.example\\)/dom/other'
      )
    ).toBe('ghost › dom › other');

    expect(
      formatReadablePath(
        'explicit/js-non-window/zones/zone(0x10)/realm([Expanded Principal [https:\\\\example.com, moz-extension:\\\\11111111-2222-3333-4444-555555555555\\]], Content Script "Sample Guard" (ID: guard@example.org, moz-extension:\\\\11111111-2222-3333-4444-555555555555\\))/scripts/gc-heap'
      )
    ).toBe('js-non-window › Content Script "Sample Guard" › scripts › gc-heap');

    expect(formatReadablePath('explicit/heap-unclassified')).toBe('heap-unclassified');
    expect(formatReadablePath('   ')).toBe('');
    expect(formatReadablePath('explicit')).toBe('explicit');
    expect(
      formatReadablePath(
        'explicit/window-objects/top(none)/detached/window(https:\\\\a.example)/js-zone(0x1)/js-compartment(x)/classes/class(Function)/gc-heap'
      )
    ).toBe('detached › js-zone › js-compartment › Function › gc-heap');
    expect(
      formatReadablePath('explicit/window-objects/top(https:\\\\a.example, id=1)/active/window(https:\\\\a.example)')
    ).toBe('explicit/window-objects/top(https://a.example, id=1)/active/window(https://a.example)');
  });
});

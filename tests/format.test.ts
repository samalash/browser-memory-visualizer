import { describe, expect, it } from 'vitest';
import { formatBytes, formatPercent, formatSignedBytes, formatTabDisplayLabel } from '../src/format';

describe('format helpers', () => {
  it('formats byte sizes cleanly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1.00 KB');
    expect(formatBytes(1.5 * 1024 * 1024)).toBe('1.50 MB');
    expect(formatBytes(2.25 * 1024 * 1024 * 1024)).toBe('2.25 GB');
    expect(formatBytes(-2048)).toBe('-2.00 KB');
  });

  it('formats signed byte deltas', () => {
    expect(formatSignedBytes(0)).toBe('0 B');
    expect(formatSignedBytes(1024 * 1024)).toBe('+1.00 MB');
    expect(formatSignedBytes(-512 * 1024)).toBe('-512.00 KB');
  });

  it('formats percentages safely', () => {
    expect(formatPercent(0, 100)).toBe('0.0%');
    expect(formatPercent(10, 0)).toBe('0%');
    expect(formatPercent(1, 5000)).toBe('<0.1%');
    expect(formatPercent(25, 100)).toBe('25.0%');
  });

  it('strips www. only from tab domains', () => {
    expect(formatTabDisplayLabel('www.example.com')).toBe('example.com');
    expect(formatTabDisplayLabel('outlook.live.com')).toBe('outlook.live.com');
    expect(formatTabDisplayLabel('EN.WIKIPEDIA.ORG')).toBe('en.wikipedia.org');
  });
});

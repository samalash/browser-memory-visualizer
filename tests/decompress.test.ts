import { afterEach, describe, expect, it, vi } from 'vitest';
import { decompressMemoryReport, isGzipBytes, parseMemoryReportBuffer } from '../src/parser/decompress';

afterEach(() => {
  vi.unstubAllGlobals();
});

async function gzipText(text: string): Promise<ArrayBuffer> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return await new Response(stream).arrayBuffer();
}

describe('decompressMemoryReport & parseMemoryReportBuffer', () => {
  it('detects gzip magic bytes accurately', () => {
    expect(isGzipBytes(new Uint8Array([0x1f, 0x8b, 0x08]))).toBe(true);
    expect(isGzipBytes(new Uint8Array([0x7b, 0x22, 0x72]))).toBe(false);
    expect(isGzipBytes(new Uint8Array([0x1f]))).toBe(false);
  });

  it('decompresses valid gzipped memory reports', async () => {
    const payload = { version: 1, reports: [{ path: 'explicit/heap', kind: 1, units: 0, amount: 42 }] };
    const buffer = await gzipText(JSON.stringify(payload));
    const parsed = await parseMemoryReportBuffer(buffer);
    expect(parsed.reports).toHaveLength(1);
    expect(parsed.reports[0].amount).toBe(42);
  });

  it('parses uncompressed plain JSON memory reports', async () => {
    const payload = { version: 1, reports: [{ path: 'explicit/dom', kind: 1, units: 0, amount: 100 }] };
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    const parsed = await parseMemoryReportBuffer(bytes.buffer);
    expect(parsed.reports).toHaveLength(1);
    expect(parsed.reports[0].path).toBe('explicit/dom');
  });

  it('throws clear errors for empty, malformed, or non-report JSON', async () => {
    await expect(decompressMemoryReport(new ArrayBuffer(0))).rejects.toThrow(/empty/i);

    const badJson = new TextEncoder().encode('{not-json');
    await expect(parseMemoryReportBuffer(badJson.buffer)).rejects.toThrow(/Invalid JSON/i);

    const wrongShape = new TextEncoder().encode(JSON.stringify({ hello: 'world' }));
    await expect(parseMemoryReportBuffer(wrongShape.buffer)).rejects.toThrow(/reports/i);
  });

  it('throws a clear error when DecompressionStream is unavailable for gzipped inputs', async () => {
    const buffer = await gzipText('{"reports":[]}');
    vi.stubGlobal('DecompressionStream', undefined);
    await expect(decompressMemoryReport(buffer)).rejects.toThrow(/DecompressionStream/i);
  });
});

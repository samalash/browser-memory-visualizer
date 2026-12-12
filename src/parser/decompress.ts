import type { RawMemoryReport } from './types';

export function isGzipBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

export async function decompressMemoryReport(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength === 0) {
    throw new Error('The selected file is empty.');
  }

  if (isGzipBytes(bytes)) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('DecompressionStream is not supported in this browser.');
    }
    const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
    return await new Response(stream).text();
  }

  return new TextDecoder('utf-8').decode(bytes);
}

export async function parseMemoryReportBuffer(buffer: ArrayBuffer): Promise<RawMemoryReport> {
  const jsonText = await decompressMemoryReport(buffer);
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid JSON in memory report: ${detail}`);
  }

  if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as RawMemoryReport).reports)) {
    throw new Error(
      'Not a valid Firefox memory report (expected a JSON object with a "reports" array).'
    );
  }

  return parsed as RawMemoryReport;
}

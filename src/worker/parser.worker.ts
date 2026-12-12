import { parseMemoryReportBuffer } from '../parser/decompress';
import { analyzeMemoryReport } from '../parser/memory';
import type { AnalyzedReport } from '../parser/types';

export interface ParseWorkerRequest {
  type: 'parse';
  id: number;
  fileName: string;
  buffer: ArrayBuffer;
}

export type ParseWorkerResponse =
  | { type: 'progress'; id: number; stage: string }
  | { type: 'result'; id: number; report: AnalyzedReport }
  | { type: 'error'; id: number; message: string };

self.addEventListener('message', async (event: MessageEvent<ParseWorkerRequest>) => {
  const payload = event.data;
  if (!payload || payload.type !== 'parse') return;

  const { id, fileName, buffer } = payload;

  try {
    self.postMessage({
      type: 'progress',
      id,
      stage: 'Decompressing & parsing report…',
    } satisfies ParseWorkerResponse);

    const raw = await parseMemoryReportBuffer(buffer);

    self.postMessage({
      type: 'progress',
      id,
      stage: 'Analyzing processes & explicit memory…',
    } satisfies ParseWorkerResponse);

    const report = analyzeMemoryReport(raw, fileName);
    self.postMessage({
      type: 'result',
      id,
      report,
    } satisfies ParseWorkerResponse);
  } catch (err) {
    self.postMessage({
      type: 'error',
      id,
      message: err instanceof Error ? err.message : String(err),
    } satisfies ParseWorkerResponse);
  }
});

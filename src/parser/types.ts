export interface RawReportEntry {
  process?: string;
  path?: string | string[];
  kind?: number;
  units?: number;
  amount?: number;
  description?: string;
}

export interface RawMemoryReport {
  version?: number;
  hasMozMallocUsableSize?: boolean;
  reports: RawReportEntry[];
}

export type GroupCategory = 'tab' | 'extension' | 'leak' | 'system';

export type SubsystemId =
  | 'js'
  | 'dom'
  | 'images'
  | 'layout'
  | 'workers'
  | 'gfx'
  | 'storage'
  | 'network'
  | 'heap-overhead'
  | 'heap-unclassified'
  | 'other';

export interface MemoryLeaf {
  path: string;
  bytes: number;
  subsystem: SubsystemId;
  processName: string;
}

export interface MemoryGroup {
  id: string;
  displayName: string;
  category: GroupCategory;
  fullUrl: string | null;
  domain: string | null;
  extensionUuid: string | null;
  extensionAddonId: string | null;
  extensionAutoName: string | null;
  processNames: string[];
  totalBytes: number;
  subsystemTotals: Record<SubsystemId, number>;
  children: MemoryLeaf[];
  totalChildCount: number;
}

export type ProcessKind =
  | 'main'
  | 'web-isolated'
  | 'extension'
  | 'gpu'
  | 'socket'
  | 'rdd'
  | 'utility'
  | 'privileged-about'
  | 'file'
  | 'web-shared'
  | 'prealloc'
  | 'other';

export interface ProcessSummary {
  rawName: string;
  label: string;
  kind: ProcessKind;
  pid: string | null;
  origin: string | null;
  domain: string | null;
  explicitBytes: number;
  explicitHeapBytes: number;
  heapAllocatedBytes: number;
  heapUnclassifiedBytes: number;
  residentBytes: number;
  residentUniqueBytes: number;
}

export type AnomalySeverity = 'warning' | 'info';

export type AnomalyKind = 'ghost-windows' | 'detached-windows' | 'high-unclassified';

export interface MemoryAnomaly {
  kind: AnomalyKind;
  severity: AnomalySeverity;
  title: string;
  detail: string;
  bytes: number;
  processName?: string;
  groupId?: string;
}

export interface AnalyzedReport {
  fileName: string;
  totalExplicitBytes: number;
  totalResidentBytes: number;
  totalResidentUniqueBytes: number;
  totalHeapUnclassifiedBytes: number;
  totalPathCount: number;
  processCount: number;
  categoryTotals: Record<GroupCategory, number>;
  subsystemTotals: Record<SubsystemId, number>;
  processes: ProcessSummary[];
  anomalies: MemoryAnomaly[];
  groups: MemoryGroup[];
}

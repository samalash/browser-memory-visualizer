import { formatBytes, formatPercent, formatSignedBytes, formatTabDisplayLabel } from '../format';
import type { AliasMap } from '../ui/aliases';
import type { DiffReport } from './diff';
import { ALL_SUBSYSTEMS, SUBSYSTEM_LABELS } from './memory';
import type { AnalyzedReport, GroupCategory, MemoryGroup } from './types';

const CATEGORY_DISPLAY: Record<GroupCategory, string> = {
  tab: 'Tab',
  extension: 'Extension',
  system: 'System',
};

/**
 * Scrubs full URLs (paths, query strings, fragments), local file paths, and
 * internal per-profile extension UUIDs from arbitrary text before sharing.
 */
export function scrubUrls(text: string): string {
  return text
    .replace(/view-source:/gi, '')
    .replace(
      /moz-extension:\/\/[a-f0-9-]+(?:\/(?:\([^)\s]*\)|[^\s)])*)?/gi,
      'moz-extension://(redacted)'
    )
    .replace(/file:\/\/(?:\([^)\s]*\)|[^\s)])*/gi, 'file://(redacted)')
    .replace(/https?:\/\/([^/\s?#)]+)(?:\([^)\s]*\)|[^\s)])*/gi, '$1');
}

function escapeMarkdownCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ').trim();
}

export function formatAnonymizedGroupLabel(group: MemoryGroup, aliases: AliasMap = {}): string {
  if (group.category === 'tab') {
    if (group.domain) {
      const base = formatTabDisplayLabel(group.domain);
      if (group.mergedGroupCount && group.mergedGroupCount > 1) {
        return `${base} (${group.mergedGroupCount} tabs)`;
      }
      if (group.displayName.endsWith(' (process)')) {
        return `${base} (process)`;
      }
      return base;
    }
    return scrubUrls(group.displayName);
  }

  if (group.category === 'extension') {
    if (group.extensionUuid) {
      const alias = aliases[group.extensionUuid.toLowerCase()];
      if (alias) return alias;
      if (group.extensionAutoName) {
        return group.extensionAddonId
          ? `${group.extensionAutoName} (${group.extensionAddonId})`
          : group.extensionAutoName;
      }
      return 'Extension (unlabeled)';
    }
    return scrubUrls(group.displayName);
  }

  return scrubUrls(group.displayName);
}

function getTopSubsystemLabel(group: MemoryGroup): string {
  let topId: (typeof ALL_SUBSYSTEMS)[number] | null = null;
  let topBytes = 0;
  for (const sub of ALL_SUBSYSTEMS) {
    const val = group.subsystemTotals[sub];
    if (val > topBytes) {
      topBytes = val;
      topId = sub;
    }
  }
  if (!topId || topBytes <= 0) return '—';
  return `${SUBSYSTEM_LABELS[topId]} (${formatBytes(topBytes)})`;
}

export interface SummaryOptions {
  aliases?: AliasMap;
  topGroups?: number;
  topProcesses?: number;
  topItems?: number;
}

export function formatAnonymizedSummary(
  report: AnalyzedReport,
  options: SummaryOptions = {}
): string {
  const aliases = options.aliases ?? {};
  const topGroupsLimit = options.topGroups ?? 15;
  const topProcessesLimit = options.topProcesses ?? 10;

  const lines: string[] = ['## Browser Memory Summary', '', '### Overview'];
  lines.push(`- **Total Explicit:** ${formatBytes(report.totalExplicitBytes)}`);
  if (report.totalResidentBytes > 0) {
    lines.push(`- **Total Resident:** ${formatBytes(report.totalResidentBytes)}`);
  }
  if (report.totalHeapUnclassifiedBytes > 0) {
    lines.push(
      `- **Heap Unclassified:** ${formatBytes(report.totalHeapUnclassifiedBytes)} (${formatPercent(
        report.totalHeapUnclassifiedBytes,
        report.totalExplicitBytes
      )})`
    );
  }
  lines.push(`- **Processes:** ${report.processCount}`);
  lines.push(`- **Groups:** ${report.groups.length}`);

  lines.push('', '### Categories');
  lines.push(
    `- **Tabs:** ${formatBytes(report.categoryTotals.tab)} (${formatPercent(
      report.categoryTotals.tab,
      report.totalExplicitBytes
    )})`
  );
  lines.push(
    `- **Extensions:** ${formatBytes(report.categoryTotals.extension)} (${formatPercent(
      report.categoryTotals.extension,
      report.totalExplicitBytes
    )})`
  );
  lines.push(
    `- **System:** ${formatBytes(report.categoryTotals.system)} (${formatPercent(
      report.categoryTotals.system,
      report.totalExplicitBytes
    )})`
  );

  const topSubsystems = ALL_SUBSYSTEMS.map((id) => ({
    label: SUBSYSTEM_LABELS[id],
    bytes: report.subsystemTotals[id],
  }))
    .filter((s) => s.bytes > 0)
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 6);

  if (topSubsystems.length > 0) {
    lines.push('', '### Top Subsystems');
    for (const sub of topSubsystems) {
      lines.push(
        `- **${sub.label}:** ${formatBytes(sub.bytes)} (${formatPercent(
          sub.bytes,
          report.totalExplicitBytes
        )})`
      );
    }
  }

  if (report.anomalies.length > 0) {
    lines.push('', '### Warnings');
    for (const anomaly of report.anomalies) {
      lines.push(
        `- **${scrubUrls(anomaly.title)} (${formatBytes(anomaly.bytes)}):** ${scrubUrls(anomaly.detail)}`
      );
    }
  }

  const topGroups = report.groups.slice(0, topGroupsLimit);
  if (topGroups.length > 0) {
    lines.push(
      '',
      `### Top ${topGroups.length} Groups`,
      '| # | Category | Group | Size | Share | Top Subsystem |',
      '| ---: | --- | --- | ---: | ---: | --- |'
    );
    topGroups.forEach((group, idx) => {
      const label = escapeMarkdownCell(formatAnonymizedGroupLabel(group, aliases));
      const share = formatPercent(group.totalBytes, report.totalExplicitBytes);
      const topSub = escapeMarkdownCell(getTopSubsystemLabel(group));
      lines.push(
        `| ${idx + 1} | ${CATEGORY_DISPLAY[group.category]} | ${label} | ${formatBytes(
          group.totalBytes
        )} | ${share} | ${topSub} |`
      );
    });
  }

  const topProcesses = report.processes.slice(0, topProcessesLimit);
  if (topProcesses.length > 0) {
    lines.push(
      '',
      `### Top ${topProcesses.length} Processes`,
      '| Process | Kind | Explicit | Unclassified | Resident |',
      '| --- | --- | ---: | ---: | ---: |'
    );
    for (const proc of topProcesses) {
      const label = escapeMarkdownCell(scrubUrls(proc.label));
      const unclassified =
        proc.heapUnclassifiedBytes > 0
          ? `${formatBytes(proc.heapUnclassifiedBytes)} (${formatPercent(
              proc.heapUnclassifiedBytes,
              proc.explicitBytes
            )})`
          : '—';
      const resident = proc.residentBytes > 0 ? formatBytes(proc.residentBytes) : '—';
      lines.push(
        `| ${label} | ${proc.kind} | ${formatBytes(proc.explicitBytes)} | ${unclassified} | ${resident} |`
      );
    }
  }

  return lines.join('\n');
}

export function formatAnonymizedDiffSummary(
  diff: DiffReport,
  options: SummaryOptions = {}
): string {
  const aliases = options.aliases ?? {};
  const topLimit = options.topItems ?? 10;

  const lines: string[] = ['## Browser Memory Diff Summary', '', '### Overview'];
  lines.push(`- **Net Delta:** ${formatSignedBytes(diff.totalDeltaBytes)}`);
  lines.push(`- **Grown:** +${formatBytes(diff.grownBytes)}`);
  lines.push(`- **Freed:** -${formatBytes(diff.shrunkBytes)}`);
  lines.push(`- **Current Explicit:** ${formatBytes(diff.currentTotalBytes)}`);

  const grown = diff.items
    .filter((item) => item.deltaBytes > 0)
    .sort((a, b) => b.deltaBytes - a.deltaBytes)
    .slice(0, topLimit);

  if (grown.length > 0) {
    lines.push(
      '',
      `### Top ${grown.length} Grown / New Groups`,
      '| # | Category | Group | Status | Delta | Current |',
      '| ---: | --- | --- | --- | ---: | ---: |'
    );
    grown.forEach((item, idx) => {
      const refGroup = item.currentGroup ?? item.baselineGroup!;
      const label = escapeMarkdownCell(formatAnonymizedGroupLabel(refGroup, aliases));
      lines.push(
        `| ${idx + 1} | ${CATEGORY_DISPLAY[item.category]} | ${label} | ${item.status} | ${formatSignedBytes(
          item.deltaBytes
        )} | ${formatBytes(item.currentBytes)} |`
      );
    });
  }

  const shrunk = diff.items
    .filter((item) => item.deltaBytes < 0)
    .sort((a, b) => a.deltaBytes - b.deltaBytes)
    .slice(0, topLimit);

  if (shrunk.length > 0) {
    lines.push(
      '',
      `### Top ${shrunk.length} Shrunk / Closed Groups`,
      '| # | Category | Group | Status | Delta | Baseline |',
      '| ---: | --- | --- | --- | ---: | ---: |'
    );
    shrunk.forEach((item, idx) => {
      const refGroup = item.currentGroup ?? item.baselineGroup!;
      const label = escapeMarkdownCell(formatAnonymizedGroupLabel(refGroup, aliases));
      lines.push(
        `| ${idx + 1} | ${CATEGORY_DISPLAY[item.category]} | ${label} | ${item.status} | ${formatSignedBytes(
          item.deltaBytes
        )} | ${formatBytes(item.baselineBytes)} |`
      );
    });
  }

  return lines.join('\n');
}

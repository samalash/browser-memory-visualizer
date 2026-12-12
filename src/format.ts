export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes === 0) return '0 B';
  const sign = bytes < 0 ? '-' : '';
  const abs = Math.abs(bytes);
  if (abs < 1) return `${sign}${abs.toFixed(0)} B`;
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(abs) / Math.log(1024)), units.length - 1);
  const value = abs / 1024 ** i;
  return `${sign}${value.toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

export function formatSignedBytes(delta: number): string {
  if (!Number.isFinite(delta) || delta === 0) return '0 B';
  const prefix = delta > 0 ? '+' : '-';
  return `${prefix}${formatBytes(Math.abs(delta))}`;
}

export function formatPercent(part: number, total: number): string {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) {
    return '0%';
  }
  const pct = (part / total) * 100;
  if (pct > 0 && pct < 0.1) return '<0.1%';
  return `${pct.toFixed(1)}%`;
}

/** User-facing tab label: drop www. only; keep other subdomains. */
export function formatTabDisplayLabel(domain: string): string {
  const lower = domain.toLowerCase();
  return lower.startsWith('www.') ? lower.slice(4) : lower;
}

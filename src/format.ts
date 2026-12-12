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

const CONTENT_SCRIPT_REALM_RE =
  /^realm\(\[Expanded Principal \[.+?\]\],\s*Content Script "(.+?)"\s*\(ID:/i;

/**
 * Strip redundant Firefox tree prefixes (explicit/window-objects/top(...)/active/window(...))
 * and boilerplate segments to produce a compact, readable path.
 */
export function formatReadablePath(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (!trimmed) return '';

  // Split on '/' before normalizing '\' so escaped URLs inside top(...)/window(...) stay single segments.
  let segments = trimmed.split('/').filter((seg) => seg.length > 0);
  if (segments.length === 0) return trimmed.replace(/\\/g, '/');

  if (segments[0] === 'explicit' && segments.length > 1) {
    segments = segments.slice(1);
  }

  if (segments[0] === 'window-objects') {
    let idx = 1;
    if (idx < segments.length && /^top\(/i.test(segments[idx])) {
      idx++;
    }
    const prefix: string[] = [];
    if (idx < segments.length) {
      if (segments[idx] === 'active') {
        idx++;
        if (idx < segments.length && /^window\(/i.test(segments[idx])) {
          idx++;
        }
      } else if (segments[idx] === 'detached' || segments[idx] === 'ghost') {
        prefix.push(segments[idx]);
        idx++;
        if (idx < segments.length && /^window\(/i.test(segments[idx])) {
          idx++;
        }
      }
    }
    segments = [...prefix, ...segments.slice(idx)];
  }

  const simplified: string[] = [];
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const prevRaw = i > 0 ? segments[i - 1] : '';
    const nextRaw = i + 1 < segments.length ? segments[i + 1] : '';

    // Collapse js-non-window/zones/zone(0x...) wrapper segments
    if (
      seg === 'zones' &&
      prevRaw === 'js-non-window' &&
      /^zone\(/i.test(nextRaw)
    ) {
      continue;
    }
    if (/^zone\(/i.test(seg) && (prevRaw === 'zones' || prevRaw === 'js-non-window')) {
      continue;
    }

    const csMatch = seg.match(CONTENT_SCRIPT_REALM_RE);
    if (csMatch) {
      simplified.push(`Content Script "${csMatch[1]}"`);
      continue;
    }

    if (/^js-realm\(/i.test(seg)) {
      simplified.push('js-realm');
      continue;
    }
    if (/^js-zone\(/i.test(seg)) {
      simplified.push('js-zone');
      continue;
    }
    if (/^js-compartment\(/i.test(seg)) {
      simplified.push('js-compartment');
      continue;
    }

    if (seg === 'classes' && /^class\(/i.test(nextRaw)) {
      continue;
    }

    const classMatch = seg.match(/^class\((.+)\)$/i);
    if (classMatch) {
      simplified.push(classMatch[1].replace(/\\/g, '/'));
      continue;
    }

    if ((seg === 'objects' || seg === 'non-heap') && i + 1 < segments.length) {
      continue;
    }

    const normalizedSeg = seg.replace(/\\/g, '/').trim();
    if (normalizedSeg) {
      simplified.push(normalizedSeg);
    }
  }

  if (simplified.length === 0) {
    return trimmed.replace(/\\/g, '/');
  }

  return simplified.join(' › ');
}

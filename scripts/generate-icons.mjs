import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ICONS_DIR = resolve(__dirname, '../public/icons');

// CRC32 lookup table for PNG chunks
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBytes, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter none
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }

  const compressed = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function hexToRgb(hex) {
  const val = parseInt(hex.slice(1), 16);
  return [(val >> 16) & 255, (val >> 8) & 255, val & 255];
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function blendPixel(rgba, idx, r, g, b, alpha) {
  const inv = 1 - alpha;
  rgba[idx] = Math.round(rgba[idx] * inv + r * alpha);
  rgba[idx + 1] = Math.round(rgba[idx + 1] * inv + g * alpha);
  rgba[idx + 2] = Math.round(rgba[idx + 2] * inv + b * alpha);
  rgba[idx + 3] = Math.min(255, Math.round(rgba[idx + 3] + 255 * alpha * (1 - rgba[idx + 3] / 255)));
}

function roundedRectCoverage(x, y, rx, ry, rw, rh, radius) {
  if (x < rx || x > rx + rw || y < ry || y > ry + rh) return false;
  const cx = Math.max(rx + radius, Math.min(x, rx + rw - radius));
  const cy = Math.max(ry + radius, Math.min(y, ry + rh - radius));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

function renderTreemapIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const bgRgb = hexToRgb('#0d1522');
  const borderRgb = hexToRgb('#27374d');

  // Normalized 0..100 coordinates for crisp treemap tiles inside a rounded card
  const tiles = [
    { x0: 14, y0: 14, x1: 58, y1: 62, top: '#3b82f6', bot: '#1d4ed8' }, // Tab (blue)
    { x0: 62, y0: 14, x1: 86, y1: 48, top: '#a78bfa', bot: '#6d28d9' }, // Extension (purple)
    { x0: 62, y0: 52, x1: 86, y1: 86, top: '#f59e0b', bot: '#b45309' }, // JS (amber)
    { x0: 14, y0: 66, x1: 42, y1: 86, top: '#14b8a6', bot: '#0f766e' }, // Layout (teal)
    { x0: 46, y0: 66, x1: 58, y1: 86, top: '#64748b', bot: '#334155' }, // System (slate)
  ].map((t) => ({
    ...t,
    topRgb: hexToRgb(t.top),
    botRgb: hexToRgb(t.bot),
  }));

  const samples = 4; // 4x4 supersampling for crisp anti-aliased edges
  const invSamples = 1 / (samples * samples);

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;

      for (let sy = 0; sy < samples; sy++) {
        const ny = ((py + (sy + 0.5) / samples) / size) * 100;
        for (let sx = 0; sx < samples; sx++) {
          const nx = ((px + (sx + 0.5) / samples) / size) * 100;

          if (!roundedRectCoverage(nx, ny, 4, 4, 92, 92, 18)) {
            continue;
          }

          let r = bgRgb[0];
          let g = bgRgb[1];
          let b = bgRgb[2];

          if (!roundedRectCoverage(nx, ny, 7, 7, 86, 86, 15)) {
            r = borderRgb[0];
            g = borderRgb[1];
            b = borderRgb[2];
          } else {
            for (const tile of tiles) {
              if (roundedRectCoverage(nx, ny, tile.x0, tile.y0, tile.x1 - tile.x0, tile.y1 - tile.y0, 3.2)) {
                const ty = (ny - tile.y0) / (tile.y1 - tile.y0);
                r = lerp(tile.topRgb[0], tile.botRgb[0], ty);
                g = lerp(tile.topRgb[1], tile.botRgb[1], ty);
                b = lerp(tile.topRgb[2], tile.botRgb[2], ty);

                // Subtle top highlight
                if (ny - tile.y0 < 2.2) {
                  r = lerp(r, 255, 0.22);
                  g = lerp(g, 255, 0.22);
                  b = lerp(b, 255, 0.22);
                }
                break;
              }
            }
          }

          accR += r;
          accG += g;
          accB += b;
          accA += 255;
        }
      }

      const idx = (py * size + px) * 4;
      if (accA > 0) {
        const alphaNorm = accA * invSamples;
        rgba[idx] = Math.round(accR / (accA / 255));
        rgba[idx + 1] = Math.round(accG / (accA / 255));
        rgba[idx + 2] = Math.round(accB / (accA / 255));
        rgba[idx + 3] = Math.round(alphaNorm);
      }
    }
  }

  return encodePng(size, size, rgba);
}

const SVG_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" role="img" aria-label="Browser Memory Visualizer icon">
  <defs>
    <linearGradient id="tile-tab" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#3b82f6"/>
      <stop offset="100%" stop-color="#1d4ed8"/>
    </linearGradient>
    <linearGradient id="tile-ext" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#a78bfa"/>
      <stop offset="100%" stop-color="#6d28d9"/>
    </linearGradient>
    <linearGradient id="tile-js" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f59e0b"/>
      <stop offset="100%" stop-color="#b45309"/>
    </linearGradient>
    <linearGradient id="tile-layout" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#14b8a6"/>
      <stop offset="100%" stop-color="#0f766e"/>
    </linearGradient>
    <linearGradient id="tile-sys" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#64748b"/>
      <stop offset="100%" stop-color="#334155"/>
    </linearGradient>
  </defs>
  <rect x="4" y="4" width="92" height="92" rx="18" fill="#0d1522" stroke="#27374d" stroke-width="3"/>
  <rect x="14" y="14" width="44" height="48" rx="3.2" fill="url(#tile-tab)"/>
  <rect x="62" y="14" width="24" height="34" rx="3.2" fill="url(#tile-ext)"/>
  <rect x="62" y="52" width="24" height="34" rx="3.2" fill="url(#tile-js)"/>
  <rect x="14" y="66" width="28" height="20" rx="3.2" fill="url(#tile-layout)"/>
  <rect x="46" y="66" width="12" height="20" rx="3.2" fill="url(#tile-sys)"/>
</svg>
`;

mkdirSync(ICONS_DIR, { recursive: true });
for (const size of [48, 96, 128]) {
  writeFileSync(resolve(ICONS_DIR, `icon-${size}.png`), renderTreemapIcon(size));
}
writeFileSync(resolve(ICONS_DIR, 'icon.svg'), SVG_ICON, 'utf8');
console.log('Generated icon-48.png, icon-96.png, icon-128.png, and icon.svg in public/icons/');

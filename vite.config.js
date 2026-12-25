import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const GOLD = [242, 193, 78];

/* ---------- 生成 PWA PNG 图标（纯 Node，无外部依赖） ---------- */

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

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(size, pixels) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0;
    pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function inRoundedRect(x, y, r) {
  if (x < 0 || x > 1 || y < 0 || y > 1) return false;
  const cx = Math.min(Math.max(x, r), 1 - r);
  const cy = Math.min(Math.max(y, r), 1 - r);
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}

function bgColor(x, y) {
  const dx = (x - 0.5) / 0.72;
  const dy = (y - 0.28) / 0.9;
  const t = Math.min(1, Math.sqrt(dx * dx + dy * dy));
  return [
    Math.round(20 + (7 - 20) * t),
    Math.round(86 + (17 - 86) * t),
    Math.round(63 + (13 - 63) * t),
  ];
}

function blend(base, top, alpha) {
  return [
    Math.round(base[0] * (1 - alpha) + top[0] * alpha),
    Math.round(base[1] * (1 - alpha) + top[1] * alpha),
    Math.round(base[2] * (1 - alpha) + top[2] * alpha),
  ];
}

function inSpade(x, y) {
  if (y >= 0.215 && y <= 0.585) {
    const half = ((y - 0.215) / (0.585 - 0.215)) * 0.245;
    if (Math.abs(x - 0.5) <= half) return true;
  }
  if ((x - 0.345) ** 2 + (y - 0.6) ** 2 <= 0.145 ** 2) return true;
  if ((x - 0.655) ** 2 + (y - 0.6) ** 2 <= 0.145 ** 2) return true;
  if (y >= 0.4 && y <= 0.72) {
    const half = ((y - 0.4) / (0.72 - 0.4)) * 0.14;
    if (Math.abs(x - 0.5) <= half) return true;
  }
  if (y >= 0.66 && y <= 0.845) {
    const t = (y - 0.66) / (0.845 - 0.66);
    const half = 0.028 + t * (0.082 - 0.028);
    if (Math.abs(x - 0.5) <= half) return true;
  }
  return false;
}

function samplePixel(x, y, maskable) {
  const inside = maskable || inRoundedRect(x, y, 0.2);
  if (!inside) return null;
  let col = bgColor(x, y);
  const scale = maskable ? 0.84 : 1;
  const rx = maskable ? (x - 0.5) / scale + 0.5 : x;
  const ry = maskable ? (y - 0.5) / scale + 0.5 : y;
  const dx = rx - 0.5;
  const dy = ry - 0.5;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (Math.abs(dist - 0.345) <= 0.024) {
    const ang = Math.atan2(dy, dx) + Math.PI;
    if (ang % 0.115 < 0.068) col = blend(col, GOLD, 0.85);
  }
  if (inSpade(rx, ry)) col = GOLD;
  return col;
}

function renderIcon(size, maskable) {
  const buf = Buffer.alloc(size * size * 4);
  const offsets = [0.25, 0.75];
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (const oy of offsets) {
        for (const ox of offsets) {
          const col = samplePixel((px + ox) / size, (py + oy) / size, maskable);
          if (col) {
            r += col[0];
            g += col[1];
            b += col[2];
            a += 255;
          }
        }
      }
      const i = (py * size + px) * 4;
      buf[i] = Math.round(r / 4);
      buf[i + 1] = Math.round(g / 4);
      buf[i + 2] = Math.round(b / 4);
      buf[i + 3] = Math.round(a / 4);
    }
  }
  return buf;
}

function ensureIcons() {
  try {
    const outDir = path.join(ROOT_DIR, 'public', 'icons');
    fs.mkdirSync(outDir, { recursive: true });
    const jobs = [
      ['icon-192.png', 192, false],
      ['icon-512.png', 512, false],
      ['icon-maskable-512.png', 512, true],
    ];
    for (const [name, size, maskable] of jobs) {
      const file = path.join(outDir, name);
      if (fs.existsSync(file)) continue;
      fs.writeFileSync(file, encodePng(size, renderIcon(size, maskable)));
    }
  } catch {
    // 图标生成失败不影响构建，SVG 图标仍可用
  }
}

ensureIcons();

export default defineConfig({
  base: '/poker-trainer/',
  plugins: [react()],
  server: { host: true },
});

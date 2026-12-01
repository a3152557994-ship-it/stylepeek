/**
 * Build script for StylePeek:
 * 1. Syncs `src/exporters.mjs` & `src/license.mjs` -> `extension/vendor/` & `docs/vendor/`
 * 2. Generates clean RGBA PNG icons (`16x16`, `48x48`, `128x128`) with pure Node `node:zlib`
 * 3. Packages `extension/` into `dist/stylepeek-mv3-1.0.0.zip` (Chrome Web Store & Edge Add-ons ready)
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(typeStr, dataBuf) {
  const typeBuf = Buffer.from(typeStr, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(dataBuf.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, dataBuf])), 0);
  return Buffer.concat([lenBuf, typeBuf, dataBuf, crcBuf]);
}

function generateStylePeekIconPng(size) {
  const rawRows = [];
  const radius = Math.max(2, Math.round(size * 0.22));
  const pad = Math.max(2, Math.round(size * 0.2));
  const gap = Math.max(1, Math.round(size * 0.08));
  const cell = Math.max(2, Math.floor((size - 2 * pad - gap) / 2));

  for (let y = 0; y < size; y += 1) {
    const row = Buffer.alloc(1 + size * 4);
    row[0] = 0;
    for (let x = 0; x < size; x += 1) {
      const idx = 1 + x * 4;
      const dx = x < radius ? radius - x : x >= size - radius ? x - (size - 1 - radius) : 0;
      const dy = y < radius ? radius - y : y >= size - radius ? y - (size - 1 - radius) : 0;
      if (dx * dx + dy * dy > radius * radius) {
        row[idx + 3] = 0;
        continue;
      }

      const ratio = (x + y) / (2 * size);
      // Indigo (#4F46E5) -> Violet (#7C3AED) gradient
      let r = Math.round(79 + ratio * 45);
      let g = Math.round(70 - ratio * 12);
      let b = Math.round(229 + ratio * 8);

      // Draw crisp 2x2 design-token swatch motif inside rounded square
      const c1x = x >= pad && x < pad + cell;
      const c2x = x >= pad + cell + gap && x < pad + cell * 2 + gap;
      const r1y = y >= pad && y < pad + cell;
      const r2y = y >= pad + cell + gap && y < pad + cell * 2 + gap;

      if (c1x && r1y) {
        // Pure white swatch tile
        r = 255; g = 255; b = 255;
      } else if (c2x && r1y) {
        // Mint emerald swatch tile (#34D399)
        r = 52; g = 211; b = 153;
      } else if (c1x && r2y) {
        // Sky cyan swatch tile (#38BDF8)
        r = 56; g = 189; b = 248;
      } else if (c2x && r2y) {
        // Warm amber swatch tile (#FBBF24)
        r = 251; g = 191; b = 36;
      }

      row[idx] = r;
      row[idx + 1] = g;
      row[idx + 2] = b;
      row[idx + 3] = 255;
    }
    rawRows.push(row);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(Buffer.concat(rawRows));
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, pngChunk("IHDR", ihdr), pngChunk("IDAT", compressed), pngChunk("IEND", Buffer.alloc(0))]);
}

function main() {
  const extVendor = path.join(ROOT, "extension", "vendor");
  const docsVendor = path.join(ROOT, "docs", "vendor");
  const iconsDir = path.join(ROOT, "extension", "icons");
  const docsDir = path.join(ROOT, "docs");
  const distDir = path.join(ROOT, "dist");

  fs.mkdirSync(extVendor, { recursive: true });
  fs.mkdirSync(docsVendor, { recursive: true });
  fs.mkdirSync(iconsDir, { recursive: true });
  fs.mkdirSync(distDir, { recursive: true });

  for (const mod of ["exporters.mjs", "license.mjs"]) {
    const src = path.join(ROOT, "src", mod);
    fs.copyFileSync(src, path.join(extVendor, mod));
    fs.copyFileSync(src, path.join(docsVendor, mod));
  }

  for (const sz of [16, 48, 128]) {
    fs.writeFileSync(path.join(iconsDir, `icon${sz}.png`), generateStylePeekIconPng(sz));
  }
  fs.copyFileSync(path.join(iconsDir, "icon128.png"), path.join(docsDir, "icon.png"));

  const zipPath = path.join(distDir, "stylepeek-mv3-1.0.0.zip");
  if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
  execFileSync("zip", ["-rq", zipPath, "."], { cwd: path.join(ROOT, "extension") });

  const stat = fs.statSync(zipPath);
  console.log(`Built ${zipPath} (${(stat.size / 1024).toFixed(1)} KB)`);
}

main();

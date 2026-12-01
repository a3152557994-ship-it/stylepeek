/**
 * StylePeek core color, contrast, design-token, and zero-dependency ZIP exporters.
 * Runs cleanly in Node.js >=20, Chrome/Edge MV3 extension popups, and browsers.
 */

const NAMED_COLORS = {
  black: "#000000",
  white: "#FFFFFF",
  red: "#FF0000",
  green: "#008000",
  blue: "#0000FF",
  yellow: "#FFFF00",
  cyan: "#00FFFF",
  magenta: "#FF00FF",
  gray: "#808080",
  grey: "#808080",
};

/**
 * Normalize CSS color string (`#hex`, `rgb(...)`, `rgba(...)`, basic named) to `#RRGGBB`.
 * Returns `null` for `transparent`, zero-alpha colors, or unparseable values.
 */
export function normalizeHex(cssColor) {
  const raw = String(cssColor || "").trim().toLowerCase();
  if (!raw || raw === "transparent" || raw === "none" || raw === "inherit") {
    return null;
  }
  if (NAMED_COLORS[raw]) {
    return NAMED_COLORS[raw];
  }
  if (raw.startsWith("#")) {
    const hex = raw.slice(1);
    if (/^[0-9a-f]{3}$/.test(hex)) {
      return "#" + hex.split("").map((c) => c + c).join("").toUpperCase();
    }
    if (/^[0-9a-f]{6}$/.test(hex)) {
      return "#" + hex.toUpperCase();
    }
    if (/^[0-9a-f]{8}$/.test(hex)) {
      const alpha = parseInt(hex.slice(6, 8), 16) / 255;
      if (alpha === 0) return null;
      return "#" + hex.slice(0, 6).toUpperCase();
    }
    return null;
  }
  const rgbMatch = raw.match(
    /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/,
  );
  if (!rgbMatch) return null;
  if (rgbMatch[4] !== undefined) {
    const aStr = rgbMatch[4];
    const alpha = aStr.endsWith("%") ? parseFloat(aStr) / 100 : parseFloat(aStr);
    if (Number.isFinite(alpha) && alpha === 0) return null;
  }
  const channels = [rgbMatch[1], rgbMatch[2], rgbMatch[3]].map((n) => {
    const clamped = Math.max(0, Math.min(255, Math.round(Number(n))));
    return clamped.toString(16).padStart(2, "0").toUpperCase();
  });
  return "#" + channels.join("");
}

function relativeLuminance(hex) {
  const norm = normalizeHex(hex);
  if (!norm) return null;
  const r = parseInt(norm.slice(1, 3), 16) / 255;
  const g = parseInt(norm.slice(3, 5), 16) / 255;
  const b = parseInt(norm.slice(5, 7), 16) / 255;
  const toLinear = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/**
 * Compute WCAG 2.1 contrast ratio between two CSS colors (returns 1..21 rounded to 2 decimals, or null).
 */
export function contrastRatio(colorA, colorB) {
  const lumA = relativeLuminance(colorA);
  const lumB = relativeLuminance(colorB);
  if (lumA === null || lumB === null) return null;
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

function sanitizeTokenKey(str, fallback = "token") {
  const clean = String(str || "")
    .replace(/["']/g, "")
    .split(",")[0]
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return clean || fallback;
}

function extractColorItems(colors = []) {
  const seen = new Set();
  const out = [];
  for (const entry of colors) {
    const rawHex = typeof entry === "string" ? entry : entry?.hex || entry?.value;
    const hex = normalizeHex(rawHex);
    if (!hex || seen.has(hex)) continue;
    seen.add(hex);
    out.push({
      hex,
      count: typeof entry === "object" && Number(entry?.count) > 0 ? Number(entry.count) : 1,
    });
  }
  return out;
}

function extractFontItems(fonts = []) {
  const seen = new Set();
  const out = [];
  for (const entry of fonts) {
    const family = String(typeof entry === "string" ? entry : entry?.family || "").trim();
    if (!family || seen.has(family.toLowerCase())) continue;
    seen.add(family.toLowerCase());
    out.push({
      family,
      weights: Array.isArray(entry?.weights) ? entry.weights : [],
      sizes: Array.isArray(entry?.sizes) ? entry.sizes : [],
    });
  }
  return out;
}

/**
 * Generate clean `:root { ... }` CSS custom properties for extracted colors & fonts.
 */
export function generateCssVariables(colors = [], fonts = []) {
  const colorList = extractColorItems(colors);
  const fontList = extractFontItems(fonts);
  const lines = [":root {"];
  colorList.forEach((c, idx) => {
    lines.push(`  --color-${idx + 1}: ${c.hex};`);
  });
  fontList.forEach((f, idx) => {
    const role = idx === 0 ? "sans" : idx === 1 ? "display" : `font-${idx + 1}`;
    lines.push(`  --font-${role}: ${f.family};`);
  });
  lines.push("}");
  return lines.join("\n");
}

/**
 * Generate ready-to-paste Tailwind v3 config (`module.exports`) + Tailwind v4 `@theme` block.
 */
export function generateTailwindConfig(colors = [], fonts = []) {
  const colorList = extractColorItems(colors);
  const fontList = extractFontItems(fonts);

  const colorObj = {};
  colorList.forEach((c, idx) => {
    colorObj[`brand-${idx + 1}`] = c.hex;
  });

  const fontObj = {};
  fontList.forEach((f, idx) => {
    const key = idx === 0 ? "sans" : idx === 1 ? "display" : sanitizeTokenKey(f.family, `font-${idx + 1}`);
    const stack = f.family.split(",").map((s) => s.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
    fontObj[key] = stack;
  });

  const v3Block = `// tailwind.config.js\nmodule.exports = {\n  theme: {\n    extend: {\n      colors: ${JSON.stringify(colorObj, null, 8).replace(/\n}$/, "\n      }")},\n      fontFamily: ${JSON.stringify(fontObj, null, 8).replace(/\n}$/, "\n      }")},\n    },\n  },\n};`;

  const v4Lines = ["/* Tailwind v4 CSS @theme */", "@theme {"];
  Object.entries(colorObj).forEach(([k, v]) => {
    v4Lines.push(`  --color-${k}: ${v};`);
  });
  Object.entries(fontObj).forEach(([k, stack]) => {
    const quoted = stack.map((s) => (/\s/.test(s) ? `"${s}"` : s)).join(", ");
    v4Lines.push(`  --font-${k}: ${quoted};`);
  });
  v4Lines.push("}");

  return `${v3Block}\n\n${v4Lines.join("\n")}`;
}

/**
 * Generate W3C Design Tokens JSON (`$value`, `$type`) compatible with Figma Tokens Studio.
 */
export function generateDesignTokensJson(colors = [], fonts = []) {
  const colorList = extractColorItems(colors);
  const fontList = extractFontItems(fonts);
  const doc = {
    $schema: "https://tr.designtokens.org/format/",
    color: {},
    typography: {
      fontFamily: {},
    },
  };
  colorList.forEach((c, idx) => {
    doc.color[`palette-${idx + 1}`] = {
      $value: c.hex,
      $type: "color",
      $description: `Detected ${c.count}x on page`,
    };
  });
  fontList.forEach((f, idx) => {
    const key = idx === 0 ? "primary" : idx === 1 ? "secondary" : sanitizeTokenKey(f.family, `font-${idx + 1}`);
    doc.typography.fontFamily[key] = {
      $value: f.family,
      $type: "fontFamily",
    };
  });
  return JSON.stringify(doc, null, 2);
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32Bytes(u8) {
  let c = 0xffffffff;
  for (let i = 0; i < u8.length; i += 1) {
    c = CRC_TABLE[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Zero-dependency browser & Node PKZIP builder (STORE method, UTF-8 names).
 * @param {Array<{name: string, data: string | Uint8Array}>} files
 * @returns {Uint8Array}
 */
export function buildStoredZip(files = []) {
  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  files.forEach((file, idx) => {
    const safeName = String(file?.name || `asset-${idx + 1}.svg`).replace(/^\/+/, "");
    const nameBytes = enc.encode(safeName);
    const dataBytes =
      file?.data instanceof Uint8Array ? file.data : enc.encode(String(file?.data ?? ""));
    const crc = crc32Bytes(dataBytes);
    const size = dataBytes.length;

    const local = new Uint8Array(30 + nameBytes.length + size);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed (2.0)
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // Compression method: 0 (STORE)
    lv.setUint16(10, 0, true); // Mod time
    lv.setUint16(12, 0x5421, true); // Mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // Extra length
    local.set(nameBytes, 30);
    local.set(dataBytes, 30 + nameBytes.length);
    localParts.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory header
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length;
  });

  const centralSize = centralParts.reduce((acc, part) => acc + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let cursor = 0;
  for (const part of localParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  out.set(eocd, cursor);
  return out;
}

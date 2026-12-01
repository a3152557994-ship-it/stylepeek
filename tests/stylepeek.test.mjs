import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

import {
  normalizeHex,
  contrastRatio,
  generateCssVariables,
  generateTailwindConfig,
  generateDesignTokensJson,
  buildStoredZip,
} from "../src/exporters.mjs";
import {
  mintOpc1LicenseWeb,
  verifyOpc1TokenWeb,
  PRODUCT_SLUG,
} from "../src/license.mjs";

test("normalizeHex & WCAG contrastRatio work across hex, rgb and rgba", () => {
  assert.equal(normalizeHex("#0f0"), "#00FF00");
  assert.equal(normalizeHex("rgb(99, 102, 241)"), "#6366F1");
  assert.equal(normalizeHex("rgba(0, 0, 0, 0)"), null);
  assert.equal(contrastRatio("#000000", "#FFFFFF"), 21);
  assert.ok(contrastRatio("#6366F1", "#FFFFFF") > 4.4);
});

test("exporters output valid CSS variables, Tailwind config & Figma Design Tokens JSON", () => {
  const colors = [{ hex: "#4F46E5", count: 14 }, { hex: "#10B981", count: 5 }];
  const fonts = [{ family: '"Inter", sans-serif' }, { family: "JetBrains Mono, monospace" }];

  const css = generateCssVariables(colors, fonts);
  assert.match(css, /--color-1: #4F46E5;/);
  assert.match(css, /--font-sans: "Inter", sans-serif;/);

  const tw = generateTailwindConfig(colors, fonts);
  assert.match(tw, /"brand-1": "#4F46E5"/);
  assert.match(tw, /@theme \{/);

  const tokens = JSON.parse(generateDesignTokensJson(colors, fonts));
  assert.equal(tokens.color["palette-1"].$value, "#4F46E5");
  assert.equal(tokens.color["palette-1"].$type, "color");
  assert.equal(tokens.typography.fontFamily.primary.$type, "fontFamily");
});

test("buildStoredZip writes valid PKZIP readable by unzip -t", () => {
  const zipBytes = buildStoredZip([
    { name: "logo.svg", data: '<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>' },
    { name: "arrow-right.svg", data: '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h8"/></svg>' },
  ]);
  const tmpZip = path.join(os.tmpdir(), `stylepeek-test-${Date.now()}.zip`);
  fs.writeFileSync(tmpZip, zipBytes);
  try {
    const out = execFileSync("/usr/bin/unzip", ["-t", tmpZip], { encoding: "utf8" });
    assert.match(out, /No errors detected in compressed data/);
  } finally {
    fs.unlinkSync(tmpZip);
  }
});

test("Ed25519 OPC1 license mint + offline WebCrypto verification enforces product & tamper checks", async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const privPem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const spkiB64 = publicKey.export({ type: "spki", format: "der" }).toString("base64");

  const minted = await mintOpc1LicenseWeb(
    { product: PRODUCT_SLUG, email: "dev@example.com", plan: "lifetime", nowSec: 1700000000 },
    privPem,
  );
  assert.ok(minted.token.startsWith("OPC1."));

  const okRes = await verifyOpc1TokenWeb(minted.token, {
    expectedProduct: "stylepeek",
    publicSpkiBase64: spkiB64,
    nowSec: 1700000100,
  });
  assert.equal(okRes.valid, true);
  assert.equal(okRes.payload.e, "dev@example.com");

  const wrongProduct = await verifyOpc1TokenWeb(minted.token, {
    expectedProduct: "other-app",
    publicSpkiBase64: spkiB64,
  });
  assert.equal(wrongProduct.valid, false);
  assert.equal(wrongProduct.reason, "PRODUCT_MISMATCH");

  const tampered = minted.token.slice(0, -2) + (minted.token.endsWith("AA") ? "BB" : "AA");
  const badSig = await verifyOpc1TokenWeb(tampered, { publicSpkiBase64: spkiB64 });
  assert.equal(badSig.valid, false);
  assert.equal(badSig.reason, "BAD_SIGNATURE");

  const annual = await mintOpc1LicenseWeb(
    { product: "stylepeek", email: "sub@example.com", plan: "annual", nowSec: 1700000000 },
    privPem,
  );
  const expired = await verifyOpc1TokenWeb(annual.token, {
    publicSpkiBase64: spkiB64,
    nowSec: 1700000000 + 400 * 86400,
  });
  assert.equal(expired.valid, false);
  assert.equal(expired.reason, "EXPIRED");
});

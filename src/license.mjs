/**
 * Universal WebCrypto Ed25519 (`OPC1.`) Offline License Verification & Minting for StylePeek.
 * Zero network calls required in the browser extension.
 */

export const PRODUCT_SLUG = "stylepeek";
export const PUBLIC_SPKI_BASE64 = "MCowBQYDK2VwAyEAP5NCVP7CT0tgaGLSGMe4r87SjYRWTM6gN6igBZYSXys=";

function base64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function bytesToBase64Url(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = "";
  for (let i = 0; i < u8.length; i += 1) {
    bin += String.fromCharCode(u8[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(b64url) {
  const normalized = String(b64url || "").replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  return base64ToBytes(normalized + "=".repeat(padLen));
}

function pemToPkcs8Bytes(pemOrB64) {
  const cleaned = String(pemOrB64 || "")
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  return base64ToBytes(cleaned);
}

/**
 * Mint an offline Ed25519 `OPC1.<payload>.<sig>` license token using WebCrypto.
 */
export async function mintOpc1LicenseWeb(
  {
    product = PRODUCT_SLUG,
    email = "buyer@creem.io",
    plan = "lifetime",
    days = 0,
    orderRef = "",
    nowSec = Math.floor(Date.now() / 1000),
  } = {},
  privateKeyPem = "",
) {
  const rawPem = String(privateKeyPem || "").trim();
  if (!rawPem) return null;
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("WebCrypto SubtleCrypto unavailable");

  const pkcs8 = pemToPkcs8Bytes(rawPem);
  const privKey = await subtle.importKey("pkcs8", pkcs8, { name: "Ed25519" }, false, ["sign"]);

  const normalizedPlan = String(plan || "lifetime").toLowerCase();
  const resolvedDays =
    Number(days) > 0
      ? Number(days)
      : normalizedPlan === "monthly" || normalizedPlan === "month"
        ? 35
        : normalizedPlan === "annual" || normalizedPlan === "yearly"
          ? 370
          : 0;

  const payload = {
    v: 1,
    p: String(product || PRODUCT_SLUG),
    e: String(email || "buyer@creem.io").trim().toLowerCase(),
    plan: normalizedPlan,
    iat: Number(nowSec),
    exp: resolvedDays > 0 ? Number(nowSec) + resolvedDays * 86400 : 0,
    ...(orderRef ? { ref: String(orderRef) } : {}),
  };

  const enc = new TextEncoder();
  const payloadB64 = bytesToBase64Url(enc.encode(JSON.stringify(payload)));
  const sigBuf = await subtle.sign("Ed25519", privKey, enc.encode(`OPC1.${payloadB64}`));
  return {
    token: `OPC1.${payloadB64}.${bytesToBase64Url(sigBuf)}`,
    payload,
  };
}

/**
 * Verify an offline `OPC1.<payload>.<sig>` token using WebCrypto Ed25519.
 */
export async function verifyOpc1TokenWeb(token, options = {}) {
  const {
    expectedProduct = PRODUCT_SLUG,
    publicSpkiBase64 = PUBLIC_SPKI_BASE64,
    nowSec = Math.floor(Date.now() / 1000),
  } = options;

  if (typeof token !== "string" || !token.trim()) {
    return { valid: false, reason: "EMPTY_TOKEN" };
  }
  const parts = token.trim().split(".");
  if (parts.length !== 3 || parts[0] !== "OPC1" || !parts[1] || !parts[2]) {
    return { valid: false, reason: "BAD_FORMAT" };
  }

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    return { valid: false, reason: "NO_WEBCRYPTO" };
  }

  try {
    const [, payloadB64, sigB64] = parts;
    const key = await subtle.importKey(
      "spki",
      base64ToBytes(publicSpkiBase64),
      { name: "Ed25519" },
      false,
      ["verify"],
    );
    const verified = await subtle.verify(
      "Ed25519",
      key,
      base64UrlToBytes(sigB64),
      new TextEncoder().encode(`OPC1.${payloadB64}`),
    );
    if (!verified) {
      return { valid: false, reason: "BAD_SIGNATURE" };
    }
    const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payloadB64)));
    if (!payload || typeof payload !== "object" || !("p" in payload)) {
      return { valid: false, reason: "BAD_PAYLOAD" };
    }
    if (expectedProduct && payload.p !== expectedProduct && payload.p !== "*") {
      return { valid: false, reason: "PRODUCT_MISMATCH", payload };
    }
    if (typeof payload.exp === "number" && payload.exp > 0 && nowSec > payload.exp) {
      return { valid: false, reason: "EXPIRED", payload };
    }
    return { valid: true, provider: "opc1", reason: "ACTIVE", payload };
  } catch (err) {
    return { valid: false, reason: "VERIFY_ERROR", message: err?.message || String(err) };
  }
}

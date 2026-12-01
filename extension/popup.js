import { STYLEPEEK_CONFIG } from "./config.js";
import {
  generateCssVariables,
  generateTailwindConfig,
  generateDesignTokensJson,
  buildStoredZip,
} from "./vendor/exporters.mjs";
import { verifyOpc1TokenWeb } from "./vendor/license.mjs";

const state = {
  tabId: null,
  scan: { colors: [], fonts: [], svgs: [], shadowHostCount: 0, elementCount: 0, title: "" },
  pro: false,
  proPayload: null,
};

const $ = (id) => document.getElementById(id);

function setToast(msg, ok = true) {
  const el = $("toast");
  el.textContent = msg;
  el.style.color = ok ? "#34d399" : "#f87171";
}

async function copyText(txt, label) {
  await navigator.clipboard.writeText(txt);
  setToast(`Copied ${label} to clipboard!`);
}

async function checkLicenseFromStorage() {
  const saved = await chrome.storage.local.get(["stylepeekLicense", "stylepeekLastElement"]);
  if (saved.stylepeekLastElement) {
    renderLastElement(saved.stylepeekLastElement);
  }
  if (saved.stylepeekLicense) {
    const res = await verifyOpc1TokenWeb(saved.stylepeekLicense);
    if (res.valid) {
      state.pro = true;
      state.proPayload = res.payload;
      $("licenseInput").value = saved.stylepeekLicense;
      $("licenseMsg").textContent = `Active (${res.payload.plan} · ${res.payload.e})`;
    }
  }
  updateProUi();
}

function updateProUi() {
  const badge = $("proBadge");
  badge.textContent = state.pro ? "PRO" : "FREE";
  badge.className = `badge ${state.pro ? "pro" : "free"}`;
  $("copyTailwind").textContent = state.pro ? "Tailwind" : "Tailwind 🔒";
  $("copyFigma").textContent = state.pro ? "Figma JSON" : "Figma JSON 🔒";
  $("downloadZipBtn").textContent = state.pro ? "Download All .ZIP" : "Download All .ZIP 🔒";
}

function renderLastElement(info) {
  if (!info) return;
  $("lastInspected").textContent =
    `${info.selector} (${info.width}×${info.height} · WCAG ${info.contrast || "--"}:1)\n\n${info.cssSnippet}`;
}

function renderScan() {
  const { colors, fonts, svgs, shadowHostCount, elementCount, title } = state.scan;
  $("pageMeta").textContent = `${title || "Active Tab"} · ${elementCount} nodes`;
  $("shadowCount").textContent = `${shadowHostCount} shadow roots`;
  $("colorCount").textContent = String(colors.length);
  $("fontCount").textContent = String(fonts.length);
  $("svgCount").textContent = String(svgs.length);

  const visibleColors = state.pro ? colors : colors.slice(0, STYLEPEEK_CONFIG.FREE_COLOR_LIMIT);
  const swatchGrid = $("swatchGrid");
  swatchGrid.replaceChildren();
  visibleColors.forEach((c) => {
    const btn = document.createElement("button");
    btn.className = "swatch";
    btn.title = `${c.hex} (${c.count}x)`;
    const colorDiv = document.createElement("div");
    colorDiv.className = "swatch-color";
    colorDiv.style.background = c.hex;
    const hexDiv = document.createElement("div");
    hexDiv.className = "swatch-hex";
    hexDiv.textContent = c.hex;
    btn.append(colorDiv, hexDiv);
    btn.addEventListener("click", () => copyText(c.hex, c.hex));
    swatchGrid.appendChild(btn);
  });
  if (!state.pro && colors.length > STYLEPEEK_CONFIG.FREE_COLOR_LIMIT) {
    const more = document.createElement("button");
    more.className = "swatch";
    const moreText = document.createElement("div");
    moreText.className = "swatch-hex";
    moreText.textContent = `+${colors.length - STYLEPEEK_CONFIG.FREE_COLOR_LIMIT} Pro`;
    more.appendChild(moreText);
    more.addEventListener("click", () => switchTab("svgs"));
    swatchGrid.appendChild(more);
  }

  const visibleFonts = state.pro ? fonts : fonts.slice(0, STYLEPEEK_CONFIG.FREE_FONT_LIMIT);
  const fontList = $("fontList");
  fontList.replaceChildren();
  visibleFonts.forEach((f) => {
    const row = document.createElement("div");
    row.className = "font-row";
    const shortName = f.family.split(",")[0].replace(/["']/g, "").trim();
    const infoBox = document.createElement("div");
    const nameEl = document.createElement("div");
    nameEl.className = "font-name";
    nameEl.textContent = shortName;
    const metaEl = document.createElement("div");
    metaEl.className = "font-meta";
    metaEl.textContent = `${f.sizes.slice(0, 3).join(", ")} · wt ${f.weights.slice(0, 3).join("/")}`;
    infoBox.append(nameEl, metaEl);
    const cbtn = document.createElement("button");
    cbtn.className = "btn-chip";
    cbtn.textContent = "Copy";
    cbtn.addEventListener("click", () => copyText(f.family, shortName));
    row.append(infoBox, cbtn);
    fontList.appendChild(row);
  });

  const svgList = $("svgList");
  svgList.replaceChildren();
  if (svgs.length === 0) {
    const empty = document.createElement("div");
    empty.className = "muted";
    empty.style.gridColumn = "span 4";
    empty.textContent = "No inline <svg> icons found on this page.";
    svgList.appendChild(empty);
  } else {
    svgs.forEach((item) => {
      const box = document.createElement("div");
      box.className = "svg-item";
      box.title = `Click to copy ${item.name}`;
      const img = document.createElement("img");
      img.width = 22;
      img.height = 22;
      img.alt = item.name;
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(item.markup)}`;
      const lbl = document.createElement("div");
      lbl.className = "svg-name";
      lbl.textContent = item.name;
      box.append(img, lbl);
      box.addEventListener("click", () => copyText(item.markup, item.name));
      svgList.appendChild(box);
    });
  }
}

function switchTab(name) {
  document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${name}`));
}

async function ensureInjectedAndScan() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || /^(chrome|edge|about):/i.test(tab.url || "")) {
    $("pageMeta").textContent = "Open any regular webpage (http/https) to inspect";
    return;
  }
  state.tabId = tab.id;
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["inspector-content.js"] });
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => globalThis.__STYLEPEEK_NS__?.scanPageAssets(),
  });
  if (result) {
    state.scan = result;
    renderScan();
  }
}

function requireProOrRedirect(actionName) {
  if (state.pro) return true;
  setToast(`${actionName} requires Pro (${STYLEPEEK_CONFIG.LAUNCH_PRICE_LABEL} one-time)`, false);
  switchTab("svgs");
  return false;
}

document.addEventListener("DOMContentLoaded", async () => {
  $("buyCreemLink").href = STYLEPEEK_CONFIG.CREEM_CHECKOUT_URL;

  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  $("inspectBtn").addEventListener("click", async () => {
    if (!state.tabId) return;
    await chrome.scripting.executeScript({
      target: { tabId: state.tabId },
      func: () => globalThis.__STYLEPEEK_NS__?.startInteractiveInspector(),
    });
    window.close();
  });

  $("stopInspect").addEventListener("click", async () => {
    if (!state.tabId) return;
    await chrome.scripting.executeScript({
      target: { tabId: state.tabId },
      func: () => globalThis.__STYLEPEEK_NS__?.teardownInspector(),
    });
    setToast("Stopped page HUD");
  });

  $("copyLastCss").addEventListener("click", async () => {
    const { stylepeekLastElement } = await chrome.storage.local.get("stylepeekLastElement");
    if (!stylepeekLastElement?.cssSnippet) {
      setToast("Click an element with Inspect DOM first", false);
      return;
    }
    await copyText(stylepeekLastElement.cssSnippet, "element CSS");
  });

  $("copyCssVars").addEventListener("click", async () => {
    const css = generateCssVariables(state.scan.colors, state.scan.fonts);
    await copyText(css, ":root CSS variables");
  });

  $("copyTailwind").addEventListener("click", async () => {
    if (!requireProOrRedirect("Tailwind Config export")) return;
    const tw = generateTailwindConfig(state.scan.colors, state.scan.fonts);
    await copyText(tw, "Tailwind config");
  });

  $("copyFigma").addEventListener("click", async () => {
    if (!requireProOrRedirect("Figma Design Tokens JSON")) return;
    const json = generateDesignTokensJson(state.scan.colors, state.scan.fonts);
    await copyText(json, "Figma Design Tokens JSON");
  });

  $("downloadZipBtn").addEventListener("click", () => {
    if (!requireProOrRedirect("Bulk SVG .ZIP download")) return;
    if (!state.scan.svgs.length) {
      setToast("No SVGs found on this page", false);
      return;
    }
    const zipBytes = buildStoredZip(state.scan.svgs.map((s) => ({ name: s.name, data: s.markup })));
    const blob = new Blob([zipBytes], { type: "application/zip" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "stylepeek-svgs.zip";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    setToast(`Downloaded ${state.scan.svgs.length} SVGs as ZIP!`);
  });

  $("activateBtn").addEventListener("click", async () => {
    const token = $("licenseInput").value.trim();
    const res = await verifyOpc1TokenWeb(token);
    if (!res.valid) {
      $("licenseMsg").textContent = `Invalid key (${res.reason})`;
      setToast(`Key check failed: ${res.reason}`, false);
      return;
    }
    await chrome.storage.local.set({ stylepeekLicense: token });
    state.pro = true;
    state.proPayload = res.payload;
    $("licenseMsg").textContent = `Activated (${res.payload.plan} · ${res.payload.e})`;
    updateProUi();
    renderScan();
    setToast("StylePeek Pro unlocked offline forever!");
  });

  await checkLicenseFromStorage();
  await ensureInjectedAndScan();
});

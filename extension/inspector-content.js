(() => {
  if (globalThis.__STYLEPEEK_NS__) {
    return;
  }

  function collectRootsAndElements(root, out = [], depth = 0) {
    if (!root || depth > 8) return out;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    let node = walker.currentNode;
    while (node) {
      if (node.nodeType === 1 && !String(node.id || "").startsWith("__stylepeek_")) {
        out.push(node);
        if (node.shadowRoot) {
          collectRootsAndElements(node.shadowRoot, out, depth + 1);
        }
      }
      node = walker.nextNode();
      if (out.length >= 2500) break;
    }
    return out;
  }

  function rgbToHex(cssColor) {
    const raw = String(cssColor || "").trim().toLowerCase();
    if (!raw || raw === "transparent" || raw === "none" || raw === "rgba(0, 0, 0, 0)") return null;
    if (raw.startsWith("#")) {
      const h = raw.slice(1);
      if (h.length === 3) return "#" + h.split("").map((c) => c + c).join("").toUpperCase();
      if (h.length >= 6) return "#" + h.slice(0, 6).toUpperCase();
      return null;
    }
    const m = raw.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\s*\)$/);
    if (!m) return null;
    if (m[4] !== undefined && Number(m[4]) === 0) return null;
    return (
      "#" +
      [m[1], m[2], m[3]]
        .map((n) => Math.max(0, Math.min(255, Math.round(Number(n)))).toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase()
    );
  }

  function calcContrast(hexA, hexB) {
    if (!hexA || !hexB) return null;
    const lum = (hex) => {
      const c = [1, 3, 5].map((i) => {
        const v = parseInt(hex.slice(i, i + 2), 16) / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const l1 = lum(hexA);
    const l2 = lum(hexB);
    return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100;
  }

  function cleanSvgString(svgEl) {
    const clone = svgEl.cloneNode(true);
    if (!clone.getAttribute("xmlns")) {
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    }
    if (!clone.getAttribute("viewBox")) {
      const r = svgEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        clone.setAttribute("viewBox", `0 0 ${Math.round(r.width)} ${Math.round(r.height)}`);
      }
    }
    return new XMLSerializer().serializeToString(clone);
  }

  function scanPageAssets() {
    const elements = collectRootsAndElements(document.body || document.documentElement);
    const colorCounts = new Map();
    const fontCounts = new Map();
    const svgs = [];
    const svgSeen = new Set();
    let shadowHostCount = 0;

    for (const el of elements) {
      if (el.shadowRoot) shadowHostCount += 1;
      const tag = (el.tagName || "").toLowerCase();
      if (tag === "script" || tag === "style" || tag === "noscript") continue;

      const cs = getComputedStyle(el);
      if (cs.display === "none") continue;

      [cs.color, cs.backgroundColor, cs.borderTopColor].forEach((c) => {
        const hex = rgbToHex(c);
        if (hex) {
          colorCounts.set(hex, (colorCounts.get(hex) || 0) + 1);
        }
      });

      const fam = (cs.fontFamily || "").trim();
      if (fam) {
        const entry = fontCounts.get(fam) || { family: fam, count: 0, weights: new Set(), sizes: new Set() };
        entry.count += 1;
        entry.weights.add(cs.fontWeight);
        entry.sizes.add(cs.fontSize);
        fontCounts.set(fam, entry);
      }

      if (tag === "svg" && svgs.length < 80) {
        const rect = el.getBoundingClientRect();
        if (rect.width >= 6 && rect.height >= 6) {
          const markup = cleanSvgString(el);
          if (markup.length >= 40 && !svgSeen.has(markup)) {
            svgSeen.add(markup);
            const rawName = (el.getAttribute("aria-label") || el.id || `icon-${svgs.length + 1}`)
              .toLowerCase()
              .replace(/[^a-z0-9-_]+/g, "-")
              .slice(0, 36);
            svgs.push({
              name: `${rawName || `icon-${svgs.length + 1}`}.svg`,
              width: Math.round(rect.width),
              height: Math.round(rect.height),
              markup,
            });
          }
        }
      }
    }

    const colors = [...colorCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 48)
      .map(([hex, count]) => ({ hex, count }));

    const fonts = [...fontCounts.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 16)
      .map((f) => ({
        family: f.family,
        count: f.count,
        weights: [...f.weights].slice(0, 5),
        sizes: [...f.sizes].slice(0, 5),
      }));

    return {
      url: location.href,
      title: document.title || location.hostname,
      elementCount: elements.length,
      shadowHostCount,
      colors,
      fonts,
      svgs,
    };
  }

  let overlayState = null;

  function teardownInspector() {
    if (!overlayState) return;
    document.removeEventListener("mousemove", overlayState.onMove, true);
    document.removeEventListener("click", overlayState.onClick, true);
    document.removeEventListener("keydown", overlayState.onKey, true);
    overlayState.host?.remove();
    overlayState = null;
  }

  function extractElementInfo(el) {
    const cs = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const textHex = rgbToHex(cs.color) || "#111827";
    let bgHex = rgbToHex(cs.backgroundColor);
    let p = el.parentElement;
    while (!bgHex && p) {
      bgHex = rgbToHex(getComputedStyle(p).backgroundColor);
      p = p.parentElement;
    }
    bgHex = bgHex || "#FFFFFF";
    const contrast = calcContrast(textHex, bgHex);
    const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).slice(0, 3).join(".") : "";
    const selector = `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}${cls ? "." + cls : ""}`;
    const cssSnippet = [
      `font-family: ${cs.fontFamily};`,
      `font-size: ${cs.fontSize};`,
      `font-weight: ${cs.fontWeight};`,
      `line-height: ${cs.lineHeight};`,
      `color: ${textHex};`,
      `background-color: ${bgHex};`,
      `padding: ${cs.padding};`,
      `border-radius: ${cs.borderRadius};`,
    ].join("\n");

    return {
      selector,
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      fontFamily: cs.fontFamily.split(",")[0].replace(/["']/g, "").trim(),
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      lineHeight: cs.lineHeight,
      padding: cs.padding,
      margin: cs.margin,
      textHex,
      bgHex,
      contrast,
      cssSnippet,
    };
  }

  function startInteractiveInspector() {
    teardownInspector();

    const host = document.createElement("div");
    host.id = "__stylepeek_overlay_host";
    host.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;";
    const shadow = host.attachShadow({ mode: "open" });

    shadow.innerHTML = `
      <style>
        .box { position:fixed; border:2px solid #6366f1; background:rgba(99,102,241,0.14); border-radius:4px; transition:all .06s ease; pointer-events:none; }
        .hud { position:fixed; right:16px; bottom:16px; width:310px; background:#0f172a; color:#e2e8f0; border:1px solid #4f46e5; border-radius:12px; padding:12px 14px; font:12px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; box-shadow:0 16px 40px rgba(0,0,0,.45); pointer-events:auto; }
        .top { display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; font-weight:700; color:#a5b4fc; }
        .sel { font-family:ui-monospace,SFMono-Regular,monospace; color:#f8fafc; font-size:11px; word-break:break-all; margin-bottom:8px; }
        .row { display:flex; justify-content:space-between; gap:8px; margin:3px 0; color:#cbd5e1; }
        .chip { display:inline-flex; align-items:center; gap:5px; font-family:ui-monospace,monospace; }
        .dot { width:10px; height:10px; border-radius:3px; border:1px solid rgba(255,255,255,.3); display:inline-block; }
        .hint { margin-top:8px; padding-top:6px; border-top:1px solid #1e293b; font-size:11px; color:#94a3b8; }
      </style>
      <div class="box" id="box"></div>
      <div class="hud" id="hud">
        <div class="top"><span>StylePeek HUD</span><span id="dim">--</span></div>
        <div class="sel" id="sel">Hover any element (pierces Shadow DOM)...</div>
        <div class="row"><span>Font</span><span id="font">--</span></div>
        <div class="row"><span>Colors</span><span id="colors">--</span></div>
        <div class="row"><span>WCAG</span><span id="wcag">--</span></div>
        <div class="hint" id="hint">Click element to copy CSS · Press ESC to exit</div>
      </div>
    `;
    document.documentElement.appendChild(host);

    const box = shadow.getElementById("box");
    const dim = shadow.getElementById("dim");
    const sel = shadow.getElementById("sel");
    const fontEl = shadow.getElementById("font");
    const colorsEl = shadow.getElementById("colors");
    const wcagEl = shadow.getElementById("wcag");
    const hintEl = shadow.getElementById("hint");

    let currentInfo = null;

    const onMove = (e) => {
      const target = e.composedPath?.().find((n) => n instanceof Element && n !== host && !host.contains(n));
      if (!target) return;
      const r = target.getBoundingClientRect();
      box.style.left = `${r.left}px`;
      box.style.top = `${r.top}px`;
      box.style.width = `${r.width}px`;
      box.style.height = `${r.height}px`;
      currentInfo = extractElementInfo(target);
      dim.textContent = `${currentInfo.width}×${currentInfo.height}`;
      sel.textContent = currentInfo.selector;
      fontEl.textContent = `${currentInfo.fontFamily} · ${currentInfo.fontSize}/${currentInfo.fontWeight}`;
      colorsEl.replaceChildren();
      [currentInfo.textHex, currentInfo.bgHex].forEach((hex, idx) => {
        if (idx > 0) colorsEl.appendChild(document.createTextNode(" / "));
        const chip = document.createElement("span");
        chip.className = "chip";
        const dot = document.createElement("span");
        dot.className = "dot";
        dot.style.background = hex;
        chip.append(dot, document.createTextNode(hex));
        colorsEl.appendChild(chip);
      });
      const ratio = currentInfo.contrast;
      const grade = ratio >= 7 ? "AAA" : ratio >= 4.5 ? "AA" : ratio >= 3 ? "AA Large" : "Low";
      wcagEl.textContent = ratio ? `${ratio}:1 (${grade})` : "--";
    };

    const onClick = (e) => {
      if (e.composedPath?.().includes(host)) return;
      e.preventDefault();
      e.stopPropagation();
      if (!currentInfo) return;
      navigator.clipboard?.writeText(currentInfo.cssSnippet).catch(() => {});
      try {
        chrome.storage?.local?.set({ stylepeekLastElement: currentInfo });
      } catch (_) {}
      hintEl.textContent = "Copied CSS to clipboard! Click another or ESC to exit.";
      hintEl.style.color = "#34d399";
    };

    const onKey = (e) => {
      if (e.key === "Escape") teardownInspector();
    };

    document.addEventListener("mousemove", onMove, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKey, true);
    overlayState = { host, onMove, onClick, onKey };
    return { active: true };
  }

  globalThis.__STYLEPEEK_NS__ = {
    scanPageAssets,
    startInteractiveInspector,
    teardownInspector,
  };
})();

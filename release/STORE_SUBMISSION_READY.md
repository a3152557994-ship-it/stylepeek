# StylePeek — Chrome Web Store & Microsoft Edge Add-ons Submission Ready Pack

## 1. Upload Package & Visual Assets
- **Extension Archive**: `/Users/wang/OPC/projects/stylepeek/dist/stylepeek-mv3-1.0.0.zip`
- **Store Icon (`128×128`)**: `/Users/wang/OPC/projects/stylepeek/extension/icons/icon128.png`
- **Store Screenshots (`1280×800`)**:
  1. `/Users/wang/OPC/projects/stylepeek/release/screenshots/01-shadow-dom-inspector-1280x800.png`
  2. `/Users/wang/OPC/projects/stylepeek/release/screenshots/02-tailwind-figma-tokens-1280x800.png`
  3. `/Users/wang/OPC/projects/stylepeek/release/screenshots/03-bulk-svg-zip-buyout-1280x800.png`

## 2. Store Listing Metadata
- **Title (≤45 chars)**: `StylePeek: CSS, Font, Color & SVG Inspector`
- **Short Summary (≤132 chars)**: `Offline CSS, Shadow DOM, font & color inspector. Export Tailwind CSS tokens, Figma JSON & bulk SVGs as ZIP in 1 click.`
- **Category**: `Developer Tools`
- **Official Website**: `https://a3152557994-ship-it.github.io/stylepeek/`
- **Privacy Policy URL**: `https://a3152557994-ship-it.github.io/stylepeek/privacy.html`
- **Support Email**: `3152557994@qq.com`

## 3. Full Description (Store Copy)
```text
Inspect CSS, fonts, color palettes, Shadow DOM components & inline SVGs cleanly—100% offline with zero accounts or monthly subscriptions.

Built for front-end developers, UI/UX designers, and indie makers tired of broken batch SVG downloads and recurring monthly inspector subscriptions.

FREE CORE FEATURES:
• Point & Inspect DOM HUD: Hover any element on the active page (including inside open Shadow DOM / Web Components via composedPath) to inspect exact dimensions, computed font stack/size/weight, HEX colors, and live WCAG 2.1 contrast grade (AA / AAA).
• Instant CSS Copy: Click any element in Inspect mode to copy clean CSS directly to your clipboard (press ESC anytime to exit).
• Palette & Font Audit: View top extracted page colors & font families and copy `:root` CSS variables in 1 click.
• Individual SVG Copy: Preview and copy individual `<svg>` assets cleanly with standalone `xmlns` and `viewBox` attributes.

PRO ONE-TIME BUYOUT ($9.99 Launch / Offline Ed25519 Key):
• 1-Click Bulk SVG .ZIP Download (pure local PKZIP — zero cloud uploads)
• 1-Click Export Tailwind v3 `tailwind.config.js` & Tailwind v4 `@theme` CSS
• 1-Click Export W3C / Figma Design Tokens JSON
• Unlimited extracted colors & font stacks

PRIVACY BY DESIGN:
StylePeek requests ZERO `<all_urls>` host permissions, performs ZERO analytics/telemetry, and verifies Pro license keys 100% offline inside the extension using WebCrypto Ed25519.
```

## 4. Chrome Web Store Privacy Tab Justifications
- **Single Purpose Statement**:
  > Inspect computed CSS styles, typography, color palettes, and inline SVG assets on the user's active webpage and export them locally as CSS, Tailwind tokens, Design Tokens JSON, or a ZIP archive.
- **`activeTab`**:
  > Reads computed styles, colors, fonts, and inline `<svg>` nodes exclusively from the tab currently open when the user clicks the StylePeek icon.
- **`scripting`**:
  > Injects the on-demand DOM highlighter and asset scanner into the active tab only after explicit user action inside the popup.
- **`storage`**:
  > Saves the user's optional offline `OPC1.` Pro license key and last inspected CSS snippet locally via `chrome.storage.local`.
- **Remote Code**: `No, I am not using Remote code`
- **Data Usage Certification**: `No user data collected or transmitted off-device` (all 9 Chrome Web Store data-collection checkboxes unchecked).

## 5. Linter Verification Note
- `npm test` passes `4/4` tests (`normalizeHex`/`contrastRatio`, CSS/Tailwind/Figma exporters, PKZIP verified via `/usr/bin/unzip -t`, Ed25519 `OPC1.` verification).
- `web-ext lint` shows **0 JS/HTML/CSS security warnings** (`UNSAFE_VAR_ASSIGNMENT` = 0). Firefox-only manifest prompt `ADDON_ID_REQUIRED` is intentionally omitted because this Manifest V3 package targets Chrome Web Store and Microsoft Edge Add-ons.

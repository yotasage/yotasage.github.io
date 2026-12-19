# Browser Sync Extension — Feasibility & Exploration Notes

**Status:** Exploration only (2026-12-19). Not scheduled; no extension or site code written.

## Question

Could a Chrome and/or Firefox browser extension synchronize a visitor's `yotasage.github.io` data via their existing browser sync account (Google account in Chrome, Mozilla account in Firefox, Microsoft account in Edge), making settings and saved data available across devices without adding a backend server?

## Summary

**Yes, with clear scope boundaries.** A single Manifest V3 WebExtension using the browser-native `storage.sync` API (`chrome.storage.sync` / `browser.storage.sync`) can sync `localStorage`-backed preferences, notebooks, presets, and value lists across devices in the same browser family, while keeping the site 100% static and local-first for everyone who does not install the extension.

The main trade-offs are a **100 KiB total sync quota**, **no cross-browser syncing** (Chrome Sync and Firefox Sync are separate ecosystems), and **no Chrome extension support on mobile**.

---

## Fit with site constraints

- **No server, ever (`CLAUDE.md`):** Preserved. The site remains a static GitHub Pages export with no accounts, auth flows, or backend storage.
- **Privacy / local-first (`CLAUDE.md`, `docs/connections/policy.md`):** Preserved. The static site itself makes no network requests. Sync happens only if the user explicitly installs the separate browser extension and has browser sync turned on in their browser profile.
- **Multi-origin bonus:** Browsers isolate `localStorage` by origin, so `https://yotasage.github.io` and `https://python.yotasage.com` cannot share storage directly. One extension with host permissions scoped strictly to those two origins could sync both.

---

## How it would work

1. **Manifest V3 extension (shared Chrome + Firefox codebase):**
   - Requests `"storage"` permission and host permissions scoped strictly to `https://yotasage.github.io/*` (and optionally `https://python.yotasage.com/*`).
   - Uses a fixed `browser_specific_settings.gecko.id` in `manifest.json` so Firefox ties `storage.sync` data to the extension ID across devices.
2. **Page ↔ extension bridge:**
   - Chrome supports `externally_connectable` from web pages, but **Firefox does not**.
   - A small content script injected only on the site's origin(s) works identically in both browsers — either reading/writing `window.localStorage` directly with a lightweight handshake, or relaying via `window.postMessage`.
3. **Integrating with existing storage (`lib/ui/storageManager.ts`):**
   - The site already classifies `localStorage` keys into tool groups (`PREFIX_MAP`) and defines a versioned backup format (`SiteBackupV1`).
   - Syncing before page hydration (`run_at: "document_start"`) avoids tools reading stale `localStorage` on mount; for already-open tabs, an optional custom event or subtle "synced updates available" prompt avoids silent clobbering and prevents write-back loops.

---

## Hard limits & caveats

### 1. `storage.sync` quotas (Chrome and Firefox)

| Limit | Value |
| :--- | :--- |
| Total quota (`QUOTA_BYTES`) | **102,400 bytes (100 KiB)** |
| Per-item quota (`QUOTA_BYTES_PER_ITEM`) | **8,192 bytes (8 KiB)** (key + JSON-serialized value) |
| Maximum items (`MAX_ITEMS`) | **512** |
| Write rate (per minute) | **120** operations |
| Write rate (per hour) | **1,800** operations |

- **Fits well:** Site settings (`site.theme`, `site.lang`, `ds.mathScale`, pinned/recent tools), Smart Calculator variables/notebooks/layouts, Resistor and Smith chart value lists & challenge progress, Color saved swatches, EM/Serial/Bench/FFT/Plotter/INL UI preferences & strips, and small-to-medium Scratchpad notes. Using browser-native `CompressionStream` (`deflate-raw`) plus 8 KiB chunking stretches 100 KiB to roughly **200–400 KB** of typical JSON/text.
- **Does not fit:** IndexedDB binary data (`yotasage_inl_v1`, Plotter autosave chunks, serial log recordings, `lib/ui/storageExtras.ts`), opened PCB/3D/PDF files, Python playground cached packages, or `FileSystemDirectoryHandle`s (which are machine-local anyway).

### 2. Browser ecosystems do not cross-sync

- **Chrome** syncs only with Chrome (via Google account).
- **Firefox** syncs only with Firefox (via Mozilla account).
- **Edge** syncs only with Edge (via Microsoft account).
- A Chrome device and a Firefox device cannot share data through `storage.sync`.

### 3. Mobile support

- **Chrome on Android and iOS:** Does **not** support Chrome extensions, so desktop Chrome ↔ phone Chrome is not possible via an extension.
- **Firefox on Android:** Supports WebExtensions (via AMO) including `storage.sync`, so desktop Firefox ↔ Android Firefox works.
- **Safari (macOS/iOS):** Supports `storage.sync` over iCloud, but requires an Xcode Safari Web Extension wrapper and a paid Apple Developer account ($99/year).

### 4. Publishing and signing

- **Firefox Add-ons (AMO):** Free developer account; supports both public listing and unlisted self-distribution (still Mozilla-signed `.xpi`).
- **Chrome Web Store:** One-time $5 developer registration fee (extensions from CWS can also be installed in Edge/Brave/Vivaldi; Edge Add-ons is free if published separately). Unpacked local extensions do not sync cleanly across devices without store distribution or a pinned manifest public key.

---

## Design considerations if built later

- **Per-group or per-key namespaces with `updatedAt` timestamps:** Avoid packing everything into one monolithic blob; otherwise editing Calculator on one machine and Resistor lists on another while offline will overwrite one of them. Per-group syncing also makes per-tool opt-in/opt-out straightforward (useful if a user keeps large text in Scratchpad).
- **Debounced writes (e.g., 2–5 s):** Prevents keystroke-level edits (calculator notebook, scratchpad) from hitting the 120 writes/min or 1,800 writes/hr quota.
- **Loop prevention:** Mark extension-applied writes (or compare serialized values / revision tokens) so pulling remote changes into `localStorage` does not trigger a redundant push back to `storage.sync`.
- **Quota visibility:** Surface used/remaining sync bytes (out of 100 KiB) in the extension popup and gracefully skip/warn on oversized keys rather than failing silently.

---

## Alternatives compared

| Approach | Zero backend? | Cross-browser & mobile? | Capacity | Friction / policy impact |
| :--- | :--- | :--- | :--- | :--- |
| **Browser extension (`storage.sync`)** | Yes | Same browser family only; no Chrome mobile | ≤ 100 KiB (~200–400 KB compressed) | Install extension once; zero change to site privacy guarantees |
| **Manual JSON export/import** (existing in Settings) | Yes | Yes (user moves file via OneDrive/iCloud/Drive/AirDrop) | Unlimited | Manual per transfer |
| **User-owned cloud sync** (e.g., GitHub Gist or Google Drive `appDataFolder` via OAuth) | Yes (user's cloud) | Yes, including mobile | Megabytes | OAuth setup + explicit opt-in under `docs/connections/policy.md` |

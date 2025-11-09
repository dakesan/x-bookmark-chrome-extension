# Project Overview
- **Purpose**: Chrome extension that intercepts X (Twitter) bookmark GraphQL traffic, auto-scrolls the bookmarks page, stores every tweet locally, and lets the user export everything as JSON or CSV from the popup UI.
- **Tech stack**: Manifest V3 extension written in plain JavaScript/HTML/CSS (no bundler). Service Worker background (`background.js`), popup UI (`popup.html`, `popup.js`), content script (`scripts/content.js`), and injected page script (`scripts/injected.js`). Assets live under `icons/`.
- **Architecture highlights**:
  - `scripts/injected.js` hooks XMLHttpRequest/fetch inside the page context, collects bookmark payloads, and posts messages back to the extension.
  - `scripts/content.js` injects the collector script and proxies messages between the injected script and the background worker.
  - `background.js` keeps bookmark state, mirrors progress to the popup, persists to `chrome.storage`, and handles downloads.
  - `popup.js/.html` provide the user controls (start/stop, clear, export) and progress display.
- **Repo layout**: Flat root with manifest/assets plus `scripts/` for content/injected code and `icons/` for action icons; `README.md` documents usage and features; `CHANGELOG.md` tracks releases.
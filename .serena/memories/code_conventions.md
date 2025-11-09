# Code Style & Conventions
- Plain ES2015+ JavaScript with `'use strict'`, `const`/`let`, arrow functions, and class syntax; no build step or modules.
- Manifest V3 patterns: background service worker is event-driven; messaging uses `chrome.runtime.sendMessage` and `chrome.tabs.sendMessage` with `{ type, data }` payloads.
- DOM IDs in `popup.html` correspond 1:1 with `popup.js` constants; UI text is Japanese.
- Logging is verbose (`console.log/warn/error`) with prefixes for each script; user-facing errors flow through `showMessage()` in the popup.
- Data objects (bookmarks, metrics) keep camelCase keys matching X API; CSV export sanitizes strings via `escapeCSV`.
- No linting/formatting tooling is defined, so keep consistent indentation (2 spaces in manifest/HTML, 2 spaces in JS files) and inline explanatory comments in Japanese when necessary.
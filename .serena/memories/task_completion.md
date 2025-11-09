# Task Completion
- Reload the unpacked extension in `chrome://extensions/` (toggle off/on or click the reload icon) to ensure Manifest V3 service worker picks up changes.
- Manually walk through the popup flow on https://x.com/i/bookmarks: start collection, observe progress, stop, and test JSON/CSV downloads.
- Check Chrome DevTools (popup + service worker) for console errors, especially unhandled `chrome.runtime.lastError` messages.
- If packaging for release, rebuild the ZIP archive and verify manifest version/changelog entries are updated.
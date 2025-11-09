# Suggested Commands
- `open -a "Google Chrome" chrome://extensions/` – open the Chrome extensions page quickly on macOS for loading the unpacked build.
- `zip -r x-bookmark-exporter.zip manifest.json background.js popup.html popup.js scripts icons README.md CHANGELOG.md` – create a distributable archive of the extension without node tooling.
- `grep -R "type: 'download" -n .` or `rg "download-"` – handy to trace popup/background message types when debugging.

_No npm/tooling commands exist; development is manual via Chrome's developer mode._
# MD Tree

A Manifest V3 extension for Chrome and Edge. It adds a per-tab side panel with a directory tree read from `file://` URLs. Clicking a Markdown file opens its `file://` URL in the panel's tab, where a separate Markdown viewer extension renders it. MD Tree never renders Markdown itself.

## How it works

There is no build step and no dependency. `background.js` wires up the per-tab panel; `panel.html`, `panel.css` and `panel.js` are the panel.

Directory contents come from the listing page Chrome generates for a directory's `file://` URL: `parseListing()` extracts its `addRow(...)` calls. `fetch()` rejects the `file:` scheme, so reads go through XHR, which works only when the user turns on "Allow access to file URLs" for the extension.

Browser folder pickers (`showDirectoryPicker()`, `<input webkitdirectory>`) never expose an absolute path, and the tree needs one to build `file://` URLs. That is why Select directory browses drives and folders inside the panel instead of opening a native dialog.

The panel belongs to one tab. `background.js` disables the global panel and, on icon click, enables `panel.html?tabId=<id>` for that tab only. Per-tab state (root, open directories) lives in `chrome.storage.session` under `tab:<tabId>`; the last used root and the Markdown only flag live in `chrome.storage.local`.

With Markdown only on, a directory is hidden until `containsMd()` finds a Markdown file somewhere below it. The scan is depth-first, stops at the first match, is cached per directory, and stops at depth 20 so looping junctions cannot run forever.

## Conventions

Everything in this repo is in English: UI text, code comments, docs and commit messages.

Check syntax with `node --check panel.js` and `node --check background.js`. To test a change, reload the unpacked extension at `chrome://extensions` or `edge://extensions`, then close and reopen the panel.

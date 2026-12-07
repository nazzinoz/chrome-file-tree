// Side panel showing a directory tree that starts at a local root directory.
// Directory contents come from the listing page Chrome generates for a directory's file:// URL,
// so the extension needs "Allow access to file URLs". A subdirectory is read only when opened.
// Each panel belongs to one tab (tabId in the panel URL) and has its own root and state.

const MD_RE = /\.(md|markdown)$/i;

const panelTabId = Number(new URLSearchParams(location.search).get('tabId'));
const stateKey = `tab:${panelTabId}`;

const form = document.getElementById('root-form');
const rootInput = document.getElementById('root-input');
const mdOnlyBox = document.getElementById('md-only');
const refreshButton = document.getElementById('refresh');
const statusEl = document.getElementById('status');
const treeEl = document.getElementById('tree');
const selectDirButton = document.getElementById('select-dir');
const pickerPathEl = document.getElementById('picker-path');
const pickerListEl = document.getElementById('picker-list');
const pickerChooseButton = document.getElementById('picker-choose');
const pickerCancelButton = document.getElementById('picker-cancel');

let rootText = '';
let rootUrl = null;
// URLs of open directories, so Reload or reopening the panel restores the tree as it was.
let expanded = new Set();
// Directories that had Markdown on the previous scan, so Reload does not hide and re-show them.
let previousHasMd = new Set();

// Both "D:\Projects" and "file:///D:/Projects" become "file:///D:/Projects/".
function toDirUrl(input) {
  let value = input.trim();
  if (!value) return null;
  if (!/^file:/i.test(value)) {
    value = 'file:///' + value.replace(/\\/g, '/').replace(/^\/+/, '');
  }
  if (!value.endsWith('/')) value += '/';
  return new URL(value).href;
}

function toDisplayPath(url) {
  try {
    return decodeURIComponent(url.replace(/^file:\/\/\//i, ''));
  } catch {
    return url;
  }
}

// Compare URLs ignoring case and percent-encoding, since Windows paths are case-insensitive.
function urlKey(url) {
  const withoutHash = url.split('#')[0];
  try {
    return decodeURIComponent(withoutHash).toLowerCase();
  } catch {
    return withoutHash.toLowerCase();
  }
}

function saveTabState() {
  chrome.storage.session.set({ [stateKey]: { root: rootText, expanded: [...expanded] } });
}

// Chrome's listing page has one addRow(name, url, isdir, size, ...) call per entry,
// and its arguments are valid JSON, so they parse directly.
function parseListing(html, dirUrl) {
  const entries = [];
  for (const match of html.matchAll(/addRow\((.*?)\);<\/script>/g)) {
    let args;
    try {
      args = JSON.parse('[' + match[1] + ']');
    } catch {
      continue;
    }
    const [name, href, isDirFlag] = args;
    if (name === '..') continue;
    const isDirectory = isDirFlag === 1 || isDirFlag === true;
    const relative = isDirectory && !href.endsWith('/') ? href + '/' : href;
    entries.push({ name, url: new URL(relative, dirUrl).href, isDirectory });
  }
  entries.sort((a, b) =>
    (b.isDirectory - a.isDirectory) ||
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  return entries;
}

// Caches keyed by directory URL, cleared on Reload or when the root changes.
const listingCache = new Map();
const containsMdCache = new Map();

// Depth limit for scans, so junctions or symlinks that loop back cannot scan forever.
const MAX_SCAN_DEPTH = 20;

// fetch() rejects the file: scheme; XHR can read it when the extension has file access.
function readDir(dirUrl) {
  if (!listingCache.has(dirUrl)) {
    const listing = new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', dirUrl);
      xhr.onload = () => resolve(parseListing(xhr.responseText, dirUrl));
      xhr.onerror = () => reject(new Error('Cannot read ' + toDisplayPath(dirUrl)));
      xhr.send();
    });
    listing.catch(() => listingCache.delete(dirUrl));
    listingCache.set(dirUrl, listing);
  }
  return listingCache.get(dirUrl);
}

// Whether a Markdown file exists anywhere below the directory. Stops at the first match.
function containsMd(dirUrl, depth = 0) {
  if (!containsMdCache.has(dirUrl)) {
    containsMdCache.set(dirUrl, (async () => {
      if (depth > MAX_SCAN_DEPTH) return false;
      let entries;
      try {
        entries = await readDir(dirUrl);
      } catch {
        return false;
      }
      if (entries.some((entry) => !entry.isDirectory && MD_RE.test(entry.name))) return true;
      for (const entry of entries) {
        if (entry.isDirectory && await containsMd(entry.url, depth + 1)) return true;
      }
      return false;
    })());
  }
  return containsMdCache.get(dirUrl);
}

// Marks the directory once the scan finishes; with Markdown only on, CSS hides directories without has-md.
async function markDirHasMd(li, dirUrl) {
  li.classList.toggle('has-md', await containsMd(dirUrl));
}

const SVG_NS = 'http://www.w3.org/2000/svg';

const FILE_PATHS = ['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z', 'M14 3v5h5'];
const ICON_PATHS = {
  chevron: ['M9 6l6 6-6 6'],
  folder: ['M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'],
  'folder-open': ['M3 17V7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v1', 'M3 17l2.6-6a1.5 1.5 0 0 1 1.4-1h13a1 1 0 0 1 .9 1.4L18.4 18a1.5 1.5 0 0 1-1.4 1H5a2 2 0 0 1-2-2z'],
  file: FILE_PATHS,
  markdown: [...FILE_PATHS, 'M9 13h6', 'M9 17h4'],
};

function icon(name, className) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', className);
  for (const d of ICON_PATHS[name]) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

// A tree row: chevron (or an empty slot of the same width), icons, then the label.
function treeRow(label, hasChevron, icons) {
  const row = document.createElement('div');
  row.className = 'row';
  row.title = label;
  const twistie = hasChevron ? icon('chevron', 'twistie') : document.createElement('span');
  twistie.classList.add('twistie');
  const text = document.createElement('span');
  text.className = 'label';
  text.textContent = label;
  row.append(twistie, ...icons, text);
  return row;
}

function messageItem(text, isError = false) {
  const li = document.createElement('li');
  li.className = isError ? 'message error' : 'message';
  li.textContent = text;
  return li;
}

// Builds the child list, then reopens child directories listed in expanded.
async function renderEntries(ul, entries) {
  ul.replaceChildren();
  if (!entries.length) {
    ul.append(messageItem('(empty)'));
    return;
  }
  // Nesting level of this list; CSS uses --depth for row indent and indent guides.
  const depth = Number(ul.style.getPropertyValue('--depth')) || 0;
  const reopening = [];
  for (const entry of entries) {
    const li = document.createElement('li');

    if (entry.isDirectory) {
      li.className = previousHasMd.has(entry.url) ? 'dir has-md' : 'dir';
      li.dataset.url = entry.url;
      const row = treeRow(entry.name, true, [icon('folder', 'icon folder'), icon('folder-open', 'icon folder-open')]);
      row.addEventListener('click', () => toggleDir(li, entry));
      const childList = document.createElement('ul');
      childList.style.setProperty('--depth', depth + 1);
      li.append(row, childList);
      markDirHasMd(li, entry.url);
      if (expanded.has(entry.url)) reopening.push(openDir(li, entry));
    } else {
      const isMd = MD_RE.test(entry.name);
      li.className = isMd ? 'file' : 'file non-md';
      const row = treeRow(entry.name, false, [isMd ? icon('markdown', 'icon md') : icon('file', 'icon')]);
      row.dataset.url = entry.url;
      row.addEventListener('click', (event) => openFile(entry.url, event.ctrlKey || event.metaKey));
      row.addEventListener('auxclick', (event) => {
        if (event.button === 1) openFile(entry.url, true);
      });
      li.append(row);
    }
    ul.append(li);
  }
  await Promise.all(reopening);
}

async function openDir(li, entry) {
  li.classList.add('open');
  expanded.add(entry.url);
  if (li.dataset.loaded) return;
  li.dataset.loaded = '1';
  const childList = li.querySelector(':scope > ul');
  childList.replaceChildren(messageItem('Loading...'));
  try {
    await renderEntries(childList, await readDir(entry.url));
  } catch (error) {
    delete li.dataset.loaded;
    childList.replaceChildren(messageItem(error.message, true));
  }
}

async function toggleDir(li, entry) {
  if (li.classList.contains('open')) {
    li.classList.remove('open');
    expanded.delete(entry.url);
  } else {
    await openDir(li, entry);
    syncTab(false);
  }
  saveTabState();
}

// Opens the file in the panel's tab so a Markdown viewer extension renders it. Ctrl+click or
// middle-click opens a new tab that gets its own panel with the same root and open directories.
async function openFile(url, inNewTab) {
  if (!inNewTab) {
    await chrome.tabs.update(panelTabId, { url });
    return;
  }
  const tab = await chrome.tabs.create({ url, active: false, openerTabId: panelTabId });
  await chrome.storage.session.set({ [`tab:${tab.id}`]: { root: rootText, expanded: [...expanded] } });
  await chrome.sidePanel.setOptions({ tabId: tab.id, path: `panel.html?tabId=${tab.id}`, enabled: true });
}

function highlight(url, scroll) {
  for (const row of treeEl.querySelectorAll('.row.current')) row.classList.remove('current');
  if (!url) return;
  const key = urlKey(url);
  for (const row of treeEl.querySelectorAll('.file > .row')) {
    if (urlKey(row.dataset.url) === key) {
      row.classList.add('current');
      if (scroll) row.scrollIntoView({ block: 'nearest' });
    }
  }
}

async function syncTab(scroll) {
  try {
    const tab = await chrome.tabs.get(panelTabId);
    highlight(tab.url, scroll);
  } catch {
    // The tab was closed.
  }
}

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle('error', isError);
}

// Rereads the whole tree. The new tree is built off-DOM and swapped in when complete,
// so open directories stay open and the scroll position is kept.
async function loadRoot() {
  previousHasMd = new Set([...treeEl.querySelectorAll('.dir.has-md')].map((li) => li.dataset.url));
  listingCache.clear();
  containsMdCache.clear();
  if (!rootUrl) {
    treeEl.replaceChildren();
    setStatus('Enter a root directory and click Open.');
    return;
  }
  if (!treeEl.childElementCount) setStatus('Loading...');
  const scrollTop = document.scrollingElement.scrollTop;
  try {
    const entries = await readDir(rootUrl);
    const fresh = document.createElement('ul');
    await renderEntries(fresh, entries);
    treeEl.replaceChildren(...fresh.childNodes);
    document.scrollingElement.scrollTop = scrollTop;
    setStatus(toDisplayPath(rootUrl));
    syncTab(false);
  } catch (error) {
    treeEl.replaceChildren();
    setStatus(error.message + '. Check the path, and make sure "Allow access to file URLs" is on for this extension.', true);
  }
}

// Uses the input value as the new root directory.
function openRoot() {
  try {
    rootUrl = toDirUrl(rootInput.value);
  } catch {
    setStatus('Invalid path.', true);
    return;
  }
  rootText = rootInput.value.trim();
  expanded = new Set();
  treeEl.replaceChildren();
  chrome.storage.local.set({ root: rootText });
  saveTabState();
  loadRoot();
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  openRoot();
});

// Directory selection browses inside the panel. The browser's folder picker never exposes
// the absolute path, and the tree needs it to build file:// URLs.
// pickerUrl is null while the drive list is shown.
let pickerUrl = null;

const DRIVE_ROOT_RE = /^file:\/\/\/[A-Za-z]:\/$/;

function toWindowsPath(url) {
  const path = toDisplayPath(url).replace(/\//g, '\\');
  return /^[A-Za-z]:\\$/.test(path) ? path : path.replace(/\\$/, '');
}

function probeDrive(letter) {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', `file:///${letter}:/`);
    xhr.onload = () => resolve(true);
    xhr.onerror = () => resolve(false);
    xhr.send();
  });
}

async function listDrives() {
  const letters = [...'CDEFGHIJKLMNOPQRSTUVWXYZ'];
  const exists = await Promise.all(letters.map(probeDrive));
  return letters
    .filter((_, index) => exists[index])
    .map((letter) => ({ name: `${letter}:`, url: `file:///${letter}:/` }));
}

function pickerItem(label, targetUrl) {
  const li = document.createElement('li');
  li.className = 'picker-dir';
  const row = treeRow(label, true, [icon('folder', 'icon')]);
  row.addEventListener('click', () => showPicker(targetUrl));
  li.append(row);
  return li;
}

async function showPicker(url) {
  pickerUrl = url;
  document.body.classList.add('picking');
  pickerPathEl.textContent = url ? toWindowsPath(url) : 'This PC';
  pickerChooseButton.disabled = !url;
  const upItem = url ? [pickerItem('..', DRIVE_ROOT_RE.test(url) ? null : new URL('..', url).href)] : [];
  pickerListEl.replaceChildren(...upItem, messageItem('Loading...'));

  let items;
  try {
    items = url ? (await readDir(url)).filter((entry) => entry.isDirectory) : await listDrives();
  } catch (error) {
    if (pickerUrl === url) pickerListEl.replaceChildren(...upItem, messageItem(error.message, true));
    return;
  }
  // The user moved to another directory while this one was loading.
  if (pickerUrl !== url) return;
  const children = items.map((item) => pickerItem(item.name, item.url));
  pickerListEl.replaceChildren(...upItem, ...(children.length ? children : [messageItem('(no subdirectories)')]));
}

function hidePicker() {
  document.body.classList.remove('picking');
  pickerListEl.replaceChildren();
}

selectDirButton.addEventListener('click', () => showPicker(rootUrl));

pickerChooseButton.addEventListener('click', () => {
  rootInput.value = toWindowsPath(pickerUrl);
  hidePicker();
  openRoot();
});

pickerCancelButton.addEventListener('click', hidePicker);

mdOnlyBox.addEventListener('change', () => {
  document.body.classList.toggle('md-only', mdOnlyBox.checked);
  chrome.storage.local.set({ mdOnly: mdOnlyBox.checked });
});

refreshButton.addEventListener('click', loadRoot);

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (tabId === panelTabId && changeInfo.url) syncTab(true);
});

// A tab without its own state starts from the most recently used root.
(async () => {
  if (!Number.isInteger(panelTabId)) {
    setStatus('This panel is not attached to a tab. Close it and click the MD Tree icon again.', true);
    return;
  }
  const [{ root: lastRoot, mdOnly }, session] = await Promise.all([
    chrome.storage.local.get({ root: '', mdOnly: true }),
    chrome.storage.session.get(stateKey),
  ]);
  const state = session[stateKey] ?? { root: lastRoot, expanded: [] };
  rootText = state.root;
  expanded = new Set(state.expanded);
  rootInput.value = rootText;
  mdOnlyBox.checked = mdOnly;
  document.body.classList.toggle('md-only', mdOnly);
  try {
    rootUrl = toDirUrl(rootText);
  } catch {
    rootUrl = null;
  }
  loadRoot();
})();

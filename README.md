# File Tree

A Chrome and Edge extension that adds a side panel with a directory tree of a local folder. Click a file in the tree and it opens in the same tab, where the browser displays it: text and code, most images, PDF, and the common audio and video formats. A viewer extension can render formats such as Markdown.

File Tree does not render anything itself. It is a file browser for the browser and the viewers you already use, with no limit on how deep the tree goes.

## Features

- The panel belongs to one tab. Other tabs do not see it, so two tabs can browse two different folders side by side.
- The filter button opens the filter bar. With Only these extensions on, the tree shows only files with the listed extensions. The list starts with the common text and code extensions. Type several at once, such as `md, txt .json`, and press Enter, or pick one from the list of common extensions. Reset brings back the starting list. Files without an extension, such as `LICENSE`, do not match any extension.
- Files the browser downloads instead of displaying, such as archives, Office documents, fonts, `.csv`, `.tif`, `.mov` and `.avi`, are hidden unless Show binary files is on. On Windows, `.ts` is one of them, because the registry maps it to a video type.
- While either filter hides files, a directory with no shown file anywhere below it is hidden too, and so is an empty directory.
- Ctrl+click or middle-click opens a file in a new tab, which gets its own panel with the same root and open directories.
- Reload rereads the folder and keeps open directories open.
- The file shown in the tab is highlighted in the tree.

## Requirements

- Chrome or Edge with side panel support (Chrome 116 or later).
- For rendered Markdown, a Markdown viewer extension that renders `file://` URLs, for example MarkView. Turn on "Allow access to file URLs" for that extension too.

## Install

File Tree is not on the Chrome Web Store or Edge Add-ons, so it is installed from source.

1. Download this repository, either with `git clone` or as a ZIP that you extract.
2. Open `chrome://extensions` in Chrome or `edge://extensions` in Edge, and turn on Developer mode.
3. Click Load unpacked and select the repository folder.
4. Open the details of File Tree and turn on "Allow access to file URLs". Without it the extension cannot read any folder.

## Usage

Click the File Tree icon in the toolbar to open the panel for the current tab. Type a folder path such as `D:\Notes` or `/home/me/notes` and press Enter, or click Select directory to browse drives and folders inside the panel. Browser folder pickers never reveal the absolute path that `file://` URLs need, which is why Select directory does not open the system dialog. It starts from the list of drives, so it is meant for Windows; on other systems, type the path.

## How it works

There is no build step and no dependency. Directory contents come from the listing page the browser generates for a directory's `file://` URL. `background.js` enables the panel for the tab whose icon was clicked, and `panel.html`, `panel.css` and `panel.js` are the panel itself.

## Development

After changing the code, reload the extension at `chrome://extensions` or `edge://extensions`, then close and reopen the panel. A panel that stays open keeps running the old code.

## License

Released into the public domain under [The Unlicense](LICENSE).

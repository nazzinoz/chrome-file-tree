// Regenerates file-icons/ from a checkout of Material Icon Theme: picks an icon for every extension
// in TEXT_EXTS, MEDIA_EXTS and BINARY_EXTS of panel.js and for the file names in FILE_NAMES below,
// copies those SVGs and writes file-icons/icons.js. Old SVGs in file-icons/ are removed first.
//
// Usage:
//   git clone --depth 1 --filter=blob:none --sparse https://github.com/material-extensions/vscode-material-icon-theme.git <dir>
//   git -C <dir> sparse-checkout set --no-cone /LICENSE /package.json /src/core/icons/fileIcons.ts /icons/
//   node tools/gen-file-icons.mjs <dir>
// Then update the version in THIRD_PARTY_NOTICES.md if it changed.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const materialDir = process.argv[2];
if (!materialDir) {
  console.error('Usage: node tools/gen-file-icons.mjs <Material Icon Theme checkout>');
  process.exit(1);
}
const repo = join(dirname(fileURLToPath(import.meta.url)), '..');

const FILE_NAMES = ['.editorconfig', '.env', '.gitattributes', '.gitignore', '.npmrc', '.prettierrc', 'changelog.md',
  'claude.md', 'dockerfile', 'license', 'license.md', 'licence', 'makefile', 'package-lock.json', 'package.json',
  'readme.md', 'tsconfig.json', 'pnpm-lock.yaml', 'yarn.lock', 'manifest.json'];

// fileIcons.ts is a TypeScript object literal. Without its imports and type annotation it runs as
// plain JavaScript; the imported helpers are replaced with stand-ins that keep the data as is.
const source = readFileSync(join(materialDir, 'src/core/icons/fileIcons.ts'), 'utf8')
  .replace(/^import .*$/gm, '')
  .replace('export const fileIcons: FileIcons =', 'return');
const anyProxy = new Proxy({}, { get: (_, key) => String(key) });
const data = new Function('IconPack', 'FileNamePattern', 'parseByPattern', source)(anyProxy, anyProxy, (x) => x);
const { version } = JSON.parse(readFileSync(join(materialDir, 'package.json'), 'utf8'));

// The extension lists come from panel.js, so the icons always cover what the panel knows.
const panel = readFileSync(join(repo, 'panel.js'), 'utf8');
function listFrom(name) {
  const match = panel.match(new RegExp(`const ${name} = (?:new Set\\()?\\[([\\s\\S]*?)\\]`));
  return [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
}
const exts = [...new Set([...listFrom('TEXT_EXTS'), ...listFrom('MEDIA_EXTS'), ...listFrom('BINARY_EXTS')])].sort();

// Icons for icon packs (Angular, React...), disabled icons and generated clones are left out.
const usable = data.icons.filter((icon) => !icon.enabledFor && !icon.disabled && !icon.clone
  && existsSync(join(materialDir, 'icons', `${icon.name}.svg`)));
const byExt = {};
const byName = {};
for (const icon of usable) {
  for (const ext of icon.fileExtensions ?? []) {
    if (exts.includes(ext.toLowerCase()) && !byExt[ext.toLowerCase()]) byExt[ext.toLowerCase()] = icon.name;
  }
  for (const name of icon.fileNames ?? []) {
    if (FILE_NAMES.includes(name.toLowerCase()) && !byName[name.toLowerCase()]) byName[name.toLowerCase()] = icon.name;
  }
}
const unmapped = exts.filter((ext) => !byExt[ext]);

// The theme's default "file" icon is not in icons/, so the panel keeps its own icon for unmapped files.
const names = [...new Set([...Object.values(byExt), ...Object.values(byName)])].sort();
const withLight = names.filter((name) => existsSync(join(materialDir, 'icons', `${name}_light.svg`)));
const outDir = join(repo, 'file-icons');
mkdirSync(outDir, { recursive: true });
for (const file of readdirSync(outDir)) {
  if (file.endsWith('.svg')) rmSync(join(outDir, file));
}
for (const name of names) copyFileSync(join(materialDir, 'icons', `${name}.svg`), join(outDir, `${name}.svg`));
for (const name of withLight) copyFileSync(join(materialDir, 'icons', `${name}_light.svg`), join(outDir, `${name}_light.svg`));

const sortedObject = (object) => Object.fromEntries(Object.entries(object).sort(([a], [b]) => a.localeCompare(b)));
const js = `// Generated from Material Icon Theme (MIT, see THIRD_PARTY_NOTICES.md). Maps lowercase file names
// and extensions to the SVG files in this directory.
const FILE_ICONS = ${JSON.stringify({
  fileNames: sortedObject(byName),
  fileExtensions: sortedObject(byExt),
  light: withLight,
}, null, 2)};
`;
writeFileSync(join(outDir, 'icons.js'), js);
console.log(`Material Icon Theme ${version}: ${names.length} icons, ${withLight.length} light variants`);
console.log(`extensions mapped: ${Object.keys(byExt).length}/${exts.length}; default icon for: ${unmapped.join(', ')}`);

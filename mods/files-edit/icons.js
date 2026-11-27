// File and folder icons: Material Icon Theme's, picked as VS Code and Cursor pick them, from
// the release scripts/update-file-icons.py puts in material/. Until the mapping is read,
// iconPath answers null and callers draw their plain icon. A mod can't import another mod's
// files, so the tab bar (tabs-graph) and the Git Changes list reach this lookup through
// globalThis: `api` on the shared cache below.
import { appHome, readTextFile } from "herdr";

const DIR = "mods/files-edit/material";
// Mods share one VM: the mapping is read once, whichever mod asks first.
const cache = globalThis[Symbol.for("herdr.fileIcons.v1")] ??= { map: null, loading: null };

// Resolves true once the mapping is there. Also puts this module's lookup on the cache, for
// the mods that can't import it.
export function loadIcons() {
  cache.api = { iconPath, isLight, ready: () => Boolean(cache.map) };
  return cache.loading ??= readTextFile(`${appHome()}/${DIR}/map.json`)
    .then((text) => { cache.map = text ? JSON.parse(text) : null; return Boolean(cache.map); })
    .catch(() => false);
}

// Material keeps a few icons apart for light themes; the chrome's brightness decides.
export function isLight(color) {
  const hex = /^#?([0-9a-f]{6})/i.exec(color ?? "")?.[1];
  if (!hex) return false;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 140;
}

const pick = (section, key, light) => (light && cache.map.light[section]?.[key]) || cache.map[section][key];

// A file: its whole name, then its dotted endings longest first ("test.ts" before "ts");
// names match without case, as in VS Code.
function fileIcon(name, light) {
  const lower = name.toLowerCase();
  const named = pick("fileNames", lower, light);
  if (named) return named;
  const parts = lower.split(".");
  for (let i = 1; i < parts.length; i++) {
    const ext = pick("fileExtensions", parts.slice(i).join("."), light);
    if (ext) return ext;
  }
  return cache.map.file;
}

// A folder: its own icon by name, or the plain one; open folders take the "-open" variant
// unless the theme names another.
function folderIcon(name, open, light) {
  const lower = name.toLowerCase(), icon = pick("folderNames", lower, light);
  if (!icon) return open ? cache.map.folderExpanded : cache.map.folder;
  return open ? pick("folderNamesExpanded", lower, light) || `${icon}-open` : icon;
}

// The icon's path for image(), or null until the mapping is read.
export function iconPath(name, { dir = false, open = false, light = false } = {}) {
  if (!cache.map) return null;
  return `${DIR}/icons/${dir ? folderIcon(name, open, light) : fileIcon(name, light)}.svg`;
}

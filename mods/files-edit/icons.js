// The Files tree's icons: Material Icon Theme's, picked as VS Code and Cursor pick them, from
// the copy scripts/update-file-icons.py makes in material/. Without that copy (it is not
// tracked), plain file and folder icons, tinted like the rest of the tree.
import { appHome, readTextFile } from "herdr";

const DIR = "mods/files-edit/material";
let map = null, loading = null;

// Reads the mapping once per VM; resolves true once it is there.
export function loadIcons() {
  return loading ??= readTextFile(`${appHome()}/${DIR}/map.json`)
    .then((text) => { map = text ? JSON.parse(text) : null; return Boolean(map); })
    .catch(() => false);
}

// Material keeps a few icons apart for light themes; the chrome's brightness decides.
export function isLight(color) {
  const hex = /^#?([0-9a-f]{6})/i.exec(color ?? "")?.[1];
  if (!hex) return false;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 140;
}

const pick = (section, key, light) => (light && map.light[section]?.[key]) || map[section][key];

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
  return map.file;
}

// A folder: its own icon by name, or the plain one; open folders take the "-open" variant
// unless the theme names another.
function folderIcon(name, open, light) {
  const lower = name.toLowerCase(), icon = pick("folderNames", lower, light);
  if (!icon) return open ? map.folderExpanded : map.folder;
  return open ? pick("folderNamesExpanded", lower, light) || `${icon}-open` : icon;
}

// The icon's path for image(), or null while there's no Material copy.
export function iconPath(name, { dir = false, open = false, light = false } = {}) {
  if (!map) return null;
  return `${DIR}/icons/${dir ? folderIcon(name, open, light) : fileIcon(name, light)}.svg`;
}

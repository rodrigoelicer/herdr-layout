#!/usr/bin/env python3
"""Copy Material Icon Theme's icons and mappings into mods/files-edit/material/.

Takes them from the extension installed in Cursor (else VS Code), so the Files tree shows
the same icons as the editor, settings included: the extension rewrites its manifest when its
settings change. Run it again after the extension updates. The copy is not tracked (git
ignores it), and without it the tree shows plain file and folder icons.
"""
import glob
import json
import os
import shutil
import sys

HOME = os.path.expanduser("~")
OUT = os.path.join(HOME, ".config/herdr-app/mods/files-edit/material")
SOURCES = ["~/.cursor/extensions", "~/.vscode/extensions"]
SECTIONS = ["fileNames", "fileExtensions", "folderNames", "folderNamesExpanded"]


def version(path):
    tail = os.path.basename(path).split("material-icon-theme-")[-1].split("-")[0]
    return tuple(int(p) if p.isdigit() else 0 for p in tail.split("."))


def find_extension():
    for root in SOURCES:
        found = glob.glob(os.path.join(os.path.expanduser(root), "pkief.material-icon-theme-*"))
        found = [f for f in found if os.path.isfile(os.path.join(f, "dist/material-icons.json"))]
        if found:
            return max(found, key=version)
    sys.exit("Material Icon Theme is not installed in Cursor or VS Code.")


def main():
    ext = find_extension()
    manifest = json.load(open(os.path.join(ext, "dist/material-icons.json")))
    paths = {k: os.path.normpath(os.path.join(ext, "dist", v["iconPath"])) for k, v in manifest["iconDefinitions"].items()}
    names = {k: os.path.splitext(os.path.basename(p))[0] for k, p in paths.items()}

    def section(src):
        return {key: names[icon] for key, icon in (src or {}).items() if icon in names}

    out = {key: section(manifest.get(key)) for key in SECTIONS}
    out["light"] = {key: section(manifest.get("light", {}).get(key)) for key in SECTIONS}
    for key in ("file", "folder", "folderExpanded"):
        out[key] = names[manifest[key]]
    # Most open folders are "<icon>-open": keep only the ones that aren't.
    for mapping in (out, out["light"]):
        mapping["folderNamesExpanded"] = {
            k: v for k, v in mapping["folderNamesExpanded"].items()
            if v != f"{mapping['folderNames'].get(k) or out['folderNames'].get(k)}-open"
        }
    out["source"] = os.path.basename(ext)

    shutil.rmtree(OUT, ignore_errors=True)
    os.makedirs(os.path.join(OUT, "icons"))
    for path in set(paths.values()):
        if os.path.isfile(path):
            shutil.copy(path, os.path.join(OUT, "icons"))
    shutil.copy(os.path.join(ext, "LICENSE.txt"), os.path.join(OUT, "LICENSE.txt"))
    text = json.dumps(out, separators=(",", ":"))
    if len(text.encode()) > 1024 * 1024 - 8:
        sys.exit("The mapping is over 1 MiB, more than the tree can read.")
    open(os.path.join(OUT, "map.json"), "w").write(text)
    print(f"{len(set(paths.values()))} icons from {os.path.basename(ext)}, mapping {len(text) // 1024} KB")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Put a Material Icon Theme release's icons and mappings in mods/files-edit/material/.

    scripts/update-file-icons.py [version]   # default: the latest on Open VSX

Downloads the extension's .vsix from Open VSX (the same package VS Code and Cursor install)
and keeps only its icons, a compact mapping the mods read (map.json) and its license. The
result is tracked, so run this only to move to another release, then commit it.
"""
import io
import json
import os
import re
import shutil
import subprocess
import sys
import zipfile

HOME = os.path.join(os.path.expanduser("~"), ".config/herdr-app")
OUT = os.path.join(HOME, "mods/files-edit/material")
LICENSE = os.path.join(HOME, "LICENSES/Material-Icon-Theme-MIT.txt")
API = "https://open-vsx.org/api/PKief/material-icon-theme"
SECTIONS = ["fileNames", "fileExtensions", "folderNames", "folderNamesExpanded"]
ICON = re.compile(r"^extension/icons/([a-z0-9_.-]+\.svg)$", re.I)


# curl, not urllib: a Python built without SSL (some pyenv builds) can't open https.
def fetch(url):
    return subprocess.run(["curl", "-fsSL", "--max-time", "300", "-A", "herdr-layout-file-icons", url],
                          check=True, stdout=subprocess.PIPE).stdout


def mapping(manifest):
    names = {k: os.path.splitext(os.path.basename(v["iconPath"]))[0] for k, v in manifest["iconDefinitions"].items()}

    def section(src):
        return {key: names[icon] for key, icon in (src or {}).items() if icon in names}

    out = {key: section(manifest.get(key)) for key in SECTIONS}
    out["light"] = {key: section(manifest.get("light", {}).get(key)) for key in SECTIONS}
    for key in ("file", "folder", "folderExpanded"):
        out[key] = names[manifest[key]]
    # Most open folders are "<icon>-open": keep only the ones that aren't.
    for part in (out, out["light"]):
        part["folderNamesExpanded"] = {
            k: v for k, v in part["folderNamesExpanded"].items()
            if v != f"{part['folderNames'].get(k) or out['folderNames'].get(k)}-open"
        }
    return out


def main():
    version = sys.argv[1] if len(sys.argv) > 1 else json.loads(fetch(f"{API}/latest"))["version"]
    vsix = zipfile.ZipFile(io.BytesIO(fetch(f"{API}/{version}/file/PKief.material-icon-theme-{version}.vsix")))
    out = mapping(json.loads(vsix.read("extension/dist/material-icons.json")))
    out["version"] = version
    text = json.dumps(out, separators=(",", ":"), sort_keys=True)
    if len(text.encode()) > 1024 * 1024 - 8:
        sys.exit("The mapping is over 1 MiB, more than the mods can read.")

    shutil.rmtree(OUT, ignore_errors=True)
    os.makedirs(os.path.join(OUT, "icons"))
    count = 0
    for member in vsix.namelist():
        match = ICON.match(member)
        if match:
            with open(os.path.join(OUT, "icons", match.group(1)), "wb") as f:
                f.write(vsix.read(member))
            count += 1
    with open(os.path.join(OUT, "map.json"), "w") as f:
        f.write(text)
    with open(LICENSE, "wb") as f:
        f.write(vsix.read("extension/LICENSE.txt"))
    print(f"Material Icon Theme {version}: {count} icons, mapping {len(text) // 1024} KB")


if __name__ == "__main__":
    main()

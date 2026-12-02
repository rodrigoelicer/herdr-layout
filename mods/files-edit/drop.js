// Files and folders dropped from Finder onto the tree are copied into the folder they land on.
import { exec } from "herdr";

// Copies each path into the folder $1 and prints "<result>\0<name>\0" for it:
//   copied  it is there now
//   same    it was dropped on the folder it is already in
//   exists  the name is taken: left alone, unless $2 is "replace"
//   inside  a folder dropped into itself, or onto a folder that holds it
//   failed  cp's reason is on stderr
// A replacement is copied beside the old one first, so a copy that fails loses nothing.
export const COPY = `dir=$1; replace=$2; shift 2
for src do
  src=\${src%/}; name=\${src##*/}; dest=$dir/$name
  case $name in ""|.|..) continue ;; esac
  if [ "$src" = "$dest" ]; then result=same
  else case "$dir/" in "$src"/*) result=inside ;; *)
    if [ -e "$dest" ] || [ -L "$dest" ]; then
      case "$src/" in
        "$dest"/*) result=inside ;;
        *) if [ "$replace" != replace ]; then result=exists
          else
            tmp=$dir/.$name.dropping.$$
            if cp -R -- "$src" "$tmp" && rm -rf -- "$dest" && mv -- "$tmp" "$dest"; then result=copied
            else rm -rf -- "$tmp"; result=failed; fi
          fi ;;
      esac
    elif cp -R -- "$src" "$dest"; then result=copied
    else result=failed; fi ;;
  esac; fi
  printf '%s\\0%s\\0' "$result" "$name"
done`;

// The names by result, and cp's own words for the ones that failed.
export async function copyInto(dir, paths, replace) {
  const r = await exec("sh", ["-c", COPY, "files-drop", dir, replace ? "replace" : "", ...paths], { timeout: 600000 });
  const fields = r.stdout.split("\0"), out = { copied: [], same: [], exists: [], inside: [], failed: [], error: r.stderr.trim() };
  for (let i = 0; i + 1 < fields.length; i += 2) out[fields[i]]?.push(fields[i + 1]);
  return out;
}

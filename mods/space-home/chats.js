// A folder's Claude Code chats, newest first, from the transcripts Claude keeps under
// ~/.claude/projects/<folder with every character but letters and digits as "-">/<session>.jsonl.
// A chat's title is the one it was given (/rename), else the one Claude made up for it, else its
// last prompt. Transcripts run to megabytes, so titles are read once per file and change of
// modification time, and only for the chats shown.
import { exec, home } from "herdr";

// <modified, seconds>\t<file>, newest first, at most $2.
const LIST = `cd "$1" 2>/dev/null || exit 0
ls -t -- *.jsonl 2>/dev/null | head -n "$2" | while IFS= read -r f; do
  printf '%s\\t%s\\n' "$(stat -f %m -- "$f")" "$f"
done`;

// For each file: "@<file>", then the last "customTitle", "aiTitle" and "lastPrompt" in it, each as
// its JSON key and string.
const TITLES = `for f in "$@"; do
  printf '@%s\\n' "$f"
  LC_ALL=C grep -oE '"(customTitle|aiTitle|lastPrompt)":"([^"\\\\]|\\\\.)*"' -- "$f" | LC_ALL=C awk -F'"' '{ last[$2] = $0 } END { for (k in last) print last[k] }'
done`;

export const projectDir = (folder) => `${home()}/.claude/projects/${folder.replace(/[^A-Za-z0-9]/g, "-")}`;

const tidy = (s) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "") || null;

// `cache`: a Map of file -> {mtime, title, prompt}, kept by the caller between calls.
export async function listChats(folders, limit, cache) {
  const dirs = new Map();
  for (const folder of folders) if (folder && !dirs.has(projectDir(folder))) dirs.set(projectDir(folder), folder);
  const found = new Map();
  for (const [dir, folder] of dirs) {
    const r = await exec("/bin/sh", ["-c", LIST, "sh", dir, String(limit)]);
    for (const line of r.stdout.split("\n")) {
      const [modified, file] = line.split("\t");
      if (!file?.endsWith(".jsonl")) continue;
      const id = file.slice(0, -".jsonl".length), mtime = Number(modified) * 1000;
      if (!(found.get(id)?.mtime >= mtime)) found.set(id, { id, folder, file: `${dir}/${file}`, mtime });
    }
  }
  const top = [...found.values()].sort((a, b) => b.mtime - a.mtime).slice(0, limit);
  const stale = top.filter((c) => cache.get(c.file)?.mtime !== c.mtime);
  if (stale.length) {
    const r = await exec("/bin/sh", ["-c", TITLES, "sh", ...stale.map((c) => c.file)], { timeout: 60_000 });
    const read = {};
    let at = null;
    for (const line of r.stdout.split("\n")) {
      if (line.startsWith("@")) { at = line.slice(1); read[at] = {}; continue; }
      if (!at || !line) continue;
      try { Object.assign(read[at], JSON.parse(`{${line}}`)); } catch { /* a cut line */ }
    }
    for (const c of stale) {
      const f = read[c.file] ?? {};
      cache.set(c.file, { mtime: c.mtime, title: tidy(f.customTitle) ?? tidy(f.aiTitle) ?? tidy(f.lastPrompt), prompt: tidy(f.lastPrompt) });
    }
  }
  return top.map((c) => ({ ...c, title: cache.get(c.file)?.title ?? null, prompt: cache.get(c.file)?.prompt ?? null }));
}

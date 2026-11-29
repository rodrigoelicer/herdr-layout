// The Files search: the folder's files by name or path, also in folders the tree hasn't opened.

// How many results show at once.
export const SHOWN = 200;

// Lists the folder's files, NUL-separated: Git's own listing in a repository (tracked and
// untracked, without what .gitignore hides), else every file outside .git and node_modules.
// head bounds a huge folder's listing.
const LIST_BYTES = 4_000_000;
export const LIST = `cd "$1" || exit 1
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then git --no-optional-locks ls-files -z --cached --others --exclude-standard
else find . \\( -name .git -o -name node_modules \\) -prune -o \\( -type f -o -type l \\) -print0
fi | head -c ${LIST_BYTES}`;

// The listing as the search reads it: paths from the folder, shallow ones first and then
// shorter ones (the order results of equal rank show in), each with its lowercase form and
// where its file name starts.
export function index(out) {
  const limited = out.length >= LIST_BYTES || (out.length > 0 && !out.endsWith("\0"));
  const names = out.split("\0");
  names.pop(); // what follows the last NUL: nothing, or a name head cut short
  const seen = new Set(), listed = [];
  for (let path of names) {
    if (path.startsWith("./")) path = path.slice(2);
    // A folder ending in "/" is a repository of its own inside this one: Git lists it, not its files.
    if (!path || path.endsWith("/") || seen.has(path)) continue;
    seen.add(path);
    listed.push(path);
  }
  const key = listed.map((path) => {
    let depth = 0;
    for (let i = 0; i < path.length; i++) if (path.charCodeAt(i) === 47) depth++;
    return depth * 4096 + Math.min(path.length, 4095);
  });
  const paths = listed.map((_path, i) => i).sort((a, b) => key[a] - key[b] || a - b).map((i) => listed[i]);
  const lower = paths.map((path) => path.toLowerCase());
  return { paths, lower, name: lower.map((path) => path.lastIndexOf("/") + 1), limited };
}

// The files a query finds, as indexes into `files.paths`: every word of the query (lowercase)
// must be somewhere in the path. Best first, by where the last word falls: the file's name or
// its name without the extension, the start of the name, inside the name, only in the folders.
// `skip(path)` leaves a file out. `total` counts every match; `list` holds the first SHOWN.
export function matching(files, query, skip) {
  const words = query.split(/\s+/).filter(Boolean), last = words[words.length - 1];
  const ranks = [[], [], [], []], { paths, lower, name } = files;
  let total = 0;
  if (!last) return { list: [], total };
  next: for (let i = 0; i < lower.length; i++) {
    const path = lower[i];
    for (const word of words) if (!path.includes(word)) continue next;
    if (skip?.(paths[i])) continue;
    total++;
    const at = path.indexOf(last, name[i]), end = at + last.length;
    const rank = at < 0 ? 3 : at > name[i] ? 2 : end === path.length || path[end] === "." ? 0 : 1;
    if (ranks[rank].length < SHOWN) ranks[rank].push(i);
  }
  return { list: ranks.flat().slice(0, SHOWN), total };
}

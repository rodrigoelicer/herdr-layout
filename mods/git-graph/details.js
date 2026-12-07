// A commit's details, drawn inside the history under the commit clicked, as Git Graph for
// VS Code draws them: what the commit says on the left, the files it changed on the right
// (a tree, or a list of paths). No herdr imports, so node can test it.
//
// A virtual list's rows can't hold their own handlers, so the panel is laid out here in lines
// of one fixed height, each a row of the history's list: a click names the line (the row's
// key) and the graph matches its x to the column under it. Text is wrapped here for the same
// reason, by widths estimated a little wider than the real ones: a line wrapped early looks
// the same, one wrapped late would be cut off.

// A line's height, the panel's top and bottom edges, the icon column's width and the text size.
// OPEN: from the files column's right edge, where a file's Open in editor button starts.
export const PANEL = { LINE: 22, EDGE: 8, ICONS: 40, TEXT: 12, PAD: 14, INDENT: 16, GAP: 4, OPEN: 30 };
// Close, tree view, list view: the icon column's rows, so the panel is never shorter.
export const ICON_ROWS = 3;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad2 = (n) => String(n).padStart(2, "0");

// Sat 05 Dec 2026 21:11:07 GMT-0300, in local time.
export function longDate(seconds) {
  const d = new Date(seconds * 1000), offset = -d.getTimezoneOffset(), a = Math.abs(offset);
  return `${WEEKDAYS[d.getDay()]} ${pad2(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()} `
    + `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())} GMT${offset < 0 ? "-" : "+"}${pad2(Math.floor(a / 60))}${pad2(a % 60)}`;
}

// How long ago, for the last 30 days; nothing for anything older.
export function ago(seconds, now = Date.now() / 1000) {
  const s = now - seconds;
  if (s < 60) return "now";
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  return s < 86400 * 30 ? `${Math.round(s / 86400)}d` : "";
}

// A character's width in ems of the UI font, about a tenth over what Herdr draws.
function em(ch) {
  const c = ch.codePointAt(0);
  if (c >= 0x2e80) return 1.2; // wide scripts and emoji
  if (ch === " ") return 0.28;
  if ("iljI.,:;'|!".includes(ch)) return 0.28;
  if ("ftr()[]{}\"`-/".includes(ch)) return 0.38;
  if ("mwMW@%".includes(ch)) return 0.88;
  if (ch >= "A" && ch <= "Z") return 0.66;
  if (ch >= "0" && ch <= "9") return 0.58;
  if ((ch >= "a" && ch <= "z") || (c >= 0xc0 && c < 0x250)) return 0.54;
  return 0.68;
}

// Labels are bold, a little wider.
export function textWidth(text, kind, size) {
  let w = 0;
  for (const ch of text) w += em(ch);
  return w * size * (kind === "label" ? 1.08 : 1);
}

// Greedy word wrap of runs ({ text, kind }) into lines of runs, none wider than `max`. A word
// wider than a whole line is cut where it reaches the edge. Runs meet at spaces, and the panel
// draws a fixed gap there, so each run's text is trimmed.
export function wrap(runs, max, size) {
  const lines = [];
  let line = [], used = 0;
  const end = () => { lines.push(line.map((r) => ({ ...r, text: r.text.trim() })).filter((r) => r.text)); line = []; used = 0; };
  const put = (text, kind) => { const last = line[line.length - 1]; if (last?.kind === kind) last.text += text; else line.push({ text, kind }); };
  for (const run of runs) {
    const space = textWidth(" ", run.kind, size);
    for (const word of run.text.match(/\S+\s*/g) ?? []) {
      const bare = word.trimEnd(), w = textWidth(bare, run.kind, size);
      if (used > 0 && used + w > max) end();
      if (w <= max) { put(`${bare} `, run.kind); used += w + space; continue; }
      let piece = "";
      for (const ch of bare) {
        if (piece && textWidth(piece + ch, run.kind, size) > max) { put(piece, run.kind); end(); piece = ""; }
        piece += ch;
      }
      put(`${piece} `, run.kind); used = textWidth(piece, run.kind, size) + space;
    }
  }
  if (line.length || !lines.length) end();
  return lines;
}

const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// The left column, wrapped to `max`: the commit's fields, then its whole message. A line is
// { runs }, with `parent` when a click on it opens that commit, or `changes` when it opens the
// Changes list. A "ghost" run takes room without showing, to line a second parent up under the first.
export function leftLines(commit, details, max, size) {
  const out = [];
  const add = (runs, extra = {}) => { for (const line of wrap(runs, max, size)) out.push({ runs: line, ...extra }); };
  const field = (label, ...rest) => add([{ text: `${label}: `, kind: "label" }, ...rest]);
  if (commit.uncommitted) {
    add([{ text: "Uncommitted changes", kind: "label" }]);
    if (details?.files) add([{ text: `${count(details.files.length + (details.more ?? 0), "file")} changed in the working tree`, kind: "text" }]);
    if (details?.error) add([{ text: details.error, kind: "error" }]);
    add([]);
    add([{ text: "Open Changes", kind: "link" }], { changes: true });
    return out;
  }
  if (commit.stash) field("Stash", { text: commit.stash, kind: "text" });
  field("Commit", { text: commit.hash, kind: "text" });
  if (!commit.parents.length) field("Parents", { text: "none", kind: "dim" });
  commit.parents.forEach((p, i) => add([{ text: "Parents: ", kind: i ? "ghost" : "label" }, { text: p, kind: "link" }], { parent: p }));
  const person = (name, email) => [{ text: `${name} `, kind: "text" }, ...(email ? [{ text: `<${email}>`, kind: "email" }] : [])];
  field("Author", ...person(commit.author, commit.email));
  if (details?.committer) field("Committer", ...person(details.committer, details.committerEmail));
  const when = ago(commit.time);
  field("Date", { text: longDate(commit.time), kind: "text" }, ...(when ? [{ text: `· ${when}`, kind: "dim" }] : []));
  add([]);
  if (details?.error) { add([{ text: details.error, kind: "error" }]); return out; }
  for (const line of (details?.message ?? commit.subject).split("\n")) add(line.trim() ? [{ text: line, kind: "text" }] : []);
  if (!details) add([{ text: "Loading…", kind: "dim" }]);
  return out;
}

const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// The right column: the files as a tree (folders first, then files, each by name; a folder
// holding only one folder shares its row, "components / session", as Git Graph does) or as a
// list of paths. `shut`: the folders closed, by path. A row is a folder { kind, depth, name,
// path, shut }, a file { kind, depth, name, dir, file } or a note { kind, text }.
export function fileRows(files, view, shut, more = 0) {
  const rows = [];
  if (!files.length) rows.push({ kind: "note", text: "No files changed" });
  else if (view === "list") {
    for (const file of files) {
      const slash = file.path.lastIndexOf("/");
      rows.push({ kind: "file", depth: 0, name: file.path.slice(slash + 1), dir: slash < 0 ? "" : file.path.slice(0, slash + 1), file });
    }
  } else {
    const tree = () => ({ dirs: new Map(), files: [] }), root = tree();
    for (const file of files) {
      const parts = file.path.split("/"), name = parts.pop();
      let node = root;
      for (const part of parts) { if (!node.dirs.has(part)) node.dirs.set(part, tree()); node = node.dirs.get(part); }
      node.files.push({ name, file });
    }
    const walk = (node, depth, prefix) => {
      for (const [first, child0] of [...node.dirs].sort(([a], [b]) => byName(a, b))) {
        let name = first, path = prefix + first, child = child0;
        while (!child.files.length && child.dirs.size === 1) {
          const [[next, inner]] = child.dirs;
          name += ` / ${next}`; path += `/${next}`; child = inner;
        }
        const closed = shut.has(path);
        rows.push({ kind: "folder", depth, name, path, shut: closed });
        if (!closed) walk(child, depth + 1, `${path}/`);
      }
      for (const { name, file } of node.files.sort((a, b) => byName(a.name, b.name))) rows.push({ kind: "file", depth, name, dir: "", file });
    };
    walk(root, 0, "");
  }
  if (more > 0) rows.push({ kind: "note", text: `and ${more} more` });
  return rows;
}

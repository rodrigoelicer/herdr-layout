// What the sidebar tree and the editor panes share.
import { shared, setShared, panes } from "herdr";

// One VM holds every copy: unsaved drafts (by full path) and each editor pane's open file
// (by slot) live here, so the tree can mark unsaved files and the one open in this tab.
export const state = globalThis[Symbol.for("herdr.filesEdit.v1")] ??= { drafts: new Map(), editors: new Map(), version: 0 };
// Large files whose syntax colours were turned on, by full path.
state.colored ??= new Set();
export const touch = () => { state.version++; };

export const LANG = { ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", toml: "yaml", jsonc: "json", svelte: "html", vue: "html" };
// readTextFile reads at most 1 MiB and the editor shows at most PREVIEW characters:
// a file at either limit may be cut short, and saving it would write the cut.
export const READ_LIMIT = 1024 * 1024 - 8, PREVIEW = 400000;
const utf8Length = (text) => { let n = 0; for (const ch of text) { const c = ch.codePointAt(0); n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; } return n; };

export const baseName = (path) => path.split(/[\\/]/).pop();

// The file's own indentation, so Tab inserts what is already there.
export function indentOf(text, ext) {
  let tabs = 0, two = 0, four = 0;
  for (const line of text.split("\n", 5000)) {
    if (line[0] === "\t") { tabs++; continue; }
    const n = /^ */.exec(line)[0].length;
    if (!n || n === line.length) continue;
    if (n % 4 === 0) four++;
    else if (n % 2 === 0) two++;
  }
  if (tabs > two + four) return { tab_size: 4, hard_tabs: true };
  return { tab_size: two ? 2 : four || ext === "py" ? 4 : 2, hard_tabs: false };
}

// Why a file can't be edited, or null when it can.
export function lockedBy(text, on) {
  if (on) return "Files on another machine are read-only";
  if (text.length > PREVIEW || utf8Length(text) >= READ_LIMIT) return "Too large to edit here: only part of it is loaded";
  if (text.includes("\r\n") && /(^|[^\r])\n/.test(text)) return "Mixed line endings: read-only so saving can't change them";
  return null;
}

// A mod pane is never told its own pane id, so each editor pane carries a `slot` in its
// props and the tree, which creates the pane, records which pane that slot became, the file
// it shows and the folder it was opened from (`root`). shared() persists, so this outlives a
// restart along with the panes, and the tree can find a file's tab before that tab's editor
// has started. The git-changes mod reads `root` too: a file tab has no terminal to take a folder from.
const SLOTS = "files-edit.slots";
export const slots = () => shared(SLOTS) ?? {};
export function paneOfSlot(slot) { return slots()[slot]?.pane ?? null; }
export function slotOfPane(pane) {
  for (const [slot, entry] of Object.entries(slots())) if (entry?.pane === pane) return slot;
  return null;
}
export function recordSlot(slot, pane, file, root) {
  const live = new Set(panes().map(p => p.pane)), next = { [slot]: { pane, file, root } };
  // Keep entries whose pane may only be out of sight (a machine still loading) when nothing is listed.
  for (const [s, entry] of Object.entries(slots())) if (s !== slot && entry?.pane && (!live.size || live.has(entry.pane))) next[s] = entry;
  setShared(SLOTS, next);
}
export function recordFile(slot, file, root) {
  const all = slots(), entry = all[slot];
  if (entry && (entry.file !== file || entry.root !== root)) setShared(SLOTS, { ...all, [slot]: { ...entry, file, root } });
}

// The tree asks an editor pane to show a file; `n` orders requests across restarts.
const OPEN = "files-edit.open";
export const openRequest = () => shared(OPEN) ?? null;
export function requestOpen(slot, file, root, on) {
  setShared(OPEN, { slot, file, root, on, n: Date.now() });
}

// Another mod (the git graph's "Open in editor") asks the tree to open a file as a click on it
// would: { file, root, on, beside, n }. The tree that takes it clears it; the asking mod opens
// a tab itself if nobody has after a moment. A request older than ASK_FOR is never replayed.
const ASK = "files-edit.ask", ASK_FOR = 10000;
state.asked ??= 0;
export function takeAsk() {
  const ask = shared(ASK);
  if (!ask?.file || !(ask.n > state.asked) || Date.now() - ask.n > ASK_FOR) return null;
  state.asked = ask.n;
  setShared(ASK, null);
  return ask;
}

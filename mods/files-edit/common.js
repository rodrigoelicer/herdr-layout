// What the Files tree and the editor panes share.
import { shared, setShared, panes, layout, run, appHome, readTextFile, writeTextFile, checking } from "herdr";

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

// Closes the shown tab ("close") or a pane ("close-pane"; default: the focused one). With the
// tabs-graph bar in the layout it goes through it, which asks before a tab closes.
export function closeShown(name, pane) {
  const has = (node) => node?.content?.mod === "tabs-graph" || (node?.children ?? []).some(has);
  if (has(layout())) run(`tabs-graph.${name}`);
  else if (name === "close") run("tab.close", {});
  else run("pane.close", pane ? { pane } : {});
}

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

// Unsaved drafts, by full path: { text, base, baseHash, at, owner }. `owner` is the slot of
// the editor showing the draft, null once none does (its pane closed or showed another file).
// A draft is taken over only when its owner isn't showing it, and dropped only by its owner,
// so a second, clean editor on the same file can't delete it. They are kept in DRAFTS_FILE
// (Herdr's home, outside the tracked files) so a quit, a crash or a reload keeps them; on disk
// a draft carries a hash of the file it was based on, and a file changed since opens in conflict.
const DRAFTS_FILE = () => `${appHome()}/.files-edit-drafts.json`;
// readTextFile reads at most 1 MiB: the newest drafts that fit; the rest stay in memory only.
const DRAFTS_BYTES = 900_000, DRAFT_DAYS = 30;

// FNV-1a over UTF-16 code units: tells whether the file still matches a draft's base.
export function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `${(h >>> 0).toString(16)}:${text.length}`;
}

// Reads the drafts file once per VM, before any editor looks for a draft.
export function loadDrafts() {
  return state.loadingDrafts ??= (async () => {
    try {
      const text = await readTextFile(DRAFTS_FILE());
      state.draftsOnDisk = text;
      const oldest = Date.now() - DRAFT_DAYS * 86_400_000;
      for (const [full, d] of Object.entries(text ? JSON.parse(text) : {})) {
        if (typeof d?.text === "string" && typeof d.baseHash === "string" && d.at > oldest && !state.drafts.has(full))
          state.drafts.set(full, { text: d.text, baseHash: d.baseHash, at: d.at, owner: d.owner ?? null });
      }
    } catch { /* unreadable: no saved drafts */ }
    touch();
  })();
}

export function markDrafts() { state.draftsChanged = true; touch(); }

// Writes the drafts file after a change, newest first.
export async function saveDrafts() {
  if (!state.draftsChanged || state.savingDrafts || checking()) return;
  state.savingDrafts = true;
  try {
    await loadDrafts();
    state.draftsChanged = false;
    const kept = {};
    let bytes = 2;
    for (const [full, d] of [...state.drafts].sort((a, b) => b[1].at - a[1].at)) {
      const entry = { text: d.text, baseHash: d.baseHash, at: d.at, owner: d.owner };
      // UTF-8 bytes, counted natively (JSON.stringify leaves no lone surrogate to throw on).
      const n = unescape(encodeURIComponent(JSON.stringify(full) + JSON.stringify(entry))).length + 2;
      if (bytes + n > DRAFTS_BYTES) continue;
      kept[full] = entry; bytes += n;
    }
    const text = JSON.stringify(kept);
    if (text === state.draftsOnDisk) return;
    try { await writeTextFile(DRAFTS_FILE(), text, state.draftsOnDisk ?? null); }
    catch {
      const now = await readTextFile(DRAFTS_FILE()).catch(() => null);
      await writeTextFile(DRAFTS_FILE(), text, now);
    }
    state.draftsOnDisk = text;
  } catch { state.draftsChanged = true; }
  finally { state.savingDrafts = false; }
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

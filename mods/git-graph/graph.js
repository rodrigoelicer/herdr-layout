// The graph itself: Git Graph's table (graph, description, date, author,
// commit) for the focused pane's repository, or `props.folder` when opened as
// a pane. Labels take double-clicks (checkout) and right-clicks (menus).
import { div, svg, PathBuilder } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, v_virtual_list, VirtualListScrollHandle } from "gpui-base";
import { spaces, panes, focused, layout, exec, watchFolder, readTextFile, theme, settings, props, shared, setShared, openOverlay, home, notify, knownAgents, updates, nextCommand, run, window as appWindow } from "herdr";
// herdr's `window()` goes by another name here: `window` is GPUI's, which draws the lanes
// (`window.paint_path`), and importing herdr's under that name left the history empty.
import { layoutLanes } from "./lanes.js";
import { READ, STATUS, STASHES, UNCOMMITTED, LABEL, logArgs, liveFilter, parseLog, parseStatus, parseStashes, withUncommitted, withStashes, labelsOf, hitLabel,
  menuFor, menuHeight, fileArgs, joinFiles, diffArgs, diffRows } from "./git.js";
import { perform, openDialog, showChanges } from "./act.js";
import { icon } from "./menu.js";
import { Find } from "./find.js";
import { BRANCHES, branchesHeight } from "./branches.js";
import { available, check, openUpdate, newer } from "./update.js";
import { PANEL, ICON_ROWS, leftLines, fileRows } from "./details.js";
import { depthOf, unsearched, findArgs, parseFound, REPO_STATUS, LATEST_TAG, FETCH, REMOTES, fetchable, parseRepoStatus, parseRemotes, webUrl, syncOf } from "./repos.js";

// The frame the shown tab's panes are drawn in, so the panel beside them takes the
// same corner radius; Herdr's own pane mod walks the same one (mods/pane/main.js).
function paneFrame(node) {
  if (!node || node.hidden) return null;
  if (node.content?.tab) return node.content.pane ?? null;
  let children = node.children ?? [];
  if (node.type === "stack") {
    const visible = children.filter((child) => !child.hidden);
    children = [visible.find((child) => child.id === node.active) ?? visible[0]];
  }
  for (const child of children) { const frame = paneFrame(child); if (frame) return frame; }
  return null;
}

// A mod pane has no folder. One beside terminals reads a terminal of its tab: the one last
// focused there, else the one it was split from (`beside`), else the tab's first, so clicking
// into the graph keeps the repository the terminal showed; a file tab reads the
// folder its file was opened from (the files-edit mod records it in shared "files-edit.slots",
// which git-changes reads too); any other (a diff tab) stays on the folder last shown in its
// space. Falling through to the space's folder would show `~`, which isn't a repository; a
// space asleep on its Home (mods/space-home) reads where its first terminal last was. A copy in
// a tab of its own reads its `folder`, on its machine (`folderOn`).
const lastIn = new Map(), lastTerminalIn = new Map();
function location(folder, beside = null, folderOn = null) {
  if (folder) return { cwd: folder, on: folderOn };
  const space = spaces().find((s) => s.active), f = focused(), all = panes();
  let pane = f?.pane ? all.find((p) => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  if (pane?.terminal) lastTerminalIn.set(pane.tab, pane.pane);
  if (pane && !pane.terminal) {
    const inTab = (id) => (id ? all.find((p) => p.pane === id && p.tab === pane.tab && p.terminal) : null);
    const terminal = inTab(lastTerminalIn.get(pane.tab)) ?? inTab(beside) ?? all.find((p) => p.tab === pane.tab && p.terminal);
    if (!terminal) {
      const editor = Object.values(shared("files-edit.slots") ?? {}).find((e) => e?.pane === pane.pane);
      const dir = editor?.root || editor?.file?.replace(/[\\/][^\\/]*$/, "");
      if (dir) return { cwd: dir, on };
      const last = lastIn.get(space?.id);
      if (last) return last;
    }
    pane = terminal ?? null;
  }
  const here = { cwd: pane?.cwd || f?.cwd || shared("space-home.spaces")?.[space?.id]?.place || space?.folder, on };
  if (space && pane?.cwd) lastIn.set(space.id, here);
  return here;
}

const PAGE = 300, ROW = 24, LANE = 12, PAD = 6, DIFF_ROW = 20;
// Herdr 0.1.12 zooms a list itself ("Lists in mods follow the zoom"): its row
// heights and the lines painted in its rows are layout units there, where before
// they were screen pixels. Asked once: the version doesn't change while running.
let zoomedLists;
const listsZoom = () => zoomedLists ??= (() => { try { const v = updates()?.app?.version; return Boolean(v) && !newer("0.1.12", v); } catch { return false; } })();
// The graph column's default keeps room for its "Graph" heading (and a lane or two) in narrow repos.
const GRAPH_MIN = 56;
// A commit's details open inside the history, under its row (details.js); a file's diff opens in
// a strip along the bottom: a height the person dragged to, or (before any drag) the room the
// commit list leaves, so a short history doesn't leave the strip a fixed 320 with a gap above it.
// It always leaves the list room for DETAIL_ROWS commits.
const DETAIL_DEFAULT = 320, DETAIL_MIN = 120, DETAIL_ROWS = 3;
// Above the list and the strip: the header (42), the toolbar (34) and the column headings (24), plus the border.
const CHROME_H = 102;
// side: which way a drag widens it. Graph's handle is on its right edge, the others' on their left.
// Date is never narrower than a date and its time: 30 Nov 2026 22:27 is 112 wide in JetBrains Mono at the rows' 11.
const COLUMNS = { graph: { width: null, min: 24, side: 1 }, date: { width: 118, min: 118, max: 240, side: -1 },
  author: { width: 120, min: 50, max: 400, side: -1 }, hash: { width: 66, min: 40, max: 200, side: -1 } };
// A width saved under its column's minimum (the date column's was 36, then 72) is raised to it.
const withDefaults = (saved) => Object.fromEntries(Object.entries(COLUMNS).map(([k, c]) => [k, saved?.[k] == null ? c.width : Math.max(c.min, saved[k])]));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad2 = (n) => String(n).padStart(2, "0");
const laneColors = (t) => [t.ansi4, t.ansi2, t.ansi5, t.ansi3, t.ansi6, t.ansi1, t.ansi12, t.ansi10, t.ansi13, t.ansi11, t.ansi14, t.ansi9];
const isRefChange = (p) => /\/(HEAD|packed-refs)$|\/refs\//.test(p);
const inGitDir = (p) => p.includes("/.git/") || p.endsWith("/.git");

// 30 Nov 2026 22:27, in local time.
function stamp(seconds) {
  const d = new Date(seconds * 1000);
  return `${pad2(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

const tilde = (path, on) => (!on && path?.startsWith(home()) ? "~" + path.slice(home().length) : path);
const brief = (c) => ({ hash: c.hash, subject: c.subject, parents: c.parents });
const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const sameFiles = (a, b) => a.length === b.length && a.every((f, i) => f.path === b[i].path && f.status === b[i].status);
// What a read walked: Remotes, and the repository's branch picks as saved (Branches dropdown).
const scopeOf = (remotes, picks) => JSON.stringify([remotes, picks ?? null]);
// A repository's branch picks, by machine and root: an array of refs, or null for every branch.
const pickKey = (root, on) => `${on ?? ""}:${root}`;
const picksOn = (on) => (root) => { const v = (shared(BRANCHES) ?? {})[pickKey(root, on)]; return Array.isArray(v) ? v : null; };
const stashesShown = () => shared("git-graph.stashes") !== false;
// The details' files: a tree of folders (Git Graph's default), or a list of paths.
const fileView = () => (shared("git-graph.files") === "list" ? "list" : "tree");
// Folders kept as they were last read, and commits' details (a commit never changes). Each
// kept folder holds its whole table, so SEEN stays small.
const SEEN = 8, DETAILS = 200;
// A folder read ahead isn't read ahead again for this long, even after `seen` let it go: with
// more folders open than SEEN, each pass would push out the last one's, and read them all again.
const WARM_AGAIN = 10 * 60_000;
const findNode = (node, id) => (node?.id === id ? node : (node?.children ?? []).reduce((found, child) => found ?? findNode(child, id), null));
const keep = (map, key, value, max) => { map.delete(key); map.set(key, value); if (map.size > max) map.delete(map.keys().next().value); };

// What belongs to one folder: a new folder starts from this, and leaving one keeps it.
// workspace: the repositories under a folder that isn't one (Manygit), their
// statuses, and the one opened from that list (its graph shows until Back).
const folderState = () => ({
  state: "loading", root: null, on: null, cwd: null, error: null,
  workspace: null, statuses: new Map(), opened: null, skipped: false,
  base: [], stashes: [], commits: [], rows: [], lanes: 1, labels: new Map(), index: new Map(), hasMore: false, limit: PAGE, files: [], ctx: null,
  head: null, current: null, branches: [], upstreams: {}, remoteBranches: [], remoteNames: [], filter: null, signature: null, scope: null, moreAsked: null,
  selected: null, details: null, diff: null,
});

// Everything the table shows for a folder, in one round of git calls: each
// answers from any subfolder, and status names paths from the repository root.
// status: false leaves the working tree unread. `git status` runs the clean
// filters a repository's own config defines, so a folder is only read ahead
// (warm) for its history and refs; its uncommitted row comes when it's shown.
// picks(root): the repository's saved branch picks. They belong to the repository, known for
// sure only once rev-parse answers, so the history is walked with the picks of `root` (the
// folder's repository last time) and walked again when the repository's own differ.
async function readFolder(cwd, on, { remotes, limit, status: withStatus = true, picks = () => null, root: known = null }) {
  const git = (args) => exec("git", [...READ, ...args], { cwd, on });
  // One commit past the page says whether there are more, as Git Graph asks.
  const walk = (refs) => git(logArgs({ refs, remotes, limit: limit + 1 }));
  const guess = known ? picks(known) : null;
  let [top, log, head, current, refList, remoteNames, status, stashes] = await Promise.all([
    exec("git", ["rev-parse", "--show-toplevel"], { cwd, on }), walk(guess),
    git(["rev-parse", "--verify", "-q", "HEAD"]), git(["symbolic-ref", "-q", "--short", "HEAD"]),
    git(["for-each-ref", "--format=%(refname)%00%(upstream:short)", "refs/heads", "refs/remotes"]), git(["remote"]), withStatus ? git(STATUS) : null, git(STASHES)]);
  if (top.code !== 0) return { state: "norepo", cwd, on };
  // Each ref with its upstream after a NUL (a local branch's, empty for the rest).
  const refRows = refList.stdout.split("\n").filter(Boolean).map((l) => l.split("\0"));
  const root = top.stdout.trim(), refNames = refRows.map(([r]) => r);
  const live = { remotes, refs: new Set(refNames), head: head.code === 0 };
  // A pick deleted since is left out; with none left the graph walks every branch.
  const filter = liveFilter(picks(root), live), walked = guess ? liveFilter(guess, live) ?? "none" : null;
  if (JSON.stringify(filter) !== JSON.stringify(walked)) log = await walk(filter);
  // A log that fails without a HEAD is a repository with no commits yet.
  if (log.code !== 0 && head.code === 0) throw new Error(log.stderr.trim());
  const base = log.code === 0 ? parseLog(log.stdout) : [];
  return {
    root, on, cwd, base: base.slice(0, limit), limit, hasMore: base.length > limit, filter,
    head: head.code === 0 ? head.stdout.trim() : null, current: current.code === 0 ? current.stdout.trim() : null,
    branches: refNames.filter((r) => r.startsWith("refs/heads/")).map((r) => r.slice(11)),
    upstreams: Object.fromEntries(refRows.filter(([r, up]) => r.startsWith("refs/heads/") && up).map(([r, up]) => [r.slice(11), up])),
    remoteBranches: refNames.filter((r) => r.startsWith("refs/remotes/") && !r.endsWith("/HEAD")).map((r) => r.slice(13)),
    remoteNames: remoteNames.stdout.split("\n").filter(Boolean),
    files: status?.code === 0 ? parseStatus(status.stdout) : [],
    stashes: stashes.code === 0 ? parseStashes(stashes.stdout) : [],
    signature: [log.stdout, head.stdout, current.stdout, refList.stdout, remoteNames.stdout, stashes.stdout].join("\0"), scope: scopeOf(remotes, picks(root)),
  };
}

// A row's status: one git call (with the newest tag beside it when tags show),
// and `git remote` only when the branch has no upstream.
async function readRepo(path, on, tags) {
  const [r, tag] = await Promise.all([exec("git", REPO_STATUS, { cwd: path, on }), tags ? exec("git", LATEST_TAG, { cwd: path, on }) : null]);
  if (r.code !== 0) return { error: (r.stderr || "git status failed").trim().split("\n").pop() };
  const st = parseRepoStatus(r.stdout);
  if (tag?.code === 0 && tag.stdout.trim()) st.tag = tag.stdout.trim();
  if (!st.upstream) st.hasRemote = Boolean((await exec("git", [...READ, "remote"], { cwd: path, on })).stdout.trim());
  return st;
}

// Runs fn over items, at most `limit` at a time (manygit's 8).
async function pool(items, limit, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => { while (next < items.length) await fn(items[next++]); }));
}
const depthSetting = () => depthOf(shared("git-graph.depth"));
const tagsShown = () => shared("git-graph.tags") === true;


export class Graph {
  init(cx) {
    this.folder = props()?.folder ?? null;
    // A tab copy's machine (null: this computer), so a remote space's graph stays on it.
    this.folderOn = props()?.on ?? null;
    // The layout node this copy sits in, when it can hide it: a Hide button in the toolbar.
    this.hides = props()?.hides ?? null;
    // A pane beside the terminals in a tab (graph-chip splits it off): the id of the pane it
    // was split from, which gets the keyboard back when it closes. It follows the focus, as
    // the section did, and reads only while its tab is shown.
    this.beside = props()?.beside ?? null;
    // A scrollbar finds its list by name: each copy (panel, pane) needs its own.
    this.listId = `graph-rows-${Math.random().toString(36).slice(2)}`;
    this.diffId = `${this.listId}-diff`;
    this.remotes = true; this.wide = false; this.graphMax = 160; this.scale = null;
    this.watchToken = 0; this.seenChange = shared("git-graph.changed");
    this.cols = withDefaults(); this.drag = null;
    this.detail = Number(shared("git-graph.details")) || 0; this.seenDetail = this.detail;
    this.seen = new Map(); this.commitDetails = new Map(); this.warmedAt = new Map();
    // The details' folders closed with a click, by path, and a count that changes with them.
    this.shut = new Set(); this.shutRev = 0;
    // Fetch all: its progress for one Manygit folder, and each repository's last failure.
    this.fetchAll = null; this.fetchErrors = new Map();
    // Manygit's .git watchers, one per repository, kept while it's listed (see watchRepos).
    this.watched = new Set();
    // Herdr's agents per machine, for a row's "New … tab" (as its + menu lists them).
    this.agents = new Map();
    this.handle = cx.focus_handle();
    this.listScroll = VirtualListScrollHandle.new();
    this.find = new Find(this);
    // "git-graph.find" opens the find bar; "focus" gives the graph the keyboard. Herdr sends it
    // when pane.go moves onto this copy (mod.json makes it focusable) or a popup over it closes,
    // and the graph-chip mod when it shows the graph's section. "hide" is that mod closing the
    // section again, as the toolbar's Hide button does. "focus-tab" is the tab bar selecting a
    // graph's tab. Every copy hears each of them: a copy in a tab takes the keyboard only while
    // its tab is the shown one.
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        const ownShown = this.ownTab === focused()?.tab, inShownTab = Boolean(this.folder) && ownShown;
        if (command === "find" && this.state === "ready") this.find.show(cx);
        else if (command === "focus" && (this.beside ? this.ownTab === undefined || ownShown : !this.folder || inShownTab)) this.takeKeyboard(cx);
        else if (command === "focus-tab" && inShownTab) this.takeKeyboard(cx);
        else if (command === "hide" && (this.hides || (this.beside && ownShown))) this.hide();
        cx.notify();
      }
    });
    this.reset();
    this.refresh(cx);
    cx.timer.after(1500, (cx) => this.warm(cx));
    cx.timer.every(1000, (cx) => this.tick(cx));
    check();
  }

  // Every 15 s: remote spaces can't be watched, so poll them gently, and read new folders
  // ahead. The Manygit list re-reads too: edits in a working tree don't touch .git. A hidden
  // copy (its section closed, its tab not shown, the window minimized or covered) keeps
  // running, so it reads nothing, and the watchers only mark it `away`: within a second of
  // showing again it reads its folder.
  tick(cx) {
    const now = Date.now();
    if (now >= (this.nextTick ?? 0)) { this.nextTick = now + 15000; check(); }
    else if (!this.away) return;
    if (!this.visible()) { this.away = true; return; }
    if (this.away) { this.away = false; this.refresh(cx, true); return; }
    if (!this.watching || this.state === "workspace") this.refresh(cx, true, true);
    this.warm(cx);
  }

  visible() {
    if (appWindow()?.visible === false) return false;
    if (this.hides) return findNode(layout(), this.hides)?.hidden !== true;
    return !(this.folder || this.beside) || this.ownTab === undefined || this.ownTab === focused()?.tab;
  }

  // A frame later: a handle focused before its section or tab is drawn doesn't take the keyboard.
  takeKeyboard(cx) { cx.timer.after(30, () => this.handle.focus()); }

  key() { return JSON.stringify(location(this.folder, this.beside, this.folderOn)); }

  reset() {
    Object.assign(this, folderState());
    this.watchToken++; this.watching = null; this.picking = false;
  }

  // Leaving a folder keeps it as it was; coming back shows that at once, while refresh reads it again.
  enter(context) {
    if (this.context && ["ready", "empty", "norepo", "workspace"].includes(this.state)) {
      keep(this.seen, this.context, Object.fromEntries(Object.keys(folderState()).map((k) => [k, this[k]])), SEEN);
    }
    this.context = context; this.reset(); this.loading = null;
    const kept = this.seen.get(context);
    if (kept && (kept.state === "workspace" || (kept.state === "norepo" ? !kept.warmed : kept.scope === scopeOf(this.remotes, picksOn(kept.on)(kept.root))))) {
      Object.assign(this, kept);
      // A folder read ahead has its history but no table yet.
      if (this.root && !this.commits.length) this.build();
    }
  }

  // Like manygit: read the folders open in other spaces ahead, one at a time, so switching to one
  // shows it at once. The pane beside the terminals only ever shows its own tab's terminals, so it
  // reads only theirs. At most SEEN - 1 a pass, each at most once per WARM_AGAIN.
  warm(cx) {
    if (this.folder || this.warming) return;
    if (this.beside && !this.ownTab) return;
    const machineOf = new Map(spaces().flatMap((s) => s.tabs.map((tab) => [tab.id, s.machine ?? null])));
    const todo = new Map();
    for (const p of panes()) {
      if (!p.cwd || (this.beside && p.tab !== this.ownTab)) continue;
      const where = { cwd: p.cwd, on: machineOf.get(p.tab) ?? null };
      todo.set(JSON.stringify(where), where);
    }
    const now = Date.now();
    for (const [key, at] of this.warmedAt) if (now - at > WARM_AGAIN) this.warmedAt.delete(key);
    // Other machines answer slower, and may not answer at all: last.
    const order = [...todo].filter(([key]) => key !== this.context && !this.seen.has(key) && !this.warmedAt.has(key))
      .sort(([, a], [, b]) => (a.on ? 1 : 0) - (b.on ? 1 : 0)).slice(0, SEEN - 1);
    if (!order.length) return;
    this.warming = true;
    cx.spawn(async () => {
      try {
        for (const [key, { cwd, on }] of order) {
          this.warmedAt.set(key, Date.now());
          const scope = () => JSON.stringify([this.remotes, shared(BRANCHES) ?? null]), before = scope();
          const read = await readFolder(cwd, on, { remotes: this.remotes, limit: PAGE, status: false, picks: picksOn(on) }).catch(() => null);
          if (read && key !== this.context && !this.seen.has(key) && before === scope()) {
            // A folder that isn't a repository may hold some: entering it searches (Manygit).
            keep(this.seen, key, { ...folderState(), state: read.state ?? "ready", ...read, warmed: read.state === "norepo" }, SEEN);
          }
        }
      } finally { this.warming = false; }
    });
  }
  // A load belongs to its folder: a new folder starts at once, and a slower
  // load for the old one finds itself stale and drops its result.
  // timer: the 15 s re-read, which doesn't search a folder again that held no repositories.
  refresh(cx, full = true, timer = false) {
    const { cwd, on } = location(this.folder, this.beside, this.folderOn), context = this.key();
    if (context !== this.context) { this.enter(context); full = true; }
    if (!cwd) { this.state = "nofolder"; return; }
    // A repository opened from the Manygit list loads in place of the folder.
    const { remotes, limit } = this, opened = this.opened;
    const loadKey = JSON.stringify([context, opened]);
    if (this.loading?.key === loadKey) { this.again = this.again === "full" || full ? "full" : "status"; return; }
    // Each load has its own id: opening a repository and coming back can't revive an older one.
    const id = this.loadSeq = (this.loadSeq ?? 0) + 1;
    this.loading = { key: loadKey, id }; this.again = null;
    const stale = () => this.loadSeq !== id || this.key() !== context;
    cx.spawn(async (cx) => {
      try {
        if (full || !this.root) {
          const read = await readFolder(opened ?? cwd, on, { remotes, limit, picks: picksOn(on), root: this.root });
          if (stale()) return;
          if (read.state === "norepo") {
            if (opened) { this.state = "error"; this.error = `${tilde(opened, on)} isn't a git repository any more.`; return; }
            await this.scan(cwd, on, stale, cx, timer); return;
          }
          if (!opened) this.workspace = null;
          if (!on) this.watch(read.root, context, cx);
          // A second look that finds nothing new leaves the table as it is.
          const shown = this.state === "ready" || this.state === "empty";
          if (shown && read.signature === this.signature && read.scope === this.scope && sameFiles(read.files, this.files)) { this.freshUncommitted(cx); return; }
          Object.assign(this, read);
        } else {
          const status = await exec("git", [...READ, ...STATUS], { cwd: this.root, on: this.on });
          if (stale()) return;
          const files = status.code === 0 ? parseStatus(status.stdout) : [];
          if (sameFiles(files, this.files)) { this.freshUncommitted(cx); return; }
          this.files = files;
        }
        this.build();
        if (this.selected === UNCOMMITTED && this.details) this.loadDetails(this.commits[0], cx);
      } catch (e) {
        if (!stale()) { this.state = "error"; this.error = String(e?.message ?? e); }
      } finally {
        if (this.loading?.id === id) {
          this.loading = null; cx.notify();
          if (this.again) this.refresh(cx, this.again === "full");
        }
      }
    });
  }

  // Manygit: find the repositories under cwd, then read each one's status.
  async scan(cwd, on, stale, cx, timer) {
    const depth = depthSetting();
    if (timer && this.state === "norepo" && this.cwd === cwd) return;
    if (unsearched(cwd, on ? null : home())) { this.reset(); Object.assign(this, { state: "norepo", cwd, on, skipped: true }); return; }
    const found = await exec("find", findArgs(cwd, depth), { on }).catch(() => ({ stdout: "" }));
    if (stale()) return;
    const repos = parseFound(cwd, found.stdout);
    if (!repos.length) { this.reset(); Object.assign(this, { state: "norepo", cwd, on }); return; }
    // The same list keeps its rows' statuses while they're read again.
    const same = this.workspace?.root === cwd, statuses = same ? this.statuses : new Map();
    if (!same) this.reset();
    this.workspace = { root: cwd, depth, repos }; this.statuses = statuses; this.cwd = cwd; this.on = on; this.state = "workspace";
    if (!on) { this.watching = "workspace"; this.watchRepos(repos, cx); }
    cx.notify();
    await pool(repos, 8, (repo) => this.readStatus(repo.path, on, stale, cx));
  }

  // on: the machine the list was read on, never whatever the panel shows by the time it runs.
  async readStatus(path, on, stale, cx) {
    if (stale()) return;
    const st = await readRepo(path, on, tagsShown()).catch((e) => ({ error: String(e?.message ?? e) }));
    if (stale() || !this.workspace) return;
    if (JSON.stringify(st) !== JSON.stringify(this.statuses.get(path))) { this.statuses.set(path, st); cx.notify(); }
  }

  // A commit, checkout or fetch in any listed repository updates its row (local
  // folders). One loop per repository, whoever asks: opening one and coming back
  // keeps them, and the loop of a repository no longer listed ends at its next change.
  watchRepos(repos, cx) {
    for (const { path } of repos) {
      if (this.watched.has(path)) continue;
      this.watched.add(path);
      cx.spawn(async (cx) => {
        try {
          for (;;) {
            const paths = await watchFolder(`${path}/.git`), ws = this.workspace;
            if (!ws || this.on || !ws.repos.some((r) => r.path === path)) break;
            const root = ws.root;
            if (paths.some((p) => isRefChange(p.replace(/\\/g, "/")) || /[/\\]index$/.test(p))) await this.readStatus(path, null, () => this.workspace?.root !== root, cx);
          }
        } catch {} // a worktree's .git is a file: its row updates with the list
        this.watched.delete(path);
      });
    }
  }

  // Manygit's fetch: every repository with a remote, 8 at a time, each row
  // updated as its fetch ends. It goes on in the background if you open a repository.
  fetchEvery(cx) {
    const ws = this.workspace;
    if (!ws || this.fetchAll?.root === ws.root) return;
    const repos = ws.repos.filter((r) => fetchable(this.statuses.get(r.path))), on = this.on;
    const run = this.fetchAll = { root: ws.root, done: 0, total: repos.length, failed: 0 };
    const stale = () => this.workspace?.root !== run.root;
    cx.spawn(async (cx) => {
      await pool(repos, 8, async (r) => {
        const out = await exec("env", FETCH, { cwd: r.path, on }).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
        if (out.code === 0) this.fetchErrors.delete(r.path);
        else { run.failed++; this.fetchErrors.set(r.path, (out.stderr || "git fetch failed").trim().split("\n").pop()); }
        run.done++;
        await this.readStatus(r.path, on, stale, cx);
        cx.notify();
      });
      if (this.fetchAll === run) this.fetchAll = null;
      const repositories = (n) => `${n} ${n === 1 ? "repository" : "repositories"}`;
      notify(run.failed ? { title: `Fetched ${run.total - run.failed} of ${repositories(run.total)}`, body: "The failed ones show git's error on their row.", level: "warning" }
        : { title: `Fetched ${repositories(run.total)}`, level: "success", timeout: 3000 });
      cx.notify();
    });
    cx.notify();
  }

  // A row's right-click: its remotes and the machine's agents are read first
  // (one quick git call), then the menu opens at the pointer.
  repoMenu(r, cx) {
    const st = this.statuses.get(r.path), on = this.on, where = on ?? "";
    cx.spawn(async (cx) => {
      const [remotes, agents] = await Promise.all([
        exec("git", REMOTES, { cwd: r.path, on }).then((o) => parseRemotes(o.stdout)).catch(() => []),
        // Herdr's + menu keeps the same list: use it at once rather than wait for the shell.
        this.agents.get(where) ?? shared("new-menu.agents")?.[where] ?? knownAgents({ on }).catch(() => []),
      ]);
      const installed = agents.filter((a) => a.installed);
      this.agents.set(where, agents);
      const web = webUrl((remotes.find((x) => x.name === "origin") ?? remotes[0])?.url ?? "");
      const ctx = { root: r.path, on, current: st?.detached ? null : st?.branch ?? null, head: st?.head ?? null, branches: [], remotes: remotes.map((x) => x.name) };
      const target = { kind: "repo", path: r.path, status: st, agents: installed, web };
      openOverlay({ mod: "git-graph", kind: "popup", at: "pointer", width: 268, height: menuHeight(menuFor(target, ctx)), props: { role: "menu", target, ctx } });
      // Ask again in the background, so a newly installed agent shows next time.
      knownAgents({ on }).then((a) => this.agents.set(where, a)).catch(() => {});
    });
  }

  open(path, cx) {
    const { workspace, statuses, cwd, on } = this;
    this.reset(); Object.assign(this, { workspace, statuses, cwd, on, opened: path, state: "loading" });
    this.refresh(cx); cx.notify();
  }

  back(cx) {
    const { workspace, statuses, cwd, on } = this;
    this.reset(); Object.assign(this, { workspace, statuses, cwd, on, state: "workspace" });
    this.refresh(cx); cx.notify();
  }

  build() {
    const listed = stashesShown() ? withStashes(this.base, this.stashes) : this.base;
    const commits = withUncommitted(listed, this.files.length, this.head);
    const { rows, width } = layoutLanes(commits);
    this.commits = commits; this.rows = rows; this.lanes = width;
    this.labels = new Map(commits.map((c) => [c.hash, labelsOf(c, this.remotes)]));
    this.index = new Map(commits.map((c, i) => [c.hash, i]));
    this.ctx = { root: this.root, on: this.on, current: this.current, head: this.head, branches: this.branches, upstreams: this.upstreams, remotes: this.remoteNames };
    this.state = commits.length ? "ready" : "empty"; this.error = null;
    if (this.selected && !this.index.has(this.selected)) { this.selected = null; this.details = null; this.diff = null; }
  }

  // Ref moves reload the history; other edits only the uncommitted row, at most every 1.5 s.
  watch(root, context, cx) {
    if (this.watching === root) return;
    this.watching = root;
    const token = this.watchToken;
    const loop = (dir, gitDir) => cx.spawn(async (cx) => {
      try {
        while (token === this.watchToken) {
          // Windows reports backslashes; the ref checks read slashes.
          const paths = (await watchFolder(dir)).map((p) => p.replace(/\\/g, "/"));
          if (token !== this.watchToken) return;
          if (!this.visible()) { this.away = true; continue; }
          if (paths.some((p) => (gitDir || inGitDir(p)) && isRefChange(p))) this.refresh(cx, true);
          else if (paths.some((p) => !gitDir && !inGitDir(p))) this.statusSoon(cx);
        }
      } catch { if (token === this.watchToken) this.watching = null; }
    });
    loop(root, false);
    // A linked worktree keeps its refs in the main checkout's .git.
    cx.spawn(async (cx) => {
      const common = (await exec("git", [...READ, "rev-parse", "--git-common-dir"], { cwd: root })).stdout.trim();
      const dir = /^([a-zA-Z]:)?[\\/]/.test(common) ? common : `${root}/${common}`;
      if (token === this.watchToken && this.key() === context && !dir.startsWith(`${root}/`)) loop(dir, true);
    });
  }

  statusSoon(cx) {
    if (this.statusTimer) return;
    this.statusTimer = true;
    cx.timer.after(Math.max(0, 1500 - (Date.now() - (this.lastStatus ?? 0))), (cx) => {
      this.statusTimer = false; this.lastStatus = Date.now(); this.refresh(cx, false);
    });
  }

  loadMore(cx) { this.limit += PAGE; this.refresh(cx); cx.notify(); }
  // The Branches dropdown: it saves this repository's picks, and render() reads the graph again;
  // typing in it switches branch, through the same checks as the menus (ctx).
  openBranches() {
    if (!this.root) return;
    const remote = this.remotes ? this.remoteBranches.length : 0;
    const height = branchesHeight(this.branches.length, remote);
    openOverlay({ mod: "git-graph", kind: "popup", at: "pointer", width: 320, height,
      props: { role: "branches", height, key: pickKey(this.root, this.on), current: this.current, branches: this.branches, remoteBranches: this.remoteBranches, remotes: this.remotes, ctx: this.ctx } });
  }

  // The × beside the Branches button: forgets this repository's picks, as All branches does,
  // and render() reads the graph again.
  clearBranches() {
    if (!this.root) return;
    const all = { ...(shared(BRANCHES) ?? {}) };
    delete all[pickKey(this.root, this.on)];
    setShared(BRANCHES, all);
  }

  branchesLabel() {
    const f = this.filter;
    if (!f) return "All branches";
    if (f.length > 1) return `${f.length} branches`;
    return f[0] === "HEAD" ? "Current branch" : f[0].replace(/^refs\/(heads|remotes)\//, "");
  }
  setRemotes(cx) { this.remotes = !this.remotes; this.refresh(cx); cx.notify(); }

  fetch(cx) {
    if (this.fetching || !this.ctx) return;
    this.fetching = true;
    const ctx = this.ctx;
    cx.spawn(async (cx) => {
      await perform({ type: "fetch" }, {}, ctx).catch(() => {});
      this.fetching = false; this.refresh(cx); cx.notify();
    });
    cx.notify();
  }

  graphWidth() { return this.cols.graph ? this.clampColumn("graph", this.cols.graph) : Math.min(Math.max(GRAPH_MIN, PAD * 2 + this.lanes * LANE), this.graphMax); }
  trailing() { return this.wide ? ["date", "author", "hash"] : ["date"]; }

  clampColumn(key, w) {
    const { min, max = (this.width ?? Infinity) * 0.7 } = COLUMNS[key];
    return Math.round(Math.max(min, Math.min(max, w)));
  }

  startDrag(key, e, cx) {
    cx.stop_propagation();
    if (e.click_count < 2) { this.drag = { key, x: e.position.x, from: key === "graph" ? this.graphWidth() : this.cols[key] }; return; }
    if (this.cols[key] !== COLUMNS[key].width) { this.cols = { ...this.cols, [key]: COLUMNS[key].width }; this.saveColumns(); cx.notify(); }
  }

  moveDrag(e, cx) {
    const d = this.drag;
    if (!d) return;
    if (d.axis === "y") {
      const h = this.clampDetail(d.from - (e.position.y - d.y) / this.unit());
      if (h !== this.detail) { this.detail = h; d.moved = true; cx.notify(); }
      return;
    }
    const w = this.clampColumn(d.key, d.from + COLUMNS[d.key].side * (e.position.x - d.x) / this.unit());
    if (w !== this.cols[d.key]) { this.cols = { ...this.cols, [d.key]: w }; d.moved = true; cx.notify(); }
  }

  endDrag(cx) {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    if (d.moved) { if (d.axis === "y") this.saveDetail(); else this.saveColumns(); }
    cx.notify();
  }

  saveColumns() { this.seenCols = JSON.stringify(this.cols); setShared("git-graph.columns", this.cols); }

  // The diff strip's height: a dragged height, else what the list leaves.
  clampDetail(h) {
    const room = Math.max(DETAIL_MIN, (this.height ?? 900) - CHROME_H - DETAIL_ROWS * this.rowH());
    return Math.round(Math.max(DETAIL_MIN, Math.min(room, h)));
  }
  detailHeight() {
    if (this.detail > 0) return this.clampDetail(this.detail);
    // The room the history leaves: a short history hands it all to the strip, a long one keeps 320
    // and a short pane gets whatever fits rather than clipping the list.
    const panel = this.panelFor(), rows = (this.commits.length + (this.hasMore ? 1 : 0)) * this.rowH() + (panel ? panel.height : 0);
    return this.clampDetail(Math.max(DETAIL_DEFAULT, (this.height ?? 900) - CHROME_H - rows));
  }
  startDetailDrag(e, cx) {
    cx.stop_propagation();
    if (e.click_count >= 2) { this.detail = 0; this.seenDetail = 0; setShared("git-graph.details", 0); cx.notify(); return; }
    this.drag = { axis: "y", y: e.position.y, from: this.detailHeight() };
  }
  saveDetail() { this.seenDetail = this.detail; setShared("git-graph.details", this.detail); }
  // Where the description column ends: labels past it are clipped, so not clickable.
  labelLimit() {
    if (!this.width) return Infinity;
    return this.width - 2 - 10 - this.trailing().reduce((n, k) => n + this.cols[k] + LABEL.GAP, 0);
  }
  // Pointer positions come in window units; layout sizes are these units times the zoom.
  unit() { return this.scale ?? settings().zoom ?? 1; }

  // A row is a whole number of screen pixels (21.6 at zoom 0.9 leaves hairline gaps between rows): rowPx is that,
  // rowH the same in the units an element's h() takes (the zoom scales it back).
  rowPx() { return Math.max(1, Math.round(ROW * (settings().zoom ?? 1))); }
  rowH() { return this.rowPx() / (settings().zoom ?? 1); }
  // The list's row height: units where Herdr zooms lists (rowH, still a whole number
  // of pixels once zoomed), screen pixels before.
  listRow() { return listsZoom() ? this.rowH() : this.rowPx(); }
  // The same for the details' lines and edges.
  lineH(h) { const z = settings().zoom ?? 1; return Math.max(1, Math.round(h * z)) / z; }
  listLine(h) { return listsZoom() ? this.lineH(h) : Math.max(1, Math.round(h * (settings().zoom ?? 1))); }
  // What the lines' coordinates are multiplied by: nothing where Herdr zooms them itself.
  pathScale() { return listsZoom() ? 1 : this.unit(); }

  // A left press, then on release the list names the row: together, a click and where in the row.
  // A branch's label is left to its double-click (checkout): the first click of the two would
  // open the commit's details. Anywhere else in the row, a click opens them.
  clicked(key, cx) {
    const press = this.press; this.press = null;
    if (key === "more") return this.loadMore(cx);
    if (key.startsWith("d:")) return this.panelClick(Number(key.slice(2)), press, cx);
    const commit = this.commits[this.index.get(key)];
    if (!commit) return;
    const hit = press ? hitLabel(this.labels.get(key), press.x, this.graphWidth(), this.labelLimit()) : null;
    if (press?.count >= 2) {
      if (hit) this.checkout(hit.part, cx);
      return;
    }
    if (hit && (hit.part.kind === "branch" || hit.part.kind === "remote")) return;
    this.pick(commit, cx);
  }

  checkout(part, cx) {
    const ctx = this.ctx;
    if (part.kind === "branch" && part.name !== ctx.current) cx.spawn(async () => { await perform({ type: "checkout", name: part.name }, {}, ctx); });
    else if (part.kind === "remote") {
      const branch = part.name.slice(part.name.indexOf("/") + 1);
      if (!ctx.branches.includes(branch)) openDialog({ type: "checkoutRemote", name: part.name, remote: part.name.slice(0, part.name.indexOf("/")), branch }, ctx);
      // On a commit of its own, the local branch is elsewhere: checked out, it comes up to the remote one.
      else if (!part.paired) cx.spawn(async () => { await perform({ type: "checkoutAt", name: part.name, branch }, {}, ctx); });
      else if (branch !== ctx.current) cx.spawn(async () => { await perform({ type: "checkout", name: branch }, {}, ctx); });
    }
  }

  contextMenu(key, e, cx) {
    const commit = this.commits[this.index.get(key)];
    if (!commit || !this.ctx) return;
    if (e.bounds?.height) this.scale = e.bounds.height / this.rowH();
    const x = (e.local_position?.x ?? 0) / this.unit();
    const hit = commit.uncommitted ? null : hitLabel(this.labels.get(key), x, this.graphWidth(), this.labelLimit());
    const target = commit.uncommitted ? { kind: "uncommitted", commit: brief(commit), staged: this.files.some((f) => f.staged) }
      : commit.stash ? { kind: "stash", name: commit.stash, commit: brief(commit) }
      : hit && hit.part.kind !== "head" ? { kind: hit.part.kind, name: hit.part.name, paired: Boolean(hit.part.paired), commit: brief(commit) }
      : { kind: "commit", commit: brief(commit) };
    const items = menuFor(target, this.ctx);
    openOverlay({ mod: "git-graph", kind: "popup", at: "pointer", width: 268, height: menuHeight(items), props: { role: "menu", target, ctx: this.ctx } });
  }

  pick(commit, cx) {
    if (this.selected === commit.hash) { this.closeDetails(cx); return; }
    this.selected = commit.hash; this.details = null; this.diff = null; this.shut = new Set();
    this.loadDetails(commit, cx);
    this.revealing = this.details ? null : commit.hash; this.reveal();
    this.handle.focus();
    cx.notify();
  }

  closeDetails(cx) { this.selected = null; this.details = null; this.diff = null; this.revealing = null; cx.notify(); }

  // Scrolls so the selected row and its details show: as much of the panel as fits below the
  // row, which stays on screen. Again when its files arrive, while `revealing` is that commit.
  reveal() {
    const i = this.index.get(this.selected), p = this.panelFor();
    if (i === undefined || !p) return;
    const z = listsZoom() ? 1 : this.unit(), off = this.listScroll.offset().y * z, view = this.listScroll.viewport_size().height * z;
    const row = this.listRow(), top = i * row;
    if (!view || top < off) { this.listScroll.scroll_to_item(i, "top"); return; }
    let bottom = top + row, last = i;
    for (let k = 0; k < p.sizes.length && bottom + p.sizes[k] <= top + view; k++) { bottom += p.sizes[k]; last = i + 1 + k; }
    if (bottom > off + view) this.listScroll.scroll_to_item(last, "top");
  }

  // A commit's row by its index in the history: the panel's lines sit under the selected one.
  scrollToCommit(i, strategy) {
    const p = this.selected ? this.panelFor() : null;
    this.listScroll.scroll_to_item(p && i > p.index ? i + p.sizes.length : i, strategy);
  }

  // A click in the details names its line (k: 0 and the last are the edges); its x picks the column.
  panelClick(k, press, cx) {
    const p = this.panel, commit = p && this.commits[this.index.get(this.selected)];
    if (!commit || p.commit !== commit || !press || k < 1 || k > p.n) return;
    const at = k - 1, x = press.x;
    if (x >= p.iconsX) {
      if (at === 0) this.closeDetails(cx);
      else if (at === 1 || at === 2) { setShared("git-graph.files", at === 1 ? "tree" : "list"); cx.notify(); }
      return;
    }
    if (x >= p.rightX) {
      const row = p.right[at];
      if (row?.kind === "folder" && press.count < 2) {
        if (this.shut.has(row.path)) this.shut.delete(row.path); else this.shut.add(row.path);
        this.shutRev++; cx.notify();
      } else if (row?.kind === "file") {
        const beside = press.platform || press.control;
        if (x >= p.iconsX - PANEL.OPEN) { if (row.file.status !== "D") this.openInEditor(row.file.path, beside, cx); }
        else if (beside && row.file.status !== "D") this.openInEditor(row.file.path, false, cx);
        else this.openDiff(commit, row.file, cx);
      }
      return;
    }
    const line = p.left[at];
    if (x < p.graphW || !line) return;
    if (line.changes) showChanges();
    else if (line.parent) {
      const j = this.index.get(line.parent);
      if (j === undefined) notify({ title: "Not loaded yet", body: "That commit is further down the history: scroll down to load more.", level: "info", timeout: 4000 });
      else this.pick(this.commits[j], cx);
    }
  }

  // ↑ and ↓ move the selection a row, opening its details as a click does. With nothing
  // selected they start at HEAD. Held keys outrun git: a row's files load once the selection rests.
  step(by, cx) {
    const n = this.commits.length, at = this.index.get(this.selected);
    if (!n) return;
    const i = at === undefined ? Math.max(0, this.commits.findIndex((c) => c.head)) : Math.min(n - 1, Math.max(0, at + by));
    if (i === at) return;
    const commit = this.commits[i], hash = commit.hash;
    this.selected = hash; this.diff = null; this.shut = new Set();
    this.details = (!commit.uncommitted && this.commitDetails.get(this.detailsKey(hash))) || null;
    this.revealing = this.details ? null : hash; this.reveal();
    if (!this.details) cx.timer.after(120, (cx) => { if (this.selected === hash && !this.details) { this.loadDetails(commit, cx); cx.notify(); } });
    cx.notify();
  }

  // A changed file in the working tree, in the Files mod's editor: in a tab of its own, or with
  // `beside` next to the current tab's terminals, as a click (or Cmd/Ctrl-click) in its tree.
  openInEditor(path, beside, cx) {
    const root = this.root, on = this.on, full = `${root}/${path}`;
    cx.spawn(async (cx) => {
      const there = await exec("test", ["-f", full], { on }).then((r) => r.code === 0).catch(() => false);
      if (!there) { notify({ title: "Not in the working tree", body: `${path} isn't in the folder now, so there's no file to open.`, level: "warning" }); return; }
      // The Files tree takes the request (files-edit/common.js reads this key) and clears it.
      const ask = { file: full, root, on, beside: Boolean(beside), n: Date.now() };
      setShared("files-edit.ask", ask);
      // No Files tree running took it: open the editor in a tab directly.
      cx.timer.after(1500, () => {
        if (shared("files-edit.ask")?.n !== ask.n) return;
        setShared("files-edit.ask", null);
        run("tab.new", { name: path.split("/").pop(), mod: "files-edit", props: { slot: `g${ask.n.toString(36)}`, file: full, root, on } });
      });
    });
  }

  detailsKey(hash) { return `${this.on}\0${this.root}\0${hash}`; }

  loadDetails(commit, cx) {
    const hash = commit.hash, git = (args) => exec("git", [...READ, ...args], { cwd: this.root, on: this.on });
    const key = this.detailsKey(hash), known = !commit.uncommitted && this.commitDetails.get(key);
    if (known) { this.details = known; return; }
    cx.spawn(async (cx) => {
      try {
        let details;
        if (commit.uncommitted) {
          const numstat = this.head ? await git(["diff", "--no-renames", "--no-ext-diff", "--numstat", "-z", "HEAD"]) : { stdout: "" };
          // An untracked file keeps its flag: its diff is the file itself, which `git diff` doesn't show.
          const untracked = new Set(this.files.filter((f) => f.untracked).map((f) => f.path));
          const stats = joinFiles(this.files.map((f) => `${f.status}\0${f.path}\0`).join(""), numstat.stdout)
            .map((f) => (untracked.has(f.path) ? { ...f, untracked: true } : f));
          details = { files: stats.slice(0, 500), more: Math.max(0, stats.length - 500) };
        } else {
          // A stash that kept untracked files holds them in a commit of their own (its third parent).
          const args = fileArgs(commit), extra = commit.untracked ? fileArgs({ hash: commit.untracked, parents: [] }) : null;
          const [body, status, numstat, newStatus, newNumstat] = await Promise.all([git(["show", "-s", "--format=%an%x1f%ae%x1f%cn%x1f%ce%x1f%ct%x1f%B", hash]),
            git(args.status), git(args.numstat), extra && git(extra.status), extra && git(extra.numstat)]);
          if (body.code !== 0) throw new Error(body.stderr.trim());
          const [author, email, committer, committerEmail, committed, ...rest] = body.stdout.split("\x1f"), message = rest.join("\x1f");
          const files = [...joinFiles(status.stdout, numstat.stdout),
            ...(extra ? joinFiles(newStatus.stdout, newNumstat.stdout).map((f) => ({ ...f, from: commit.untracked })) : [])];
          details = { author, email, committer, committerEmail, committed: Number(committed), message: message.trim(), files: files.slice(0, 500), more: Math.max(0, files.length - 500) };
          keep(this.commitDetails, key, details, DETAILS);
        }
        if (this.selected === hash) this.details = details;
      } catch (e) { if (this.selected === hash) this.details = { error: String(e?.message ?? e) }; }
      if (this.selected === hash && this.revealing === hash) { this.revealing = null; this.reveal(); }
      cx.notify();
    });
  }

  // keep: the diff shown is read again, and stays until the new one is in (no "Loading").
  openDiff(commit, file, cx, keep = false) {
    const hash = commit.hash;
    if (!keep || this.diff?.path !== file.path) this.diff = { path: file.path, hash, rows: null, width: 300 };
    cx.spawn(async (cx) => {
      let rows;
      try {
        if (commit.uncommitted && file.untracked) {
          const text = await readTextFile(`${this.root}/${file.path}`, { on: this.on }).catch(() => null);
          rows = text === null || text.includes("\0") ? [{ kind: "", text: "Binary or unreadable file" }]
            : diffRows(`@@ -0,0 +1 @@\n${text.slice(0, 400000).split("\n").slice(0, 3000).map((l) => `+${l}`).join("\n")}`);
        } else {
          const r = await exec("git", [...READ, ...diffArgs(file.from ? { hash: file.from, parents: [] } : commit, file.path)], { cwd: this.root, on: this.on });
          if (r.code !== 0) throw new Error(r.stderr.trim());
          rows = diffRows(r.stdout) ?? [{ kind: "", text: file.binary ? "Binary file changed" : "No text changes" }];
        }
      } catch (e) { rows = [{ kind: "", text: `Can't show this diff: ${e?.message ?? e}` }]; }
      if (this.selected === hash && this.diff?.path === file.path) {
        this.diff = { path: file.path, hash, rows, width: Math.max(300, ...rows.map((r) => r.text.length * 6.6 + 60)) };
      }
      cx.notify();
    });
    cx.notify();
  }

  // The uncommitted row's open details and diff, read again when its list of changed files is
  // the same: an agent editing the same files changes their counts and diff, not the list.
  freshUncommitted(cx) {
    const row = this.commits[0];
    if (this.selected !== UNCOMMITTED || !this.details || !row?.uncommitted) return;
    this.loadDetails(row, cx);
    const file = this.diff?.hash === UNCOMMITTED ? this.details.files?.find((f) => f.path === this.diff.path) : null;
    if (file) this.openDiff(row, file, cx, true);
  }

  // ---- drawing

  // A row's lane lines, built on its first draw at this zoom and kept on the row (a new history
  // brings new rows). Keep path building out of the per-frame row renderer: Herdr interrupts a
  // renderer that runs long, and an interrupted one leaves the whole graph unpainted (black)
  // until the next redraw. A Path is immutable, so later frames only paint it.
  lanePaths(row, lanes) {
    const z = this.pathScale(), rowH = this.rowH(), at = `${rowH}|${z}`;
    if (row.paths?.at === at) return row.paths.list;
    // Elements are scaled by the zoom; before Herdr 0.1.12 a list's paint_path wasn't, so the lines scale to match the dots.
    const px = (lane) => (PAD + lane * LANE + LANE / 2) * z, py = (v) => v * rowH * z, builders = new Map();
    // One stroked path per color: a row is a handful of paints, however many lanes cross it.
    for (const [a, ya, b, yb, c, dashed] of row.segments) {
      // Dashed lines are one gray path whatever their lane.
      const key = dashed ? "-" : String(c % lanes);
      let p = builders.get(key)?.p ?? (dashed ? PathBuilder.stroke(1.5 * z).dash_array([3 * z, 3 * z]) : PathBuilder.stroke(1.5 * z));
      p = p.move_to(px(a), py(ya));
      if (a === b) p = p.line_to(px(b), py(yb));
      else { const mid = (py(ya) + py(yb)) / 2; p = p.cubic_bezier_to(px(b), py(yb), px(a), mid, px(b), mid); }
      builders.set(key, { p, lane: c % lanes, dashed });
    }
    const list = [...builders.values()].map(({ p, lane, dashed }) => ({ path: p.build(), lane, dashed }));
    row.paths = { at, list };
    return list;
  }

  // The selected commit's details, laid out (details.js) and kept until something they depend on
  // changes: the commit, its details, the widths, the files' view or a folder closed. index: the
  // commit's row; sizes: the list heights of the panel's rows (an edge, n lines, an edge).
  panelFor() {
    const i = this.index.get(this.selected);
    if (i === undefined || this.state !== "ready") return null;
    const commit = this.commits[i], d = this.details, row = this.rows[i];
    const listW = Math.max(240, (this.width ?? 700) - 2), graphW = this.graphWidth(), view = fileView();
    const leftW = Math.max(160, Math.floor((listW - graphW - PANEL.ICONS - 1) / 2));
    const key = [commit.hash, listW, graphW, view, this.shutRev, this.rowH(), this.pathScale()].join("|"), kept = this.panel;
    if (kept?.key === key && kept.commit === commit && kept.details === d && kept.row === row) return kept;
    const left = leftLines(commit, d, leftW - PANEL.PAD * 2 - 6, PANEL.TEXT);
    const right = d?.error ? [] : !d ? [{ kind: "note", text: "Loading files…" }] : fileRows(d.files, view, this.shut, d.more);
    const n = Math.max(left.length, right.length, ICON_ROWS), line = this.listLine(PANEL.LINE), edge = this.listLine(PANEL.EDGE);
    // The lanes that leave the commit's row at its bottom run on through the panel.
    const through = new Map();
    for (const [, , b, yb, c, dashed] of row.segments) if (yb === 1 && !through.has(b)) through.set(b, { lane: b, color: c, dashed });
    return this.panel = {
      key, commit, details: d, row, index: i, view, left, right, n, sizes: [edge, ...Array(n).fill(line), edge],
      height: this.lineH(PANEL.EDGE) * 2 + this.lineH(PANEL.LINE) * n,
      graphW, leftW, rightX: graphW + leftW + 1, iconsX: listW - PANEL.ICONS,
      lanes: { line: this.panelLanes(through, this.lineH(PANEL.LINE)), edge: this.panelLanes(through, this.lineH(PANEL.EDGE)) },
    };
  }

  // Straight lines down a panel row of height h, one path per color, as lanePaths draws them.
  panelLanes(through, h) {
    const z = this.pathScale(), n = laneColors(theme()).length, x = (lane) => (PAD + lane * LANE + LANE / 2) * z, builders = new Map();
    for (const { lane, color, dashed } of through.values()) {
      const key = dashed ? "-" : String(color % n);
      let p = builders.get(key)?.p ?? (dashed ? PathBuilder.stroke(1.5 * z).dash_array([3 * z, 3 * z]) : PathBuilder.stroke(1.5 * z));
      p = p.move_to(x(lane), 0).line_to(x(lane), h * z);
      builders.set(key, { p, lane: color % n, dashed });
    }
    return [...builders.values()].map(({ p, lane, dashed }) => ({ path: p.build(), lane, dashed }));
  }

  // Row k of the panel under the selected commit: its lanes, then the commit's fields and message
  // (left), its files (right) and the icons (close, tree, list). Rows can't hold handlers, so
  // panelClick matches a click to these columns: their widths come from panelFor.
  panelItem(k, p, t, colors) {
    const edge = k === 0 || k === p.n + 1, h = this.lineH(edge ? PANEL.EDGE : PANEL.LINE);
    const lanes = div().relative().flex_none().w(p.graphW).h(h).overflow_hidden()
      .children((edge ? p.lanes.edge : p.lanes.line).map(({ path, lane, dashed }) =>
        window.paint_path(path, dashed ? t.dim : colors[lane]).absolute().top(0).left(0).size_full()));
    // Lighter lines than the theme's borders: these sit on the darker chrome.
    const box = h_flex().flex_1().min_w(0).h_full().bg(t.chrome).border_color(t.selected);
    const divider = div().w(1).h_full().flex_none().bg(t.selected);
    if (edge) return h_flex().w_full().h(h).flex_none().child(lanes)
      .child(box.when(k === 0, (e) => e.border_t(1)).when(k > 0, (e) => e.border_b(1)).child(div().w(p.leftW).flex_none()).child(divider));
    return h_flex().w_full().h(h).flex_none().text_size(PANEL.TEXT).child(lanes)
      .child(box.child(this.panelText(p.left[k - 1], p, t)).child(divider).child(this.panelFile(p.right[k - 1], p, t)).child(this.panelIcon(k - 1, p, t)));
  }

  panelText(line, p, t) {
    const cell = h_flex().w(p.leftW).flex_none().h_full().px(PANEL.PAD).gap(PANEL.GAP).items_center().overflow_hidden();
    if (!line?.runs.length) return cell;
    const last = line.runs.length - 1;
    return cell.when(Boolean(line.parent || line.changes), (e) => e.cursor_pointer())
      .children(line.runs.map((r, i) => div().whitespace_nowrap().when(i < last, (e) => e.flex_none()).when(i === last, (e) => e.min_w(0).truncate())
        .text_color({ label: t.foreground, link: t.accent, email: t.accent, dim: t.dim, error: t.ansi1, ghost: "#00000000" }[r.kind] ?? t.foreground)
        .when(r.kind === "label" || r.kind === "ghost", (e) => e.font_bold()).when(r.kind === "link", (e) => e.underline())
        .child(r.text)));
  }

  panelFile(row, p, t) {
    const cell = h_flex().flex_1().min_w(0).h_full().pr(6).gap(6).items_center().overflow_hidden();
    if (!row) return cell;
    if (row.kind === "note") return cell.pl(PANEL.PAD).text_color(t.dim).child(row.text);
    const indent = PANEL.PAD - 4 + row.depth * PANEL.INDENT;
    if (row.kind === "folder") return cell.pl(indent).cursor_pointer().hover((s) => s.bg(t.hover))
      .child(svg(icon(row.shut ? "folder" : "folder-open")).size(13).flex_none().text_color(t.muted))
      .child(div().min_w(0).truncate().text_color(t.foreground).child(row.name));
    const f = row.file, open = this.diff?.path === f.path && this.diff?.hash === p.commit.hash;
    const color = f.status === "A" ? t.ansi2 : f.status === "D" || f.status === "U" ? t.ansi1 : t.ansi3;
    return cell.pl(indent).cursor_pointer().when(open, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover))
      .child(svg(icon("file")).size(13).flex_none().text_color(t.dim))
      .child(h_flex().min_w(0).items_center().overflow_hidden()
        .when(Boolean(row.dir), (e) => e.child(div().min_w(0).truncate().text_color(t.dim).child(row.dir)))
        .child(div().flex_none().whitespace_nowrap().text_color(color).when(f.status === "D", (e) => e.line_through()).child(row.name)))
      // Untracked files have no counts (git diff leaves them out): nothing rather than +0 -0.
      .when(Boolean(f.binary), (e) => e.child(div().flex_none().text_color(t.dim).child("(binary)")))
      .when(!f.binary && (f.add > 0 || f.del > 0), (e) => e.child(h_flex().flex_none().gap(4).text_color(t.dim).child("(")
        .child(div().text_color(t.ansi2).child(`+${f.add}`)).child("|").child(div().text_color(t.ansi1).child(`-${f.del}`)).child(")")))
      .child(div().flex_1())
      // A file deleted here has nothing to open; its place stays, so the buttons line up.
      .child(f.status === "D" ? div().w(22).flex_none()
        : div().size(20).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim)
          .hover((s) => s.bg(t.selected).text_color(t.foreground)).child(svg(icon("open")).size(12)));
  }

  panelIcon(at, p, t) {
    const cell = div().w(PANEL.ICONS).h_full().flex_none().flex().items_center().justify_center();
    const spec = [["x", false], ["list-tree", p.view === "tree"], ["list", p.view === "list"]][at];
    if (!spec) return cell;
    const [glyph, on] = spec;
    return cell.child(div().size(20).rounded(5).flex().items_center().justify_center().cursor_pointer()
      .text_color(on ? t.foreground : t.dim).when(on, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .child(svg(icon(glyph)).size(glyph === "x" ? 15 : 13)));
  }

  graphCell(row, commit, colors, t, width) {
    const x = (lane) => PAD + lane * LANE + LANE / 2;
    const color = commit.uncommitted ? t.dim : colors[row.lane % colors.length];
    const dot = div().absolute().left(x(row.lane) - 4).top(this.rowH() / 2 - 4).size(8).rounded(4);
    return div().relative().flex_none().w(width).h(this.rowH()).overflow_hidden()
      .children(this.lanePaths(row, colors.length).map(({ path, lane, dashed }) =>
        window.paint_path(path, dashed ? t.dim : colors[lane]).absolute().top(0).left(0).size_full()))
      // HEAD is a ring, as in Git Graph; uncommitted changes a gray one; a stash a ring round a dot.
      .child(commit.stash ? dot.bg(t.background).border(2).border_color(color).flex().items_center().justify_center().child(div().size(2).rounded(1).bg(color))
        : commit.head || commit.uncommitted ? dot.bg(t.background).border(2).border_color(color) : dot.bg(color));
  }

  label(label, color, t, mono) {
    const current = label.kind === "branch" && label.head;
    const edge = label.kind === "tag" ? t.ansi3 : label.kind === "head" ? t.accent : label.kind === "stash" ? t.muted : color;
    return h_flex().flex_none().w(label.width).h(18).rounded(5).border_1().border_color(edge).overflow_hidden()
      // The row's pointer says a click opens the details: not on a branch's label (see clicked).
      .when(label.kind === "branch" || label.kind === "remote", (e) => e.cursor_default())
      .when(current, (e) => e.bg(color)).when(label.kind === "head", (e) => e.bg(t.accent))
      .children(label.parts.map((part, i) => {
        const fg = current || part.kind === "head" ? t.background : part.kind === "tag" ? t.ansi3 : i > 0 || part.kind === "stash" ? t.muted : t.foreground;
        const glyph = part.kind === "branch" ? (part.head ? "check" : "branch") : part.kind === "tag" ? "tag" : part.kind === "stash" ? "stash" : "cloud";
        return h_flex().w(part.width).h_full().flex_none().px(LABEL.PAD).gap(3).items_center().overflow_hidden()
          .when(i > 0, (e) => e.border_l(1).border_color(edge).bg(current ? t.background + "33" : edge + "1f"))
          .when(Boolean(part.icon), (e) => e.child(svg(icon(glyph)).size(10).flex_none().text_color(fg)))
          .child(div().font_family(mono).text_size(LABEL.FONT).when(current, (e) => e.font_semibold()).text_color(fg).child(part.text));
      }));
  }

  row(i, t, colors, mono, width) {
    const commit = this.commits[i], row = this.rows[i], color = colors[row.lane % colors.length];
    // Merge commits are muted, as Git Graph does by default.
    const fg = commit.uncommitted || commit.stash ? t.muted : commit.parents.length > 1 ? t.dim : t.foreground, found = this.find.mark(commit.hash);
    return h_flex().id(`c-${commit.hash}`).w_full().h(this.rowH()).flex_none().pr(10).gap(LABEL.GAP).items_center().overflow_hidden().cursor_pointer()
      .when(commit.head, (e) => e.bg(color + "14")).when(Boolean(found), (e) => e.bg(t.accent + (found === "current" ? "47" : "1c")))
      .when(this.selected === commit.hash, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover))
      .child(this.graphCell(row, commit, colors, t, width))
      // Labels and description clip together, so many labels never push the fixed columns out.
      .child(h_flex().flex_1().min_w(0).h_full().gap(LABEL.GAP).items_center().overflow_hidden()
        .children(this.labels.get(commit.hash).map((l) => this.label(l, color, t, mono)))
        .child(div().flex_1().min_w(0).truncate().text_color(fg).when(commit.head, (e) => e.font_semibold()).child(commit.subject)))
      // In the hashes' monospace: the UI font's digits differ in width, so the dates wouldn't line up from row to row.
      .child(div().w(this.cols.date).flex_none().text_right().truncate().font_family(mono).text_size(11).text_color(t.dim).child(commit.uncommitted ? "*" : stamp(commit.time)))
      .when(this.wide, (e) => e
        .child(div().w(this.cols.author).flex_none().truncate().text_color(t.muted).child(commit.uncommitted ? "*" : commit.author))
        .child(div().w(this.cols.hash).flex_none().font_family(mono).text_size(11).text_color(t.dim).child(commit.uncommitted ? "*" : commit.hash.slice(0, 8))));
  }

  iconButton(id, glyph, label, tip, active, action, t) {
    return h_flex().id(id).tooltip(label).accessibility_label(label).h(24).px(6).gap(5).flex_none().items_center().rounded(6).text_size(11.5).cursor_pointer()
      .text_color(active ? t.foreground : t.muted).when(active, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action)
      .child(svg(icon(glyph)).size(13).flex_none()).when(Boolean(tip), (e) => e.child(tip));
  }

  header(t) {
    const ready = this.state === "ready" || this.state === "empty", ws = this.workspace;
    const where = this.current ?? (this.head ? `detached at ${this.head.slice(0, 8)}` : null);
    // Opened from the Manygit list: "‹ Manygit" goes back to it, the repository's name
    // drops the same rows down over the graph to switch to another.
    const repo = ws && this.opened ? ws.repos.find((r) => r.path === this.opened) : null;
    const settingsShown = this.state === "workspace" || (this.state === "norepo" && !this.skipped);
    return h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
      .when(!repo, (e) => e.child(div().text_size(13).font_semibold().child(ws ? "Manygit" : "Git")))
      .when(Boolean(repo), (e) => e
        .child(h_flex().id("graph-back").tooltip("Back to repositories").accessibility_label("Back to repositories").h(24).pl(2).pr(6).gap(3).flex_none().items_center().rounded(6).cursor_pointer()
          .hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.back(cx))
          .child(svg(icon("back")).size(14).flex_none().text_color(t.muted)).child(div().text_size(13).font_semibold().child("Manygit")))
        .child(h_flex().id("graph-repository").tooltip("Switch repository").accessibility_label("Switch repository").h(22).px(7).gap(5).min_w(0).items_center().rounded(6).cursor_pointer()
          .bg(this.picking ? t.selected : t.raised).text_color(t.foreground).hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.togglePicker(cx))
          .child(svg(icon("folder")).size(12).flex_none()).child(div().min_w(0).truncate().text_size(11.5).font_semibold().child(repo.name))))
      .when(ready && Boolean(where), (e) => e.child(h_flex().h(22).px(7).gap(5).min_w(0).items_center().rounded(6).bg(t.accent + "26").text_color(t.accent)
        .child(svg(icon(this.current ? "branch" : "commit")).size(12).flex_none()).child(div().min_w(0).truncate().text_size(11.5).font_semibold().child(where))))
      .when(this.state === "workspace", (e) => e.child(div().flex_none().text_size(11.5).text_color(t.dim).child(count(ws.repos.length, "repo"))))
      .child(div().flex_1())
      // A newer release: a dot, and the update window on click.
      .when(Boolean(available()), (e) => e.child(h_flex().id("graph-update").tooltip("View graph update").accessibility_label("View graph update").h(24).px(7).gap(5).flex_none().items_center().rounded(6).text_size(11.5)
        .cursor_pointer().text_color(t.accent).hover((s) => s.bg(t.hover)).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click(() => openUpdate()).child(div().size(6).rounded(3).bg(t.accent)).child("Update Graph")))
      .when(ready && this.remoteNames?.length > 0, (e) => e.child(this.iconButton("graph-fetch", "fetch", "Fetch from remote", this.fetching ? "Fetching…" : null, false, (_e, cx) => this.fetch(cx), t)))
      .when(this.state === "workspace", (e) => {
        const run = this.fetchAll?.root === ws.root ? this.fetchAll : null;
        return e.child(this.iconButton("graph-fetch-all", "fetch", "Fetch all repositories", run ? `Fetching ${run.done}/${run.total}…` : "Fetch all", Boolean(run), (_e, cx) => this.fetchEvery(cx), t));
      })
      .when(this.state !== "nofolder", (e) => e.child(this.iconButton("graph-refresh", "refresh", "Refresh repository data", null, false, (_e, cx) => this.refresh(cx), t)))
      .when(settingsShown, (e) => e.child(this.iconButton("graph-settings", "settings", "Graph settings", null, false, () => this.openSettings(), t)))
      .when(Boolean(this.hides || this.beside) && Boolean(this.root || this.cwd), (e) => e.child(this.iconButton("graph-to-tab", "to-tab", "Move to a tab", null, false, () => this.moveToTab(), t)))
      .when(Boolean(this.hides), (e) => e.child(this.iconButton("graph-hide", "chevron-down", "Hide the graph", null, false, () => this.hide(), t)));
  }

  // Moves the graph out of its section (or its pane beside the terminals, which closes) into a
  // tab of its own beside the agents' tabs, on the repository (or Manygit folder) it shows now.
  // In that tab the Git Graph chip leaves it alone; closing the tab is how it goes away.
  // A tab already open on it (by its name, in this space) is shown instead of a second one.
  moveToTab() {
    const folder = this.root || this.cwd, own = this.beside ? this.ownPane() : null;
    const name = `Git · ${folder.replace(/\/+$/, "").split("/").pop() || folder}`;
    if (this.hides) run("layout.hide", { id: this.hides });
    const space = spaces().find((s) => s.active), graphTabs = new Set(panes().filter((p) => p.mod === "git-graph").map((p) => p.tab));
    const open = space?.tabs.find((t) => t.name === name && graphTabs.has(t.id) && t.id !== this.ownTab);
    if (open) run("tab.select", { id: open.id });
    else run("tab.new", { name, mod: "git-graph", props: { folder, on: this.on ?? null } });
    if (own) run("pane.close", { pane: own });
  }

  // Hides the section (or closes the pane beside the terminals) and gives the keyboard back to
  // the terminal it came from.
  hide() {
    if (this.beside) {
      const own = this.ownPane(), terminals = panes().filter((p) => p.tab === this.ownTab && p.terminal);
      const back = terminals.find((p) => p.pane === this.beside) ?? terminals[0];
      if (own) run("pane.close", { pane: own });
      if (back) run("pane.focus", { pane: back.pane });
      return;
    }
    const pane = focused()?.pane;
    run("layout.hide", { id: this.hides });
    if (pane) run("pane.focus", { pane });
  }

  // A beside copy's own pane: graph-chip opens one graph pane per tab at most.
  ownPane() { return panes().find((p) => p.mod === "git-graph" && p.tab === this.ownTab)?.pane ?? null; }

  openSettings() {
    openOverlay({ mod: "git-graph", kind: "popup", at: "pointer", width: 240, height: 92, props: { role: "settings" } });
  }

  // Manygit's repository pane: grouped by folder, each row its branch, uncommitted
  // changes and how it stands against its upstream. A click opens its graph.
  repoRows(t) {
    const repos = this.workspace.repos, grouped = repos.some((r) => r.group);
    const rows = [];
    let height = 8;
    repos.forEach((r, i) => {
      if (grouped && r.group !== repos[i - 1]?.group) {
        rows.push(div().h(26).flex_none().px(14).pt(9).text_size(11).text_color(t.dim).truncate().child(r.group ? `${r.group}/` : "./"));
        height += 26;
      }
      rows.push(this.repoRow(r, i, grouped, t));
      height += 34;
    });
    return { rows, height };
  }

  workspaceList(t) {
    return v_flex().id(`${this.listId}-repos`).flex_1().min_h(0).py(4).overflow_y_scrollbar().children(this.repoRows(t).rows);
  }

  // The dropdown under the header while a repository is open: at most 260px, scrolling.
  picker(t) {
    const { rows, height } = this.repoRows(t);
    return v_flex().id(`${this.listId}-picker`).h(Math.min(height, 260)).flex_none().py(4).overflow_y_scrollbar()
      .bg(t.raised).border_b(1).border_color(t.border).children(rows);
  }

  // Opening it reads every row again, since the list stopped watching while the graph showed.
  togglePicker(cx) {
    this.picking = !this.picking;
    if (this.picking) {
      const { repos, root } = this.workspace, on = this.on;
      cx.spawn((cx) => pool(repos, 8, (r) => this.readStatus(r.path, on, () => this.workspace?.root !== root, cx)));
    }
    cx.notify();
  }

  // The name with its status right after it, the branch on the right (as PR #2's
  // picker). Under a folder heading the row steps in, to read as inside it.
  repoRow(r, i, indent, t) {
    const st = this.statuses.get(r.path), fetchError = this.fetchErrors.get(r.path), sync = syncOf(st, fetchError), here = r.path === this.opened;
    // ↑ and ↓ as Herdr's Spaces list draws them (ansi2, ansi1); in sync shows nothing.
    const counts = ["ahead", "behind", "diverged"].includes(sync.kind) && !fetchError;
    const color = { loading: t.dim, error: t.ansi1, unpushed: t.ansi1, gone: t.ansi1, local: t.dim }[sync.kind];
    const label = counts || sync.kind === "ok" ? null : fetchError ? sync.text : { unpushed: "not pushed", error: "error" }[sync.kind] ?? sync.text;
    // A failure (reading it, or its last fetch) shows git's words where the branch goes.
    const problem = st?.error ?? fetchError;
    const branch = st && !problem ? (st.detached ? "detached" : st.branch) : null, tag = !problem && tagsShown() && st?.tag;
    return h_flex().id(`graph-repo-${i}`).h(34).flex_none().pl(indent ? 28 : 14).pr(14).gap(10).items_center().cursor_pointer()
      .when(here, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { if (here) { this.picking = false; cx.notify(); } else this.open(r.path, cx); })
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); if (st && !st.error) this.repoMenu(r, cx); })
      .child(div().min_w(0).truncate().text_size(11.5).text_color(here ? t.accent : t.foreground).child(r.name))
      .child(h_flex().flex_none().gap(5).items_center().text_size(11.5)
        .when(st?.dirty > 0, (e) => e.child(h_flex().mr(2).gap(4).items_center().text_color(t.blocked)
          .child(div().size(6).rounded(3).bg(t.blocked)).child(String(st.dirty))))
        .when(counts && st.ahead > 0, (e) => e.child(div().text_color(t.ansi2).child(`\u2191${st.ahead}`)))
        .when(counts && st.behind > 0, (e) => e.child(div().text_color(t.ansi1).child(`\u2193${st.behind}`)))
        .when(Boolean(label), (e) => e.child(div().text_color(color).child(label))))
      .child(div().flex_1())
      // The newest tag, just before the branch (Show tags).
      .when(Boolean(tag), (e) => e.child(h_flex().flex_none().max_w(120).gap(4).items_center().text_color(t.dim)
        .child(svg(icon("tag")).size(11).flex_none()).child(div().min_w(0).truncate().text_size(11).child(tag))))
      .when(Boolean(branch), (e) => e.child(h_flex().flex_none().max_w(200).gap(5).items_center().text_color(t.muted)
        .child(svg(icon("branch")).size(12).flex_none()).child(div().min_w(0).truncate().text_size(11).child(branch))))
      .when(Boolean(problem), (e) => e.child(div().flex_none().max_w(200).truncate().text_size(11).text_color(t.ansi1).child(problem)));
  }


  toolbar(t) {
    const check = (id, text, on, action) => h_flex().id(id).h(24).px(6).gap(6).items_center().rounded(6).cursor_pointer().text_size(11.5).text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(action)
      .child(div().size(13).rounded(3).border_1().border_color(on ? t.accent : t.input).when(on, (e) => e.bg(t.accent)).flex().items_center().justify_center()
        .when(on, (e) => e.child(svg(icon("check")).size(10).text_color(t.accent_foreground))))
      .child(text);
    return h_flex().h(34).flex_none().px(10).gap(8).items_center().border_b(1).border_color(t.border)
      .child(h_flex().min_w(0).gap(2).items_center()
        .child(h_flex().id("graph-branches").tooltip("Choose the branches to show, or type one to switch to").accessibility_label("Choose the branches to show, or type one to switch to").h(24).min_w(0).pl(8).pr(6).gap(6)
          .items_center().rounded(6).border_1().border_color(this.filter ? t.accent : t.border).bg(this.filter ? t.accent + "1f" : t.raised).cursor_pointer()
          .text_size(11.5).text_color(t.foreground).hover((s) => s.bg(t.hover)).on_click(() => this.openBranches())
          .child(svg(icon("branch")).size(12).flex_none().text_color(this.filter ? t.accent : t.muted))
          .child(div().min_w(0).max_w(220).truncate().child(this.branchesLabel()))
          .child(svg(icon("chevron-down")).size(12).flex_none().text_color(t.muted)))
        // With branches picked, one click beside the button shows every branch again.
        .when(Boolean(this.filter), (e) => e.child(h_flex().id("graph-branches-clear").tooltip("Show all branches").accessibility_label("Show all branches")
          .size(24).flex_none().items_center().justify_center().rounded(6).cursor_pointer().text_color(t.muted)
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(() => this.clearBranches())
          .child(svg(icon("x")).size(13)))))
      .child(check("graph-remotes", "Remotes", this.remotes, (_e, cx) => this.setRemotes(cx)))
      .child(check("graph-stashes", "Stashes", stashesShown(), () => setShared("git-graph.stashes", !stashesShown())))
      .child(div().flex_1())
      .child(this.iconButton("graph-find", "search", "Find commits (Cmd+F or Ctrl+F)", null, this.find.open, (_e, cx) => (this.find.open ? this.find.hide(cx) : this.find.show(cx)), t));
  }

  columns(t, width) {
    const head = (text, w) => div().when(w !== undefined, (e) => e.w(w).flex_none()).truncate().child(text);
    const titles = { date: "Date", author: "Author", hash: "Commit" };
    // Handles stand in for the rows' gaps, 1px wider each side.
    const handle = (key) => div().id(`graph-col-${key}`).w(LABEL.GAP + 2).mx(-1).h_full().flex_none().flex().justify_center().cursor_col_resize()
      .on_mouse_down("left", (e, cx) => this.startDrag(key, e, cx))
      .child(div().w(1).h_full().when(this.drag?.key === key, (e) => e.bg(t.accent)))
      .hover((s) => s.bg(t.border));
    return h_flex().h(24).flex_none().pr(10).items_center().border_b(1).border_color(t.border).text_size(11).text_color(t.dim)
      .child(head("Graph", width).pl(PAD)).child(handle("graph")).child(div().flex_1().min_w(0).child("Description"))
      .children(this.trailing().flatMap((k) => [handle(k), head(titles[k], this.cols[k]).when(k === "date", (e) => e.text_right())]));
  }

  list(t, mono) {
    const colors = laneColors(t), width = this.graphWidth(), n = this.commits.length, rows = n + (this.hasMore ? 1 : 0);
    // With a commit selected, its details are rows of the list right under it (panelItem).
    const p = this.selected ? this.panelFor() : null, s = p ? p.index : -1, extra = p ? p.sizes.length : 0, row = this.listRow();
    const sizes = p ? [...Array(s + 1).fill(row), ...p.sizes, ...Array(rows - s - 1).fill(row)] : row;
    // A list index as a commit's index, or (d) a line of the panel.
    const at = (i) => (i <= s ? { c: i } : i <= s + extra ? { d: i - s - 1 } : { c: i - extra });
    const keyOf = (i) => { const a = at(i); return a.d !== undefined ? `d:${a.d}` : this.commits[a.c]?.hash ?? "more"; };
    return div().flex_1().min_h(0).relative()
      .on_mouse_down("left", (e) => {
        const m = e.modifiers ?? {};
        this.press = { x: (e.local_position?.x ?? 0) / this.unit(), count: e.click_count, platform: Boolean(m.platform), control: Boolean(m.control) };
      })
      .child(v_virtual_list(this.listId, rows + extra, sizes, keyOf,
        (range, cx) => {
          // Scrolling to the end loads the next page, as Git Graph does; the row also takes a click.
          if (range.end > n + extra && this.hasMore && !this.loading && this.moreAsked !== this.limit) {
            this.moreAsked = this.limit;
            cx.spawn(async (cx) => this.loadMore(cx));
          }
          return Array.from({ length: range.end - range.start }, (_x, k) => at(range.start + k)).map((a) => a.d !== undefined
            ? this.panelItem(a.d, p, t, colors)
            : a.c < n ? this.row(a.c, t, colors, mono, width)
            : div().id("graph-more").h(this.rowH()).flex_none().px(14).flex().items_center().text_color(t.accent).hover((s) => s.bg(t.hover))
              .child(this.loading ? "Loading more commits…" : `Load ${PAGE} more commits`));
        })
        // Rows of a virtual list can't hold their own handlers: the list reports the row's key.
        .on_item_click((key, cx) => this.clicked(key, cx))
        .on_item_secondary_click((key, e, cx) => this.contextMenu(key, e, cx))
        .track_scroll(this.listScroll)
        .size_full())
      .child(Scrollbar.vertical(this.listId).viewport_from_layout().absolute().inset_0());
  }

  // A file's diff, opened from the details: a strip along the bottom, its top edge dragged for its
  // height (a double-click goes back to the automatic one).
  diffPane(t, mono) {
    const commit = this.commits[this.index.get(this.selected)], diff = this.diff, rows = diff.rows;
    if (!commit) return div();
    const grip = div().id("graph-details-grip").h(6).w_full().flex_none().border_t(1).border_color(t.border).cursor_row_resize()
      .on_mouse_down("left", (e, cx) => this.startDetailDrag(e, cx))
      .hover((s) => s.bg(t.accent));
    const where = commit.uncommitted ? "Uncommitted changes" : commit.stash ? commit.stash : commit.hash.slice(0, 8);
    return v_flex().flex_none().h(this.detailHeight())
      .child(grip)
      .child(h_flex().h(32).flex_none().px(10).gap(8).items_center().border_b(1).border_color(t.border).text_size(11.5)
        .child(svg(icon("file")).size(13).flex_none().text_color(t.dim))
        .child(div().min_w(0).truncate().font_family(mono).text_color(t.foreground).child(diff.path))
        .child(div().flex_none().text_color(t.dim).child(where))
        .child(div().flex_1())
        .child(div().id("graph-diff-close").tooltip("Close the diff (Esc)").accessibility_label("Close the diff").size(22).flex_none().flex().items_center().justify_center()
          .rounded(5).text_color(t.dim).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => { this.diff = null; cx.notify(); }).child(svg(icon("x")).size(14))))
      .child(div().flex_1().min_h(0).relative().font_family(mono).text_size(11)
        .when(!rows, (e) => e.child(div().p(12).text_color(t.dim).child("Loading diff…")))
        .when(Boolean(rows), (e) => e.child(div().id(`${this.diffId}-x`).size_full().overflow_x_scrollbar()
            .child(div().w_full().min_w(diff.width).h_full().child(v_virtual_list(this.diffId, rows.length, DIFF_ROW, (i) => String(i),
              (range) => rows.slice(range.start, range.end).map((r) => this.diffRow(r, t))).size_full())))
          .child(Scrollbar.vertical(this.diffId).viewport_from_layout().absolute().inset_0())));
  }

  diffRow({ kind, number, text }, t) {
    if (kind === "@") return div().w_full().px(12).h(DIFF_ROW).flex_none().truncate().bg(t.raised).text_color(t.dim).child(text);
    return h_flex().w_full().h(DIFF_ROW).flex_none().gap(10).when(kind === "+", (e) => e.bg(t.ansi2 + "18")).when(kind === "-", (e) => e.bg(t.ansi1 + "18"))
      .child(div().w(34).flex_none().text_right().text_color(t.dim).child(number === undefined ? "" : String(number)))
      .child(div().flex_1().min_w(0).truncate().child(text));
  }

  empty(t) {
    const s = this.state, where = tilde(this.cwd, this.on);
    const [glyph, title, body] = s === "nofolder" ? ["folder", "No folder", "Focus a terminal to see the history of the repository it's in."]
      : s === "norepo" && this.skipped ? ["folder", "Not a git repository", `${where ?? "This folder"} isn't a repository, and is too big to search for them. Focus a terminal in a repository, or in a folder that holds some.`]
      : s === "norepo" ? ["folder", "Not a git repository", `${where ?? "This folder"} isn't inside a git repository, and holds none within ${count(depthSetting(), "level")}. Focus a terminal in one, or search deeper in settings.`]
      : s === "empty" ? ["commit", "No commits yet", "Make the first commit and it shows up here."]
      : s === "error" ? ["graph", "Can't read the history", this.error]
      : ["graph", "Loading history…", ""];
    return v_flex().flex_1().min_h(0).items_center().justify_center().gap(10).px(28).pb(40)
      .child(div().size(46).rounded(12).bg(t.raised).border_1().border_color(t.border).flex().items_center().justify_center()
        .child(svg(icon(glyph)).size(22).text_color(s === "error" ? t.ansi1 : t.muted)))
      .child(div().text_size(14).font_semibold().text_color(t.foreground).child(title))
      .when(Boolean(body), (e) => e.child(div().max_w(280).text_center().text_size(12).text_color(t.muted).child(body)));
  }

  render(cx) {
    if (this.key() !== this.context) this.refresh(cx);
    // A copy in a tab of its own (Move to a tab) or beside the terminals learns its tab on its
    // first frame, which is when that tab is shown; the one in a tab of its own takes the
    // keyboard then (one beside them gets it from graph-chip's focus).
    if ((this.folder || this.beside) && this.ownTab === undefined) {
      this.ownTab = focused()?.tab ?? null;
      if (this.folder) this.takeKeyboard(cx);
    }
    const changed = shared("git-graph.changed");
    const savedCols = shared("git-graph.columns"), seen = JSON.stringify(savedCols ?? null);
    if (!this.drag && seen !== this.seenCols) { this.seenCols = seen; this.cols = withDefaults(savedCols); }
    const savedDetail = Number(shared("git-graph.details")) || 0;
    if (!this.drag && savedDetail !== this.seenDetail) { this.seenDetail = savedDetail; this.detail = savedDetail; }
    const fetched = shared("git-graph.fetched");
    if (fetched?.at !== this.seenFetched) { this.seenFetched = fetched?.at; if (fetched?.root) this.fetchErrors.delete(fetched.root); }
    // After an action (here, or from a Manygit row's menu) the graph or the list reads again.
    if (changed !== this.seenChange) { this.seenChange = changed; if (this.root || this.state === "workspace") this.refresh(cx); }
    // New settings: a depth searches again, tags read every row again.
    const setting = `${depthSetting()} ${tagsShown()}`;
    if (setting !== this.seenSetting) { const first = this.seenSetting === undefined; this.seenSetting = setting; if (!first && !this.opened) this.refresh(cx); }
    // The Branches dropdown saved new picks for this repository: walk the history again from its top.
    const picks = this.root ? `${pickKey(this.root, this.on)}\0${JSON.stringify(picksOn(this.on)(this.root))}` : null;
    if (picks !== this.seenPicks) {
      const same = this.seenPicks?.startsWith(`${pickKey(this.root, this.on)}\0`);
      this.seenPicks = picks;
      if (same) { this.limit = PAGE; this.refresh(cx); }
    }
    // Stashes are read with the history either way: the box only lays the rows out again.
    const stashes = stashesShown();
    if (stashes !== this.seenStashes) { const first = this.seenStashes === undefined; this.seenStashes = stashes; if (!first && this.root) this.build(); }
    const t = theme(), mono = settings().font_family ?? "JetBrains Mono", ready = this.state === "ready";
    return v_flex().id("git-graph").size_full().min_h(0).rounded(paneFrame(layout())?.radius ?? 0).overflow_hidden().bg(t.background).border_1().border_color(t.border)
      .text_color(t.foreground).text_size(12.5).track_focus(this.handle)
      .on_mouse_move((e, cx) => this.moveDrag(e, cx))
      .on_mouse_up("left", (_e, cx) => this.endDrag(cx))
      .on_hover((hovered, cx) => { if (!hovered) this.endDrag(cx); })
      .on_key_down((e, cx) => {
        const m = e.modifiers;
        if (e.key === "f" && (m.platform || m.control) && !m.alt && ready) { this.find.show(cx); cx.stop_propagation(); return; }
        if (e.key === "escape" && this.find.open && ready) { this.find.hide(cx); cx.stop_propagation(); return; }
        if ((e.key === "up" || e.key === "down") && ready && !this.find.typing && !m.platform && !m.control && !m.alt && !m.shift) {
          this.step(e.key === "up" ? -1 : 1, cx); cx.stop_propagation(); return;
        }
        if (e.key !== "escape" || !(this.selected || this.opened)) return;
        // Esc closes the dropdown, a diff, then the details, then goes back to the Manygit list.
        if (this.picking) this.picking = false; else if (this.diff) this.diff = null; else if (this.selected) this.closeDetails(cx); else this.back(cx);
        cx.stop_propagation(); cx.notify();
      })
      .on_size_change((size, cx) => {
        const width = size.width / this.unit(), wide = width >= 600, graphMax = Math.max(60, Math.round(width * 0.4));
        // The details wrap to the width, and the diff strip fills what the history leaves, so it needs the height too.
        const height = size.height / this.unit(), resized = (height !== this.height || width !== this.width) && Boolean(this.selected);
        this.width = width; this.height = height;
        if (wide !== this.wide || graphMax !== this.graphMax || resized) { this.wide = wide; this.graphMax = graphMax; cx.notify(); }
      })
      .child(this.header(t))
      .when(this.state === "workspace", (e) => e.child(this.workspaceList(t)))
      .when(Boolean(this.picking && this.workspace && this.opened), (e) => e.child(this.picker(t)))
      .when(ready, (e) => e.child(this.toolbar(t)).when(this.find.open, (el) => el.child(this.find.bar(t))).child(this.columns(t, this.graphWidth())).child(this.list(t, mono))
        .when(Boolean(this.selected && this.diff), (el) => el.child(this.diffPane(t, mono))))
      .when(!ready && this.state !== "workspace", (e) => e.child(this.empty(t)));
  }
}

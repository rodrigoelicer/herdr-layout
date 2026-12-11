// The right drawer's Changes: Cursor's Source Control on herdr's Changes panel. Staged and
// unstaged files in two lists, each file (and each list) staged, unstaged or discarded, and the
// commit box. Clicking a file shows its diff in the space's diff tab (diff.js).
import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Scrollbar } from "gpui-base";
import { spaces, panes, focused, shared, setShared, exec, watchFolder, theme, window, layout, run, openOverlay, nextCommand } from "herdr";
import { READ, LITERAL, icon, requestDiff, diffRequest, diffTitle } from "./common.js";

// The file icons files-edit shares on globalThis (mods/files-edit/icons.js), since a mod can't
// import another mod's files. Null until files-edit starts; its iconPath answers null until
// the icons are read, and the plain icon shows meanwhile.
const fileIcons = () => globalThis[Symbol.for("herdr.fileIcons.v1")]?.api ?? null;

// The panels share data in one VM, but their host tasks belong to separate copies.
const scans = globalThis[Symbol.for("herdr.repoStatus.v2")] ??= new Map();

async function repoStatus(root, on, { after, visiting, urgent, allowInactive }, cx, current) {
  const repo = JSON.stringify([on, root]), now = Date.now();
  for (const [key, scan] of scans) {
    if (scan.pollAt <= now || (!scan.pollAt && scan.task.is_done())) scans.delete(key);
  }
  while (current()) {
    let scan = scans.get(repo);
    const pending = scan && !scan.pollAt && !scan.task.is_done();
    const reusable = scan?.status?.code === 0 && Date.now() < scan.pollAt
      && (scan.started >= after || (!urgent && Date.now() < scan.watchAt));
    if (!reusable && (!pending || (visiting && scan.started !== undefined && scan.started < after))) {
      if (!allowInactive && window()?.active === false) return null;
      const next = {};
      next.task = cx.spawn(async cx => {
        await cx.sleep(25); // Let both listeners for a watch batch join before starting Git.
        if (!allowInactive && window()?.active === false) return;
        next.started = Date.now();
        try {
          next.status = await exec("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"], { cwd: root, on });
        } catch (error) {
          next.error = error;
        } finally {
          const finished = Date.now(), duration = finished - next.started;
          const delay = duration < 500 ? 0 : Math.min(60000, 5 * duration);
          next.watchAt = finished + delay;
          next.pollAt = finished + Math.max(10000, delay);
          if (next.status?.code !== 0 && scans.get(repo) === next) scans.delete(repo);
        }
      });
      scans.set(repo, next);
      scan = next;
    }
    // Resume through our own host task, so another copy's close cannot cancel our follow-up work.
    while (current() && !scan.pollAt && !scan.task.is_done()) await cx.sleep(50);
    if (!current()) return null;
    if (!scan.pollAt) continue; // The scanning copy closed or reloaded.
    return scan;
  }
  return null;
}

// A mod pane has no folder. One beside terminals reads its tab's terminal; a file tab (the
// files-edit mod records each editor's pane and the folder its file was opened from in
// shared "files-edit.slots") reads that folder; any other (a diff tab) reads the repo of the
// space's last diff, else the folder last shown in this same space, else where the space is:
// asleep (only its Home tab, mods/space-home), where its first terminal last was, else the
// folder it was made in (since spaces-tree's Cmd-N, often home).
// Never a folder from another space: Stage all, Commit and Discard all act on what this returns.
function location(last) {
  const space = spaces().find((s) => s.active), f = focused(), all = panes();
  let pane = f?.pane ? all.find(p => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  if (pane && !pane.terminal) {
    const terminal = all.find(p => p.tab === pane.tab && p.terminal);
    if (!terminal) {
      const editor = Object.values(shared("files-edit.slots") ?? {}).find(e => e?.pane === pane.pane);
      const folder = editor?.root || editor?.file?.replace(/[\\/][^\\/]*$/, "");
      if (folder) return { cwd: folder, on, space: space?.id };
      const diff = space ? diffRequest(space.id) : null;
      if (diff?.root) return { cwd: diff.root, on: diff.on ?? null, space: space.id };
      if (last && last.space === space?.id) return last;
    }
    pane = terminal ?? null;
  }
  return { cwd: pane?.cwd || f?.cwd || shared("space-home.spaces")?.[space?.id]?.place || space?.folder, on, space: space?.id };
}

// git answers with the nearest `.git` up the tree, so a stray one (left in the home or desktop
// folder) claims every folder below it. A repository is shown only from a folder that is part of
// it: its top, or one it has files in, committed or staged. From any other the panel reads as in
// a folder without git. (A space's `folder` can't tell: it is where the space's new terminals
// start, not where its work is.) True outside any repository: the caller's own read says so.
async function belongs(cwd, on) {
  const read = (args) => exec("git", args, { cwd, on });
  const [prefix, tree] = await Promise.all([read(["rev-parse", "--show-prefix"]), read(["rev-parse", "-q", "--verify", "HEAD:./"])]);
  if (prefix.code !== 0 || !prefix.stdout.trim() || tree.code === 0) return true;
  // Not in the last commit: only files staged here are left to list.
  const staged = await read([...READ, "ls-files", "-z", "--", "."]);
  return staged.code !== 0 || Boolean(staged.stdout);
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
// Files named in a confirm dialog, one per line ("deleted" marks an untracked file), the
// rest counted; the dialog's height is fixed when it opens, so it grows with the list.
const LISTED = 12;
const listed = (files) => [...files.slice(0, LISTED).map((f) => `  ${f.path}${f.fresh ? "  (deleted)" : ""}`),
  ...(files.length > LISTED ? [`  and ${files.length - LISTED} more`] : [])].join("\n");
const dialogHeight = (n) => Math.min(190 + 19 * (Math.min(n, LISTED) + (n > LISTED ? 1 : 0)), 460);
// One git call per 200 paths keeps "Stage all" on a big tree under the argument limit.
const chunks = (list, size = 200) => Array.from({ length: Math.ceil(list.length / size) }, (_x, i) => list.slice(i * size, (i + 1) * size));

// `git status` XY split into Cursor's two lists, with its letters: M modified,
// A added, D deleted, U untracked, ! conflicted. A file changed again after
// staging is in both lists.
function sections(entries) {
  const staged = [], changes = [];
  for (const entry of entries) {
    const x = entry[0], y = entry[1], path = entry.slice(3), xy = x + y;
    if (xy.includes("U") || xy === "AA" || xy === "DD") changes.push({ path, status: "!", conflict: true });
    else if (xy === "??") changes.push({ path, status: "U", fresh: true });
    else {
      if (x !== " ") staged.push({ path, status: x === "A" ? "A" : x === "D" ? "D" : "M" });
      if (y !== " ") changes.push({ path, status: y === "D" ? "D" : "M" });
    }
  }
  return { staged, changes };
}

function numstat(result) {
  const stats = {};
  if (!result) return stats;
  if (result.code !== 0) throw new Error(result.stderr);
  for (const entry of result.stdout.split("\0")) {
    const [a, d, ...parts] = entry.split("\t");
    if (parts.length) stats[parts.join("\t")] = { add: Number(a) || 0, del: Number(d) || 0, binary: a === "-" };
  }
  return stats;
}

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// Git Changes is one of the right drawer's tools (the rail mod picks them): this block is at
// 0 px while another tool is picked, and the drawer too while closed. Out of sight it still reads
// the repo, for the count on the rail (COUNT, the number of changed files, written only when it
// changes: every write redraws every mod), but only `git status`: the branch and each file's
// line counts are read once it shows again.
const BLOCK = "drawer-changes", DRAWER = "drawer", COUNT = "git-changes.count";
const px = (id) => find(layout(), id)?.size?.px;
const hidden = () => px(BLOCK) === 0 || px(DRAWER) === 0;

// The space's diff tab: the one git-changes pane among its tabs.
function diffPane(space) {
  const tabs = new Set((space?.tabs ?? []).map((t) => t.id));
  return panes().find((p) => p.mod === "git-changes" && tabs.has(p.tab)) ?? null;
}

export class ChangesList {
  init(cx) {
    this.files = []; this.message = ""; this.handle = cx.focus_handle();
    // Redraws once files-edit has read the file icons (it may start after this mod).
    cx.spawn(async (cx) => { for (let i = 0; i < 100 && !fileIcons()?.ready(); i++) await cx.sleep(300); cx.notify(); });
    // The folder last shown, so a diff tab focused after a restart still has one.
    try { this.here = JSON.parse(localStorage.getItem("here") ?? "null") ?? undefined; } catch { this.here = undefined; }
    // Unsent commit messages, by "<machine>\0<repo root>": moving to another folder (a click on a
    // file opens its diff tab, another space) empties the box, and coming back to the repository
    // brings its message back, also after a restart.
    try { this.messages = JSON.parse(localStorage.getItem("messages") ?? "{}") ?? {}; } catch { this.messages = {}; }
    this.input = InputState.new({ placeholder: "Commit message" });
    this.input.on("change", (_e, cx) => {
      const hadMessage = Boolean(this.message.trim());
      this.message = this.input.value();
      this.keepMessage();
      if (hadMessage !== Boolean(this.message.trim())) cx.notify();
    });
    this.input.on("submit", (_e, cx) => this.commit(cx));
    this.input.on("focus", (_e, cx) => { this.typing = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.typing = false; cx.notify(); });
    // "git-changes.discard" and "git-changes.stage-all" answer the confirm dialogs; "git-changes.reveal" (Git Graph's
    // Open Changes) opens the drawer on Changes.
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "discard") this.discardConfirmed(cx);
        else if (command === "stage-all") this.stageAllConfirmed(cx);
        else if (command === "reveal") run("rail.changes");
        cx.notify();
      }
    });
    this.refresh(cx);
    cx.timer.every(500, cx => this.refreshIfDue(cx));
  }

  location() { return this.here = location(this.here); }

  key() { return JSON.stringify(this.location()); }

  refreshIfDue(cx) {
    const active = window()?.active !== false, context = this.context;
    const refocused = active && this.windowActive === false;
    this.windowActive = active;
    if (!context) return;
    if (refocused && (context.dirtyAt || !context.watch)) context.catchUp = true;
    if (this.partial && !hidden()) context.catchUp = true;
    if (!active || this.loading || this.busy) return;
    const now = Date.now();
    if (context.catchUp || (context.dirtyAt && now >= context.watchAt) || now >= context.pollAt) this.refresh(cx);
  }

  watch(root, context, cx) {
    if (context.on || context.watch?.root === root) return;
    context.watch?.pending?.cancel();
    const watch = { root };
    context.watch = watch;
    cx.spawn(async cx => {
      try {
        while (this.context === context && context.watch === watch) {
          watch.pending = watchFolder(root);
          const paths = await watch.pending;
          if (paths.length && context.watch === watch && this.current(context)) {
            context.dirtyAt = Date.now() + 1;
            this.refreshIfDue(cx);
          }
        }
      } catch {
        if (context.watch === watch) context.watch = null;
      }
    });
  }

  keepMessage() {
    if (!this.root) return;
    const key = `${this.on ?? ""}\0${this.root}`;
    if (this.message.trim()) this.messages[key] = this.message; else delete this.messages[key];
    try { localStorage.setItem("messages", JSON.stringify(this.messages)); } catch { /* kept until Herdr quits */ }
  }

  // One visit to a folder: results from an earlier visit to the same folder are stale too.
  current(context) {
    return this.context === context && this.key() === context.key;
  }

  refresh(cx, force = false) {
    const { cwd, on } = this.location(), next = this.key();
    const visiting = next !== this.context?.key;
    if (visiting) {
      this.context?.watch?.pending?.cancel();
      this.context = { key: next, on, dirtyAt: 0 }; this.root = null; this.files = []; this.open = null;
      this.message = ""; this.input.set_value(""); this.error = null; this.note = null; this.limited = false;
      this.loading = false; this.pendingDiscard = null; this.pendingStage = null; this.branch = null;
      try { localStorage.setItem("here", JSON.stringify(this.here)); } catch { /* a restart starts from the space's folder */ }
    }
    // A load left behind in another folder (a slow git, a read that never ends) must not hold this one.
    const context = this.context;
    const now = Date.now();
    if (!cwd) {
      context.catchUp = false;
      context.dirtyAt = 0;
      context.pollAt = now + 10000;
      return;
    }
    if (this.loading || this.busy) return;
    if (force || (context.catchUp && !context.dirtyAt)) context.dirtyAt = now + 1;
    const request = {
      after: visiting ? now + 1 : context.dirtyAt || (context.lastStatus ?? -1) + 1,
      visiting,
      urgent: force || visiting || context.catchUp,
      allowInactive: force || visiting,
    };
    context.catchUp = false;
    context.pollAt = context.watchAt = now + 10000;
    this.loading = true;
    cx.spawn(async (cx) => {
      try {
        this.partial = false;
        const [top, mine] = await Promise.all([exec("git", ["rev-parse", "--show-toplevel"], { cwd, on }), belongs(cwd, on)]);
        if (!this.current(context)) return;
        if (top.code !== 0 || !mine) { this.root = null; this.files = []; this.open = null; this.error = "Not a git repository"; return; }
        const root = top.stdout.trim(), git = (args) => exec("git", [...READ, ...args], { cwd: root, on });
        this.watch(root, context, cx);
        const scan = await repoStatus(root, on, request, cx, () => this.context === context);
        if (!scan || !this.current(context)) return;
        const { status, started, pollAt, watchAt } = scan;
        context.lastStatus = started;
        context.pollAt = pollAt;
        context.watchAt = watchAt;
        // A failed scan still answers the edit that asked for it: retrying at once would spin.
        if (context.dirtyAt <= started) context.dirtyAt = 0;
        if (scan.error) throw scan.error;
        if (status.code !== 0) throw new Error(status.stderr);
        if (request.urgent && request.after > started) context.catchUp = true;
        const entries = status.stdout.split("\0").filter(Boolean), shown = entries.slice(0, 1000);
        const { staged, changes } = sections(shown);
        this.partial = hidden();
        if (this.partial) { this.counted = new Set([...staged, ...changes].map((f) => f.path)).size; return; }
        const hasHead = (await git(["rev-parse", "--verify", "-q", "HEAD"])).code === 0;
        // The branch, or the commit a detached HEAD is on.
        let branch = (await git(["branch", "--show-current"])).stdout.trim();
        if (!branch && hasHead) branch = `detached at ${(await git(["rev-parse", "--short", "HEAD"])).stdout.trim()}`;
        // Staged: HEAD (or nothing yet) to the index. Unstaged: the index to the working tree.
        const stagedStats = numstat(staged.length ? await git(["diff", "--cached", "--numstat", "-z", "--no-renames"]) : null);
        const changeStats = numstat(changes.some((f) => !f.fresh) ? await git(["diff", "--numstat", "-z", "--no-renames"]) : null);
        const files = [
          ...staged.map((f) => ({ ...f, section: "staged", key: `staged:${f.path}`, add: 0, del: 0, ...stagedStats[f.path] })),
          ...changes.map((f) => ({ ...f, section: "changes", key: `changes:${f.path}`, add: 0, del: 0, ...changeStats[f.path] })),
        ];
        if (!this.current(context)) return;
        this.root = root; this.on = on; this.hasHead = hasHead; this.branch = branch || null; this.files = files; this.limited = entries.length > 1000; this.error = null;
        const kept = this.messages[`${on ?? ""}\0${root}`] ?? "";
        if (kept && !this.message.trim()) { this.message = kept; this.input.set_value(kept); }
        this.follow();
      } catch (e) { if (this.current(context)) this.error = String(e); }
      finally {
        if (this.context === context) {
          this.loading = false;
          const count = this.partial ? this.counted : new Set(this.files.map((f) => f.path)).size;
          if (shared(COUNT) !== count) setShared(COUNT, count);
        }
        cx.notify();
      }
    });
  }

  // After each read the diff tab shows the open file again: changed, moved between the
  // lists (staging it keeps it open), or gone (committed or discarded).
  follow() {
    if (!this.open) return;
    const space = spaces().find((s) => s.active), pane = diffPane(space);
    if (!pane) return;
    const path = this.open.slice(this.open.indexOf(":") + 1);
    const file = this.files.find((f) => f.key === this.open) ?? this.files.find((f) => f.path === path);
    if (file) { this.open = file.key; this.showDiff(file, false); }
    else requestDiff(space.id, { root: this.root, on: this.on, path, section: this.open.slice(0, this.open.indexOf(":")), gone: true });
  }

  // Shows a file's diff in the space's diff tab, opening one the first time.
  showDiff(file, select) {
    const space = spaces().find((s) => s.active);
    if (!space || !this.root) return;
    const request = { root: this.root, on: this.on, path: file.path, section: file.section, fresh: Boolean(file.fresh), binary: Boolean(file.binary), add: file.add, del: file.del };
    requestDiff(space.id, request);
    const pane = diffPane(space), name = diffTitle(request);
    if (!pane) {
      run("tab.new", { name, mod: "git-changes", props: { space: space.id } });
      const made = diffPane(spaces().find((s) => s.id === space.id));
      if (made) run("pane.rename", { pane: made.pane, name });
      return;
    }
    if (select) run("tab.select", { id: pane.tab });
    const tab = space.tabs.find((t) => t.id === pane.tab);
    if (tab && tab.name !== name) run("tab.rename", { id: pane.tab, name });
    if (pane.name !== name) run("pane.rename", { pane: pane.pane, name });
  }

  pick(file, cx) {
    this.open = file.key; this.note = null;
    this.showDiff(file, true);
    cx.notify();
  }

  // Runs git calls in order (paths as literal paths), then reads the repository again.
  // Not for commit: git hands --literal-pathspecs to hooks as GIT_LITERAL_PATHSPECS=1, so a
  // pre-commit hook's own `-- '*.py'` would match nothing and pass. Up to 10 minutes each
  // (exec's limit; its default 30 s cut slow pre-commit hooks off).
  act(calls, failure, cx, after) {
    if (!this.root || this.busy || this.context?.key !== this.key() || !calls.length) return;
    const root = this.root, on = this.on, context = this.context;
    this.busy = true; this.note = null;
    cx.spawn(async (cx) => {
      try {
        for (const args of calls) {
          const r = await exec("git", [...(args[0] === "commit" ? [] : LITERAL), ...args], { cwd: root, on, timeout: 600000 });
          if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim());
        }
        if (this.current(context)) after?.();
      } catch (e) { if (this.current(context)) this.note = `${failure}: ${e?.message ?? e}`; }
      finally { this.busy = false; context.catchUp = true; this.refresh(cx, true); cx.notify(); }
    });
    cx.notify();
  }

  // `git add` stages a deletion too, and marks a conflict resolved.
  stage(files, cx) { this.act(chunks(files.map((f) => f.path)).map((paths) => ["add", "--", ...paths]), "Stage failed", cx); }
  // With a conflict among the changes it asks first: staging marks a conflicted file
  // resolved, conflict markers and all.
  stageAll(cx) {
    const conflicts = this.files.filter((f) => f.conflict);
    if (!conflicts.length) { this.act([["add", "-A"]], "Stage failed", cx); return; }
    if (this.busy) return;
    this.pendingStage = { context: this.context };
    const title = conflicts.length === 1 ? "Stage a conflicted file?" : `Stage ${plural(conflicts.length, "conflicted file")}?`;
    const detail = `${this.where()}Staging all changes marks ${conflicts.length === 1 ? "this file" : "these files"} resolved, conflict markers and all:\n${listed(conflicts)}`;
    openOverlay({ mod: "confirm", kind: "dialog", width: 440, height: dialogHeight(conflicts.length), props: { title, detail, command: { name: "git-changes.stage-all" } } });
  }

  stageAllConfirmed(cx) {
    const pending = this.pendingStage;
    this.pendingStage = null;
    if (pending && this.current(pending.context)) this.act([["add", "-A"]], "Stage failed", cx);
  }

  // Before the first commit there's no HEAD to reset to: the index entry is removed instead.
  unstage(files, cx) {
    const paths = chunks(files.map((f) => f.path));
    this.act(paths.map((p) => this.hasHead ? ["restore", "--staged", "--", ...p] : ["rm", "--cached", "-q", "--", ...p]), "Unstage failed", cx);
  }
  // The Staged list's files, by path. Never a bare `git reset`: it also ends a merge,
  // cherry-pick or revert in progress, and a conflicted file would lose its conflict.
  unstageAll(cx) { this.unstage(this.files.filter((f) => f.section === "staged"), cx); }

  // "In <repo> (<branch>): ", so a dialog says which repository it acts on.
  where() {
    const repo = this.root?.split(/[\\/]/).pop();
    return repo ? `In ${repo}${this.branch ? ` (${this.branch})` : ""}: ` : "";
  }

  // Discard asks first, in Herdr's confirm dialog: a tracked file goes back to its
  // staged (or committed) version, an untracked one is deleted. Staged changes stay.
  askDiscard(files) {
    const list = files.filter((f) => !f.conflict);
    if (!list.length || this.busy) return;
    this.pendingDiscard = { context: this.context, files: list };
    const fresh = list.filter((f) => f.fresh).length, one = list.length === 1 ? list[0] : null;
    const title = one ? (one.fresh ? "Delete this file?" : "Discard changes?") : "Discard all changes?";
    const detail = this.where() + (one
      ? `${one.fresh ? `${one.path} is untracked, so discarding it deletes it.` : `The unstaged changes to ${one.path} will be lost.`} This can't be undone.`
      : `The unstaged changes to ${plural(list.length - fresh, "file")} will be lost${fresh ? `, and ${plural(fresh, "untracked file")} will be deleted` : ""}. Staged changes stay. This can't be undone.\n${listed(list)}`);
    openOverlay({ mod: "confirm", kind: "dialog", width: 440, height: one ? 190 : dialogHeight(list.length), props: { title, detail, command: { name: "git-changes.discard" } } });
  }

  discardConfirmed(cx) {
    const pending = this.pendingDiscard;
    this.pendingDiscard = null;
    if (!pending || !this.current(pending.context)) return;
    const tracked = pending.files.filter((f) => !f.fresh).map((f) => f.path), untracked = pending.files.filter((f) => f.fresh).map((f) => f.path);
    this.act([...chunks(tracked).map((p) => ["restore", "--", ...p]), ...chunks(untracked).map((p) => ["clean", "-f", "-q", "--", ...p])], "Discard failed", cx);
  }

  // Commits the staged files only: with nothing staged there is nothing to commit.
  commit(cx) {
    const message = this.message.trim();
    if (!message || !this.files.some((f) => f.section === "staged")) return;
    this.act([["commit", "-m", message]], "Commit failed", cx, () => { this.message = ""; this.input.set_value(""); this.keepMessage(); });
  }

  iconButton(id, glyph, label, action, t) {
    return div().id(id).tooltip(label).accessibility_label(label).size(22).flex_none().flex().items_center().justify_center().rounded(5)
      .text_color(this.busy ? t.dim : t.muted).when(!this.busy, (e) => e.cursor_pointer().hover((s) => s.bg(t.selected).text_color(t.foreground)))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); if (!this.busy) action(cx); })
      .child(svg(icon(glyph)).size(14));
  }

  sectionHeader(id, title, count, buttons, t) {
    return h_flex().id(id).h(26).flex_none().px(6).gap(6).items_center().text_size(11).text_color(t.muted)
      .on_hover((on, cx) => { this.hovered = on ? id : this.hovered === id ? null : this.hovered; cx.notify(); })
      .child(div().font_semibold().child(title))
      .child(div().px(6).rounded(8).bg(t.raised).text_size(10.5).text_color(t.muted).child(String(count)))
      .child(div().flex_1()).when(this.hovered === id, (e) => e.children(buttons));
  }

  // A file's actions show while the pointer is on it; otherwise its line counts do.
  fileRow(f, t) {
    const parts = f.path.split("/"), name = parts.pop(), hovered = this.hovered === f.key;
    const icons = fileIcons(), fileIcon = icons?.iconPath(name, { light: icons.isLight(t.chrome) });
    const color = f.status === "A" || f.status === "U" ? t.ansi2 : f.status === "D" || f.status === "!" ? t.ansi1 : t.blocked;
    const buttons = f.section === "staged"
      ? [this.iconButton(`unstage-${f.key}`, "minus", "Unstage", (cx) => this.unstage([f], cx), t)]
      : [...(f.conflict ? [] : [this.iconButton(`discard-${f.key}`, "undo", f.fresh ? "Delete file" : "Discard changes", () => this.askDiscard([f]), t)]),
        this.iconButton(`stage-${f.key}`, "plus", f.conflict ? "Mark resolved" : "Stage", (cx) => this.stage([f], cx), t)];
    return h_flex().id(`change-${f.key}`).h(26).flex_none().pl(6).pr(4).gap(6).items_center().rounded(6).cursor_pointer()
      .when(this.open === f.key, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover))
      .on_hover((on, cx) => { this.hovered = on ? f.key : this.hovered === f.key ? null : this.hovered; cx.notify(); })
      .on_click((_e, cx) => this.pick(f, cx))
      // Dragged onto a terminal, its path is typed there (quoted, no Enter): into Claude's prompt.
      .when(f.status !== "D" && Boolean(this.root), (e) => e.drag_paths([`${this.root}/${f.path}`], { on: this.on ?? null }))
      .child(div().w(12).flex_none().text_size(11).text_color(color).child(f.status))
      .when(Boolean(fileIcon), (e) => e.child(image(fileIcon).size(16).flex_none()))
      .child(h_flex().flex_1().min_w(0).gap(6).items_center()
        .child(div().flex_none().max_w(170).truncate().child(name))
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(parts.join("/"))))
      .when(!hovered && f.add > 0, (e) => e.child(div().flex_none().text_size(11).text_color(t.ansi2).child(`+${f.add}`)))
      .when(!hovered && f.del > 0, (e) => e.child(div().flex_none().text_size(11).text_color(t.ansi1).child(`−${f.del}`)))
      .when(hovered, (e) => e.child(h_flex().flex_none().gap(1).children(buttons)));
  }

  render(cx) {
    if (this.key() !== this.context?.key) this.refresh(cx);
    else this.refreshIfDue(cx);
    const t = theme();
    const panel = v_flex().id("changes").size_full().min_h(0).bg(t.chrome).text_color(t.foreground).text_size(13).track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "escape" && this.typing) { this.typing = false; this.handle.focus(); cx.stop_propagation(); cx.notify(); }
      });
    if (hidden()) return panel;
    const add = this.files.reduce((n, f) => n + f.add, 0), del = this.files.reduce((n, f) => n + f.del, 0);
    // The repo and branch the lists show (they follow the focused terminal).
    const head = h_flex().id("changes-head").px(14).h(26).flex_none().items_center().gap(6).text_size(11).text_color(t.dim)
      .child(div().id("changes-repo").flex_1().min_w(0).truncate()
        .when(Boolean(this.root), (e) => e.tooltip(this.root).child(`${this.root.split(/[\\/]/).pop()}${this.branch ? ` · ${this.branch}` : ""}`)))
      .when(add > 0, (e) => e.child(div().text_color(t.ansi2).child(`+${add}`)))
      .when(del > 0, (e) => e.child(div().text_color(t.ansi1).child(`−${del}`)));
    const staged = this.files.filter((f) => f.section === "staged"), changes = this.files.filter((f) => f.section === "changes");
    const enabled = Boolean(this.message.trim() && this.root && !this.busy && staged.length);
    const rows = [
      ...(staged.length ? [this.sectionHeader("head-staged", "Staged", staged.length, [this.iconButton("unstage-all", "minus", "Unstage all", (cx) => this.unstageAll(cx), t)], t), ...staged.map((f) => this.fileRow(f, t))] : []),
      ...(changes.length ? [this.sectionHeader("head-changes", "Changes", changes.length, [
        ...(changes.some((f) => !f.conflict) ? [this.iconButton("discard-all", "undo", "Discard all changes", () => this.askDiscard(changes), t)] : []),
        this.iconButton("stage-all", "plus", "Stage all changes", (cx) => this.stageAll(cx), t)], t), ...changes.map((f) => this.fileRow(f, t))] : []),
    ];
    return panel.child(head)
      // overflow_y_scrollbar() wraps the list, so its flex sizing never reached the panel's layout.
      .child(div().flex_1().min_h(0).relative()
        .child(v_flex().id("changes-list").absolute().inset_0().overflow_y_scroll().px(8).pb(4).children(rows)
          .when(!this.files.length, (e) => e.child(div().px(6).py(4).text_size(12).text_color(t.dim).child(this.error || (this.loading ? "Loading changes…" : this.root ? "No uncommitted changes" : "No folder")))))
        .child(Scrollbar.vertical("changes-list").absolute().inset_0()))
      .when(this.limited, el => el.child(div().px(14).py(4).text_size(11).text_color(t.dim).child("Showing the first 1,000 changed files")))
      .when(Boolean(this.note), (e) => e.child(div().px(14).pb(6).text_size(11).text_color(t.ansi1).child(this.note)))
      .child(h_flex().flex_none().px(8).pt(6).pb(8).gap(6)
        .child(div().id("commit-message").flex_1().min_w(0).h(30).px(8).flex().items_center().rounded(7).bg(t.background).border_1().border_color(this.typing ? t.accent : t.border).cursor_text().on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(Input.new(this.input).h_full().text_size(12).text_color(t.foreground)))
        .child(div().id("commit").h(30).px(12).flex().items_center().rounded(7).bg(enabled ? t.solid : t.raised).text_color(enabled ? t.solid_foreground : t.dim).text_size(12).when(enabled, (e) => e.cursor_pointer()).on_click((_e, cx) => this.commit(cx))
          .when(!staged.length, (e) => e.tooltip("Stage files to commit them"))
          .child(this.busy ? "Working…" : "Commit")));
  }
}

// The focused terminal's folder as a lazy tree in the sidebar. Clicking a file opens it in a tab
// of its own, or goes to the tab that already shows it; Cmd-click or Ctrl-click shows it in an
// editor pane beside this tab's terminals instead.
import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { spaces, panes, focused, exec, watchFolder, theme, window, run, layout } from "herdr";
import { state, baseName, slots, slotOfPane, recordSlot, requestOpen, takeAsk, loadDrafts, saveDrafts } from "./common.js";
import { loadIcons, iconPath, isLight } from "./icons.js";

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

const PER_FOLDER = 500, TOTAL = 5000;

async function directory(path, on) {
  const windowsDirectory = async () => {
    // Windows PowerShell otherwise uses the console code page; exec decodes UTF-8.
    // Links keep directory attributes even when dangling; check their target.
    // Other reparse points (OneDrive's folders) have no LinkType and are folders.
    // PowerShell reads curly single quotes as quotes too, so they're doubled like '.
    const r = await exec("powershell", ["-NoProfile", "-Command", "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); & { param($p) @(Get-ChildItem -LiteralPath $p -Force -ErrorAction Stop | Where-Object Name -ne '.git' | Select-Object -First 501 | ForEach-Object { @{ name=$_.Name; dir=($_.PSIsContainer -and (-not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -or -not $_.LinkType -or ($_.Target -and [IO.Directory]::Exists(([IO.Path]::Combine([IO.Path]::GetDirectoryName($_.FullName), $_.Target[0])))))) } }) | ConvertTo-Json -Compress } '" + path.replace(/['‘’‚‛]/g, "$&$&") + "'"], { on });
    if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
    const result = JSON.parse(r.stdout || "[]");
    return Array.isArray(result) ? result : [result];
  };
  if (!on && window()?.platform === "windows") return windowsDirectory();
  const script = 'n=0; for p in "$1"/* "$1"/.[!.]* "$1"/..?*; do [ -e "$p" ] || [ -L "$p" ] || continue; name=${p##*/}; [ "$name" = .git ] && continue; if [ -d "$p" ]; then kind=d; else kind=f; fi; printf "%s\\0%s\\0" "$kind" "$name"; n=$((n+1)); [ "$n" -gt 500 ] && break; done; test -d "$1"';
  let r;
  try { r = await exec("sh", ["-c", script, "files", path], { on }); }
  catch (e) {
    if (on && String(e).includes("cannot start sh: program not found")) return windowsDirectory();
    throw e;
  }
  if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
  const fields = r.stdout.split("\0"), out = [];
  for (let i = 0; i + 1 < fields.length; i += 2) out.push({ name: fields[i + 1], dir: fields[i] === "d" });
  return out;
}

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, as in the agents and spaces lists.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// Folded, the section is only its header: the block is resized to HEAD px, and
// unfolding gives back the size it had (kept in this copy's localStorage).
const BLOCK = "sidebar-files", HEAD = 42;
const block = () => find(layout(), BLOCK);
const folded = () => { const px = block()?.size?.px; return px !== undefined && px <= HEAD; };

function fold() {
  if (folded()) {
    let size = null;
    try { size = JSON.parse(localStorage.getItem("unfolded") ?? "null"); } catch { size = null; }
    run("layout.resize", { id: BLOCK, ...(size?.px > HEAD ? { px: size.px } : { weight: size?.weight ?? 2 }) });
  } else {
    try { localStorage.setItem("unfolded", JSON.stringify(block()?.size ?? null)); } catch { /* unfolds to the default */ }
    run("layout.resize", { id: BLOCK, px: HEAD });
  }
}

export class Tree {
  init(cx) {
    this.saved = new Map();
    this.entries = new Map(); this.folders = new Set(); this.pending = new Set(); this.marks = {};
    // The terminal last focused in each tab: where the tree stays while that tab's editor has the keyboard.
    this.lastTerminal = new Map();
    loadDrafts();
    cx.spawn(async (cx) => { if (await loadIcons()) cx.notify(); });
    this.refresh(cx);
    cx.timer.every(500, cx => this.tick(cx));
  }

  tick(cx) {
    saveDrafts();
    this.openAsked();
    this.resolvePending();
    // An editor's unsaved dot or open file changed: the tree marks both.
    if (this.seen !== state.version) { this.seen = state.version; cx.notify(); }
    if (!folded()) this.refreshIfDue(cx);
  }

  // Cmd-W / Cmd-Shift-W while the tree has the keyboard (keys.json's mod:files-edit) do what
  // they do anywhere else, unless an editor pane is focused: that pane answers for itself.
  command(name) {
    if (name !== "close" && name !== "close-pane") return;
    const pane = focused()?.pane;
    if (pane && slotOfPane(pane)) return;
    run(name === "close" ? "tab.close" : "pane.close", {});
  }

  // A mod pane (an editor) has no folder: while one is focused the tree stays on the
  // terminal last focused in its tab; in a file tab, on the folder the file was opened from,
  // else where it was.
  location() {
    const space = spaces().find(s => s.active), f = focused(), all = panes();
    let pane = f?.pane ? all.find(p => p.pane === f.pane) : null;
    if (pane?.terminal) this.lastTerminal.set(pane.tab, pane.pane);
    else if (pane) {
      const terminal = all.find(p => p.pane === this.lastTerminal.get(pane.tab)) ?? all.find(p => p.tab === pane.tab && p.terminal);
      if (!terminal) {
        const root = slots()[slotOfPane(pane.pane)]?.root;
        if (root) return this.here = { cwd: root, on: space?.machine ?? null, space: space?.id };
        if (this.here && this.here.space === space?.id) return this.here;
      }
      pane = terminal ?? null;
    }
    const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
    this.here = { cwd: pane?.cwd || f?.cwd || space?.folder, on, space: space?.id };
    return this.here;
  }

  key() { return JSON.stringify(this.location()); }

  refreshIfDue(cx) {
    const active = window()?.active !== false, context = this.context;
    const refocused = active && this.windowActive === false;
    this.windowActive = active;
    if (!context) return;
    if (refocused && (context.dirtyAt || !context.watch)) context.catchUp = true;
    if (!active || this.loading) return;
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

  current(context) {
    return this.context === context && this.key() === context.key;
  }

  async loadFolder(path, context) {
    const { on, cwd: root } = context;
    const entries = await directory(path ? `${root}/${path}` : root, on);
    if (!this.current(context) || (path && !this.folders.has(path))) return;
    const used = [...this.entries.entries()].filter(([p]) => p !== path).reduce((n, [, e]) => n + e.length, 0);
    this.entries.set(path, entries.slice(0, Math.max(0, Math.min(PER_FOLDER, TOTAL - used))).sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name)));
    if (entries.length > PER_FOLDER || used + entries.length > TOTAL) this.limited = true;
  }

  refresh(cx) {
    const { cwd, on } = this.location(), next = this.key();
    const visiting = next !== this.context?.key;
    if (visiting) {
      if (this.context) {
        this.saved.set(this.context.key, this.folders);
        this.context.watch?.pending?.cancel();
      }
      this.context = { key: next, cwd, on, dirtyAt: 0 }; this.root = cwd; this.on = on; this.entries = new Map(); this.folders = new Set(this.saved.get(next));
      this.pending = new Set(); this.marks = {}; this.error = null; this.limited = false;
      this.loading = false;
    }
    const context = this.context;
    const now = Date.now();
    if (!cwd) {
      context.catchUp = false;
      context.dirtyAt = 0;
      context.pollAt = now + 10000;
      return;
    }
    if (this.loading) return;
    if (context.catchUp && !context.dirtyAt) context.dirtyAt = now + 1;
    const request = {
      after: visiting ? now + 1 : context.dirtyAt || (context.lastStatus ?? -1) + 1,
      visiting,
      urgent: visiting || context.catchUp,
      allowInactive: visiting,
    };
    context.catchUp = false;
    context.pollAt = context.watchAt = now + 10000;
    this.loading = true;
    this.limited = false;
    cx.spawn(async cx => {
      try {
        this.watch(cwd, context, cx);
        const dirtyAtListing = context.dirtyAt;
        for (const path of ["", ...this.folders]) {
          if (!this.current(context)) return;
          await this.loadFolder(path, context);
        }
        const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on }).catch(() => null);
        if (!this.current(context)) return;
        const marks = {};
        let covered = dirtyAtListing;
        if (top?.code === 0) {
          const root = top.stdout.trim();
          const scan = await repoStatus(root, on, request, cx, () => this.context === context);
          if (!scan || !this.current(context)) return;
          const { status, started, pollAt, watchAt } = scan;
          context.lastStatus = started;
          context.pollAt = pollAt;
          context.watchAt = watchAt;
          covered = Math.min(dirtyAtListing, started);
          if (request.urgent && request.after > started) context.catchUp = true;
          if (status?.code === 0) for (const entry of status.stdout.split("\0").filter(Boolean).slice(0, TOTAL)) {
            const xy = entry.slice(0, 2);
            marks[`${root}/${entry.slice(3)}`] = xy === "??" || xy.includes("A") ? "A" : xy.includes("U") ? "U" : xy.includes("D") ? "D" : "M";
          }
        } else {
          context.watchAt = Date.now();
        }
        if (!this.current(context)) return;
        if (context.dirtyAt <= covered) context.dirtyAt = 0;
        this.marks = marks; this.error = null;
      } catch (e) { if (this.current(context)) this.error = String(e); }
      finally {
        if (this.context === context) this.loading = false;
        cx.notify();
      }
    });
  }

  toggle(path, cx) {
    if (this.folders.has(path)) {
      for (const folder of [...this.folders]) if (folder === path || folder.startsWith(path + "/")) {
        this.folders.delete(folder);
        this.entries.delete(folder);
      }
    } else {
      this.folders.add(path);
      if (!this.entries.has(path) && !this.pending.has(path)) {
        const context = this.context;
        this.pending.add(path);
        cx.spawn(async cx => {
          try { await this.loadFolder(path, context); }
          catch (e) { if (this.current(context)) this.error = String(e); }
          finally { if (this.context === context) this.pending.delete(path); cx.notify(); }
        });
      }
    }
    cx.notify();
  }

  // This tab's editor pane, if the tree made it (only those carry a known slot).
  editorHere() {
    const tab = focused()?.tab;
    if (!tab) return null;
    for (const p of panes()) {
      if (p.tab !== tab || p.mod !== "files-edit") continue;
      const slot = slotOfPane(p.pane);
      if (slot) return { pane: p.pane, slot };
    }
    return null;
  }

  // The tab whose only pane is an editor showing `full`, if one is open.
  tabShowing(full) {
    const all = panes();
    for (const [slot, entry] of Object.entries(slots())) {
      if ((state.editors.get(slot)?.file ?? entry?.file) !== full) continue;
      const pane = all.find(p => p.pane === entry.pane);
      if (pane && all.every(p => p.tab !== pane.tab || p.pane === pane.pane)) return pane.tab;
    }
    return null;
  }

  open(path, beside) { this.openFile(`${this.root}/${path}`, this.root, this.on, beside); }

  // A file another mod asked for (common.js takeAsk), opened as a click here would.
  openAsked() {
    const ask = takeAsk();
    if (ask) this.openFile(ask.file, ask.root, ask.on ?? null, Boolean(ask.beside));
  }

  openFile(full, root, on, beside) {
    if (!beside) {
      const tab = this.tabShowing(full);
      if (tab) return run("tab.select", { id: tab });
    }
    const here = beside ? this.editorHere() : null;
    if (here) return requestOpen(here.slot, full, root, on);
    const f = focused(), all = panes(), tab = f?.tab;
    const slot = `e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    const props = { slot, file: full, root, on };
    this.pendingSlot = { slot, file: full, root, before: new Set(all.map(p => p.pane)), until: Date.now() + 5000 };
    if (!beside) run("tab.new", { name: baseName(full), mod: "files-edit", props });
    else {
      // Beside the focused pane when it's in this tab, else beside the tab's first.
      const anchor = all.find(p => p.pane === f?.pane && p.tab === tab) ?? all.find(p => p.tab === tab);
      run("pane.split", { direction: "right", ...(anchor ? { pane: anchor.pane } : {}), mod: "files-edit", props });
      // Opening a file leaves the keyboard with the agent; clicking into the editor takes it.
      if (f?.pane) run("pane.focus", { pane: f.pane });
      else if (f?.terminal) run("pane.focus", { terminal: f.terminal });
    }
    this.resolvePending();
  }

  // Records which pane a new editor's slot became: the one files-edit pane that wasn't there before.
  resolvePending() {
    const pending = this.pendingSlot;
    if (!pending) return;
    const made = panes().find(p => p.mod === "files-edit" && !pending.before.has(p.pane));
    if (made) { recordSlot(pending.slot, made.pane, pending.file, pending.root); this.pendingSlot = null; }
    else if (Date.now() > pending.until) this.pendingSlot = null;
  }

  rows(prefix, depth, out, t, shown, unsaved, light = isLight(t.chrome)) {
    if (out.length >= TOTAL || depth > 40) return out;
    for (const entry of this.entries.get(prefix) ?? []) {
      if (out.length >= TOTAL) break;
      const path = prefix ? `${prefix}/${entry.name}` : entry.name, full = `${this.root}/${path}`;
      const open = this.folders.has(path), mark = this.marks[full];
      const icon = iconPath(entry.name, { dir: entry.dir, open, light });
      out.push(h_flex().id(`file-${path}`).h(26).flex_none().pl(6 + depth * 14).pr(8).gap(6).items_center().rounded(6).cursor_pointer()
        .when(full === shown, el => el.bg(t.selected))
        .hover(s => s.bg(t.hover))
        .on_click((e, cx) => entry.dir ? this.toggle(path, cx) : this.open(path, e.modifiers.platform || e.modifiers.control))
        .child(entry.dir ? svg(`mods/files-edit/chevron-${open ? "down" : "right"}.svg`).size(12).flex_none().text_color(t.dim) : div().w(12).flex_none())
        .child(icon ? image(icon).size(16).flex_none()
          : svg(`mods/files-edit/${entry.dir ? "folder" : "file"}.svg`).size(14).flex_none().text_color(t.muted))
        .child(div().flex_1().min_w(0).truncate().child(entry.name))
        .when(unsaved.has(full), el => el.child(div().size(7).flex_none().rounded(4).bg(t.accent)))
        .when(Boolean(mark), el => el.child(div().text_size(11).text_color(mark === "A" ? t.ansi2 : mark === "D" || mark === "U" ? t.ansi1 : t.blocked).child(mark))));
      if (entry.dir && open) this.rows(path, depth + 1, out, t, shown, unsaved, light);
    }
    return out;
  }

  render(cx) {
    if (this.key() !== this.context?.key) this.refresh(cx);
    else this.refreshIfDue(cx);
    this.openAsked();
    this.resolvePending();
    const t = theme();
    const panel = v_flex().id("files-sidebar").size_full().min_h(0).bg(t.chrome).border_t(1).border_color(t.border).text_color(t.foreground).text_size(13);
    if (narrow()) return panel;
    const closed = folded();
    const head = h_flex().id("files-head").px(12).h(HEAD - 1).pt(9).flex_none().items_center().gap(6).cursor_pointer()
      .text_color(t.dim).hover(s => s.text_color(t.foreground))
      .on_click(() => fold())
      .child(svg(`mods/files-edit/chevron-${closed ? "right" : "down"}.svg`).size(12).flex_none())
      .child(div().flex_none().text_size(11.5).font_medium().child("Files"))
      .child(div().flex_1().min_w(0).truncate().text_right().text_size(11).text_color(t.dim).child(this.root ? baseName(this.root) : ""));
    if (closed) return panel.child(head);
    const here = this.editorHere(), shown = here ? state.editors.get(here.slot)?.file ?? null : null;
    const unsaved = new Set(state.drafts.keys());
    for (const e of state.editors.values()) if (e.dirty && e.file) unsaved.add(e.file);
    return panel
      .child(head)
      .child(v_flex().id("files-tree").flex_1().min_h(0).px(8).pb(6).overflow_y_scrollbar().children(this.rows("", 0, [], t, shown, unsaved))
        .when(Boolean(this.error) || !this.entries.get("")?.length, el => el.child(div().p(8).text_size(12).text_color(t.dim).child(this.error || (this.loading ? "Loading files…" : this.root ? "No files" : "No folder"))))
        .when(this.limited, el => el.child(div().p(8).text_size(11).text_color(t.dim).child("File list limited to 500 entries per folder and 5,000 total"))));
  }
}

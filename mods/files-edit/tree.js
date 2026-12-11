// The focused terminal's folder as a lazy tree in the right drawer. Clicking a file opens it in a tab
// of its own, or goes to the tab that already shows it; Cmd-click or Ctrl-click shows it in an
// editor pane beside this tab's terminals instead. The field above the tree searches the whole
// folder by name or path (search.js), and its results open the same way. Files dropped from
// Finder are copied into the folder they land on (drop.js), and a right-click offers Reveal in
// Finder (menu.js).
import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle } from "gpui-base";
import { spaces, panes, focused, exec, watchFolder, theme, window, run, layout, openOverlay, notify, shared } from "herdr";
import { state, baseName, slots, slotOfPane, recordSlot, requestOpen, takeAsk, loadDrafts, saveDrafts } from "./common.js";
import { loadIcons, iconPath, isLight } from "./icons.js";
import { LIST, index, matching } from "./search.js";
import { copyInto } from "./drop.js";
import { MENU } from "./menu.js";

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

// Files is one of the right drawer's tools (the rail mod picks them): this block is at 0 px
// while another tool is picked, and the drawer too while closed. Out of sight, the tree doesn't
// read the disk.
const BLOCK = "drawer-files", DRAWER = "drawer";
const px = (id) => find(layout(), id)?.size?.px;
const hidden = () => px(BLOCK) === 0 || px(DRAWER) === 0;

export class Tree {
  init(cx) {
    this.saved = new Map();
    this.entries = new Map(); this.folders = new Set(); this.pending = new Set(); this.marks = {};
    // The terminal last focused in each tab: where the tree stays while that tab's editor has the keyboard.
    this.lastTerminal = new Map();
    // The search: its field, the result Enter opens, and where the results are scrolled.
    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    this.at = 0; this.typing = false; this.asking = false; this.found = null;
    this.input = InputState.new({ placeholder: "Search files" });
    this.input.on("change", (_e, cx) => this.asked(cx));
    this.input.on("submit", (e, cx) => this.openFound(Boolean(e.secondary), cx));
    this.input.on("focus", (_e, cx) => { this.typing = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.typing = false; cx.notify(); });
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
    // A search typed for one folder doesn't follow the tree to another.
    if (this.asking && this.queryFor !== this.context?.key) this.clearSearch(cx);
    if (!hidden()) { this.refreshIfDue(cx); this.listIfDue(cx); }
  }

  // Cmd-W / Cmd-Shift-W while the tree has the keyboard (keys.json's mod:files-edit) do what
  // they do anywhere else, unless an editor pane is focused: that pane answers for itself.
  // "replace" answers the dialog a drop onto taken names opens.
  command(name, cx) {
    if (name === "replace") return this.replaceConfirmed(cx);
    if (name !== "close" && name !== "close-pane") return;
    const pane = focused()?.pane;
    if (pane && slotOfPane(pane)) return;
    run(name === "close" ? "tab.close" : "pane.close", {});
  }

  // A mod pane (an editor) has no folder: while one is focused the tree stays on the
  // terminal last focused in its tab; in a file tab, on the folder the file was opened from,
  // else where it was. With no terminal at all (a space asleep on its Home, mods/space-home),
  // where its first terminal last was, else the folder the space was made in.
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
    this.here = { cwd: pane?.cwd || f?.cwd || shared("space-home.spaces")?.[space?.id]?.place || space?.folder, on, space: space?.id };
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
            context.filesStale = true;
            // Out of sight it only notes the change; the tick reads it once the tree shows.
            if (!hidden()) this.refreshIfDue(cx);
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

  // Files dropped from Finder are copied into the folder they land on: `folder` is its path
  // under the root, "" for the root itself. A name already there is replaced only after asking.
  dropped(paths, folder, cx, replace = false) {
    const context = this.context, now = Date.now();
    // One drop reaches the row and the panel behind it: the row's comes first and is the one kept.
    if (!paths?.length || !context?.cwd || (!replace && now - (this.droppedAt ?? 0) < 200)) return;
    this.droppedAt = now;
    if (context.on) return notify({ title: "Can't copy here", body: "Dropped files can only be copied into a folder on this Mac.", level: "warning" });
    const dir = folder ? `${context.cwd}/${folder}` : context.cwd, where = baseName(dir);
    const named = (names) => names.length === 1 ? names[0] : `${names.length} items`;
    cx.spawn(async cx => {
      let done;
      try { done = await copyInto(dir, paths, replace); }
      catch (e) { return notify({ title: "Couldn't copy", body: String(e), level: "error" }); }
      if (done.copied.length) {
        notify({ title: `Copied ${named(done.copied)} to ${where}`, level: "success", timeout: 3000 });
        if (this.current(context)) {
          // The folder opens to show what landed in it.
          const parts = folder ? folder.split("/") : [];
          parts.forEach((_p, i) => this.folders.add(parts.slice(0, i + 1).join("/")));
          context.catchUp = context.filesStale = true;
          this.refresh(cx);
        }
      }
      if (done.failed.length) notify({ title: `Couldn't copy ${named(done.failed)}`, body: done.error, level: "error" });
      if (done.inside.length) notify({ title: `Couldn't copy ${named(done.inside)}`, body: "A folder can't be copied into itself.", level: "warning" });
      if (done.exists.length) {
        const taken = new Set(done.exists);
        this.pendingReplace = { context, folder, paths: paths.filter(p => taken.has(baseName(p.replace(/\/+$/, "")))) };
        openOverlay({ mod: "confirm", kind: "dialog", width: 440, height: 190, props: {
          title: `Replace ${named(done.exists)}?`,
          detail: `${where} already has ${done.exists.length === 1 ? "an item" : "items"} named ${done.exists.join(", ")}. Replacing can't be undone.`,
          command: { name: "files-edit.replace" },
        } });
      }
      cx.notify();
    });
  }

  replaceConfirmed(cx) {
    const pending = this.pendingReplace;
    this.pendingReplace = null;
    if (pending && this.context === pending.context) this.dropped(pending.paths, pending.folder, cx, true);
  }

  // A right-click's menu for the file or folder at `full` (menu.js). Finder shows only this Mac's files.
  menu(full, cx) {
    cx.stop_propagation();
    if (this.on) return;
    openOverlay({ mod: "files-edit", kind: "popup", at: "pointer", width: MENU.width, height: MENU.height, props: { menu: { path: full } } });
  }

  // What is searched for, lowercase: nothing while the field is empty or was typed for another folder.
  query() {
    const text = this.input.value().trim().toLowerCase();
    return text && this.queryFor === this.context?.key ? text : "";
  }

  // The field changed.
  asked(cx) {
    const asking = Boolean(this.input.value().trim()), context = this.context;
    if (asking) {
      // Nothing reports changes in a folder that isn't watched: a new search lists it again.
      if (!this.asking && context && (context.on || !context.watch)) context.filesStale = true;
      this.queryFor = context?.key;
    }
    this.asking = asking;
    this.at = 0;
    this.scroll.scroll_to_item(0);
    this.listIfDue(cx);
    cx.notify();
  }

  clearSearch(cx) {
    this.input.set_value("");
    this.asked(cx);
  }

  // The folder's files for the search, kept on the context: listed when a search first needs
  // them and again once the folder changed, with a pause of ten times what the listing took.
  listIfDue(cx) {
    const context = this.context;
    if (!context?.cwd || context.listing || !this.query()) return;
    if ((context.files && !context.filesStale) || Date.now() < (context.listAt ?? 0)) return;
    context.listing = true; context.filesStale = false;
    const started = Date.now();
    cx.spawn(async cx => {
      let pause = 10000;
      try {
        const r = await exec("sh", ["-c", LIST, "files-search", context.cwd], { on: context.on, timeout: 20000 });
        if (r.code !== 0) throw new Error(r.stderr.trim() || "Cannot list this folder");
        context.files = index(r.stdout); context.filesError = null;
        pause = Math.max(2000, 10 * (Date.now() - started));
      } catch (e) { context.filesError = String(e); }
      finally {
        context.listing = false; context.listAt = Date.now() + pause;
        if (this.context === context) cx.notify();
      }
    });
  }

  // The files the query finds (search.js matching), worked out again only when the query, the
  // listing or Git's marks change.
  matches() {
    const files = this.context?.files ?? null, query = this.query(), marks = this.marks, was = this.found;
    if (was && was.files === files && was.query === query && was.marks === marks) return was;
    let found = { list: [], total: 0 };
    if (files && query) {
      // Git still lists a file deleted from the folder until the deletion is staged.
      const gone = new Set(Object.keys(marks).filter(full => marks[full] === "D"));
      found = matching(files, query, gone.size ? path => gone.has(`${this.root}/${path}`) : null);
    }
    this.found = { ...found, files, query, marks };
    this.at = Math.max(0, Math.min(this.at, found.list.length - 1));
    return this.found;
  }

  // Enter in the field opens the highlighted result (Cmd-Enter: beside the terminals) and
  // leaves the search, the keyboard with what opened.
  openFound(beside, cx) {
    const { list, files } = this.matches(), i = list[this.at];
    if (i === undefined) return;
    this.open(files.paths[i], beside);
    this.clearSearch(cx);
    this.input.blur();
  }

  // While the field has the keyboard, Up and Down move through the results and Esc leaves the search.
  searchKey(e, cx) {
    if (!this.typing) return;
    const m = e.modifiers;
    if (e.key === "escape") { this.clearSearch(cx); this.input.blur(); }
    else if ((e.key === "up" || e.key === "down") && !m.platform && !m.control && !m.alt && !m.shift) {
      const count = this.matches().list.length;
      if (!count) return;
      this.at = (this.at + (e.key === "down" ? 1 : count - 1)) % count;
      this.scroll.scroll_to_item(this.at);
    } else return;
    cx.stop_propagation();
    cx.notify();
  }

  searchField(t) {
    return h_flex().id("files-search").track_focus(this.handle).flex_none().px(8).pb(6)
      .on_key_down((e, cx) => this.searchKey(e, cx))
      .child(h_flex().id("files-search-field").flex_1().min_w(0).h(26).px(8).gap(6).items_center().rounded(6).border_1()
        .border_color(this.typing ? t.accent : t.border).bg(t.background).cursor_text()
        // A press on the frame or the icon starts typing too.
        .on_mouse_down("left", (_e, cx) => { if (!this.typing) this.input.focus(); cx.stop_propagation(); })
        .child(svg("mods/files-edit/search.svg").size(13).flex_none().text_color(t.dim))
        .child(Input.new(this.input).flex_1().h_full().text_size(12).text_color(t.foreground))
        .when(Boolean(this.input.value()), el => el.child(div().id("files-search-clear").tooltip("Clear (Esc)").size(16).flex_none().flex().items_center().justify_center()
          .rounded(4).text_color(t.dim).cursor_pointer().hover(s => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => this.clearSearch(cx)).child("×"))));
  }

  // The search's results, in place of the tree: each file's name, then the folder it is in.
  results(t, shown, unsaved) {
    const context = this.context, files = context?.files, { list, total } = this.matches(), light = isLight(t.chrome);
    const note = (text) => div().p(8).text_size(12).text_color(t.dim).child(text);
    const rows = list.map((i, k) => {
      const path = files.paths[i], cut = path.lastIndexOf("/"), name = path.slice(cut + 1);
      const full = `${this.root}/${path}`, mark = this.marks[full], icon = iconPath(name, { dir: false, open: false, light });
      return h_flex().id(`found-${path}`).h(26).flex_none().pl(6).pr(8).gap(6).items_center().rounded(6).cursor_pointer()
        .when(full === shown, el => el.bg(t.selected))
        .when(k === this.at && this.typing, el => el.bg(t.hover))
        .hover(s => s.bg(t.hover))
        .tooltip(path)
        .on_click((e) => this.open(path, e.modifiers.platform || e.modifiers.control))
        .on_mouse_down("right", (_e, cx) => this.menu(full, cx))
        // Dragged onto a terminal, its path is typed there (quoted, no Enter): into Claude's prompt.
        .when(mark !== "D", el => el.drag_paths([full], { on: this.on ?? null }))
        .on_drop((e, cx) => this.dropped(e.paths, cut < 0 ? "" : path.slice(0, cut), cx))
        .child(icon ? image(icon).size(16).flex_none() : svg("mods/files-edit/file.svg").size(14).flex_none().text_color(t.muted))
        .child(div().min_w(0).truncate().child(name))
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(cut < 0 ? "" : path.slice(0, cut)))
        .when(unsaved.has(full), el => el.child(div().size(7).flex_none().rounded(4).bg(t.accent)))
        .when(Boolean(mark), el => el.child(div().text_size(11).text_color(mark === "A" ? t.ansi2 : mark === "D" || mark === "U" ? t.ansi1 : t.blocked).child(mark)));
    });
    return v_flex().id("files-found").flex_1().min_h(0).px(8).pb(6).overflow_y_scrollbar().track_scroll(this.scroll).children(rows)
      .when(!files, el => el.child(note(context?.filesError || "Searching…")))
      .when(Boolean(files) && !total, el => el.child(note("No files match")))
      .when(total > list.length, el => el.child(note(`First ${list.length} of ${total.toLocaleString()} matches`)))
      .when(Boolean(files?.limited), el => el.child(note("Folder too large: only part of it is searched")));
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
        .on_mouse_down("right", (_e, cx) => this.menu(full, cx))
        // Dragged onto a terminal, its path is typed there (quoted, no Enter): into Claude's prompt.
        .when(mark !== "D", el => el.drag_paths([full], { on: this.on ?? null }))
        // Onto a folder: into it. Onto a file: beside it.
        .on_drop((e, cx) => this.dropped(e.paths, entry.dir ? path : prefix, cx))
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
    // key() also notes the terminal last focused in each tab. Out of sight (the drawer closed or on
    // another tool), a focus change doesn't read the new folder: that waits until the tree shows.
    const key = this.key();
    if (!hidden()) { if (key !== this.context?.key) this.refresh(cx); else this.refreshIfDue(cx); }
    this.openAsked();
    this.resolvePending();
    const t = theme();
    // A drop anywhere else on the panel lands in the folder the tree shows.
    const panel = v_flex().id("files-sidebar").size_full().min_h(0).bg(t.chrome).text_color(t.foreground).text_size(13)
      .on_drop((e, cx) => this.dropped(e.paths, "", cx));
    if (hidden()) return panel;
    // The folder the tree shows (it follows the focused terminal); the tab above names the section.
    const head = h_flex().id("files-head").px(14).h(26).flex_none().items_center().text_size(11).text_color(t.dim)
      .when(Boolean(this.root), (e) => e.tooltip(this.root).on_mouse_down("right", (_e, cx) => this.menu(this.root, cx)))
      .child(div().flex_1().min_w(0).truncate().child(this.root ? baseName(this.root) : ""));
    const here = this.editorHere(), shown = here ? state.editors.get(here.slot)?.file ?? null : null;
    const unsaved = new Set(state.drafts.keys());
    for (const e of state.editors.values()) if (e.dirty && e.file) unsaved.add(e.file);
    return panel
      .child(head)
      .when(Boolean(this.root), el => el.child(this.searchField(t)))
      .child(this.query() ? this.results(t, shown, unsaved) : v_flex().id("files-tree").flex_1().min_h(0).px(8).pb(6).overflow_y_scrollbar().children(this.rows("", 0, [], t, shown, unsaved))
        .when(Boolean(this.error) || !this.entries.get("")?.length, el => el.child(div().p(8).text_size(12).text_color(t.dim).child(this.error || (this.loading ? "Loading files…" : this.root ? "No files" : "No folder"))))
        .when(this.limited, el => el.child(div().p(8).text_size(11).text_color(t.dim).child("File list limited to 500 entries per folder and 5,000 total"))));
  }
}

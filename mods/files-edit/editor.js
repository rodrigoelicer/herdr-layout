// An editor pane: one file at a time, which the Files tree swaps. A local file is editable
// (Cmd-S or Ctrl-S saves); a remote, very large or mixed-line-ending one stays read-only.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState, InputState, Input } from "gpui-base";
import { props, panes, spaces, focused, run, openOverlay, readTextFile, writeTextFile, watchFolder, theme, settings, window } from "herdr";
import { state, touch, LANG, PREVIEW, baseName, closeShown, indentOf, lockedBy, paneOfSlot, recordFile, openRequest, hash, loadDrafts, markDrafts, saveDrafts } from "./common.js";

// herdr's editor re-colours the whole file on every keystroke, about 2 ms per 1,000
// characters of Python: above this a file opens as plain text so typing stays instant,
// and the header's chip turns its colours on.
const PLAIN_ABOVE = 30000;
// Find counts at most this many matches ("10,000+ matches").
const FIND_MAX = 10000;
const thousands = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export class FileEditor {
  init(cx) {
    const given = props() ?? {};
    this.slot = given.slot;
    // Find (Cmd-F): its field; `at` is the match shown (in the match list `atList`), `anchor`
    // where typing searches from. `textGen` counts the editor's text changes, for the match list.
    this.textGen = 0;
    // `seen`: the match shown has been selected while the editor had the keyboard (so drawn).
    this.find = { open: false, typing: false, seen: false, caseful: false, at: -1, atList: null, anchor: 0, list: null, preview: null };
    this.findInput = InputState.new({ placeholder: "Find" });
    this.findInput.on("change", (_e, cx) => { this.findFrom(this.find.anchor); cx.notify(); });
    // Enter is files_edit_find_next below; this is in case that binding is ever missing.
    this.findInput.on("submit", (e, cx) => { this.findKey(e.shift ? -1 : 1, true); cx.notify(); });
    this.findInput.on("focus", (_e, cx) => { this.find.typing = true; cx.notify(); });
    this.findInput.on("blur", (_e, cx) => { this.find.typing = false; cx.notify(); });
    // While the editor or the find field has the keyboard, gpui-base's own text bindings come
    // first: Cmd-F is its search (which Herdr doesn't show, so the key did nothing), Escape and
    // Enter its own. These, scoped to this pane's key context, are deeper than both keys.json and
    // gpui-base, so they win; each hands the key back when it isn't find's. Installing them
    // again on each start is harmless.
    try {
      cx.bind_keys([
        { keystroke: "cmd-f", action: "files_edit_find", context: "FilesEditor > Input" },
        { keystroke: "escape", action: "files_edit_find_close", context: "FilesEditor > Input" },
        { keystroke: "enter", action: "files_edit_find_next", context: "FilesEditor > Input" },
        { keystroke: "shift-enter", action: "files_edit_find_prev", context: "FilesEditor > Input" },
        { keystroke: "cmd-g", action: "files_edit_find_next_g", context: "FilesEditor > Input" },
        { keystroke: "cmd-shift-g", action: "files_edit_find_prev_g", context: "FilesEditor > Input" },
      ]);
    } catch {}
    // localStorage is per props, so per pane: it remembers the file this pane switched to.
    let open = null;
    try { open = JSON.parse(localStorage.getItem("open") ?? "null"); } catch { open = null; }
    const at = open?.file ? open : given;
    this.n = open?.n ?? 0;
    this.show(at.file ?? null, at.root ?? null, at.on ?? null, cx);
    cx.timer.every(1000, cx => this.poll(cx));
  }

  async close() {
    this.stash();
    this.watching?.pending?.cancel();
    this.watching = null;
    this.code?.release();
    this.code = null;
    this.findInput?.release();
    this.findInput = null;
    state.editors.delete(this.slot);
    touch();
    await saveDrafts();
  }

  // Tells the tree which file this pane shows and whether it has unsaved edits.
  publish() {
    state.editors.set(this.slot, { file: this.full, dirty: this.dirty });
    touch();
    recordFile(this.slot, this.full, this.root);
  }

  // Before this pane closes or shows another file: its unsaved edits become a draft no
  // editor owns (opening the file again brings them back); a clean pane drops only its own.
  stash() {
    if (!this.code || !this.full) return;
    if (this.dirty) this.keepDraft(null);
    else this.dropDraft();
  }

  // A draft of a file gone from disk (base null) has no base to hash: "absent" matches no file,
  // so if one appears at that path again the draft opens on the conflict bar.
  keepDraft(owner) {
    if (this.hashed !== this.base) { this.hashed = this.base; this.baseHash = this.base === null ? "absent" : hash(this.base); }
    state.drafts.set(this.full, { text: this.code.value(), base: this.base, baseHash: this.baseHash, at: Date.now(), owner });
    markDrafts();
  }

  dropDraft() {
    if (this.full && state.drafts.get(this.full)?.owner === this.slot) { state.drafts.delete(this.full); markDrafts(); }
  }

  // Whether another editor, in a pane that still exists, shows this draft.
  heldElsewhere(d, full) {
    if (!d.owner || d.owner === this.slot || state.editors.get(d.owner)?.file !== full) return false;
    const pane = paneOfSlot(d.owner);
    return !pane || panes().some(p => p.pane === pane);
  }

  // The file's draft, made this pane's, unless another open editor is showing it.
  claimDraft(full) {
    const d = state.drafts.get(full);
    if (!d || this.heldElsewhere(d, full)) return null;
    d.owner = this.slot;
    markDrafts();
    return d;
  }

  // Once a second: edits since the last go to the drafts (and so to disk). A clean pane takes
  // up a draft of its file that no open editor shows, e.g. another pane on it just closed.
  // While another open editor holds the file's draft (it has unsaved edits), this one is
  // read-only (`lent`), following the disk: edits in both would each overwrite the other's draft,
  // and only the pane closed last would be kept.
  snapshot(cx) {
    if (!this.code || !this.full || this.locked || this.saving) return;
    const held = state.drafts.get(this.full);
    const lent = !this.dirty && Boolean(held && held.owner !== this.slot && this.heldElsewhere(held, this.full));
    if (lent !== Boolean(this.lent)) { this.lent = lent; this.remake(); cx?.notify(); }
    if (this.lent) return;
    if (this.edited) {
      this.edited = false;
      if (this.dirty) this.keepDraft(this.slot); else this.dropDraft();
      return;
    }
    if (this.dirty) return;
    const d = state.drafts.get(this.full);
    if (!d || d.owner === this.slot || this.heldElsewhere(d, this.full)) return;
    this.claimDraft(this.full);
    this.conflict = d.base === undefined && this.base !== null && d.baseHash !== hash(this.base);
    if (d.base !== undefined) this.base = d.base;
    this.code.set_value(d.text);
    this.textGen++;
    this.edited = false;
    this.dirty = this.toDisk(d.text) !== this.base;
    if (!this.dirty) this.dropDraft();
    this.publish();
  }

  show(full, root, on, cx) {
    this.stash();
    this.code?.release();
    const gen = this.gen = (this.gen ?? 0) + 1;
    Object.assign(this, { code: null, full, root, on, fileError: null, dirty: false, locked: null, lent: false, conflict: false, gone: false, note: null, edited: false });
    Object.assign(this.find, { at: -1, atList: null, anchor: 0, preview: null });
    this.publish();
    try { localStorage.setItem("open", JSON.stringify({ file: full, root, on, n: this.n })); } catch { /* not remembered */ }
    this.watch(cx);
    if (!full) return;
    cx.spawn(async cx => {
      try {
        await loadDrafts();
        const read = await readTextFile(full, { on });
        if (this.gen !== gen) return;
        // Gone from disk (deleted, or moved away) with unsaved edits: the draft still opens, the
        // gone bar says so, and Save makes the file again.
        const orphan = read === null ? this.claimDraft(full) : null;
        if (read === null && !orphan) { this.fileError = "This file is no longer available"; return; }
        const text = read ?? orphan.text;
        if (text.includes("\0")) { this.fileError = "Binary file · no text preview"; return; }
        const name = baseName(full), ext = name.includes(".") ? name.split(".").pop() : "txt";
        // A read-only file leaves its draft where it is.
        const locked = lockedBy(text, on), draft = locked ? null : orphan ?? this.claimDraft(full);
        const held = state.drafts.get(full);
        this.lent = !locked && !draft && Boolean(held) && this.heldElsewhere(held, full);
        // base: the file as last read or saved, what a save expects to still find on disk (null:
        // no file there). A draft read back from disk knows only its base's hash: a file changed
        // since is a conflict.
        this.gone = read === null;
        this.locked = locked; this.base = this.gone ? null : draft?.base ?? text; this.crlf = text.includes("\r\n");
        this.conflict = Boolean(!this.gone && draft && draft.base === undefined && draft.baseHash !== hash(text));
        this.ext = ext; this.indent = indentOf(text, ext);
        this.large = text.length > PLAIN_ABOVE; this.colored = !this.large || state.colored.has(full);
        this.code = this.makeCode(draft?.text ?? (text.length > PREVIEW ? text.slice(0, PREVIEW) + "\n… (file truncated)" : text));
        this.dirty = Boolean(draft) && this.toDisk(draft.text) !== this.base;
        if (draft && !this.dirty) { this.conflict = false; this.dropDraft(); }
        this.publish();
      } catch { if (this.gen === gen) this.fileError = "Cannot preview this file (binary, too large, or unreadable)"; }
      finally { cx.notify(); }
    });
  }

  // The editor state for the open file, coloured or plain as `this.colored` says.
  makeCode(value) {
    const t = theme(), locked = Boolean(this.locked || this.lent);
    const code = EditorState.new({ language: this.colored ? LANG[this.ext] ?? this.ext : "text", readonly: locked, ...this.indent, value,
      syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6 } });
    code.on("change", (_e, cx) => {
      this.textGen++;
      if (locked) return;
      if (this.code === code) this.edited = true;
      const dirty = this.toDisk(code.value()) !== this.base;
      if (this.code === code && dirty !== this.dirty) { this.dirty = dirty; this.publish(); cx.notify(); }
    });
    return code;
  }

  // Swaps a large file between plain and coloured, keeping its text and selection (not its undo history).
  toggleColors(cx) {
    if (!this.code) return;
    this.colored = !this.colored;
    if (this.colored) state.colored.add(this.full); else state.colored.delete(this.full);
    this.remake();
    cx.notify();
  }

  // A new editor state for the same text and selection: colours or `lent` changed.
  remake() {
    const old = this.code;
    if (!old) return;
    const value = old.value(), range = old.selected_range();
    this.code = this.makeCode(value);
    this.code.set_selected_range(range);
    old.release();
  }

  // A local file's folder is watched, so an agent's change shows at once.
  watch(cx) {
    this.watching?.pending?.cancel();
    this.watching = null;
    if (!this.full || this.on) return;
    const w = { dir: this.full.replace(/[\\/][^\\/]*$/, "") || "/" };
    this.watching = w;
    cx.spawn(async cx => {
      try {
        while (this.watching === w) {
          w.pending = watchFolder(w.dir);
          const paths = await w.pending;
          if (this.watching === w && paths.length) { await this.syncOpen(); cx.notify(); }
        }
      } catch { if (this.watching === w) this.watching = null; }
    });
  }

  // Checks the disk again when the window comes back, and now and then in case a watch was missed.
  poll(cx) {
    this.snapshot(cx);
    saveDrafts();
    const active = window()?.active !== false, refocused = active && this.windowActive === false;
    this.windowActive = active;
    const now = Date.now();
    if (!active || !this.code || this.syncing || (!refocused && now < (this.pollAt ?? 0))) return;
    this.pollAt = now + (this.watching ? 30000 : 10000);
    this.syncing = true;
    cx.spawn(async cx => {
      try { await this.syncOpen(); } finally { this.syncing = false; cx.notify(); }
    });
  }

  // An open file with no edits follows the disk; one with edits only learns that the disk moved
  // under it. A file gone from disk shows the gone bar until it is back or saved again.
  async syncOpen() {
    const code = this.code, full = this.full, on = this.on;
    if (!code || this.saving) return;
    const disk = await readTextFile(full, { on }).catch(() => undefined);
    if (this.code !== code || disk === undefined) return;
    if (disk === null) { this.gone = true; return; }
    this.gone = false;
    if (disk === this.base) return;
    if (this.dirty) { this.conflict = true; return; }
    if (lockedBy(disk, on) !== this.locked || disk.length > PREVIEW) return;
    this.base = disk; this.crlf = disk.includes("\r\n");
    code.set_value(disk);
    this.textGen++;
  }

  // The query's places in the editor's text, as UTF-16 offsets (how the editor counts), at most
  // FIND_MAX. Worked out again only when the query, Match case or the text changed.
  matches() {
    const f = this.find, code = this.code, query = this.findInput?.value() ?? "";
    if (!code || !query) return { starts: [], len: 0, text: "", more: false };
    const key = `${f.caseful ? 1 : 0}:${this.textGen}:${query}`;
    if (f.list?.code === code && f.list.key === key) return f.list;
    const text = code.value(), starts = [];
    const re = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), f.caseful ? "g" : "gi");
    let m;
    while (starts.length < FIND_MAX && (m = re.exec(text))) starts.push(m.index);
    f.list = { code, key, text, starts, len: query.length, more: starts.length === FIND_MAX && re.exec(text) !== null };
    return f.list;
  }

  // Selects match `i`; the editor scrolls to it.
  findShow(i) {
    const list = this.matches(), f = this.find;
    f.at = i; f.atList = list; f.seen = false;
    this.code.set_selected_range({ start: list.starts[i], end: list.starts[i] + list.len });
  }

  // The first match at or after `pos`, else the first one: what typing in the field shows.
  findFrom(pos) {
    const { starts } = this.matches();
    if (!this.code || !starts.length) { this.find.at = -1; return; }
    const i = starts.findIndex(s => s >= pos);
    this.findShow(i < 0 ? 0 : i);
  }

  // Enter and Shift-Enter: the next or previous match, wrapping. After the text changed, from where
  // the editor's cursor is.
  findStep(by) {
    const f = this.find, list = this.matches(), n = list.starts.length;
    if (!this.code || !n) { f.at = -1; return; }
    let i;
    if (f.atList === list && f.at >= 0) i = (f.at + by + n) % n;
    else {
      const r = this.code.selected_range(), pos = Math.min(r.start, r.end);
      const after = list.starts.findIndex(s => (by > 0 ? s > pos : s >= pos));
      i = by > 0 ? (after < 0 ? 0 : after) : (after < 0 ? n - 1 : (after - 1 + n) % n);
    }
    this.findShow(i);
    f.anchor = list.starts[i];
  }

  // Enter / Shift-Enter, and Cmd-G / Cmd-Shift-G, while the bar is open. The editor draws its
  // selection only while it has the keyboard, so from the field they select a match and hand
  // the editor the keyboard: Enter shows the match typing found if it isn't drawn yet, else
  // the next one. In the editor they go on to the next or previous match; Enter only while the
  // selection is still the match shown, else it's the editor's own (a new line). False: not
  // find's, so the key carries on.
  findKey(by, always) {
    const f = this.find;
    if (!f.open || !this.code || !this.findInput) return false;
    const list = this.matches(), shown = f.atList === list && f.at >= 0;
    if (f.typing) {
      if (!list.starts.length) return true;
      if (by > 0 && shown && !f.seen) this.findShow(f.at); else this.findStep(by);
      this.code.focus();
      f.seen = true;
      return true;
    }
    if (!always && !(shown && this.isShown(list))) return false;
    this.findStep(by);
    f.seen = true;
    return true;
  }

  // Whether the editor's selection is the match shown.
  isShown(list) {
    const f = this.find, r = this.code.selected_range(), s = list.starts[f.at];
    return Math.min(r.start, r.end) === s && Math.max(r.start, r.end) === s + list.len;
  }

  // Cmd-F: shows the find bar with the keyboard in its field. A selection on one line becomes the
  // query; what the field already holds is selected, so typing replaces it.
  openFind() {
    if (!this.code || !this.findInput) return;
    const f = this.find, r = this.code.selected_range(), start = Math.min(r.start, r.end), end = Math.max(r.start, r.end);
    f.anchor = start;
    // Back from the editor on a match already drawn: Enter goes on to the next one.
    const before = this.matches(), drawn = f.seen && f.atList === before && f.at >= 0 && this.isShown(before);
    const picked = end > start && end - start <= 200 ? this.code.value().slice(start, end) : "";
    if (picked && !picked.includes("\n") && picked !== this.findInput.value()) this.findInput.set_value(picked);
    f.open = true;
    const query = this.findInput.value();
    this.findInput.set_selected_range({ start: 0, end: query.length });
    this.findInput.focus();
    if (query) this.findFrom(start);
    if (drawn && f.atList === before) f.seen = true;
  }

  // Esc or the ×: the bar goes and the editor takes the keyboard, with the match selected.
  closeFind() {
    const f = this.find;
    if (!f.open) return;
    f.open = false; f.at = -1; f.atList = null; f.preview = null;
    this.findInput?.blur();
    this.code?.focus();
  }

  // The line of the match shown, cut around the match, for the bar: the editor draws its
  // selection only while it has the keyboard, so while the field has it this says which one.
  findPreview(list) {
    const f = this.find;
    if (f.atList !== list || f.at < 0) return null;
    if (f.preview?.list === list && f.preview.at === f.at) return f.preview;
    const { text, len } = list, cur = list.starts[f.at];
    const from = text.lastIndexOf("\n", cur - 1) + 1, nl = text.indexOf("\n", cur), to = nl < 0 ? text.length : nl;
    let line = 1;
    for (let p = text.indexOf("\n"); p >= 0 && p < cur; p = text.indexOf("\n", p + 1)) line++;
    const clean = (s) => s.replace(/\t/g, "  ").replace(/\r/g, "");
    const cut = cur - 48 > from;
    const before = cut ? "…" + text.slice(cur - 48, cur) : text.slice(from, cur).replace(/^\s+/, "");
    f.preview = { list, at: f.at, line, before: clean(before), match: clean(text.slice(cur, Math.min(cur + len, to))),
      after: clean(text.slice(cur + len, Math.min(to, cur + len + 240))) };
    return f.preview;
  }

  findArrow(by) {
    if (!this.code || !this.matches().starts.length) return;
    this.findStep(by);
    this.code.focus();
    this.find.seen = true;
  }

  findBar(t, font) {
    const f = this.find, query = this.findInput.value(), list = this.matches(), n = list.starts.length;
    const shown = f.atList === list && f.at >= 0, preview = shown && f.typing ? this.findPreview(list) : null;
    const total = `${thousands(n)}${list.more ? "+" : ""}`;
    const count = !query ? "" : !n ? "No results" : shown ? `${thousands(f.at + 1)} of ${total}` : `${total} ${n === 1 ? "match" : "matches"}`;
    const tool = (id, tip, child, action, on = false) => div().id(id).tooltip(tip).size(22).flex_none().flex().items_center().justify_center()
      .rounded(4).cursor_pointer().text_size(11).text_color(on ? t.foreground : t.muted).when(on, el => el.bg(t.selected))
      .hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { action(); cx.notify(); })
      .child(child);
    return v_flex().id("file-find").flex_none().border_b(1).border_color(t.border).bg(t.chrome)
      .child(h_flex().h(34).px(12).gap(6).items_center()
        .child(h_flex().id("file-find-field").flex_1().min_w(0).max_w(420).h(26).px(8).gap(6).items_center().rounded(6).border_1()
          .border_color(f.typing ? t.accent : t.border).bg(t.background).cursor_text()
          // A press on the frame or the icon starts typing too.
          .on_mouse_down("left", (_e, cx) => { if (!f.typing) this.findInput.focus(); cx.stop_propagation(); })
          .child(svg("mods/files-edit/search.svg").size(13).flex_none().text_color(t.dim))
          .child(Input.new(this.findInput).flex_1().h_full().text_size(12).text_color(t.foreground)))
        .child(tool("file-find-case", f.caseful ? "Match case (on)" : "Match case", "Aa", () => { f.caseful = !f.caseful; this.findFrom(f.anchor); this.findInput.focus(); }, f.caseful))
        .child(div().flex_none().min_w(64).text_size(11).text_color(query && !n ? t.ansi1 : t.dim).child(count))
        // The arrows select in the editor and give it the keyboard, so the match is drawn there.
        .child(tool("file-find-prev", "Previous match (Shift-Enter, Shift-Cmd-G)", svg("mods/files-edit/chevron-up.svg").size(14).text_color(t.muted), () => this.findArrow(-1)))
        .child(tool("file-find-next", "Next match (Enter, Cmd-G)", svg("mods/files-edit/chevron-down.svg").size(14).text_color(t.muted), () => this.findArrow(1)))
        .child(tool("file-find-close", "Close (Esc)", div().text_size(14).child("×"), () => this.closeFind())))
      .when(Boolean(preview), el => el.child(h_flex().id("file-find-line").h(22).px(12).pb(4).gap(8).items_center().text_size(12)
        .font_family(font.font_family).text_color(t.muted)
        .child(div().flex_none().text_color(t.dim).child(String(preview.line)))
        .child(h_flex().flex_1().min_w(0).overflow_hidden().items_center()
          .child(div().flex_none().whitespace_nowrap().child(preview.before))
          .child(div().flex_none().whitespace_nowrap().rounded(3).bg(t.accent + "4d").text_color(t.foreground).child(preview.match))
          .child(div().flex_1().min_w(0).truncate().child(preview.after)))));
  }

  // A CRLF file is written back with CRLF, whatever the editor holds.
  toDisk(text) { return this.crlf ? text.replace(/\r?\n/g, "\r\n") : text; }

  // Writes the buffer if the file on disk is still `expected` (the base, unless overwriting;
  // null while it is gone from disk, which makes it again).
  save(cx, expected = this.gone ? null : this.base) {
    if (!this.code || this.locked || this.lent || this.saving || (!this.dirty && !this.conflict && !this.gone)) return;
    const code = this.code, full = this.full, text = this.toDisk(code.value());
    this.saving = true; this.note = null;
    cx.spawn(async cx => {
      try {
        await writeTextFile(full, text, expected);
        if (this.code === code) {
          this.base = text; this.conflict = false; this.gone = false; this.dirty = this.toDisk(code.value()) !== text;
          if (!this.dirty) this.dropDraft();
          this.publish();
        }
      } catch (e) {
        if (this.code !== code) return;
        const disk = await readTextFile(full).catch(() => undefined);
        if (disk !== undefined && disk !== expected) this.conflict = true;
        else this.note = `Save failed: ${e?.message ?? e}`;
      } finally { this.saving = false; cx.notify(); }
    });
    cx.notify();
  }

  // Keeps your version over what changed on disk.
  overwrite(cx) {
    const code = this.code, full = this.full;
    cx.spawn(async cx => {
      const disk = await readTextFile(full).catch(() => null);
      if (this.code === code) this.save(cx, disk);
      cx.notify();
    });
  }

  // Drops your edits and shows the file as it is on disk.
  revert(cx) {
    if (!this.full) return;
    this.dirty = false; this.conflict = false;
    this.show(this.full, this.root, this.on, cx);
  }

  // A find key's handler. A key find doesn't take (or a failure) goes on to the editor or app.
  findAction(by, always) {
    return (_e, cx) => {
      let mine = false;
      try { mine = this.findKey(by, always); } catch { mine = false; }
      if (!mine) return cx.propagate();
      cx.notify();
    };
  }

  // Cmd-W / Cmd-Shift-W / Cmd-F while a files-edit copy has the keyboard (keys.json's
  // mod:files-edit) reach every shown copy: the one whose pane is focused answers. Closing asks
  // first when it has unsaved edits (they stay as a draft either way).
  command(name) {
    if (name !== "close" && name !== "close-pane" && name !== "find") return;
    const pane = paneOfSlot(this.slot), me = pane && panes().find(p => p.pane === pane);
    if (!me || focused()?.pane !== pane) return;
    if (name === "find") { this.openFind(); return; }
    if (!this.dirty) { closeShown(name, pane); return; }
    const command = name === "close" ? { name: "tab.close", args: { id: me.tab } } : { name: "pane.close", args: { pane } };
    openOverlay({ mod: "confirm", kind: "dialog", width: 420, height: 190, props: {
      title: `Close ${baseName(this.full)}?`,
      detail: this.gone
        ? "It has unsaved changes and its file is gone from disk. They are kept as a draft, which opens only if a file is at this path again: Save first to make the file."
        : "It has unsaved changes. They are kept as a draft: opening the file again brings them back.",
      command } });
  }

  // The pane's header shows the file's name, and so does a tab that holds only this pane.
  name() {
    const pane = paneOfSlot(this.slot), all = panes(), me = pane && all.find(p => p.pane === pane);
    if (!me || !this.full) return;
    const base = baseName(this.full), alone = all.every(p => p.tab !== me.tab || p.pane === pane);
    const want = `${pane}:${me.tab}:${alone}:${base}`;
    if (this.named === want) return;
    this.named = want;
    if (me.name !== base) run("pane.rename", { pane, name: base });
    const tab = alone && spaces().flatMap(s => s.tabs ?? []).find(x => x.id === me.tab);
    if (tab && tab.name !== base) run("tab.rename", { id: me.tab, name: base });
  }

  render(cx) {
    const asked = openRequest();
    if (asked?.slot === this.slot && asked.n > this.n) {
      this.n = asked.n;
      this.show(asked.file, asked.root, asked.on ?? null, cx);
    }
    this.name();
    const t = theme(), font = this.code ? settings() : null;
    const button = (id, label, solid, action) => div().id(id).h(24).px(10).flex_none().flex().items_center().rounded(6).text_size(12).cursor_pointer()
      .bg(solid ? t.solid : t.raised).text_color(solid ? t.solid_foreground : t.foreground).hover(s => s.opacity(0.88))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => action(cx)).child(label);
    const editing = Boolean(this.code && !this.locked && !this.lent);
    const full = this.full ?? "", root = this.root;
    const rel = root && full.startsWith(root + "/") ? full.slice(root.length + 1) : full;
    const cut = rel.lastIndexOf("/"), dir = cut >= 0 ? rel.slice(0, cut + 1) : "", name = rel.slice(cut + 1);
    return v_flex().id("file-editor").size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(13)
      .key_context("FilesEditor")
      .on_action("files_edit_find", (_e, cx) => { this.openFind(); cx.notify(); })
      // Escape with the bar shut is the editor's own again.
      .on_action("files_edit_find_close", (_e, cx) => { if (!this.find.open) return cx.propagate(); this.closeFind(); cx.notify(); })
      .on_action("files_edit_find_next", this.findAction(1, false))
      .on_action("files_edit_find_prev", this.findAction(-1, false))
      .on_action("files_edit_find_next_g", this.findAction(1, true))
      .on_action("files_edit_find_prev_g", this.findAction(-1, true))
      .on_key_down((e, cx) => {
        const m = e.modifiers, cmd = (m.platform || m.control) && !m.alt;
        // Cmd-F reaches here only when no text field has the keyboard (else files_edit_find
        // above); it also comes as the files-edit.find command (keys.json). Opening twice is harmless.
        if (cmd && !m.shift && e.key === "f" && this.code) { this.openFind(); cx.stop_propagation(); cx.notify(); return; }
        if (e.key === "escape" && this.find.open && !m.platform && !m.control && !m.alt && !m.shift) { this.closeFind(); cx.stop_propagation(); cx.notify(); return; }
        if (e.key !== "s" || !cmd || !editing) return;
        this.save(cx); cx.stop_propagation();
      })
      .child(h_flex().h(34).flex_none().px(12).gap(8).items_center().border_b(1).border_color(t.border)
        .child(h_flex().id("file-path").flex_1().min_w(0).items_center().text_size(12).when(Boolean(full), el => el.tooltip(full))
          .child(div().min_w(0).truncate().text_color(t.dim).child(dir))
          .child(div().flex_none().text_color(t.foreground).child(name || "No file")))
        .when(this.dirty, el => el.child(div().size(7).flex_none().rounded(4).bg(t.accent)))
        .when(Boolean(this.code && this.large), el => el.child(div().id("file-colors").flex_none().px(6).py(1).rounded(4).border_1().border_color(t.border)
          .text_size(10).text_color(t.muted).cursor_pointer().hover(s => s.bg(t.hover).text_color(t.foreground))
          .tooltip(this.colored
            ? "Large file: colours make each keystroke lag. Click for plain text."
            : "Large file: shown without colours so typing stays fast. Click to colour it (typing will lag).")
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => this.toggleColors(cx))
          .child(this.colored ? "Colours on" : "Plain text")))
        .when(Boolean(this.code && (this.locked || this.lent)), el => el.child(div().id("file-locked")
          .tooltip(this.locked || "Being edited in another pane: this one follows the file on disk until that one saves or closes, then takes its edits.").flex_none().px(6).py(1).rounded(4).border_1().border_color(t.border).text_size(10).text_color(t.muted).child("Read-only")))
        .when(editing && this.dirty && !this.conflict, el => el
          .child(button("file-revert", "Revert", false, cx => this.revert(cx)))
          .child(button("file-save", this.saving ? "Saving…" : "Save", true, cx => this.save(cx)))))
      .when(this.conflict, el => el.child(h_flex().flex_none().px(12).py(8).gap(8).items_center().border_b(1).border_color(t.border).bg(t.blocked + "1f")
        .child(div().flex_1().min_w(0).text_size(12).text_color(t.foreground).child("This file changed on disk since you opened it."))
        .child(button("file-reload", "Reload", false, cx => this.revert(cx)))
        .child(button("file-overwrite", "Keep mine", true, cx => this.overwrite(cx)))))
      .when(this.gone && !this.conflict && Boolean(this.code), el => el.child(h_flex().flex_none().px(12).py(8).gap(8).items_center().border_b(1).border_color(t.border).bg(t.blocked + "1f")
        .child(div().flex_1().min_w(0).text_size(12).text_color(t.foreground).child(this.dirty
          ? "This file is gone from disk (deleted or moved). Save makes it again with your changes; Revert drops them."
          : "This file is gone from disk (deleted or moved)."))
        .when(editing && !this.dirty, el => el.child(button("file-restore", "Restore", false, cx => this.save(cx))))))
      .when(Boolean(this.note), el => el.child(div().flex_none().px(12).py(6).text_size(12).text_color(t.ansi1).border_b(1).border_color(t.border).child(this.note)))
      .when(Boolean(this.code && this.find.open), el => el.child(this.findBar(t, font)))
      .child(this.code
        ? Editor.new(this.code).font_family(font.font_family).text_size(font.font_size).flex_1().min_h(0)
        : div().p(12).text_color(t.dim).child(this.full ? this.fileError || "Loading file…" : "Pick a file in Files"));
  }
}

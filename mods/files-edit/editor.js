// An editor pane: one file at a time, which the sidebar tree swaps. A local file is editable
// (Cmd-S or Ctrl-S saves); a remote, very large or mixed-line-ending one stays read-only.
import { div } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState } from "gpui-base";
import { props, panes, spaces, run, readTextFile, writeTextFile, watchFolder, theme, settings, window } from "herdr";
import { state, touch, LANG, PREVIEW, baseName, indentOf, lockedBy, paneOfSlot, recordFile, openRequest } from "./common.js";

// herdr's editor re-colours the whole file on every keystroke, about 2 ms per 1,000
// characters of Python: above this a file opens as plain text so typing stays instant,
// and the header's chip turns its colours on.
const PLAIN_ABOVE = 30000;

export class FileEditor {
  init(cx) {
    const given = props() ?? {};
    this.slot = given.slot;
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
    state.editors.delete(this.slot);
    touch();
  }

  // Tells the tree which file this pane shows and whether it has unsaved edits.
  publish() {
    state.editors.set(this.slot, { file: this.full, dirty: this.dirty });
    touch();
    recordFile(this.slot, this.full, this.root);
  }

  // Keeps the open file's unsaved edits before it closes.
  stash() {
    if (!this.code || !this.full) return;
    if (this.dirty) state.drafts.set(this.full, { text: this.code.value(), base: this.base });
    else state.drafts.delete(this.full);
    touch();
  }

  show(full, root, on, cx) {
    this.stash();
    this.code?.release();
    Object.assign(this, { code: null, full, root, on, fileError: null, dirty: false, locked: null, conflict: false, note: null });
    this.publish();
    try { localStorage.setItem("open", JSON.stringify({ file: full, root, on, n: this.n })); } catch { /* not remembered */ }
    this.watch(cx);
    if (!full) return;
    cx.spawn(async cx => {
      try {
        const text = await readTextFile(full, { on });
        if (this.full !== full) return;
        if (text === null) { this.fileError = "This file is no longer available"; return; }
        if (text.includes("\0")) { this.fileError = "Binary file · no text preview"; return; }
        const name = baseName(full), ext = name.includes(".") ? name.split(".").pop() : "txt";
        const locked = lockedBy(text, on), draft = locked ? null : state.drafts.get(full);
        state.drafts.delete(full);
        // base: the file as last read or saved, what a save expects to still find on disk.
        this.locked = locked; this.base = draft?.base ?? text; this.crlf = text.includes("\r\n");
        this.ext = ext; this.indent = indentOf(text, ext);
        this.large = text.length > PLAIN_ABOVE; this.colored = !this.large || state.colored.has(full);
        this.code = this.makeCode(draft?.text ?? (text.length > PREVIEW ? text.slice(0, PREVIEW) + "\n… (file truncated)" : text));
        this.dirty = Boolean(draft) && this.toDisk(draft.text) !== this.base;
        this.publish();
      } catch { if (this.full === full) this.fileError = "Cannot preview this file (binary, too large, or unreadable)"; }
      finally { cx.notify(); }
    });
  }

  // The editor state for the open file, coloured or plain as `this.colored` says.
  makeCode(value) {
    const t = theme(), locked = Boolean(this.locked);
    const code = EditorState.new({ language: this.colored ? LANG[this.ext] ?? this.ext : "text", readonly: locked, ...this.indent, value,
      syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6 } });
    if (!locked) code.on("change", (_e, cx) => {
      const dirty = this.toDisk(code.value()) !== this.base;
      if (this.code === code && dirty !== this.dirty) { this.dirty = dirty; this.publish(); cx.notify(); }
    });
    return code;
  }

  // Swaps a large file between plain and coloured, keeping its text and selection (not its undo history).
  toggleColors(cx) {
    const old = this.code;
    if (!old) return;
    this.colored = !this.colored;
    if (this.colored) state.colored.add(this.full); else state.colored.delete(this.full);
    const value = old.value(), range = old.selected_range();
    this.code = this.makeCode(value);
    this.code.set_selected_range(range);
    old.release();
    cx.notify();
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

  // An open file with no edits follows the disk; one with edits only learns that the disk moved under it.
  async syncOpen() {
    const code = this.code, full = this.full, on = this.on;
    if (!code || this.saving) return;
    const disk = await readTextFile(full, { on }).catch(() => undefined);
    if (this.code !== code || disk === undefined || disk === null || disk === this.base) return;
    if (this.dirty) { this.conflict = true; return; }
    if (lockedBy(disk, on) !== this.locked || disk.length > PREVIEW) return;
    this.base = disk; this.crlf = disk.includes("\r\n");
    code.set_value(disk);
  }

  // A CRLF file is written back with CRLF, whatever the editor holds.
  toDisk(text) { return this.crlf ? text.replace(/\r?\n/g, "\r\n") : text; }

  // Writes the buffer if the file on disk is still `expected` (the base, unless overwriting).
  save(cx, expected = this.base) {
    if (!this.code || this.locked || this.saving || (!this.dirty && !this.conflict)) return;
    const code = this.code, full = this.full, text = this.toDisk(code.value());
    this.saving = true; this.note = null;
    cx.spawn(async cx => {
      try {
        await writeTextFile(full, text, expected);
        if (this.code === code) { this.base = text; this.conflict = false; this.dirty = this.toDisk(code.value()) !== text; this.publish(); }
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
    const editing = Boolean(this.code && !this.locked);
    const full = this.full ?? "", root = this.root;
    const rel = root && full.startsWith(root + "/") ? full.slice(root.length + 1) : full;
    const cut = rel.lastIndexOf("/"), dir = cut >= 0 ? rel.slice(0, cut + 1) : "", name = rel.slice(cut + 1);
    return v_flex().id("file-editor").size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(13)
      .on_key_down((e, cx) => {
        if (e.key !== "s" || !(e.modifiers.platform || e.modifiers.control) || e.modifiers.alt || !editing) return;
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
        .when(Boolean(this.code && this.locked), el => el.child(div().id("file-locked").tooltip(this.locked).flex_none().px(6).py(1).rounded(4).border_1().border_color(t.border).text_size(10).text_color(t.muted).child("Read-only")))
        .when(editing && this.dirty && !this.conflict, el => el
          .child(button("file-revert", "Revert", false, cx => this.revert(cx)))
          .child(button("file-save", this.saving ? "Saving…" : "Save", true, cx => this.save(cx)))))
      .when(this.conflict, el => el.child(h_flex().flex_none().px(12).py(8).gap(8).items_center().border_b(1).border_color(t.border).bg(t.blocked + "1f")
        .child(div().flex_1().min_w(0).text_size(12).text_color(t.foreground).child("This file changed on disk since you opened it."))
        .child(button("file-reload", "Reload", false, cx => this.revert(cx)))
        .child(button("file-overwrite", "Keep mine", true, cx => this.overwrite(cx)))))
      .when(Boolean(this.note), el => el.child(div().flex_none().px(12).py(6).text_size(12).text_color(t.ansi1).border_b(1).border_color(t.border).child(this.note)))
      .child(this.code
        ? Editor.new(this.code).font_family(font.font_family).text_size(font.font_size).flex_1().min_h(0)
        : div().p(12).text_color(t.dim).child(this.full ? this.fileError || "Loading file…" : "Pick a file in the sidebar"));
  }
}

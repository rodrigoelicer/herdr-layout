// A diff tab: one changed file's diff across the work area. The sidebar list picks the file
// and asks again after each refresh, so the diff follows the file as it changes.
import { div } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, v_virtual_list } from "gpui-base";
import { props, exec, readTextFile, theme, settings } from "herdr";
import { READ, LITERAL, diffRequest } from "./common.js";

const countLines = (text) => text ? text.split("\n").length - Number(text.endsWith("\n")) : 0;
const wideGlyph = /[\p{Ideographic}\p{Emoji_Presentation}\p{Extended_Pictographic}ᄀ-ᅟ⺀-꓏가-힣︐-︙︰-﹯！-｠￠-￦]/gu;

// Keep room for spacing marks and give wide glyphs at least two columns.
function displayColumns(text) {
  let columns = text.length;
  for (const glyph of text.match(wideGlyph) ?? []) {
    if (glyph.length === 1) columns++;
  }
  return columns;
}

// The diff was laid out for 11px text: 20px rows, 7px characters.
const rowHeight = size => Math.ceil(size * 1.8), charWidth = size => size * 0.64;

// Text draws a tab as nothing: pad each to the next 4-column stop.
const untab = (text) => text.replace(/[^\t]*\t/g, (s) => s.slice(0, -1).padEnd((s.length - 1) - (s.length - 1) % 4 + 4));

// Numbers each diff line once, so a frame only draws the rows on screen.
function diffRows(lines) {
  let old = 0, next = 0;
  return lines.map((line) => {
    const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
    if (match) { old = +match[1]; next = +match[2]; return { kind: "@", text: line }; }
    const kind = line[0];
    if (kind === "-") return { kind, number: old++, text: untab(line.slice(1)) || " " };
    if (kind === "+") return { kind, number: next++, text: untab(line.slice(1)) || " " };
    if (kind === " ") { old++; return { kind, number: next++, text: untab(line.slice(1)) || " " }; }
    return { kind: "", text: line };
  });
}

// The lines of one file's diff: staged (HEAD to the index), unstaged (the index to the
// working tree), or an untracked file read whole.
async function diffLines(request) {
  const { root, on, path, section, fresh, binary } = request;
  if (fresh) {
    const text = await readTextFile(`${root}/${path}`, { on }).catch(() => null);
    if (text === null) return ["Cannot preview this file (binary, too large, or unreadable)"];
    if (text.includes("\0")) return ["Binary file · no text diff"];
    return [`@@ -0,0 +1,${countLines(text)} @@`, ...text.slice(0, 400000).replace(/\n$/, "").split("\n").slice(0, 1500).map(l => `+${l}`)];
  }
  const side = section === "staged" ? ["--cached"] : [];
  const r = await exec("git", [...READ, ...LITERAL, "diff", ...side, "--no-ext-diff", "--no-textconv", "--no-color", "--", path], { cwd: root, on });
  if (r.code !== 0) throw new Error(r.stderr);
  const all = r.stdout.replace(/\n$/, "").split("\n"), first = all.findIndex((l) => l.startsWith("@@"));
  return first < 0 ? [binary ? "Binary file changed" : "No text diff available"] : all.slice(first);
}

export class DiffView {
  init(cx) {
    this.space = props()?.space;
    this.rows = []; this.longest = 0; this.gutterChars = 4; this.n = 0;
    // A tab the list just opened shows what it asked for; one restored after a restart, the
    // diff it showed last (localStorage is per props, so per space's diff tab).
    let last = diffRequest(this.space);
    if (!last) try { last = JSON.parse(localStorage.getItem("request") ?? "null"); } catch { last = null; }
    if (last) this.show(last, cx);
    cx.timer.every(250, cx => this.poll(cx));
  }

  poll(cx) {
    const request = diffRequest(this.space);
    if (request && request.n > this.n) this.show(request, cx);
  }

  show(request, cx) {
    this.n = request.n ?? 0;
    try { localStorage.setItem("request", JSON.stringify(request)); } catch { /* shown, not remembered */ }
    const same = this.request?.path === request.path && this.request?.section === request.section;
    this.request = request; this.error = null;
    if (!same) { this.setLines([]); this.loading = true; }
    if (request.gone) { this.setLines([]); this.loading = false; cx.notify(); return; }
    const n = this.n;
    cx.spawn(async (cx) => {
      try {
        const lines = await diffLines(request);
        if (this.n === n) this.setLines(lines.slice(0, 1500).map(line => line.length > 4000 ? line.slice(0, 4000) + "… (line truncated)" : line));
      } catch (e) { if (this.n === n) this.error = `Cannot preview this diff (too large or unreadable): ${e?.message ?? e}`; }
      finally { if (this.n === n) this.loading = false; cx.notify(); }
    });
    cx.notify();
  }

  setLines(lines) {
    this.rows = diffRows(lines);
    this.longest = Math.max(0, ...this.rows.map(row => displayColumns(row.text)));
    this.gutterChars = Math.max(4, String(Math.max(0, ...this.rows.map(row => row.number ?? 0))).length);
  }

  gutter(size) { return Math.ceil(this.gutterChars * charWidth(size)) + 2; }

  diffRow({ kind, number, text }, t, size) {
    const height = rowHeight(size);
    if (kind === "@") return div().w_full().px(12).h(height).flex_none().truncate().bg(t.raised).text_color(t.dim).child(text);
    return h_flex().w_full().h(height).flex_none().gap(10).when(kind === "+", (e) => e.bg(t.ansi2 + "18")).when(kind === "-", (e) => e.bg(t.ansi1 + "18"))
      .child(div().w(this.gutter(size)).flex_none().text_right().text_color(t.dim).child(number === undefined ? "" : String(number)))
      .child(div().flex_1().min_w(0).truncate().child(text));
  }

  render() {
    const t = theme(), size = settings().font_size, r = this.request;
    const path = r?.path ?? "", cut = path.lastIndexOf("/"), dir = cut >= 0 ? path.slice(0, cut + 1) : "", name = path.slice(cut + 1);
    const side = !r ? "" : r.gone ? "No changes left" : r.fresh ? "Untracked" : r.section === "staged" ? "Staged" : "Unstaged";
    const message = !r ? "Pick a changed file in the sidebar" : r.gone ? "This file has no uncommitted changes now." : this.error || (this.loading ? "Loading diff…" : null);
    return v_flex().id("diff").size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(13)
      .child(h_flex().h(34).flex_none().px(12).gap(8).items_center().border_b(1).border_color(t.border)
        .child(h_flex().id("diff-path").flex_1().min_w(0).items_center().text_size(12).when(Boolean(path), el => el.tooltip(path))
          .child(div().min_w(0).truncate().text_color(t.dim).child(dir))
          .child(div().flex_none().text_color(t.foreground).child(name)))
        .when(Boolean(side), el => el.child(div().flex_none().px(6).py(1).rounded(4).border_1().border_color(t.border).text_size(10).text_color(t.muted).child(side)))
        .when((r?.add ?? 0) > 0 && !r.gone, el => el.child(div().text_size(11).text_color(t.ansi2).child(`+${r.add}`)))
        .when((r?.del ?? 0) > 0 && !r.gone, el => el.child(div().text_size(11).text_color(t.ansi1).child(`−${r.del}`))))
      .when(Boolean(message), el => el.child(div().p(12).text_size(12).text_color(this.error ? t.ansi1 : t.dim).child(message)))
      .when(!message, el => el.child(div().flex_1().min_h(0).relative().font_family(settings().font_family ?? "JetBrains Mono").text_size(size)
        .child(div().id("diff-x").size_full().overflow_x_scrollbar()
          .child(div().w_full().min_w(Math.max(300, this.longest * charWidth(size) + this.gutter(size) + 20)).h_full().child(v_virtual_list("diff-rows", this.rows.length, rowHeight(size), (i) => String(i),
            (range) => this.rows.slice(range.start, range.end).map((row) => this.diffRow(row, t, size))).size_full())))
        .child(Scrollbar.vertical("diff-rows").viewport_from_layout().absolute().inset_0())));
  }
}

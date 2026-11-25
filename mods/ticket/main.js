// Ticket: the ticket named in the focused terminal's git branch (feature/abc-123-… is
// ABC-123), as a status bar chip that opens it. Which prefixes are tickets, and where
// each opens, comes from tickets.json in Herdr's home folder, a local file the
// repository ignores, since ticket links name the workspaces they live in:
//   { "ABC": "https://linear.app/<workspace>/issue/{id}" }
// Without it, or on a branch without a ticket, the chip is empty.
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { exec, readTextFile, appHome, theme, panes, focused, spaces, checking } from "herdr";

export default class Ticket extends View {
  init(_props, cx) {
    this.links = {};
    if (checking()) return;
    this.load(cx);
    cx.timer.every(30_000, (cx) => this.load(cx));
  }

  load(cx) {
    cx.spawn(async (cx) => {
      try {
        const text = await readTextFile(`${appHome()}/tickets.json`);
        const links = text ? JSON.parse(text) : {};
        this.links = links && typeof links === "object" && !Array.isArray(links) ? links : {};
      } catch { this.links = {}; }
      cx.notify();
    });
  }

  // The branch of the terminal with the keyboard, else of the space shown.
  branch() {
    const f = focused(), pane = f?.pane && panes().find((p) => p.pane === f.pane);
    return pane?.branch ?? spaces().find((s) => s.active)?.branch ?? null;
  }

  ticket() {
    const keys = Object.keys(this.links).filter((k) => /^[A-Za-z][A-Za-z0-9]*$/.test(k) && typeof this.links[k] === "string");
    const branch = this.branch();
    if (!keys.length || !branch) return null;
    const m = new RegExp(`(?:^|[^A-Za-z0-9])(${keys.join("|")})-(\\d+)(?!\\d)`, "i").exec(branch);
    if (!m) return null;
    const key = keys.find((k) => k.toLowerCase() === m[1].toLowerCase());
    const id = `${key.toUpperCase()}-${m[2]}`;
    return { id, url: this.links[key].replaceAll("{id}", id), branch };
  }

  render() {
    const t = theme(), ticket = this.ticket();
    const bar = h_flex().size_full().min_w(0).px(10).items_center().justify_end().bg(t.chrome).border_t(1).border_color(t.border).text_size(11.8).text_color(t.muted);
    if (!ticket) return bar;
    const tip = `Open ${ticket.id} (branch ${ticket.branch})`;
    return bar.child(h_flex().id("ticket-chip").min_w(0).gap(5).items_center().cursor_pointer().tooltip(tip).accessibility_label(tip)
      .hover((s) => s.text_color(t.foreground))
      .on_click(() => { exec("open", [ticket.url]).catch(() => {}); })
      .child(svg("mods/ticket/ticket.svg").size(13).flex_none())
      .child(div().min_w(0).truncate().child(ticket.id))
      .child(svg("mods/ticket/external.svg").size(11).flex_none().text_color(t.dim)));
  }
}

// The tree's right-click menu, opened as a popup at the pointer with props { menu: { path } }.
// Styled like Herdr's own menu.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, notify, theme, exec } from "herdr";

const ITEMS = [{ id: "reveal", label: "Reveal in Finder", icon: "mods/files-edit/folder.svg" }];
export const MENU = { width: 200, height: 10 + 30 * ITEMS.length };

export class Menu {
  init(cx) {
    this.at = 0;
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  // Runs here, then closes: a closed popup's tasks would be cancelled.
  choose(i, cx) {
    const item = ITEMS[i], { overlay, menu } = props();
    if (!item || this.busy) return;
    this.busy = true;
    cx.spawn(async () => {
      try {
        const r = await exec("open", ["-R", menu.path]);
        if (r.code !== 0) throw new Error(r.stderr.trim() || "Finder couldn't show it");
      } catch (e) { notify({ title: "Couldn't reveal in Finder", body: String(e), level: "error" }); }
      closeOverlay(overlay);
    });
  }

  render() {
    const t = theme();
    return v_flex().id("files-menu").track_focus(this.handle).w_full().min_h(0).p(5).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "down") this.at = (this.at + 1) % ITEMS.length;
        else if (e.key === "up") this.at = (this.at + ITEMS.length - 1) % ITEMS.length;
        else if (e.key === "enter") this.choose(this.at, cx);
        else if (e.key === "escape") closeOverlay(props().overlay);
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .children(ITEMS.map((item, i) => h_flex().id(`files-menu-${item.id}`).h(30).flex_none().px(8).gap(9).rounded(7).items_center().cursor_pointer()
        .text_color(t.foreground)
        .when(i === this.at, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => this.choose(i, cx))
        .child(svg(item.icon).size(14).flex_none().text_color(t.muted))
        .child(div().flex_1().min_w(0).truncate().child(item.label))));
  }
}

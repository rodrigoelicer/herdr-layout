// A tab's right-click menu: a popup at the pointer, opened by the bar with props
// { menu: { id, space } }. The same items and look as Herdr's own tab menu, whose Close
// doesn't ask.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, run, theme, keys, window } from "herdr";
import { askClose } from "./ask.js";

export const MENU = { width: 200 };

const ITEMS = [
  { label: "Rename", icon: "square-pen", actions: ["tab.rename"], act: (m) => run("tab.rename", { id: m.id }) },
  { label: "New tab", icon: "plus", actions: ["tab.new"], act: (m) => run("tab.new", { space: m.space }) },
  { label: "Close", icon: "x", actions: ["tabs-graph.close", "tab.close"], act: (m) => askClose(m.id), line: true },
];

// The key bound to an item, for the hint on its right: "cmd-w" reads ⌘W on a Mac, Super W elsewhere.
function hint(actions) {
  const bound = actions.map((a) => keys().find((k) => k.action === a)).find(Boolean)?.keys;
  if (!bound) return "";
  const mac = window()?.platform === "macos";
  const names = mac ? { cmd: "⌘", shift: "⇧", alt: "⌥", ctrl: "⌃" } : { cmd: "Super", shift: "⇧", alt: "Alt", ctrl: "Ctrl" };
  return bound.split("-").map((k) => names[k] ?? k.toUpperCase()).join(mac ? "" : " ");
}

export class TabMenu {
  constructor(cx) {
    this.at = 0;
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  choose(item) {
    const { overlay, menu } = props();
    closeOverlay(overlay);
    item.act(menu);
  }

  render() {
    const t = theme();
    return v_flex().id("tab-menu").track_focus(this.handle).w_full().min_h(0).p(5).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "down") this.at = (this.at + 1) % ITEMS.length;
        else if (e.key === "up") this.at = (this.at + ITEMS.length - 1) % ITEMS.length;
        else if (e.key === "enter") this.choose(ITEMS[this.at]);
        else if (e.key === "escape") closeOverlay(props().overlay);
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .children(ITEMS.map((item, i) => v_flex()
        .when(Boolean(item.line), (el) => el.child(div().mx(7).my(4).h(1).bg(t.border)))
        .child(h_flex().id(`tm-${i}`).h(31).px(8).gap(9).rounded(7).items_center().text_color(t.foreground)
          .when(i === this.at, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
          .on_click(() => this.choose(item))
          .child(svg(`mods/workspace-chrome/${item.icon}.svg`).size(14).flex_none().text_color(t.muted))
          .child(div().flex_1().child(item.label))
          .child(div().text_size(11).text_color(t.dim).child(hint(item.actions))))));
  }
}

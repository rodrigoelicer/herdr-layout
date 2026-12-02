// Modified from Herdr's built-in `files` mod (Apache License 2.0, see LICENSES/Apache-2.0.txt).
// Files: the drawer's tree (tree.js), the editor panes it opens (editor.js) and its right-click
// menu (menu.js). A copy whose props carry a `slot` is an editor pane, one with `menu` the
// menu's popup; any other copy is the tree.
import { View } from "gpui-kit";
import { props, nextCommand } from "herdr";
import { Tree } from "./tree.js";
import { FileEditor } from "./editor.js";
import { Menu } from "./menu.js";
import { loadIcons } from "./icons.js";

export default class Files extends View {
  init(_props, cx) {
    loadIcons(); // so the tab bar and Git Changes get file icons from any copy, tree or editor
    const p = props();
    this.part = p?.menu ? new Menu() : p?.slot ? new FileEditor() : new Tree();
    this.part.init(cx);
    cx.spawn(async (cx) => { for (;;) { this.part.command?.(await nextCommand(), cx); cx.notify(); } });
  }

  render(cx) { return this.part.render(cx); }

  async close(cx) { await this.part.close?.(cx); }
}

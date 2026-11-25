// Modified from Herdr's built-in `changes` mod (Apache License 2.0, see LICENSES/Apache-2.0.txt).
// Git changes: the sidebar's Changes section (list.js) and the diff tab it opens (diff.js).
// A copy whose props name a `space` is that space's diff tab; any other copy is the list.
import { View } from "gpui-kit";
import { props } from "herdr";
import { ChangesList } from "./list.js";
import { DiffView } from "./diff.js";

export default class Changes extends View {
  init(_props, cx) {
    this.part = props()?.space ? new DiffView() : new ChangesList();
    this.part.init(cx);
  }

  render(cx) { return this.part.render(cx); }
}

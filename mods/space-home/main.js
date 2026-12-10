// Home: every space keeps a Home tab, so closing all its other tabs leaves the space in the
// sidebar instead of closing it, and Home shows what to pick up there. Two kinds of copy:
// the keeper (props {view: "keeper"}, one 0 px block in the status bar; keeper.js) and a space's
// Home page (props {space}, the pane of its Home tab; home.js).
import { View } from "gpui-kit";
import { props } from "herdr";
import { Keeper } from "./keeper.js";
import { Home } from "./home.js";

export default class SpaceHome extends View {
  init(_props, cx) {
    this.part = props()?.view === "keeper" ? new Keeper(cx) : new Home(cx);
  }

  render(cx) {
    return this.part.render(cx);
  }
}

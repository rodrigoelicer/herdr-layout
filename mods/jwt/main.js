// JWT: copies an access token to the clipboard, from a status bar chip, Cmd-Shift-J or the
// palette ("Copy JWT"). The token is what a command prints on standard output; one line on
// standard error, if any, says whose it is and goes in the toast. The command and the
// folder it runs in come from jwt.json in Herdr's home folder, a local file the repository
// ignores, since both name a project:
//   { "dir": "~/code/my-app", "command": ["just", "local", "token"] }
// Without it the chip is empty and the shortcut says what is missing.
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { exec, readTextFile, appHome, home, theme, notify, nextCommand, checking } from "herdr";

const COPIED_MS = 2000;

export default class Jwt extends View {
  init(_props, cx) {
    this.config = null;
    this.state = "idle"; // idle | busy | copied
    if (checking()) return;
    this.load(cx);
    cx.timer.every(30_000, (cx) => this.load(cx));
    cx.spawn(async (cx) => { for (;;) { if ((await nextCommand()) === "copy") this.copy(cx); } });
  }

  load(cx) {
    cx.spawn(async (cx) => {
      this.config = await readConfig();
      cx.notify();
    });
  }

  copy(cx) {
    if (this.state === "busy") return;
    cx.spawn(async (cx) => {
      const config = this.config ?? (this.config = await readConfig());
      if (!config) {
        notify({ title: "JWT", body: `No command set: add jwt.json to ${appHome()}.`, level: "warning" });
        return;
      }
      this.state = "busy";
      cx.notify();
      try {
        const [command, ...args] = config.command;
        const r = await exec(command, args, { cwd: config.dir });
        const token = r.stdout.trim();
        // just adds its own "error: recipe ... failed" line; the recipe's reason is the rest.
        const said = r.stderr.split("\n").map((l) => l.trim()).filter((l) => l && !/^error: recipe/.test(l)).join("\n");
        if (r.code !== 0 || !token) throw new Error(said || `${config.command.join(" ")} exited ${r.code}`);
        cx.write_to_clipboard(token);
        notify({ title: "JWT copied", body: said || undefined, level: "success", timeout: 4000 });
        this.state = "copied";
        cx.timer.after(COPIED_MS, (cx) => { this.state = "idle"; cx.notify(); });
      } catch (e) {
        this.state = "idle";
        notify({ title: "JWT not copied", body: String(e?.message ?? e), level: "error" });
      }
      cx.notify();
    });
  }

  render() {
    const t = theme(), config = this.config;
    const bar = h_flex().size_full().min_w(0).px(10).items_center().justify_end().bg(t.chrome).border_t(1).border_color(t.border).text_size(11.8).text_color(t.muted);
    if (!config) return bar;
    const copied = this.state === "copied", busy = this.state === "busy";
    const tip = `Copy a JWT (Cmd-Shift-J): runs ${config.command.join(" ")} in ${config.dir}`;
    return bar.child(h_flex().id("jwt-chip").gap(5).items_center().cursor_pointer().tooltip(tip).accessibility_label(tip)
      .when(copied, (s) => s.text_color(t.done))
      .hover((s) => s.text_color(copied ? t.done : t.foreground))
      .on_click((_e, cx) => this.copy(cx))
      .child(svg(copied ? "mods/jwt/check.svg" : "mods/jwt/key.svg").size(13).flex_none())
      .child(div().child(busy ? "JWT…" : copied ? "Copied" : "JWT")));
  }
}

// jwt.json as { dir, command: string[] }, `~` expanded; null when missing or malformed.
async function readConfig() {
  try {
    const text = await readTextFile(`${appHome()}/jwt.json`);
    const c = text ? JSON.parse(text) : null;
    const ok = c && typeof c.dir === "string" && Array.isArray(c.command) && c.command.length && c.command.every((a) => typeof a === "string");
    return ok ? { dir: c.dir.replace(/^~(?=$|\/)/, home()), command: c.command } : null;
  } catch { return null; }
}

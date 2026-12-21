// The keeper: one copy, 0 px wide in the status bar. Herdr closes a space with its last tab, so
// the keeper gives every space a Home tab (this mod as a pane) first in its row of tabs and put
// away (settled) while another tab shows: closing every other tab leaves the space, on its Home.
//
// It also remembers where each space is while it has terminals (its name, its first terminal's
// folder, and the folders its Claude chats started in), because a space nobody named is called
// after its first terminal: with none left it would go back to the folder it was made in (often
// the home folder, "~"). When the last terminal goes, the keeper names the space with the name it
// last had, and when a terminal is back it gives Herdr its own naming back.
import { div } from "gpui-kit";
import { spaces, panes, terminals, machines, focused, shared, setShared, run, notify, nextCommand, checking } from "herdr";
import { MOD, RECORDS, homeTab, contents, busyAgents, sleep, placeOf } from "./common.js";

// A command the keeper asked for is asked again only after this long (it lands within a frame;
// a write to another machine's layout can take a moment or fail).
const RETRY_MS = 4000;
const MAX_FOLDERS = 6;
const SWEEP_MS = 1500;

const unique = (list) => [...new Set(list.filter(Boolean))];

export class Keeper {
  constructor(cx) {
    this.asked = {};
    this.on = !checking();
    if (!this.on) return;
    cx.timer.every(SWEEP_MS, () => this.sweep());
    cx.spawn(async () => {
      for (;;) {
        const command = await nextCommand();
        try { this.command(command); } catch (e) { notify({ title: "Home", body: String(e?.message ?? e), level: "error" }); }
      }
    });
  }

  // Palette entries (mod.json), and Cmd-T and Cmd-Shift-T outside Home (keys.json,
  // layout:main-graph). The Home pages take only their own keys ("claude", "shell").
  command(command) {
    const s = spaces().find((x) => x.active);
    if (command === "new-terminal" || command === "new-claude") return this.newTab(s, command === "new-claude");
    if (!s) return;
    const ps = panes(), home = homeTab(s, ps);
    if (command === "show" && home) run("tab.select", { id: home.id });
    if (command === "sleep") {
      const busy = busyAgents(s);
      if (busy.length) {
        notify({ title: `${s.name} is busy`, body: `${busy.length === 1 ? "An agent is" : `${busy.length} agents are`} working or waiting for you there. Its Home's Put to sleep can close it anyway.`, level: "warning", action: home ? { name: "tab.select", args: { id: home.id } } : undefined });
        return;
      }
      sleep(s, ps);
    }
  }

  // A new tab, as Herdr's tab.new makes one: where the focused terminal is. With a mod focused
  // instead (the Git Graph alone in its tab, an editor), where the space is (placeOf), not where
  // Herdr would start it: the folder the space was made in, often the home folder.
  newTab(s, claude) {
    const f = focused();
    const folder = s && !f?.terminal ? placeOf(s) : null;
    const args = { ...(s ? { space: s.id } : {}), ...(folder ? { folder } : {}), ...(claude ? { name: "Claude Code", argv: ["claude"] } : {}) };
    run("tab.new", args);
  }

  // At most one ask per thing per RETRY_MS, so a sweep that runs again before Herdr's data
  // catches up doesn't ask twice.
  ask(key, name, args) {
    const now = Date.now();
    if (now - (this.asked[key] ?? 0) < RETRY_MS) return false;
    this.asked[key] = now;
    try { run(name, args); } catch (e) { console.log(`space-home: ${name} failed: ${e?.message ?? e}`); }
    return true;
  }

  sweep() {
    if (!this.on) return;
    const ready = new Set(machines().filter((m) => m.layout === "ready").map((m) => m.name ?? null));
    if (!ready.has(null)) return;
    const ps = panes(), ts = terminals(), before = shared(RECORDS) ?? {}, after = {};
    for (const s of spaces()) {
      const machine = s.machine ?? null;
      const rec = { name: null, place: null, folders: [], frozen: null, ...(before[s.id] ?? {}), machine };
      after[s.id] = rec;
      if (!ready.has(machine)) continue;
      const { home, terminals: live } = contents(s, ps);
      if (!home) this.ask(`new ${s.id}`, "tab.new", { space: s.id, mod: MOD, props: { space: s.id }, name: "Home", focus: false });
      else {
        if (home.index !== 1) this.ask(`move ${home.id}`, "tab.move", { id: home.id, index: 1 });
        if (!home.active && !home.settled) this.ask(`settle ${home.id}`, "tab.settle", { id: home.id });
        // Its pane's header reads "Home", not the mod's folder name.
        const pane = ps.find((p) => p.mod === MOD && p.tab === home.id);
        if (pane && pane.name !== "Home") this.ask(`name ${pane.pane}`, "pane.rename", { pane: pane.pane, name: "Home" });
      }
      if (live.length) {
        if (rec.frozen !== null) {
          // Ours: give the name back to Herdr. Renamed by the person meanwhile: theirs to keep.
          if (s.named && s.name === rec.frozen) this.ask(`thaw ${s.id}`, "space.rename", { id: s.id, name: "" });
          else rec.frozen = null;
        } else if (!s.named) rec.name = s.name;
        const ids = new Set(live.map((p) => p.terminal));
        const started = ts.filter((t) => t.state === "live" && ids.has(t.address)).map((t) => t.labels?.["claude.cwd"]);
        rec.place = live.find((p) => p.cwd)?.cwd ?? rec.place;
        rec.folders = unique([...started, ...live.map((p) => p.cwd), ...rec.folders]).slice(0, MAX_FOLDERS);
      } else if (home && rec.frozen === null && !s.named && rec.name && s.name !== rec.name) {
        if (this.ask(`freeze ${s.id}`, "space.rename", { id: s.id, name: rec.name })) rec.frozen = rec.name;
      }
    }
    // A space on a machine that isn't answering now keeps what was known of it.
    for (const [id, rec] of Object.entries(before)) if (!(id in after) && !ready.has(rec?.machine ?? null)) after[id] = rec;
    if (JSON.stringify(after) !== JSON.stringify(before)) setShared(RECORDS, after);
  }

  render() {
    this.sweep();
    return div();
  }
}

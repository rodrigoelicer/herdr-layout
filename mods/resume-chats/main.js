// Resume chats: after a reboot or a logout, herdr-core gives each lost terminal a bare shell in
// its last folder and never runs its command again, so the tabs come back without their Claude
// chats. This copy finds those terminals and types `claude --resume <session>` into each.
//
// The session comes from labels the Claude Code plugin `claude-mods/resume-chats` keeps on every
// terminal Claude runs in: claude.session, claude.cwd (sessions are stored per folder),
// claude.transcript and claude.shell (the terminal's process id when Claude started). A terminal
// whose process id no longer matches claude.shell was restored. Quitting Claude removes the
// labels, so a chat closed on purpose stays closed. A chat with no message yet has no transcript
// (Claude saves none), so it comes back as a new Claude in the same folder.
//
// The block is 0px in the status row: it has nothing to show. The palette's "Resume Claude
// chats" also resumes a chat whose Claude died while its terminal lived on (a crash, a kill).
import { View, div } from "gpui-kit";
import { terminals, hc, exec, checking, notify, nextCommand, home } from "herdr";

const POLL_MS = 3_000;
// Starting several Claudes at once spikes CPU and memory, and a Claude that starts on a busy
// machine never shows its state: it asks the terminal once, as it starts, whether it takes
// status reports, and gives up after 2 s. So the chats start one at a time: the next waits
// until the one before it has reported, SETTLE_MS at most.
const STAGGER_MS = 1_500;
const SETTLE_MS = 20_000;
const SESSION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// On globalThis so a reload (saving a file) doesn't check or resume anything twice. Each field
// is filled on its own, since an object made by an older build survives the reload.
const state = (globalThis[Symbol.for("herdr.resumeChats")] ??= {});
state.decided ??= new Set();
state.since ??= new Map();
state.busySince ??= 0;
// How long a terminal that isn't ready to tell is asked again before it is left alone.
const GIVE_UP_MS = 5 * 60_000;

export default class ResumeChats extends View {
  init(_props, cx) {
    if (checking()) return;
    cx.spawn(async (cx) => { for (;;) { await this.sweep(cx, false); await cx.sleep(POLL_MS); } });
    cx.spawn(async (cx) => { for (;;) { if ((await nextCommand()) === "run") await this.sweep(cx, true); } });
  }

  render() { return div(); }

  // Resumes every labelled terminal that needs it. Automatic sweeps look at each terminal once
  // per label set (`decided`); a manual one looks at all of them again.
  async sweep(cx, manual) {
    // A sweep cut off by a reload never clears busySince, so it lapses.
    if (Date.now() - state.busySince < 60_000) return;
    const labelled = terminals().filter((t) => t.state === "live" && t.labels?.["claude.session"]);
    const todo = manual ? labelled : labelled.filter((t) => !state.decided.has(keyOf(t)));
    if (!todo.length) {
      if (manual) notify({ title: "Resume Claude chats", body: "No chat to resume.", level: "info" });
      return;
    }
    state.busySince = Date.now();
    const resumed = [], gone = [];
    try {
      for (const t of todo) {
        const key = keyOf(t), verdict = await this.check(t.address, manual);
        if (verdict === "later") {
          if (!state.since.has(key)) state.since.set(key, Date.now());
          if (Date.now() - state.since.get(key) < GIVE_UP_MS) continue;
        }
        state.since.delete(key);
        state.decided.add(key);
        if (typeof verdict === "string") continue;
        if (resumed.length) await settled(cx, resumed[resumed.length - 1]);
        const done = await resume(t.address, verdict);
        if (done === "gone") gone.push(verdict.cwd);
        else if (done) resumed.push(t.address);
      }
    } finally {
      state.busySince = 0;
    }
    if (resumed.length) {
      const n = resumed.length;
      notify({ title: "Claude chats resumed", body: `${n} chat${n === 1 ? "" : "s"} picked up where ${n === 1 ? "it" : "they"} left off.`, level: "success" });
    } else if (manual && !gone.length) {
      notify({ title: "Resume Claude chats", body: "No chat to resume: Claude is running wherever one was open.", level: "info" });
    }
    if (gone.length) {
      const n = gone.length, list = [...new Set(gone)].map((f) => (f.startsWith(`${home()}/`) ? `~${f.slice(home().length)}` : f)).join(", ");
      notify({ title: `${n} Claude chat${n === 1 ? "" : "s"} not resumed`, body: `${n === 1 ? "Its folder is" : "Their folders are"} gone (${list}): a deleted worktree, say. \`claude --resume\` picks ${n === 1 ? "it" : "them"} up anywhere.`, level: "warning" });
    }
  }

  // "later" while the terminal isn't ready to tell, "skip" when it needs nothing, else its
  // { pid, session, cwd, transcript } to resume.
  async check(address, manual) {
    let d;
    try {
      const r = await hc(["get", address, "--json"]);
      if (r.code !== 0) return "later";
      d = JSON.parse(r.stdout);
    } catch { return "later"; }
    const l = d.labels ?? {};
    if (d.state !== "live" || !SESSION.test(l["claude.session"] ?? "")) return "skip";
    const restored = String(d.pid) !== l["claude.shell"];
    if (!restored && !manual) return "skip";
    if (!d.foreground) return "later"; // the restored shell hasn't started yet
    // Only into a bare shell. A restored shell first runs its startup files' programs in front
    // (pyenv, nvm: a second, or most of a minute right after a boot), so it is asked again;
    // anything in front of a shell that was never lost is someone using it.
    if (d.foreground.pid !== d.pid) return restored ? "later" : "skip";
    return { pid: d.pid, session: l["claude.session"], cwd: l["claude.cwd"] || null, transcript: l["claude.transcript"] || null };
  }
}

// Types the resume command into the terminal's shell. claude.shell moves to the shell's pid
// first, so a resume that fails isn't tried again on every start. "gone" when the chat's folder
// no longer exists (a deleted worktree): `cd` there would fail, and the chat isn't started in
// another folder in its stead.
async function resume(address, { pid, session, cwd, transcript }) {
  try {
    const here = !cwd || (await exec("/bin/test", ["-d", cwd])).code === 0;
    await hc(["label", address, `claude.shell=${pid}`]);
    if (!here) return "gone";
    const saved = !transcript || (await exec("/bin/test", ["-f", transcript])).code === 0;
    const command = `${cwd ? `cd ${quote(cwd)} && ` : ""}claude${saved ? ` --resume ${session}` : ""}`;
    return (await hc(["send", address, command])).code === 0;
  } catch { return false; }
}

// Waits until the chat in `address` has reported its state to the terminal: at least
// STAGGER_MS, at most SETTLE_MS. A terminal's `reported` starts false again when it is restored.
async function settled(cx, address) {
  const until = Date.now() + SETTLE_MS;
  await cx.sleep(STAGGER_MS);
  while (Date.now() < until) {
    state.busySince = Date.now(); // the sweep is still going: no other one starts
    try {
      const r = await hc(["get", address, "--json"]);
      if (r.code === 0 && JSON.parse(r.stdout).reported) return;
    } catch { /* asked again */ }
    await cx.sleep(1_000);
  }
}

const keyOf = (t) => `${t.address} ${t.labels["claude.session"]} ${t.labels["claude.shell"] ?? ""}`;
const quote = (s) => `'${s.replaceAll("'", `'\\''`)}'`;

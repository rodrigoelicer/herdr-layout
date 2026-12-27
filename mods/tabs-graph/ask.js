// Closing a tab asks first, in Herdr's confirm dialog, however it is closed from here: the ×, a
// middle click, the tab's menu, Cmd-W, and Cmd-Shift-W on a tab's only pane (keys.json).
import { spaces, panes, focused, run, openOverlay, closeOverlay } from "herdr";

// A space's Home tab (mods/space-home): a house at the left of the strip, not a tab like the others.
export const isHomeTab = (tab, ps) => ps.some((p) => p.tab === tab.id && p.mod === "space-home");

// The pane a tab is named after: its first agent's, else its first.
export const leadOf = (tab) => { const own = panes().filter((p) => p.tab === tab.id); return own.find((p) => p.program?.agent) ?? own[0]; };

// Same as the agents mod: drops a status glyph, keeps a leading bracket or quote.
const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();

// A tab Herdr named (unnamed, or after its program) follows its agent's live
// title, as the agents list does; a name the person gave stays.
export function label(tab, lead) {
  const prog = lead?.program?.name;
  const base = tab.named ? tab.name : prog ?? "Terminal";
  if (!lead?.program?.agent) return base;
  const live = clean(lead.title);
  // clean() would strip a path's leading ~ or /: test the title with only its status glyph gone.
  const path = /^[~/]|^[A-Za-z]:\\/.test((lead.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== lead.terminal && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== lead.program.key;
  return (tab.name === prog || !tab.named) && telling ? live : base;
}

// The dialog open now, so a second Cmd-W replaces it instead of stacking another.
let asked = null;

export function askClose(id) {
  const space = spaces().find((s) => s.tabs.some((c) => c.id === id)), tab = space?.tabs.find((c) => c.id === id);
  if (!tab) return;
  // Home has nothing to lose, and Herdr itself asks when it is the space's last tab.
  if (isHomeTab(tab, panes())) { run("tab.close", { id }); return; }
  const lead = leadOf(tab), who = lead?.program?.agent ? lead.program.name : "An agent";
  const detail = tab.status === "working" ? `${who} is still working in it: closing ends it mid-turn.`
    : tab.status === "blocked" ? `${who} is waiting for you in it.`
    : tab.panes > 1 ? `Its ${tab.panes} panes close with it, and whatever runs in them ends.`
    : lead?.terminal ? "Whatever runs in it ends." : "Only this tab closes.";
  const last = space.tabs.length === 1 ? ` It is the last tab of ${space.name}, so the space closes too.` : "";
  if (asked) try { closeOverlay(asked); } catch { /* already closed */ }
  // `confirmed`: Herdr would ask again for a space's last tab.
  asked = openOverlay({ mod: "confirm", kind: "dialog", width: 420, height: 190, props: {
    title: `Close ${label(tab, lead)}?`, detail: detail + last, command: { name: "tab.close", args: { id, confirmed: true } } } });
}

// Cmd-W and Cmd-Shift-W: "close" is the shown tab, "close-pane" the focused pane, which takes
// its tab with it when it is the only one.
export function closeCommand(command) {
  const tab = spaces().find((s) => s.active)?.tabs.find((c) => c.active);
  if (command === "close" && tab) askClose(tab.id);
  if (command !== "close-pane") return;
  const pane = focused()?.pane, own = panes().filter((p) => p.tab === tab?.id);
  if (own.length === 1 && (!pane || own[0].pane === pane)) askClose(tab.id);
  else run("pane.close", pane ? { pane } : {});
}

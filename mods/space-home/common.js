// What the keeper and the Home page share.
import { shared, run, agents } from "herdr";

export const MOD = "space-home";
// {[space id]: {name, place, folders, frozen, machine}}, kept by the keeper (keeper.js) and read by
// the Home page and by spaces-tree (where a space without terminals is, for its git).
export const RECORDS = "space-home.spaces";

export const records = () => shared(RECORDS) ?? {};

// The space's Home tab: the one whose pane is this mod. `ps`: panes(), read once by the caller.
export function homeTab(s, ps) {
  if (!s) return null;
  const mine = new Set(ps.filter((p) => p.mod === MOD).map((p) => p.tab));
  return s.tabs.find((t) => mine.has(t.id)) ?? null;
}

// The space's tabs other than Home, and its terminals: theirs, and any split beside Home in
// its own tab (Cmd-D on Home), which keep the space awake too.
export function contents(s, ps) {
  const home = homeTab(s, ps);
  const tabs = s.tabs.filter((t) => t.id !== home?.id);
  const ids = new Set(tabs.map((t) => t.id));
  return { home, tabs, terminals: ps.filter((p) => p.terminal && (ids.has(p.tab) || p.tab === home?.id)) };
}

// Agents in the space that are doing something or waiting on the person.
export const busyAgents = (s) => agents().filter((a) => a.space === s.id && (a.status === "working" || a.status === "blocked"));

// Puts a space to sleep: Home is shown and every other tab closes (their programs end). Claude
// chats are saved by Claude itself, and Home lists them to pick up again.
export function sleep(s, ps) {
  const { home, tabs, terminals } = contents(s, ps);
  if (!home) return false;
  if (!home.active) run("tab.select", { id: home.id });
  for (const t of tabs) run("tab.close", { id: t.id, confirmed: true });
  for (const p of terminals) if (p.tab === home.id) run("pane.close", { pane: p.pane });
  return true;
}

// Where a space's new tabs should start: where its first terminal is (or was, while it sleeps).
export const placeOf = (s) => records()[s.id]?.place || s.folder || null;

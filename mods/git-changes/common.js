// What the sidebar list (list.js) and the diff tab (diff.js) share.

// Reads write nothing under .git (no index refresh or lock, no fsmonitor cookie):
// the folder watch would see it, and every refresh would start the next one.
export const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];
// Paths reach git as written: a file named ":x" or "*.js" is that file, never a pattern.
export const LITERAL = ["--literal-pathspecs"];
export const icon = (name) => `mods/git-changes/${name}.svg`;

// The list asks a space's diff tab what to show, through this VM (both are copies of this
// mod): the latest request per space id, ordered by `n`, which the diff tab also keeps in
// its localStorage so a restart shows the same diff.
const state = globalThis[Symbol.for("herdr.gitChanges.v1")] ??= { requests: new Map(), n: 0 };
export function requestDiff(space, request) {
  state.n = Math.max(Date.now(), state.n + 1);
  state.requests.set(space, { ...request, n: state.n });
}
export const diffRequest = (space) => state.requests.get(space) ?? null;

// A diff tab's name: the file, and which side of the index it shows.
export const diffTitle = (request) => `${request.path.split("/").pop()}${request.section === "staged" ? " (staged)" : ""}`;

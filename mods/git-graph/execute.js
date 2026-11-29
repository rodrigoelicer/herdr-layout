// Action execution is separate from the UI so context checks can be tested
// against disposable repositories. exec has Herdr's (program, argv, options) shape.
import { READ, STASH_ACTIONS, commandsFor, doneText, gitError } from "./git.js";

export async function executeAction(action, values, ctx, exec) {
  const git = (args) => exec("git", args, { cwd: ctx.root, on: ctx.on });
  let commands = commandsFor(action, values, ctx);
  // A dialog/menu describes this snapshot, not whatever HEAD happens to be
  // when the user confirms it. Fetch does not operate on the current branch.
  if (action.type !== "fetch") {
    const head = await git([...READ, "rev-parse", "--verify", "-q", "HEAD"]);
    const branch = await git([...READ, "symbolic-ref", "-q", "--short", "HEAD"]);
    // Exit 1 means unborn HEAD or detached HEAD, respectively. Other failures
    // are not empty states and must not authorize a mutation.
    if (![0, 1].includes(head.code) || ![0, 1].includes(branch.code)) {
      return { ok: false, message: "Cannot verify the repository state. Close this action and refresh the graph." };
    }
    const actualHead = head.code === 0 ? head.stdout.trim() : null;
    const actualBranch = branch.code === 0 ? branch.stdout.trim() : null;
    if (actualHead !== ctx.head || actualBranch !== ctx.current) {
      return { ok: false, stale: true, message: "The repository's branch or HEAD changed. Close this action, refresh the graph, and review it again." };
    }
  }
  if (STASH_ACTIONS.includes(action.type)) {
    const stash = await git([...READ, "rev-parse", "--verify", "-q", action.selector]);
    if (stash.code !== 0 || stash.stdout.trim() !== action.hash) {
      return { ok: false, stale: true, message: "The stash list changed. Close this action, refresh the graph, and review it again." };
    }
  }
  // A remote label's checkout moves the local branch only when it's behind: read how it stands.
  if (action.type === "checkoutAt") {
    const since = await standing(git, `refs/heads/${action.branch}`, `refs/remotes/${action.name}`);
    if (!since) return { ok: false, stale: true, message: `${action.branch} or ${action.name} is gone. Close this action and refresh the graph.` };
    const current = ctx.current === action.branch;
    if (current && since === "diverged") {
      return { ok: false, message: `${action.branch} and ${action.name} both have commits the other doesn't, so it can't fast-forward. Merge or rebase to bring them together.` };
    }
    values = { ...values, since, current };
    commands = commandsFor(action, values, ctx);
  }
  // Staging everything would mark unresolved conflicts resolved and commit their markers.
  if (action.type === "commit" && values.all) {
    const unmerged = await git([...READ, "ls-files", "--unmerged"]);
    if (unmerged.code !== 0 || unmerged.stdout.trim()) {
      return { ok: false, message: "There are unresolved merge conflicts. Resolve them first, or untick \"Stage every change\" to let git decide." };
    }
  }
  // Git has no transaction spanning these commands and other terminals. This
  // preflight detects an already changed context; it cannot lock out future edits.
  for (const args of commands) {
    const result = await git(args);
    if (result.code !== 0) return { ok: false, message: gitError(result) };
  }
  return { ok: true, done: doneText(action, values) };
}

// How the commit `local` names stands against `remote`'s: "same", "behind" (it can
// fast-forward), "ahead" or "diverged"; null when either is missing.
async function standing(git, local, remote) {
  const [a, b] = await Promise.all([local, remote].map((r) => git([...READ, "rev-parse", "--verify", "-q", `${r}^{commit}`])));
  if (a.code !== 0 || b.code !== 0) return null;
  if (a.stdout.trim() === b.stdout.trim()) return "same";
  const contains = async (older, newer) => {
    const r = await git([...READ, "merge-base", "--is-ancestor", older, newer]);
    if (r.code !== 0 && r.code !== 1) throw new Error(gitError(r));
    return r.code === 0;
  };
  if (await contains(local, remote)) return "behind";
  return (await contains(remote, local)) ? "ahead" : "diverged";
}

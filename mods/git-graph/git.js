// Git for the graph, with no herdr imports so node can test it: reading the
// history, the labels on each row and where they sit, and the actions behind
// the menus. Commands are argv arrays, never a shell line.

// Reads write nothing under .git (no index refresh or lock, no fsmonitor
// cookie), so the folder watch never wakes for the panel's own reads.
export const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];
export const STATUS = ["status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"];
export const UNCOMMITTED = "*";
// Git's pretty fields are NUL-free strings; -z terminates each seven-field record.
const FORMAT = "%H%x00%P%x00%an%x00%ae%x00%at%x00%D%x00%s";
const objectId = (s) => typeof s === "string" && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(s);
const refName = (s) => typeof s === "string" && s.length > 0 && !/^[-/]/.test(s)
  && !/[\x00-\x20\x7f~^:?*\[\\]/.test(s) && !s.includes("..") && !s.includes("@{")
  && s !== "@" && !s.endsWith(".") && s.split("/").every((p) => p && !p.startsWith(".") && !p.endsWith(".lock"));

function checkCommit(commit) {
  if (!objectId(commit?.hash) || !Array.isArray(commit.parents) || !commit.parents.every(objectId)) {
    throw new Error("Invalid commit identity");
  }
}

// refs: null walks every branch; otherwise the branches picked in the Branches dropdown,
// as full ref names ("refs/heads/x", "refs/remotes/origin/x") or "HEAD" (the current branch).
export function logArgs({ refs, remotes, limit }) {
  // All branches walks local branches, tags, remote branches (with Remotes) and HEAD, as other Git tools do.
  // Not `--all`: it also walks the private refs of other tools, such as the per-turn checkpoints of
  // T3 Code (refs/t3/checkpoints/*), which have no label and show up as orphan commits.
  // `--ignore-missing` keeps a repository with no commits (no HEAD yet) an empty log, and a picked
  // branch deleted since out of the walk.
  const scope = refs ? ["--ignore-missing", ...refs.filter(branchRef)] : ["--branches", "--tags", ...(remotes ? ["--remotes"] : []), "--ignore-missing", "HEAD"];
  return ["log", "-z", ...scope, "--date-order", "--decorate=full", `-n${limit}`, `--format=${FORMAT}`];
}

// A ref the Branches dropdown may pass to git log: never an option, never another kind of ref.
export const branchRef = (r) => r === "HEAD" || (typeof r === "string" && /^refs\/(heads|remotes)\//.test(r) && refName(r.replace(/^refs\/(heads|remotes)\//, "")));

// A saved branch selection as git log walks it: what still exists, without remote branches
// while Remotes is off. null (every branch) when nothing picked is left.
export function liveFilter(picked, { remotes, refs, head }) {
  if (!Array.isArray(picked)) return null;
  const live = picked.filter((r) => branchRef(r) && (r === "HEAD" ? head : refs.has(r)) && (remotes || !r.startsWith("refs/remotes/")));
  return live.length ? live : null;
}

// Stashes, newest first: their own commit, the commit they were made on (the first
// parent; the second is the index, the third the untracked files when there are any).
const STASH_FORMAT = "%H%x00%P%x00%an%x00%ae%x00%at%x00%gd%x00%s";
export const STASHES = ["stash", "list", "-z", `--format=${STASH_FORMAT}`];
const stashName = (s) => typeof s === "string" && /^stash@\{\d+\}$/.test(s);
// Actions on one stash: they name it as stash@{n}, which shifts when a stash is added or dropped,
// so execute.js checks it still names the stash the menu was opened on (its hash).
export const STASH_ACTIONS = ["stashApply", "stashPop", "stashBranch", "stashDrop"];

export function parseStashes(text) {
  if (!text) return [];
  const fields = text.split("\0");
  // Stashes are extra rows: a list git words differently is left out, never an error for the graph.
  if (fields.pop() !== "" || fields.length % 7 !== 0) return [];
  const stashes = [];
  for (let i = 0; i < fields.length; i += 7) {
    const [hash, parents, author, email, time, selector, subject] = fields.slice(i, i + 7);
    const [base, , untracked] = parents ? parents.split(" ") : [];
    if (!objectId(hash) || !objectId(base) || (untracked && !objectId(untracked)) || !stashName(selector) || !/^\d+$/.test(time)) continue;
    stashes.push({ hash, parents: [base], untracked: untracked ?? null, author, email, time: Number(time), subject,
      stash: selector, refs: [{ kind: "stash", name: selector }], head: false });
  }
  return stashes;
}

// Stashes drawn among the commits, as Git Graph does: by date, but always above the
// commit they were made on, so the line runs down to it. A stash whose commit isn't
// loaded (another branch, or older history) shows once that commit does.
export function withStashes(commits, stashes) {
  if (!stashes.length) return commits;
  const at = new Map(commits.map((c, i) => [c.hash, i])), before = new Map();
  for (const s of stashes) {
    const base = at.get(s.parents[0]);
    if (base === undefined) continue;
    let i = commits.findIndex((c) => c.time <= s.time);
    if (i < 0 || i > base) i = base;
    if (!before.has(i)) before.set(i, []);
    before.get(i).push(s);
  }
  return commits.flatMap((c, i) => [...(before.get(i) ?? []).sort((a, b) => b.time - a.time), c]);
}

export function parseRefs(text) {
  const refs = [];
  for (let name of text ? text.split(", ") : []) {
    const head = name.startsWith("HEAD -> ");
    if (head) name = name.slice(8);
    if (name === "HEAD") refs.push({ kind: "detached", name: "HEAD" });
    else if (name.startsWith("refs/heads/") && refName(name.slice(11))) refs.push({ kind: "branch", name: name.slice(11), head });
    else if (name.startsWith("tag: refs/tags/") && refName(name.slice(15))) refs.push({ kind: "tag", name: name.slice(15) });
    else if (name.startsWith("refs/remotes/") && !name.endsWith("/HEAD") && refName(name.slice(13))) refs.push({ kind: "remote", name: name.slice(13) });
  }
  return refs;
}

export function parseLog(text) {
  if (!text) return [];
  const fields = text.split("\0");
  if (fields.pop() !== "" || fields.length % 7 !== 0) throw new Error("Invalid history framing");
  const commits = [];
  for (let i = 0; i < fields.length; i += 7) {
    const [hash, parents, author, email, time, refs, subject] = fields.slice(i, i + 7);
    const parsed = parseRefs(refs);
    const commit = { hash, parents: parents ? parents.split(" ") : [], author, email, time: Number(time), refs: parsed, subject,
      head: parsed.some((r) => r.head || r.kind === "detached") };
    checkCommit(commit);
    if (!/^\d+$/.test(time) || !Number.isSafeInteger(commit.time)) throw new Error("Invalid commit time");
    commits.push(commit);
  }
  return commits;
}

// `git status --porcelain=v1 -z --no-renames`: one NUL-terminated "XY path" per file.
export function parseStatus(text) {
  return text.split("\0").filter(Boolean).map((entry) => {
    const xy = entry.slice(0, 2), path = entry.slice(3);
    const status = xy === "??" ? "A" : xy.includes("U") || xy === "AA" || xy === "DD" ? "U" : xy.includes("D") ? "D" : xy.includes("A") ? "A" : "M";
    // staged: the index differs from HEAD (conflicts aren't staged changes).
    return { path, status, untracked: xy === "??", staged: status !== "U" && xy[0] !== " " && xy[0] !== "?" };
  });
}

// The working tree's changes as the newest row, drawn dashed to HEAD.
export function withUncommitted(commits, changes, head) {
  if (!changes) return commits;
  return [{ hash: UNCOMMITTED, parents: head ? [head] : [], uncommitted: true, dashed: true, refs: [], head: false,
    subject: `Uncommitted changes (${changes})`, author: "", email: "", time: null }, ...commits];
}

// Labels are drawn at these exact widths (monospace text, fixed padding and
// icon), so a press can be matched to the label under it: a virtual list's
// rows can't hold their own handlers.
// Names are shown in full: a long label pushes the description aside, never the fixed columns.
export const LABEL = { CHAR: 6.6, PAD: 5, ICON: 13, GAP: 6, FONT: 11 };
const partWidth = (part) => Math.ceil(LABEL.PAD * 2 + (part.icon ? LABEL.ICON : 0) + part.text.length * LABEL.CHAR) + 1;

export function labelsOf(commit, remotesShown = true) {
  const labels = [], remotes = remotesShown ? commit.refs.filter((r) => r.kind === "remote") : [], paired = new Set();
  for (const ref of commit.refs) {
    if (ref.kind === "detached") labels.push({ kind: "head", head: true, parts: [{ kind: "head", name: "HEAD", text: "HEAD" }] });
    if (ref.kind !== "branch") continue;
    // A remote branch with the same name rides on its local branch's label, as in Git Graph.
    const parts = [{ kind: "branch", name: ref.name, text: ref.name, icon: true, head: ref.head }];
    for (const remote of remotes) {
      const slash = remote.name.indexOf("/");
      if (remote.name.slice(slash + 1) !== ref.name || paired.has(remote.name)) continue;
      paired.add(remote.name);
      parts.push({ kind: "remote", name: remote.name, text: remote.name.slice(0, slash), paired: true });
    }
    labels.push({ kind: "branch", head: ref.head, parts });
  }
  for (const remote of remotes) if (!paired.has(remote.name)) labels.push({ kind: "remote", parts: [{ kind: "remote", name: remote.name, text: remote.name, icon: true }] });
  for (const ref of commit.refs) if (ref.kind === "tag") labels.push({ kind: "tag", parts: [{ kind: "tag", name: ref.name, text: ref.name, icon: true }] });
  for (const ref of commit.refs) if (ref.kind === "stash") labels.push({ kind: "stash", parts: [{ kind: "stash", name: ref.name, text: ref.name, icon: true }] });
  // What's checked out comes first.
  labels.sort((a, b) => Number(Boolean(b.head)) - Number(Boolean(a.head)));
  for (const label of labels) {
    for (const part of label.parts) part.width = partWidth(part);
    label.width = label.parts.reduce((n, p) => n + p.width, 2); // + a 1 px border each side
  }
  return labels;
}

// The label part at `x` in a row whose labels start after a `start`-wide graph
// and are cut off at `limit` (the description column's right edge).
export function hitLabel(labels, x, start, limit = Infinity) {
  if (x >= limit) return null;
  let left = start;
  for (const label of labels ?? []) {
    left += LABEL.GAP;
    if (x >= left && x < left + label.width) {
      let at = left + 1;
      for (const part of label.parts) {
        if (x < at + part.width) return { label, part };
        at += part.width;
      }
      return { label, part: label.parts[label.parts.length - 1] };
    }
    left += label.width;
  }
  return null;
}

const shortHash = (hash) => hash.slice(0, 8);
const currentName = (ctx) => ctx.current ?? "HEAD";
const section = (...items) => items.filter(Boolean);
const item = (label, icon, action) => ({ label, icon, action });

// The right-click menu for a commit, a label part or the uncommitted row:
// Git Graph's menus, minus what needs VS Code. Sections are separated.
export function menuFor(target, ctx) {
  if (target.kind === "repo") return repoMenu(target, ctx);
  const cur = currentName(ctx), c = target.commit;
  let sections;
  if (target.kind === "uncommitted") {
    sections = [
      section(item("Commit…", "commit", { type: "commit", staged: Boolean(target.staged) })),
      section(item("Stash uncommitted changes…", "stash", { type: "stash" })),
      section(item("Reset uncommitted changes…", "reset", { type: "resetUncommitted" })),
      section(item("Show in Changes panel", "mods/changes/changes.svg", { type: "showChanges" })),
    ];
  } else if (target.kind === "branch") {
    const name = target.name, current = name === ctx.current;
    sections = [
      section(!current && item("Checkout branch", "branch", { type: "checkout", name }),
        item("Rename branch…", "rename", { type: "renameBranch", name }),
        !current && item("Delete branch…", "trash", { type: "deleteBranch", name })),
      section(!current && item(`Merge into ${cur}…`, "merge", { type: "merge", ref: name, what: `branch ${name}` }),
        !current && item(`Rebase ${cur} on this branch…`, "rebase", { type: "rebase", ref: name, what: `branch ${name}` })),
      // Pull on the checked-out branch's own label, as the Manygit row has it.
      section(current && ctx.remotes.length > 0 && ctx.upstreams?.[name] && item("Pull…", "fetch", { type: "pull", upstream: ctx.upstreams[name] }),
        ctx.remotes.length > 0 && item("Push branch…", "push", { type: "push", name })),
      section(item("Copy branch name", "copy", { type: "copy", text: name })),
    ];
  } else if (target.kind === "remote") {
    const name = target.name, slash = name.indexOf("/"), remote = name.slice(0, slash), branch = name.slice(slash + 1);
    const local = ctx.branches.includes(branch);
    // A remote label of its own sits on another commit than the local branch of its name:
    // checking it out brings that branch up to it (checkoutAt), so it never lands on old commits.
    sections = [
      section(!local ? item("Checkout branch…", "branch", { type: "checkoutRemote", name, remote, branch })
        : !target.paired ? item(branch === ctx.current ? `Fast-forward ${branch} to ${name}` : `Checkout ${branch} at ${name}`, "branch", { type: "checkoutAt", name, branch })
        : branch !== ctx.current && item(`Checkout ${branch}`, "branch", { type: "checkout", name: branch })),
      section(item(`Merge into ${cur}…`, "merge", { type: "merge", ref: name, what: `remote branch ${name}` })),
      section(item("Delete remote branch…", "trash", { type: "deleteRemoteBranch", name, remote, branch })),
      section(item("Copy branch name", "copy", { type: "copy", text: name })),
    ];
  } else if (target.kind === "stash") {
    const selector = target.name, hash = c.hash;
    sections = [
      section(item("Apply stash…", "stash", { type: "stashApply", selector, hash }),
        item("Pop stash…", "stash", { type: "stashPop", selector, hash }),
        item("Create branch from stash…", "plus", { type: "stashBranch", selector, hash })),
      section(item("Drop stash…", "trash", { type: "stashDrop", selector, hash })),
      section(item("Copy stash name", "copy", { type: "copy", text: selector }),
        item("Copy stash hash", "copy", { type: "copy", text: hash })),
    ];
  } else if (target.kind === "tag") {
    const name = target.name;
    sections = [
      section(item("Delete tag…", "trash", { type: "deleteTag", name })),
      section(ctx.remotes.length > 0 && item("Push tag…", "push", { type: "pushTag", name })),
      section(item("Copy tag name", "copy", { type: "copy", text: name })),
    ];
  } else {
    const hash = c.hash, short = shortHash(hash), here = hash === ctx.head, merge = c.parents.length > 1;
    sections = [
      section(item("Add tag…", "tag", { type: "addTag", hash, short }),
        item("Create branch…", "plus", { type: "createBranch", hash, short })),
      section(!here && item("Checkout…", "commit", { type: "checkoutCommit", hash, short }),
        !here && item("Cherry pick…", "cherry", { type: "cherryPick", hash, short, merge }),
        item("Revert…", "revert", { type: "revert", hash, short, merge })),
      section(!here && item(`Merge into ${cur}…`, "merge", { type: "merge", ref: hash, what: `commit ${short}` }),
        !here && item(`Rebase ${cur} on this commit…`, "rebase", { type: "rebase", ref: hash, what: `commit ${short}` }),
        item(`Reset ${cur} to this commit…`, "reset", { type: "reset", hash, short })),
      section(item("Copy commit hash", "copy", { type: "copy", text: hash }),
        item("Copy commit subject", "copy", { type: "copy", text: c.subject }),
        item("Copy full commit message", "copy", { type: "copyMessage", hash })),
    ];
  }
  const out = [];
  for (const s of sections.filter((s) => s.length)) { if (out.length) out.push({ separator: true }); out.push(...s); }
  return out;
}

export const menuHeight = (items) => 10 + items.reduce((n, i) => n + (i.separator ? 9 : 30), 0);

const remoteChoice = (ctx) => ({ id: "remote", label: "Remote", value: ctx.remotes.includes("origin") ? "origin" : ctx.remotes[0],
  options: ctx.remotes.map((r) => ({ value: r, label: r })) });
const mergeNote = (a) => (a.merge ? " It's a merge commit: its changes against its first parent are used." : "");

// The dialog an action asks first, or null when it runs at once.
// A Manygit row's menu. Herdr's own first: an agent's tab (most picked first, as
// its + menu) or a terminal in the repository. Then what the row's ↑/↓ asks for,
// its uncommitted changes, and its links.
function repoMenu(r, ctx) {
  const st = r.status ?? {}, branch = st.branch, remote = ctx.remotes.length > 0;
  const pull = remote && st.upstream && !st.gone && item("Pull…", "fetch", { type: "pull", upstream: st.upstream });
  const push = remote && branch && item(st.upstream ? "Push…" : "Push and set upstream…", "push", { type: "push", name: branch });
  const fetch = remote && item("Fetch", "refresh", { type: "fetch" });
  const sync = st.behind && !st.ahead ? [pull, fetch, push] : st.ahead && !st.behind ? [push, fetch, pull]
    : !st.upstream ? [push, fetch] : [fetch, pull, push];
  return [
    [...r.agents.slice(0, 3).map((a) => ({ ...item(`New ${a.name} tab`, a.icon ?? "plus", { type: "newTab", folder: r.path, name: a.name, argv: a.run }), image: Boolean(a.icon) && !a.tint })),
      item("New terminal tab", "plus", { type: "newTab", folder: r.path })],
    section(...sync),
    st.dirty > 0 ? section(item("Commit…", "commit", { type: "commit", staged: st.staged > 0 }),
      item("Stash uncommitted changes…", "stash", { type: "stash" }),
      item("Reset uncommitted changes…", "reset", { type: "resetUncommitted" })) : [],
    section(r.web && item(`Open on ${r.web.split("/")[2]}`, "cloud", { type: "openUrl", url: r.web }),
      item("Copy path", "copy", { type: "copy", text: r.path }),
      branch && item("Copy branch name", "copy", { type: "copy", text: branch })),
  ].filter((s) => s.length).flatMap((s, i) => (i ? [{ separator: true }, ...s] : s));
}

export function dialogFor(action, ctx) {
  const cur = currentName(ctx), a = action;
  switch (a.type) {
    case "checkoutRemote": return { title: "Checkout remote branch", detail: `Create a local branch that tracks ${a.name}, and check it out.`,
      inputs: [{ id: "name", label: "Local branch name", value: a.branch }], confirm: "Checkout" };
    case "checkoutCommit": return { title: "Checkout commit", detail: `Check out commit ${a.short}? You'll be on a detached HEAD: new commits belong to no branch until you create one.`, confirm: "Checkout" };
    case "createBranch": return { title: "Create branch", detail: `At commit ${a.short}.`,
      inputs: [{ id: "name", label: "Branch name", value: "" }], checks: [{ id: "checkout", label: "Check out the new branch", value: false }], confirm: "Create" };
    case "addTag": return { title: "Add tag", detail: `At commit ${a.short}.`,
      inputs: [{ id: "name", label: "Tag name", value: "" }, { id: "message", label: "Message (makes an annotated tag)", value: "", optional: true }], confirm: "Add tag" };
    case "renameBranch": return { title: "Rename branch", detail: `Rename ${a.name}.`, inputs: [{ id: "name", label: "New name", value: a.name }], confirm: "Rename" };
    case "deleteBranch": return { title: "Delete branch", detail: `Delete the local branch ${a.name}?`,
      checks: [{ id: "force", label: "Force delete, even if it isn't merged", value: false }], confirm: "Delete", danger: true };
    case "deleteRemoteBranch": return { title: "Delete remote branch", detail: `Delete ${a.branch} on ${a.remote}? This changes the remote for everyone who uses it.`, confirm: "Delete", danger: true };
    case "deleteTag": return { title: "Delete tag", detail: `Delete the local tag ${a.name}?`, confirm: "Delete", danger: true };
    case "merge": return { title: "Merge", detail: `Merge ${a.what} into ${cur}?`,
      checks: [{ id: "noff", label: "Create a merge commit even if it could fast-forward", value: false }], confirm: "Merge" };
    case "rebase": return { title: "Rebase", detail: `Rebase ${cur} on ${a.what}?`, confirm: "Rebase" };
    case "cherryPick": return { title: "Cherry pick", detail: `Apply commit ${a.short} on top of ${cur}?${mergeNote(a)}`, confirm: "Cherry pick" };
    case "revert": return { title: "Revert", detail: `Add a commit to ${cur} that undoes ${a.short}?${mergeNote(a)}`, confirm: "Revert" };
    case "reset": return { title: "Reset", detail: `Move ${cur} to commit ${a.short}.`, confirm: "Reset",
      choice: { id: "mode", label: "Mode", value: "mixed", options: [
        { value: "soft", label: "Soft", detail: "Keep every change, staged" },
        { value: "mixed", label: "Mixed", detail: "Keep every change, unstaged" },
        { value: "hard", label: "Hard", detail: "Discard every change", danger: true }] } };
    // A force push leases on the remote-tracking ref and must include it in the branch's reflog,
    // so it's refused when the remote has commits nobody here has seen.
    case "push": return { title: "Push branch", detail: `Push ${a.name}. A force push replaces the remote branch, unless it has commits this branch never had.`,
      choice: remoteChoice(ctx), checks: [{ id: "upstream", label: "Set as upstream", value: true },
        { id: "force", label: "Force push", value: false, danger: true }], confirm: "Push" };
    case "pushTag": return { title: "Push tag", detail: `Push the tag ${a.name}.`, choice: remoteChoice(ctx), confirm: "Push" };
    case "commit": return { title: "Commit", detail: ctx.current ? `Commit to ${ctx.current}.` : "You're on a detached HEAD: the commit belongs to no branch until you create one.",
      inputs: [{ id: "message", label: "Message", value: "", text: true }],
      // With changes already staged, commit just those unless the person ticks this.
      checks: [{ id: "all", label: "Stage every change first (untracked too)", value: !a.staged }], confirm: "Commit" };
    case "pull": return { title: "Pull", detail: `Fast-forward ${cur} to ${a.upstream}? A pull that can't fast-forward changes nothing.`, confirm: "Pull" };
    case "stash": return { title: "Stash uncommitted changes", inputs: [{ id: "message", label: "Message", value: "", optional: true }],
      checks: [{ id: "untracked", label: "Include untracked files", value: true }], confirm: "Stash" };
    case "stashApply": return { title: "Apply stash", detail: `Apply ${a.selector} on top of ${cur}, and keep it in the stash list.`,
      checks: [{ id: "index", label: "Restore its staged changes as staged", value: false }], confirm: "Apply" };
    case "stashPop": return { title: "Pop stash", detail: `Apply ${a.selector} on top of ${cur}, then drop it from the stash list if it applies cleanly.`,
      checks: [{ id: "index", label: "Restore its staged changes as staged", value: false }], confirm: "Pop" };
    case "stashBranch": return { title: "Create branch from stash", detail: `Check out a new branch at the commit ${a.selector} was made on and apply it there. It's dropped if it applies cleanly.`,
      inputs: [{ id: "name", label: "Branch name", value: "" }], confirm: "Create" };
    case "stashDrop": return { title: "Drop stash", detail: `Delete ${a.selector}? Its changes are gone from the stash list for good.`, confirm: "Drop", danger: true };
    case "resetUncommitted": return { title: "Reset uncommitted changes", detail: "Reset the working tree to HEAD.", confirm: "Reset",
      choice: { id: "mode", label: "Mode", value: "mixed", options: [
        { value: "mixed", label: "Mixed", detail: "Unstage everything, keep the changes" },
        { value: "hard", label: "Hard", detail: "Discard every change to tracked files", danger: true }] } };
    default: return null;
  }
}

export function dialogHeight(spec) {
  const detail = spec.detail ? Math.ceil(spec.detail.length / 52) * 19 + 8 : 0;
  return Math.ceil(36 + 26 + detail + (spec.inputs ?? []).length * 66 + (spec.checks ?? []).length * 30
    + (spec.choice ? 24 + spec.choice.options.length * 42 : 0) + 30 + 52);
}

const values = (spec) => {
  const v = {};
  for (const i of spec?.inputs ?? []) v[i.id] = i.value ?? "";
  for (const c of spec?.checks ?? []) v[c.id] = c.value;
  if (spec?.choice) v[spec.choice.id] = spec.choice.value;
  return v;
};
export const initialValues = (action, ctx) => values(dialogFor(action, ctx));

// What's wrong with the typed values, or null. A name never reaches git as an option.
export function validate(action, v, ctx) {
  const spec = dialogFor(action, ctx);
  for (const input of spec?.inputs ?? []) {
    const text = String(v[input.id] ?? "").trim();
    if (input.optional) continue;
    if (!text) return `${input.label} is empty.`;
    if (input.text) continue; // free text, passed as one argument after its option
    if (text.startsWith("-") || /\s/.test(text)) return `${input.label} can't start with "-" or contain spaces.`;
  }
  if (spec?.choice && !spec.choice.options.some((o) => o.value === v[spec.choice.id])) return `Pick a ${spec.choice.label.toLowerCase()}.`;
  return null;
}

// The git commands an action runs, in order.
export function commandsFor(a, v = {}, ctx = {}) {
  // Validate again at the execution boundary, including actions without dialogs.
  const hashes = ["checkoutCommit", "createBranch", "addTag", "cherryPick", "revert", "reset"];
  const names = ["checkout", "checkoutRemote", "renameBranch", "deleteBranch", "deleteRemoteBranch", "deleteTag", "push", "pushTag"];
  if (hashes.includes(a.type) && !objectId(a.hash)) throw new Error("Invalid commit identity");
  if (names.includes(a.type) && !refName(a.name)) throw new Error("Invalid ref name");
  if (["merge", "rebase"].includes(a.type) && !refName(a.ref)) throw new Error("Invalid ref name");
  if (a.type === "checkoutAt" && (!refName(a.name) || !refName(a.branch))) throw new Error("Invalid ref name");
  if (a.type === "deleteRemoteBranch" && (!refName(a.remote) || !refName(a.branch))) throw new Error("Invalid remote branch");
  if (["checkoutRemote", "createBranch", "addTag", "renameBranch", "stashBranch"].includes(a.type) && !refName(String(v.name ?? "").trim())) throw new Error("Invalid ref name");
  if (STASH_ACTIONS.includes(a.type) && (!stashName(a.selector) || !objectId(a.hash))) throw new Error("Invalid stash");
  if (["push", "pushTag"].includes(a.type) && (!refName(v.remote) || !ctx.remotes?.includes(v.remote))) throw new Error("Invalid remote");
  if (a.type === "reset" && !["soft", "mixed", "hard"].includes(v.mode)) throw new Error("Invalid reset mode");
  if (a.type === "resetUncommitted" && !["mixed", "hard"].includes(v.mode)) throw new Error("Invalid reset mode");
  if (a.type === "commit" && !String(v.message ?? "").trim()) throw new Error("Empty commit message");
  const name = String(v.name ?? "").trim(), message = String(v.message ?? "").trim();
  switch (a.type) {
    // "--" ends the arguments: a branch deleted since the graph was drawn fails
    // instead of naming a path to restore from the index.
    case "checkout": return [["checkout", a.name, "--"]];
    case "checkoutRemote": return [["checkout", "-b", name, "--track", a.name]];
    case "checkoutCommit": return [["checkout", "--detach", a.hash]];
    // v.since: how the local branch stands against the remote one (execute.js reads it first).
    // Only a branch that's behind moves, and only by fast-forward: git refuses anything else.
    // A branch not checked out is moved first, by fetching from this repository (".").
    case "checkoutAt": {
      const forward = v.since === "behind", remote = `refs/remotes/${a.name}`;
      if (ctx.current === a.branch) return forward ? [["merge", "--ff-only", remote]] : [];
      return [...(forward ? [["fetch", "--quiet", ".", `${remote}:refs/heads/${a.branch}`]] : []), ["checkout", a.branch, "--"]];
    }
    case "createBranch": return [v.checkout ? ["checkout", "-b", name, a.hash] : ["branch", name, a.hash]];
    case "addTag": return [message ? ["tag", "-a", name, "-m", message, a.hash] : ["tag", name, a.hash]];
    case "renameBranch": return [["branch", "-m", a.name, name]];
    case "deleteBranch": return [["branch", v.force ? "-D" : "-d", a.name]];
    case "deleteRemoteBranch": return [["push", a.remote, "--delete", a.branch]];
    case "deleteTag": return [["tag", "-d", a.name]];
    case "merge": return [["merge", "--no-edit", ...(v.noff ? ["--no-ff"] : []), a.ref]];
    case "rebase": return [["rebase", a.ref]];
    case "cherryPick": return [["cherry-pick", ...(a.merge ? ["-m", "1"] : []), a.hash]];
    case "revert": return [["revert", "--no-edit", ...(a.merge ? ["-m", "1"] : []), a.hash]];
    case "reset": return [["reset", `--${v.mode}`, a.hash]];
    case "push": return [["push", ...(v.force ? ["--force-with-lease", "--force-if-includes"] : []), ...(v.upstream ? ["--set-upstream"] : []), v.remote, a.name]];
    case "pushTag": return [["push", v.remote, `refs/tags/${a.name}`]];
    // The message is -m's own argument, so one starting with "-" stays a message.
    case "commit": return [...(v.all ? [["add", "--all"]] : []), ["commit", "-m", message]];
    // Fast-forward only, as manygit pulls: never a merge or a rebase.
    case "pull": return [["pull", "--ff-only", "--quiet"]];
    case "stash": return [["stash", "push", ...(v.untracked ? ["--include-untracked"] : []), ...(message ? ["-m", message] : [])]];
    case "resetUncommitted": return [["reset", `--${v.mode}`, "HEAD"]];
    case "stashApply": return [["stash", "apply", ...(v.index ? ["--index"] : []), a.selector]];
    case "stashPop": return [["stash", "pop", ...(v.index ? ["--index"] : []), a.selector]];
    case "stashBranch": return [["stash", "branch", name, a.selector]];
    case "stashDrop": return [["stash", "drop", a.selector]];
    case "fetch": return [["fetch", "--all"]];
    default: throw new Error("Unknown Git action");
  }
}

export function doneText(a, v = {}) {
  const name = String(v.name ?? "").trim();
  switch (a.type) {
    case "checkout": return `Checked out ${a.name}`;
    case "checkoutRemote": return `Checked out ${name}, tracking ${a.name}`;
    case "checkoutCommit": return `Checked out ${a.short}`;
    case "checkoutAt": {
      const moved = v.since === "behind" ? `, fast-forwarded to ${a.name}` : v.since === "diverged" ? `. It has commits ${a.name} doesn't, so it stayed where it was` : "";
      if (v.current) return v.since === "behind" ? `Fast-forwarded ${a.branch} to ${a.name}` : `${a.branch} already has every commit of ${a.name}`;
      return `Checked out ${a.branch}${moved}`;
    }
    case "createBranch": return `Created branch ${name}`;
    case "addTag": return `Tagged ${a.short} as ${name}`;
    case "renameBranch": return `Renamed ${a.name} to ${name}`;
    case "deleteBranch": return `Deleted branch ${a.name}`;
    case "deleteRemoteBranch": return `Deleted ${a.name}`;
    case "deleteTag": return `Deleted tag ${a.name}`;
    case "merge": return `Merged ${a.what}`;
    case "rebase": return `Rebased on ${a.what}`;
    case "cherryPick": return `Cherry-picked ${a.short}`;
    case "revert": return `Reverted ${a.short}`;
    case "reset": return `Reset to ${a.short} (${v.mode})`;
    case "push": return `${v.force ? "Force pushed" : "Pushed"} ${a.name} to ${v.remote}`;
    case "pushTag": return `Pushed tag ${a.name} to ${v.remote}`;
    case "commit": return "Committed";
    case "pull": return `Pulled ${a.upstream}`;
    case "stash": return "Stashed uncommitted changes";
    case "resetUncommitted": return `Reset uncommitted changes (${v.mode})`;
    case "stashApply": return `Applied ${a.selector}`;
    case "stashPop": return `Popped ${a.selector}`;
    case "stashBranch": return `Created branch ${name} from ${a.selector}`;
    case "stashDrop": return `Dropped ${a.selector}`;
    case "fetch": return "Fetched";
    default: return "Done";
  }
}

// Why git refused a push, in words: git says it only in the hints gitError drops.
const REJECTIONS = [
  [/\(fetch first\)/, "The remote branch has commits this one doesn't. Fetch, then merge or rebase onto it, or push under another name."],
  [/\(non-fast-forward\)/, "The remote branch has moved on from this one. Merge or rebase onto it first, push under another name, or force push to replace it."],
  [/\(stale info\)/, "The remote branch changed since it was last fetched. Fetch, then try again."],
  [/\(remote ref updated since checkout\)/, "The remote branch has commits this one never had. Look at them (merge or rebase them in) before force pushing."],
  [/\(already exists\)/, "That name already exists on the remote."],
];

// Git's own words, without its hints. A refused push says why first, then the remote's
// lines and each refused ref, without the URL lines that only repeat where it went.
export function gitError(result) {
  const lines = (result.stderr || result.stdout || "").split("\n").map((l) => l.trimEnd()).filter((l) => l && !l.startsWith("hint:"));
  const refused = lines.filter((l) => /^\s*!\s+\[(remote )?rejected\]/.test(l));
  if (refused.length) {
    const why = REJECTIONS.find(([pattern]) => refused.some((l) => pattern.test(l)))?.[1];
    const said = [...lines.filter((l) => l.startsWith("remote:")), ...refused.map((l) => l.trim().replace(/\s+/g, " "))];
    return [why, ...said.slice(-5)].filter(Boolean).join("\n");
  }
  return lines.slice(-6).join("\n") || `git exited with ${result.code}`;
}

// The files a commit changed against its first parent, joined from
// --name-status and --numstat (renames off, so the paths match). Both with -z: without it git
// quotes a path with accents, tabs or quotes ("a\303\261o/x"), which then names no file.
export function fileArgs(commit) {
  checkCommit(commit);
  const range = commit.parents.length ? [commit.parents[0], commit.hash] : null;
  const base = range ? ["diff", "--no-renames", "--no-ext-diff", ...range] : ["diff-tree", "--root", "--no-commit-id", "-r", "--no-renames", commit.hash];
  return { status: [...base, "--name-status", "-z"], numstat: [...base, "--numstat", "-z"] };
}

// statusText: "<status>\0<path>\0" per file; numstatText: "<added>\t<deleted>\t<path>\0" (both -z).
export function joinFiles(statusText, numstatText) {
  const stats = new Map();
  for (const entry of numstatText.split("\0").filter(Boolean)) {
    const [a, d, ...path] = entry.split("\t");
    stats.set(path.join("\t"), { add: Number(a) || 0, del: Number(d) || 0, binary: a === "-" });
  }
  const parts = statusText.split("\0"), files = [];
  for (let i = 0; i + 1 < parts.length && parts[i]; i += 2) {
    const p = parts[i + 1];
    files.push({ path: p, status: parts[i][0], ...(stats.get(p) ?? { add: 0, del: 0 }) });
  }
  return files;
}

export function diffArgs(commit, path) {
  if (!commit.uncommitted) checkCommit(commit);
  const opts = ["--no-color", "--no-ext-diff", "--no-textconv"];
  if (commit.uncommitted) return ["diff", ...opts, "HEAD", "--", path];
  if (!commit.parents.length) return ["show", ...opts, "--format=", commit.hash, "--", path];
  return ["diff", ...opts, commit.parents[0], commit.hash, "--", path];
}

// Numbers each diff line once, so a frame only draws the rows on screen.
export function diffRows(text) {
  const all = text.replace(/\n$/, "").split("\n"), first = all.findIndex((l) => l.startsWith("@@"));
  if (first < 0) return null;
  let old = 0, next = 0;
  return all.slice(first, first + 3000).map((raw) => {
    const line = raw.length > 2000 ? raw.slice(0, 2000) + "…" : raw;
    const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
    if (m) { old = +m[1]; next = +m[2]; return { kind: "@", text: line }; }
    const kind = line[0];
    if (kind === "-") return { kind, number: old++, text: line.slice(1) || " " };
    if (kind === "+") return { kind, number: next++, text: line.slice(1) || " " };
    if (kind === " ") { old++; return { kind, number: next++, text: line.slice(1) || " " }; }
    return { kind: "", text: line };
  });
}

// Find: the indexes of the loaded commits whose subject, author, email or ref
// names hold the query, or whose hash starts with it (case-insensitive).
// The uncommitted row never matches.
export function findMatches(commits, query) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const has = (s) => (s ?? "").toLowerCase().includes(q);
  return commits.flatMap((c, i) => !c.uncommitted && (c.hash.startsWith(q) || has(c.subject) || has(c.author) || has(c.email) || c.refs.some((r) => has(r.name))) ? [i] : []);
}

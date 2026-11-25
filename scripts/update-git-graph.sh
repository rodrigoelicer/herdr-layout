#!/bin/sh
# Brings a git-graph release into mods/git-graph without losing the local changes.
#
# The `upstream/git-graph` branch holds git-graph exactly as released. This script puts
# the requested release on that branch, then merges the branch into the current one, so
# git re-applies the local changes on top and stops only where both touched the same lines.
#
#   scripts/update-git-graph.sh v0.3.4     # a release tag (or any commit of the upstream repo)
set -eu

ref="${1:?usage: scripts/update-git-graph.sh <release tag or commit, e.g. v0.3.4>}"
upstream="https://github.com/rabeeh-ta/herdr-git-graph.git"
branch="upstream/git-graph"

cd "$(git rev-parse --show-toplevel)"
# Only mods/git-graph must be clean: Herdr rewrites other tracked files (the layout) as it runs.
if [ -n "$(git status --porcelain -- mods/git-graph)" ]; then
  echo "mods/git-graph has uncommitted changes. Commit them, or undo them with" >&2
  echo "  git restore --staged --worktree mods/git-graph && git clean -fd mods/git-graph" >&2
  exit 1
fi

tmp="$(mktemp -d)"
cleanup() { git worktree remove --force "$tmp/vendor" 2>/dev/null || true; rm -rf "$tmp"; }
trap cleanup EXIT

git clone --quiet "$upstream" "$tmp/src"
git -C "$tmp/src" -c advice.detachedHead=false checkout --quiet "$ref"
sha="$(git -C "$tmp/src" rev-parse --short HEAD)"

# The release replaces the branch's copy whole, so files it removed are removed here too.
git worktree add --quiet "$tmp/vendor" "$branch"
rm -rf "$tmp/vendor/mods/git-graph"
mkdir -p "$tmp/vendor/mods"
cp -R "$tmp/src/mods/git-graph" "$tmp/vendor/mods/git-graph"
cp "$tmp/src/LICENSE" "$tmp/vendor/mods/git-graph/LICENSE"
git -C "$tmp/vendor" add -A mods/git-graph
if git -C "$tmp/vendor" diff --cached --quiet; then
  echo "$branch already holds $ref ($sha)."
else
  git -C "$tmp/vendor" commit --quiet -m "git-graph upstream $ref ($sha)"
  echo "Put $ref ($sha) on $branch."
fi

# Herdr reloads the mod as the merge writes it; a conflict leaves the old build running
# until the markers are resolved and the files saved.
if git merge --no-edit "$branch"; then
  echo "Merged. Check the Git Graph in Herdr, then push: git push origin main $branch"
else
  echo "Merge conflicts in the files listed above: fix them, then git add them and git commit." >&2
  exit 1
fi

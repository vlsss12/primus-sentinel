#!/bin/bash
set -eu
branch=telemetry
git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
parents=()
if git ls-remote --exit-code --heads origin "$branch" >/dev/null; then
 git fetch -q --depth=1 origin "$branch"
 parents=(-p "$(git rev-parse FETCH_HEAD)")
fi
blob=$(git hash-object -w history.json)
tree=$(printf '100644 blob %s\thistory.json\n' "$blob" | git mktree)
commit=$(git commit-tree "$tree" "${parents[@]}" -m 'Record public Sentinel observations')
git push origin "$commit:refs/heads/$branch"

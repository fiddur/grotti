#!/usr/bin/env bash
# Prints the run of build.yml that has already tried exactly the files that are checked out, or nothing.
# A run that has tried everything leaves an artifact named after the files. It only counts when all of it passed, in this
# repository and not in a fork, and not more than a week ago, since the image is built on whatever Node is newest.
set -euo pipefail

files=$(git rev-parse 'HEAD^{tree}')
runs=$(gh api "repos/$GITHUB_REPOSITORY/actions/artifacts?name=tried-$files&per_page=100" --jq '
  .artifacts[] | select((.created_at | fromdate) > now - 7 * 24 * 60 * 60)
  | .workflow_run | select(.head_repository_id == .repository_id) | .id')

for run in $runs; do
  found=$(gh api "repos/$GITHUB_REPOSITORY/actions/runs/$run" --jq '
    select(.conclusion == "success" and .path == ".github/workflows/build.yml"
      and .head_repository.id == .repository.id) | .html_url')
  if [ -n "$found" ]; then
    echo "$found"
    exit 0
  fi
done

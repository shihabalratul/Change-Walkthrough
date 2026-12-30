#!/bin/sh
# Copies the skill to where coding agents look for skills.
# ./install.sh            for all your projects
# ./install.sh <folder>   for one project
set -eu
name=change-walkthrough
src=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)/skills/$name
root=${1:-$HOME}
[ -d "$root" ] || { echo "No such folder: $root" >&2; exit 1; }
# .agents: Codex, OpenCode, Pi, DeepSeek Harness. .claude: Claude Code.
for dir in .agents .claude; do
  dest=$root/$dir/skills/$name
  mkdir -p "$root/$dir/skills"
  rm -rf "$dest"
  cp -R "$src" "$dest"
  echo "Installed $dest"
done

#!/usr/bin/env bash
# Multi-version static hosting on Linux. Does not modify Nginx or delete releases.
set -euo pipefail
cd -- "$(dirname -- "$0")/.."
if (( $# < 2 )) || [[ "$1" != /* || "$1" == / ]]; then
  echo 'Usage: bash scripts/switch-release.sh /absolute/unique/site-root install | activate X.Y.Z' >&2
  exit 2
fi
base=$1
case "$2" in
  install) version=$(tr -d '\r\n' < VERSION); [[ $# -eq 2 ]] || exit 2 ;;
  activate) [[ $# -eq 3 ]] || exit 2; version=$3 ;;
  *) echo 'Expected install or activate.' >&2; exit 2 ;;
esac
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo 'Expected X.Y.Z' >&2; exit 2; }
if [[ -L "$base" || -L "$base/releases" || ( -e "$base/current" && ! -L "$base/current" ) ]]; then
  echo 'The site path conflicts with existing files. No changes made.' >&2
  exit 1
fi
if [[ -L "$base/current" && ! $(readlink "$base/current") =~ ^releases/[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo 'Unmanaged current link. No changes made.' >&2
  exit 1
fi
umask 022
mkdir -p -- "$base/releases"
mkdir -- "$base/.publishing" || { echo 'Another publish may be running.' >&2; exit 1; }
workspace=$base/.publishing
cleanup() {
  if [[ -L "$workspace/current" ]]; then unlink "$workspace/current"; fi
  rmdir "$workspace" 2>/dev/null || echo "Review staging directory $workspace" >&2
}
trap cleanup EXIT
target=$base/releases/$version
assets=(index.html style.css LICENSE.txt icons.js engine.js tools.js state.js lesson.js
        app.js history.js batch.js start.js assets/mark.svg assets/lake.jpg
        assets/demo0.jpg assets/demo1.jpg assets/demo2.jpg assets/demo3.jpg)
case "$version" in
  1.1.0) ;;
  1.2.0) assets+=(kernel.js) ;;
  1.3.0) assets+=(kernel.js recipe.js flow.js) ;;
  1.4.0) assets+=(kernel.js recipe.js flow.js frequency.js spectrum.js) ;;
  1.5.0) assets+=(kernel.js recipe.js flow.js frequency.js spectrum.js vision.js vision-ui.js) ;;
  1.6.0) assets+=(kernel.js recipe.js flow.js frequency.js spectrum.js vision.js vision-ui.js graphics.js graphics-ui.js) ;;
  1.7.0) assets+=(kernel.js recipe.js flow.js frequency.js spectrum.js vision.js vision-ui.js graphics.js graphics-ui.js compare.js compare-ui.js) ;;
  1.8.0) assets+=(kernel.js recipe.js flow.js frequency.js spectrum.js vision.js vision-ui.js graphics.js graphics-ui.js compare.js compare-ui.js scene.js render3d.js scene-ui.js) ;;
  1.9.0) assets+=(kernel.js recipe.js flow.js frequency.js spectrum.js vision.js vision-ui.js graphics.js graphics-ui.js compare.js compare-ui.js scene.js render3d.js scene-ui.js courses.js course-lab.js academy.js) ;;
  *) assets+=(kernel.js recipe.js flow.js frequency.js spectrum.js vision.js vision-ui.js graphics.js graphics-ui.js compare.js compare-ui.js scene.js render3d.js scene-ui.js courses.js course-lab.js academy.js studio.js) ;;
esac
verify_files() {
  local item
  for item in "${assets[@]}"; do
    [[ -s "$1/$item" && ! -L "$1/$item" ]] || { echo "Missing $item in $1" >&2; return 1; }
  done
}
if [[ $2 == install ]]; then
  [[ ! -e "$target" && ! -L "$target" ]] || { echo "Version $version already exists. No changes made." >&2; exit 1; }
  verify_files dist
  mkdir -p "$workspace/site/assets"
  for item in "${assets[@]}"; do
    install -m 0644 "dist/$item" "$workspace/site/$item"
    cmp -s "dist/$item" "$workspace/site/$item"
  done
  mv -T "$workspace/site" "$target"
fi
[[ -d "$target" && ! -L "$target" && ! -L "$target/assets" ]] || { echo 'Unknown release' >&2; exit 1; }
verify_files "$target"
if [[ -L "$base/current" ]]; then echo "Previous: $(readlink "$base/current")"; fi
ln -s "releases/$version" "$workspace/current"
mv -Tf -- "$workspace/current" "$base/current"
echo "Active: $base/current -> releases/$version"

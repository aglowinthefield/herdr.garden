#!/bin/sh
# Install herdr.garden modules into the Herdr app's folder.
#   ./install.sh themes             install every theme
#   ./install.sh themes nord dracula install some
#   ./install.sh tab-names          install a mod from mods/
#   ./install.sh tab-plus           customize the installed Herdr tab bar
#   ./install.sh space-tree         list each space's agents under it in the sidebar
#   ./install.sh petdex-pet <folder> import a local Petdex pet
#   ./install.sh layout <name>      build a personal layout from Herdr's own with these mods
set -eu

here=$(cd "$(dirname "$0")" && pwd)
home=${HERDR_APP_HOME:-$HOME/.config/herdr-app}

usage() { sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'; exit "${1:-0}"; }

[ $# -ge 1 ] || usage 1
module=$1; shift

case $module in
  themes)
    mkdir -p "$home/themes"
    if [ $# -eq 0 ]; then
      set -- $(cd "$here/themes" && ls *.json | sed 's/\.json$//')
    fi
    for name in "$@"; do
      src="$here/themes/$name.json"
      [ -f "$src" ] || { echo "no theme named $name" >&2; exit 1; }
      cp "$src" "$home/themes/"
      echo "installed $name"
    done
    ;;
  tab-plus)
    [ $# -eq 0 ] || usage 1
    source="$home/mods/tabs/main.js"
    dest="$home/mods/tab-plus"
    files="$here/mods/tab-plus"
    [ -f "$source" ] || { echo "Open Herdr once to install its tab bar: $source" >&2; exit 1; }
    if [ -e "$dest" ] && ! cmp -s "$files/mod.json" "$dest/mod.json"; then
      echo "Another mod already uses $dest" >&2
      exit 1
    fi
    stage=$(mktemp -d "$home/.tab-plus.XXXXXX")
    trap 'rm -rf "$stage"' EXIT
    if ! patch -fs -F 0 -r "$stage/reject" -o "$stage/main.js" "$source" "$files/tabs.patch"; then
      echo "tab-plus does not match this version of Herdr's tab bar; no mod files changed" >&2
      exit 1
    fi
    if [ -d "$dest" ]; then
      mv "$stage/main.js" "$dest/main.js"
    else
      cp "$files/mod.json" "$stage/"
      mv "$stage" "$dest"
    fi
    echo "installed tab-plus"
    ;;
  space-tree)
    [ $# -eq 0 ] || usage 1
    source="$home/mods/sheet-side"
    dest="$home/mods/space-tree"
    files="$here/mods/space-tree"
    [ -f "$source/main.js" ] || { echo "Open Herdr once to install its sidebar: $source" >&2; exit 1; }
    if [ -e "$dest" ] && ! cmp -s "$files/mod.json" "$dest/mod.json"; then
      echo "Another mod already uses $dest" >&2
      exit 1
    fi
    stage=$(mktemp -d "$home/.space-tree.XXXXXX")
    trap 'rm -rf "$stage"' EXIT
    cp "$source"/*.js "$stage/"
    if ! (cd "$stage" && patch -fs -F 0 -r reject -p0 < "$files/tree.patch"); then
      echo "space-tree does not match this version of Herdr's sidebar; no mod files changed" >&2
      exit 1
    fi
    cp "$files/mod.json" "$files"/*.svg "$stage/"
    mkdir -p "$dest"
    for f in "$stage"/*; do mv "$f" "$dest/"; done
    echo "installed space-tree"
    ;;
  petdex-pet)
    [ $# -eq 1 ] || usage 1
    python3 "$here/mods/petdex-pet/import.py" "$1" "$home/mods/petdex-pet"
    ;;
  layout)
    [ $# -eq 1 ] || usage 1
    [ "$1" != main ] || { echo "main is Herdr's own layout; pick another name" >&2; exit 1; }
    [ -f "$home/layouts/main.json" ] || { echo "Open Herdr once to install its layouts: $home/layouts/main.json" >&2; exit 1; }
    node "$here/scripts/build-layout.mjs" "$home" "$1"
    echo "built layout $1; pick it from the layout switcher"
    ;;
  -h|--help) usage ;;
  *)
    src="$here/mods/$module"
    [ -d "$src" ] || { echo "unknown module: $module" >&2; usage 1; }
    mkdir -p "$home/mods/$module"
    for f in "$src"/*; do
      case $f in *.test.js) continue ;; esac
      cp "$f" "$home/mods/$module/"
    done
    echo "installed $module"
    ;;
esac

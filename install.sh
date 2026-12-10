#!/bin/sh
# Install herdr.garden modules into the Herdr app's folder.
#   ./install.sh themes             install every theme
#   ./install.sh themes nord dracula install some
#   ./install.sh tab-names          install a mod from mods/
#   ./install.sh tab-plus           customize the installed Herdr tab bar
#   ./install.sh space-tree         list each space's agents under it in the sidebar
#   ./install.sh petdex-pet <folder> import a local Petdex pet
#   ./install.sh layout <name>      build a personal layout from Herdr's own with these mods
#   ./install.sh sync <name>        rebuild space-tree (if installed) and the layout; write only what changed
#   ./install.sh autosync <name>    on macOS, sync whenever Herdr replaces its own layout
set -eu

here=$(cd "$(dirname "$0")" && pwd)
home=${HERDR_APP_HOME:-$HOME/.config/herdr-app}

usage() { sed -n '2,11p' "$0" | sed 's/^# \{0,1\}//'; exit "${1:-0}"; }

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
    files="$here/space-tree/mods/space-tree"
    [ -f "$source/main.js" ] || { echo "Open Herdr once to install its sidebar: $source" >&2; exit 1; }
    if [ -e "$dest" ] && ! cmp -s "$files/mod.json" "$dest/mod.json"; then
      echo "Another mod already uses $dest" >&2
      exit 1
    fi
    stage=$(mktemp -d "$home/.space-tree.XXXXXX")
    trap 'rm -rf "$stage"' EXIT
    cp "$source"/*.js "$stage/"
    if ! (cd "$stage" && patch -fs -F 0 -r reject -p0 < "$here/space-tree/tree.patch"); then
      echo "space-tree does not match this version of Herdr's sidebar; no mod files changed" >&2
      exit 1
    fi
    cp "$files/mod.json" "$files"/*.svg "$stage/"
    mkdir -p "$dest"
    # Only changed files: Herdr reloads a mod on every write.
    for f in "$stage"/*; do cmp -s "$f" "$dest/${f##*/}" || mv "$f" "$dest/"; done
    echo "installed space-tree"
    ;;
  petdex-pet)
    [ $# -eq 1 ] || usage 1
    python3 "$here/petdex-pet/mods/petdex-pet/import.py" "$1" "$home/mods/petdex-pet"
    ;;
  layout)
    [ $# -eq 1 ] || usage 1
    [ "$1" != main ] || { echo "main is Herdr's own layout; pick another name" >&2; exit 1; }
    [ -f "$home/layouts/main.json" ] || { echo "Open Herdr once to install its layouts: $home/layouts/main.json" >&2; exit 1; }
    node "$here/scripts/build-layout.mjs" "$home" "$1"
    echo "built layout $1; pick it from the layout switcher"
    ;;
  sync)
    [ $# -eq 1 ] || usage 1
    failed=0
    if [ -d "$home/mods/space-tree" ]; then "$0" space-tree || failed=1; fi
    "$0" layout "$1" || failed=1
    if [ $failed -ne 0 ] && command -v osascript >/dev/null; then
      osascript -e 'display notification "Run ./install.sh sync to see why." with title "herdr.garden sync failed"'
    fi
    exit $failed
    ;;
  autosync)
    [ $# -eq 1 ] || usage 1
    [ "$(uname)" = Darwin ] || { echo "autosync uses launchd, so it runs on macOS only" >&2; exit 1; }
    label=garden.herdr.sync
    plist="$HOME/Library/LaunchAgents/$label.plist"
    log="$HOME/Library/Logs/herdr-garden-sync.log"
    # launchd starts jobs with a bare PATH: keep the folders holding node and herdr-app.
    # node's own path, not `command -v`: that can be a version manager's shim or a per-shell folder.
    path="$(dirname "$(node -p process.execPath)"):$(dirname "$(command -v herdr-app)"):/usr/bin:/bin"
    mkdir -p "$(dirname "$plist")"
    cat > "$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key><array><string>$here/install.sh</string><string>sync</string><string>$1</string></array>
  <key>EnvironmentVariables</key><dict><key>HERDR_APP_HOME</key><string>$home</string><key>PATH</key><string>$path</string></dict>
  <key>WatchPaths</key><array><string>$home/layouts/main.json</string></array>
  <key>StandardOutPath</key><string>$log</string>
  <key>StandardErrorPath</key><string>$log</string>
</dict>
</plist>
PLIST
    launchctl bootout "gui/$(id -u)" "$plist" 2>/dev/null || true
    launchctl bootstrap "gui/$(id -u)" "$plist"
    echo "syncing layout $1 whenever Herdr replaces its own; log: $log"
    ;;
  -h|--help) usage ;;
  *)
    # A mod in the Herdr gallery lives in <name>/mods/<name>/; the rest in mods/.
    src="$here/$module/mods/$module"
    [ -d "$src" ] || src="$here/mods/$module"
    [ -d "$src" ] || { echo "unknown module: $module" >&2; usage 1; }
    mkdir -p "$home/mods/$module"
    for f in "$src"/*; do
      case $f in *.test.js) continue ;; esac
      cp "$f" "$home/mods/$module/"
    done
    echo "installed $module"
    ;;
esac

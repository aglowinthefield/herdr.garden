"""Find installed Petdex pets and switch the sprite shown in Herdr."""

import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import uuid

# Row and frame count.
# https://github.com/crafter-station/petdex/blob/main/src/lib/pet-states.ts
PADDING = 2
FRAME = (192, 208)
POSES = {
    "idle": (0, 6),
    "working": (7, 6),
    "blocked": (6, 6),
    "done": (4, 5),
}
MOD = Path(__file__).resolve().parent
SELECTION = "selected.json"
MOD_FILES = ("main.js", "picker.js", "import.py", "mod.json")
LIMITS = ["-limit", "memory", "64MiB", "-limit", "map", "64MiB",
          "-limit", "disk", "128MiB", "-limit", "thread", "2"]


def magick(*args):
    return subprocess.run(["magick", *args], check=True, capture_output=True,
                          text=True, timeout=20).stdout


def pet_atlas(folder):
    metadata = json.loads((folder / "pet.json").read_text(encoding="utf-8"))
    if not isinstance(metadata, dict):
        raise ValueError("pet.json must contain a JSON object.")
    default = "spritesheet.webp" if (folder / "spritesheet.webp").exists() else "spritesheet.png"
    path = metadata.get("spritesheetPath", default)
    if not isinstance(path, str):
        raise ValueError("Set spritesheetPath to the sprite filename in pet.json.")
    atlas = (folder / path).resolve()
    if folder not in atlas.parents or atlas.suffix.lower() not in (".webp", ".png"):
        raise ValueError("Use a PNG or WebP spritesheet inside the pet folder.")
    if not atlas.is_file():
        raise ValueError(f"No spritesheet at {atlas}")
    if atlas.stat().st_size > 20 * 1024 * 1024:
        raise ValueError("The Petdex spritesheet must be at most 20 MiB.")
    label = metadata.get("displayName")
    return (label.strip() if isinstance(label, str) else "") or folder.name, atlas


def selection_at(dest):
    try:
        return json.loads((dest / SELECTION).read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}


def list_pets(dest):
    selected = selection_at(dest).get("folder")
    home = Path.home()
    roots = (home / ".petdex/pets", Path(os.environ.get("CODEX_HOME") or home / ".codex") / "pets")
    folders = [Path(selected)] if selected else []
    folders.extend(file.parent for root in roots for file in root.glob("*/pet.json"))
    pets = {}
    for folder in folders:
        folder = folder.resolve()
        key = folder.name.casefold()
        if key in pets:
            continue
        try:
            name, _ = pet_atlas(folder)
        except (OSError, ValueError):
            continue
        pets[key] = {"name": name, "folder": str(folder), "slug": folder.name}
    return {"selected": selected, "pets": sorted(pets.values(), key=lambda p: (p["name"].casefold(), p["slug"]))}


def install(folder, dest):
    if not shutil.which("magick"):
        raise ValueError("Install ImageMagick 7 (magick) to import a Petdex sprite.")

    if dest.exists():
        manifest = dest / "mod.json"
        installed = json.loads(manifest.read_text(encoding="utf-8")) if manifest.is_file() else {}
        if not isinstance(installed, dict) or installed.get("title") != "Petdex pet" or installed.get("place") != "none":
            raise ValueError(f"Another mod already uses {dest}")

    folder = folder.resolve()
    _, atlas = pet_atlas(folder)

    # Generate all poses before replacing any installed files.
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent, prefix=".petdex-pet-") as temp:
        stage = Path(temp) / "mod"
        stage.mkdir()
        sheet = Path(temp) / f"sheet{atlas.suffix.lower()}"
        shutil.copyfile(atlas, sheet)
        source = f"{sheet.suffix[1:]}:{sheet}"
        size = magick("identify", *LIMITS, "-ping", "-format", "%w %h\n", source).strip()
        if size not in ("1536 1872", "1536 2288"):
            raise ValueError("Use a 1536×1872 or 1536×2288 Petdex spritesheet.")
        # GPUI caches by path. Give each sprite its own directory and publish
        # the selection only once every frame is in place.
        version = uuid.uuid4().hex
        assets = stage / version
        assets.mkdir()
        # One texture for every pose: changing the viewport does not ask
        # GPUI to decode another image between frames.
        # Transparent gutters keep GPU sampling from reaching the next frame.
        clips = {state: [PADDING + index * (FRAME[1] + 2 * PADDING), frames]
                 for index, (state, (_row, frames)) in enumerate(POSES.items())}
        for row, (state, (source_row, _frames)) in enumerate(POSES.items()):
            cells = [f"{assets / f'cell-{row}-{frame}.png'}" for frame in range(6)]
            for frame, cell in enumerate(cells):
                magick(*LIMITS, source, "-crop", f"192x208+{frame * 192}+{source_row * 208}",
                       "+repage", "-bordercolor", "none", "-border", f"{PADDING}x{PADDING}", cell)
            magick(*LIMITS, *cells, "+append", str(assets / f"row-{row}.png"))
            for cell in cells:
                (assets / cell).unlink()
        magick(*LIMITS, *(assets / f"row-{row}.png" for row in range(len(POSES))),
               "-append", "-strip", str(assets / "sprite.png"))
        for row in range(len(POSES)):
            (assets / f"row-{row}.png").unlink()

        (stage / SELECTION).write_text(json.dumps({
            "folder": str(folder), "version": version, "clips": clips, "padding": PADDING,
        }), encoding="utf-8")
        if MOD != dest.resolve():
            for name in MOD_FILES:
                shutil.copyfile(MOD / name, stage / name)
        if dest.exists():
            previous = selection_at(dest).get("version")
            for file in stage.iterdir():
                if file.name != SELECTION:
                    file.replace(dest / file.name)
            (stage / SELECTION).replace(dest / SELECTION)
            if isinstance(previous, str) and len(previous) == 32 and all(c in "0123456789abcdef" for c in previous):
                shutil.rmtree(dest / previous, ignore_errors=True)
        else:
            stage.rename(dest)


if __name__ == "__main__":
    try:
        dest = Path(sys.argv[2])
        if sys.argv[1] == "--list":
            print(json.dumps(list_pets(dest)))
        else:
            install(Path(sys.argv[1]), dest)
            print("installed petdex-pet")
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        detail = getattr(error, "stderr", None) or str(error)
        sys.exit(f"Petdex pet: {detail.strip()}")

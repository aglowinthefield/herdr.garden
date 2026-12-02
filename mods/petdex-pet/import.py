"""Turn a local Codex/Petdex sprite atlas into four native Herdr images."""

import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

# Row and frame count.
# https://github.com/crafter-station/petdex/blob/main/src/lib/pet-states.ts
POSES = {
    "idle": (0, 6),
    "working": (7, 6),
    "blocked": (6, 6),
    "done": (4, 5),
}
MOD = Path(__file__).resolve().parent
LIMITS = ["-limit", "memory", "64MiB", "-limit", "map", "64MiB",
          "-limit", "disk", "128MiB", "-limit", "thread", "2"]


def magick(*args):
    return subprocess.run(["magick", *args], check=True, capture_output=True,
                          text=True, timeout=20).stdout


def install(folder, dest):
    if not shutil.which("magick"):
        raise ValueError("Install ImageMagick 7 (magick) to import a Petdex sprite.")

    manifest = MOD / "mod.json"
    if dest.exists() and (not (dest / "mod.json").is_file()
                          or (dest / "mod.json").read_bytes() != manifest.read_bytes()):
        raise ValueError(f"Another mod already uses {dest}")

    folder = folder.resolve()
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
    if atlas.stat().st_size > 20 * 1024 * 1024:
        raise ValueError("The Petdex spritesheet must be at most 20 MiB.")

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
        for state, (row, frames) in POSES.items():
            magick(*LIMITS, source, "-crop", f"1536x208+0+{row * 208}", "+repage",
                   "-crop", "192x208", "+repage", "-delete", f"{frames}-7",
                   "-filter", "point", "-resize", "96x104", "-strip",
                   str(stage / f"{state}-%d.png"))

        shutil.copyfile(MOD / "main.js", stage / "main.js")
        if dest.exists():
            for file in stage.iterdir():
                file.replace(dest / file.name)
        else:
            shutil.copyfile(manifest, stage / "mod.json")
            stage.rename(dest)


if __name__ == "__main__":
    try:
        install(Path(sys.argv[1]), Path(sys.argv[2]))
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        detail = getattr(error, "stderr", None) or str(error)
        sys.exit(f"Petdex pet: {detail.strip()}")
    print("installed petdex-pet")

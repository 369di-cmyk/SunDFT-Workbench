"""Bundle the integrated source tree and the verified upstream third-party materials."""

import argparse
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
PREFIX = "Ester-Studio-Electrochem-source/"


def package(destination, upstream):
    if destination.exists():
        raise SystemExit(f"Choose a fresh output ZIP: {destination}")

    restore = [sys.executable, "macos/restore-third-party.py"]
    if upstream:
        restore.extend(["--archive", str(upstream.resolve())])
    subprocess.run(restore, cwd=ROOT, check=True)

    names = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT)
    files = [ROOT / os.fsdecode(name) for name in names.split(b"\0") if name]
    third_party = ROOT / "third-party"
    files.extend(
        sorted(
            p for p in third_party.rglob("*") if p.is_file() and p.name != ".DS_Store"
        )
    )

    destination.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=destination.parent) as temp:
        staged = Path(temp) / "source.zip"
        with ZipFile(staged, "w", ZIP_DEFLATED, compresslevel=6) as archive:
            for file in files:
                archive.write(file, PREFIX + file.relative_to(ROOT).as_posix())
        with ZipFile(staged) as archive:
            damaged = archive.testzip()
            if damaged:
                raise SystemExit(f"Invalid source ZIP entry: {damaged}")
        os.link(staged, destination)
    print(f"Verified {len(files)} files in {destination}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument(
        "--upstream", type=Path, help="Pinned official source ZIP already on disk"
    )
    args = parser.parse_args()
    package(args.output.resolve(), args.upstream)

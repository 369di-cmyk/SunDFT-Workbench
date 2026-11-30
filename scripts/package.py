"""Build the integrated Windows edition from the pinned official Ester Studio runtime."""

import argparse
import hashlib
import json
import os
import shutil
import tempfile
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
META = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
VERSION = META["version"]
SOURCE = "https://github.com/Ahey1/Ester-Studio/releases/download/v2.1.4/Ester-Studio-v2.1.4-Windows-x64.zip"
SHA = "e40d6958046a03a511891bfb7c65773a9e7d0e80b0edf21d1ab881b598c14104"
UPROOT = "Ester-Studio-v2.1.4/"
APP = "runtime/resources/app/"
MANIFEST = "runtime/provenance/portable-manifest.json"


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def package(source, output):
    if output.exists():
        raise SystemExit("Choose a fresh output ZIP.")
    with source.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != SHA:
            raise SystemExit("Upstream Windows archive failed the SHA-256 check.")
    if not (ROOT / "dist/index.html").is_file():
        raise SystemExit("Build Ester Studio with npm run build first.")
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as scratch:
        temporary = Path(scratch) / "release.zip"
        with (
            ZipFile(source) as official,
            ZipFile(temporary, "w", ZIP_DEFLATED, compresslevel=6) as z,
        ):
            entries = {
                x.filename[len(UPROOT) :]: x
                for x in official.infolist()
                if x.filename.startswith(UPROOT) and not x.is_dir()
            }
            replaces = {}
            for key in list(entries):
                if key.startswith(APP + "dist/"):
                    del entries[key]
                elif key.startswith(APP + "desktop/"):
                    candidate = ROOT / key[len(APP) :]
                    if candidate.is_file():
                        replaces[key] = candidate
            for p in (ROOT / "dist").rglob("*"):
                if p.is_file():
                    replaces[APP + p.relative_to(ROOT).as_posix()] = p
            for p in (ROOT / "desktop").glob("macos-*.cjs"):
                replaces[APP + "desktop/" + p.name] = p
            for name in ("vasp-directories.cjs", "vasp-crystals.json"):
                replaces[APP + "desktop/" + name] = ROOT / "desktop" / name
            for name in ("README.md", "NOTICE.md", "TESTING.md", "CLUSTER.md"):
                replaces[name] = ROOT / name
            replaces[APP + "CLUSTER.md"] = ROOT / "CLUSTER.md"
            metadata = json.loads(official.read(entries[APP + "package.json"]))
            metadata.update(
                version=VERSION, displayVersion=VERSION, macPort=META["macPort"],
                electrochemModule=META["electrochemModule"],
            )
            replaces[APP + "package.json"] = encoded(metadata)
            marker = json.loads(official.read(entries["runtime/portable-layout.json"]))
            marker["version"] = VERSION
            replaces["runtime/portable-layout.json"] = encoded(marker)
            for name in ("release.json", "portable-manifest.json"):
                key = "runtime/provenance/" + name
                replaces["runtime/provenance/upstream-" + name] = official.read(
                    entries.pop(key)
                )
            release = {
                "version": VERSION,
                "name": "Ester Studio",
                "module": META["electrochemModule"],
                "upstream": SOURCE,
                "upstreamSha256": SHA,
                "source": META["macPort"]["sourceArchive"],
                "status": "local-preview",
            }
            replaces["runtime/provenance/release.json"] = encoded(release)

            def write(key, data):
                import io

                dest = ZipInfo("Ester-Studio-Electrochem/" + key, (2026, 1, 1, 0, 0, 0))
                dest.create_system = 3
                dest.external_attr = 0o100644 << 16
                dest.compress_type = ZIP_DEFLATED
                h = hashlib.sha256()
                size = 0
                reader = (
                    data.open("rb")
                    if isinstance(data, Path)
                    else (
                        io.BytesIO(data)
                        if isinstance(data, bytes)
                        else official.open(data)
                    )
                )
                with reader, z.open(dest, "w") as out:
                    while chunk := reader.read(1024 * 1024):
                        out.write(chunk)
                        h.update(chunk)
                        size += len(chunk)
                return {"path": key, "bytes": size, "sha256": h.hexdigest()}

            records = [
                write(key, replaces.get(key, entries.get(key)))
                for key in sorted(entries.keys() | replaces.keys())
            ]
            write(
                MANIFEST,
                encoded(
                    {
                        **release,
                        "manifestSelfExcludedFromHashes": True,
                        "files": records,
                    }
                ),
            )
        os.replace(temporary, output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", choices=["win32-x64"])
    parser.add_argument(
        "--upstream",
        type=Path,
        help="Previously downloaded official v2.1.4 Windows archive.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=ROOT / "release" / f"Ester-Studio-Electrochem-{VERSION}-Windows-x64.zip",
    )
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as working:
        src = args.upstream
        if not src:
            src = Path(working) / "upstream.zip"
            with urlopen(SOURCE, timeout=120) as inp, src.open("wb") as out:
                shutil.copyfileobj(inp, out)
        package(src, args.output.resolve())
    print(args.output)

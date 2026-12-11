"""Derive an app-source ZIP from an accepted full public source export."""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import tempfile
import zipfile

BASE_NAME = "Ester-Studio-v2.2.3-source-code"
BASE_URL = f"https://github.com/Ahey1/Ester-Studio/releases/download/v2.2.3/{BASE_NAME}.zip"
BASE_BYTES = 610_202_869
BASE_SHA256 = "ead99292c6088af6784839fbd5b784583273b477c16ee64ea7cb34bb87ce48fc"
OMITTED = "third-party/corresponding-sources/"
MANIFEST = "source-export-manifest.json"
NOTICE = "THIRD-PARTY-SOURCES.md"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(stream):
    return hashlib.file_digest(stream, "sha256").hexdigest()


def members(archive, prefix):
    result = {}
    for entry in archive.infolist():
        if entry.is_dir():
            continue
        name = entry.filename.removeprefix(prefix + "/")
        require(name != entry.filename and name not in result, f"Unexpected or duplicate entry: {entry.filename}")
        require(name == str(PurePosixPath(name)) and not name.startswith("/") and
                not any(part in ("", ".", "..") for part in name.split("/")) and
                "\\" not in name and ":" not in name, f"Unsafe source path: {name}")
        result[name] = entry
    require(len({n.casefold() for n in result}) == len(result), "Case collision in ZIP")
    return result


def source_note(version, commit):
    return f"""# Ester Studio {version} third-party corresponding source

This application source snapshot corresponds to product commit `{commit}`.
It retains the application source, build scripts, component notices, licenses and
source indexes from the full {version} source export. For the unchanged runtime
components, the referenced archive supplies the complete
`third-party/corresponding-sources/` directory, including its build material.

[Download the fixed v2.2.3 corresponding source ZIP]({BASE_URL})

- Archive size in bytes: {BASE_BYTES:,}
- SHA-256: `{BASE_SHA256}`

For the web build, follow `BUILDING.md` in this ZIP. To reconstruct the full
source tree for the third-party components, verify the download against the
size and SHA-256 above. Copy `{BASE_NAME}/{OMITTED}` from it into
`{OMITTED}` next to the two source indexes. The file list in
`source-export-manifest.json` describes the full source export. Its sizes and
SHA-256 digests also identify the files supplied by the fixed archive.

See `licenses/` and the third-party source indexes for the notices, licenses
and upstream identities, including the GPL and LGPL components. Preserve the
applicable notices and provide the relevant corresponding source when
redistributing components under those licenses. The Ester Studio license is
included as `LICENSE.txt`.
""".encode("utf-8")


def write_entry(target, name, data):
    info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
    info.create_system = 3
    info.external_attr = 0o100644 << 16
    target.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)


def export_app_source(full_zip, base_zip, destination, version, commit):
    require(re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version), "A stable product version is required")
    require(re.fullmatch(r"[0-9a-f]{40}", commit), "A full product commit is required")
    require(not destination.exists(), "Destination already exists")
    require(base_zip.stat().st_size == BASE_BYTES, "Fixed archive size differs")
    with base_zip.open("rb") as stream:
        require(digest(stream) == BASE_SHA256, "Fixed archive hash differs")
    prefix = f"Ester-Studio-v{version}"
    app_root = prefix + "-app-source"
    with zipfile.ZipFile(full_zip) as full, zipfile.ZipFile(base_zip) as base:
        source = members(full, prefix + "-source-code")
        reference = members(base, BASE_NAME)
        manifest_bytes = full.read(source[MANIFEST])
        manifest = json.loads(manifest_bytes)
        require(manifest["schema"] == "sy-public-source-snapshot/v1" and
                manifest["version"] == version and manifest["sourceCommit"] == commit and
                manifest.get("purpose", "public") == "public", "Public source identity differs")
        index = {row["path"]: row for row in manifest["files"]}
        require(len(index) == len(manifest["files"]) and set(index) == set(source) - {MANIFEST},
                "Full archive differs from source manifest")
        omitted = {n for n in source if n.startswith(OMITTED)}
        retained = set(source) - omitted
        require(omitted and omitted == {n for n in reference if n.startswith(OMITTED)},
                "Referenced corresponding source member set differs")
        require(NOTICE not in source, "Reserved notice name already exists")
        require({"third-party/corresponding-source-index.json", "third-party/pes-corresponding-source-index.json",
                 "LICENSE.txt", "BUILDING.md", "package-lock.json"} <= retained, "Required source files missing")
        destination.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=destination.parent, suffix=".partial", delete=False) as stream:
            temp = Path(stream.name)
        note = source_note(version, commit)
        try:
            with zipfile.ZipFile(temp, "w") as out:
                for name in sorted(source):
                    entry = source[name]
                    expected = hashlib.sha256(manifest_bytes).hexdigest() if name == MANIFEST else index[name]["sha256"]
                    if name != MANIFEST:
                        require(entry.file_size == index[name]["bytes"], f"Size differs: {name}")
                    if name in omitted:
                        with full.open(entry) as original, base.open(reference[name]) as old:
                            require(digest(original) == expected == digest(old), f"Base source differs: {name}")
                    else:
                        data = full.read(entry)
                        require(hashlib.sha256(data).hexdigest() == expected, f"Source hash differs: {name}")
                        write_entry(out, f"{app_root}/{name}", data)
                write_entry(out, f"{app_root}/{NOTICE}", note)
            with zipfile.ZipFile(temp) as check:
                files = members(check, app_root)
                require(set(files) == retained | {NOTICE}, "App source archive membership differs")
                require(check.read(files[NOTICE]) == note, "Notice readback differs")
                for name in retained:
                    require(check.read(files[name]) == full.read(source[name]), f"Readback differs: {name}")
            os.link(temp, destination)
        finally:
            temp.unlink(missing_ok=True)
    with destination.open("rb") as stream:
        return {"version": version, "sourceCommit": commit, "retainedFiles": len(retained),
                "externalFiles": len(omitted), "notice": NOTICE, "baseUrl": BASE_URL,
                "baseBytes": BASE_BYTES, "baseSha256": BASE_SHA256,
                "bytes": destination.stat().st_size, "sha256": digest(stream)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("full-zip", "base-zip", "destination"):
        parser.add_argument("--" + arg, required=True, type=Path)
    parser.add_argument("--version", required=True)
    parser.add_argument("--commit", required=True)
    args = parser.parse_args()
    print(json.dumps(export_app_source(args.full_zip, args.base_zip, args.destination, args.version, args.commit), indent=2))

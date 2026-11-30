#!/usr/bin/env python3
"""Restore upstream's unmodified corresponding-source directory to a Git checkout."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import shutil
import tempfile
from urllib.request import Request, urlopen
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
META = json.loads((ROOT / 'macos/upstream.json').read_text())

def digest(stream):
    h = hashlib.sha256()
    for block in iter(lambda: stream.read(1024 * 1024), b''):
        h.update(block)
    return h.hexdigest()

def restore(archive):
    target = ROOT / 'third-party'
    if target.exists():
        if not target.is_dir():
            raise SystemExit('The third-party path already exists as a file.')
        print('Verifying the existing third-party directory.')
    with tempfile.TemporaryDirectory(dir=ROOT) as temp:
        stage = Path(temp)
        if archive is None:
            archive = stage / 'upstream.zip'
            print('Downloading the pinned upstream public source archive…', flush=True)
            req = Request(META['sourceArchive'], headers={'User-Agent': 'Ester-Studio-macOS-source'})
            with urlopen(req, timeout=120) as response, archive.open('xb') as output:
                shutil.copyfileobj(response, output)
        with archive.open('rb') as source:
            if digest(source) != META['sourceSha256']:
                raise SystemExit('Upstream archive SHA-256 mismatch.')
        prefix = META['archiveRoot'] + '/third-party/'
        tree = stage / 'third-party'
        tree.mkdir()
        count = 0
        with ZipFile(archive) as source:
            for entry in source.infolist():
                if not entry.filename.startswith(prefix) or entry.is_dir():
                    continue
                rel = PurePosixPath(entry.filename[len(prefix):])
                if rel.is_absolute() or '..' in rel.parts:
                    raise SystemExit('Unexpected path in source archive.')
                with source.open(entry) as asset:
                    if target.is_dir():
                        with (target / rel).open('rb') as existing:
                            if digest(existing) != digest(asset):
                                raise SystemExit(f'Existing file differs: {rel}')
                    else:
                        out = tree / rel
                        out.parent.mkdir(parents=True, exist_ok=True)
                        with out.open('xb') as f:
                            shutil.copyfileobj(asset, f)
                        if entry.external_attr >> 16 & 0o111:
                            out.chmod(0o755)
                    count += 1
        if not count:
            raise SystemExit('No third-party sources found.')
        if not target.exists():
            tree.rename(target)
        print(f'Verified {count} original third-party files.')

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive', type=Path, help='already downloaded official source ZIP')
    restore(parser.parse_args().archive)

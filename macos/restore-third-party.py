#!/usr/bin/env python3
"""Restore the split upstream source export, or verify an existing tree offline."""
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
MANIFEST = json.loads((ROOT / 'source-export-manifest.json').read_text())


def digest(file):
    h = hashlib.sha256()
    with file.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


def records():
    if MANIFEST['sourceCommit'] != META['productSourceCommit']:
        raise SystemExit('Unexpected product source commit.')
    result = {}
    for item in MANIFEST['files']:
        name = item['path']
        if not name.startswith('third-party/'):
            continue
        path = PurePosixPath(name)
        if '..' in path.parts or str(path) != name or name in result:
            raise SystemExit(f'Unexpected source path: {name}')
        result[name] = item
    if not any(n.startswith('third-party/corresponding-sources/') for n in result):
        raise SystemExit('Missing corresponding source inventory.')
    return result


def verify(parent, files):
    for name, item in files.items():
        path = parent / name
        if any(p.is_symlink() for p in [path, *path.parents] if p != parent and parent in p.parents):
            raise SystemExit(f'Unexpected symlink: {name}')
        if not path.is_file() or path.stat().st_size != item['bytes'] or digest(path) != item['sha256']:
            raise SystemExit(f'Missing or modified file: {name}. Back up third-party before restoring.')


def restore(archive, corresponding):
    target = ROOT / 'third-party'
    files = records()
    if target.is_symlink() or target.exists():
        verify(ROOT, files)
    else:
        with tempfile.TemporaryDirectory(dir=ROOT) as temp:
            stage = Path(temp)
            for spec, source, shared in [(META, archive, False), (META['correspondingSource'], corresponding, True)]:
                if source is None:
                    source = stage / (spec['archiveRoot'] + '.zip')
                    req = Request(spec['sourceArchive'], headers={'User-Agent': 'Ester-Studio-macOS-source'})
                    with urlopen(req, timeout=120) as response, source.open('xb') as output:
                        shutil.copyfileobj(response, output)
                if digest(source) != spec['sourceSha256']:
                    raise SystemExit(f'Upstream archive SHA-256 mismatch: {source}')
                with ZipFile(source) as data:
                    for name in files:
                        if name.startswith('third-party/corresponding-sources/') != shared:
                            continue
                        info = data.getinfo(spec['archiveRoot'] + '/' + name)
                        out = stage / name
                        out.parent.mkdir(parents=True, exist_ok=True)
                        with data.open(info) as src, out.open('xb') as dst:
                            shutil.copyfileobj(src, dst)
                        if info.external_attr >> 16 & 0o111:
                            out.chmod(0o755)
            verify(stage, files)
            (stage / 'third-party').rename(target)
    print(f'Verified {len(files)} original third-party files.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive', type=Path, help='2.2.6 app-source ZIP')
    parser.add_argument('--corresponding-archive', type=Path, help='2.2.3 source-code ZIP')
    args = parser.parse_args()
    restore(args.archive, args.corresponding_archive)

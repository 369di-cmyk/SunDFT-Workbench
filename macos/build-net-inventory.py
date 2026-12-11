"""Regenerate the macOS CPU inventories from pinned wheels in a local directory."""
import argparse
import copy
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
PACKAGING = ROOT / 'desktop' / 'packaging'
RENAMES = {'dm-tree-0.1.8': 'dm-tree-0.1.9', 'torch-2.10.0+cu128': 'torch-2.10.0', 'warp-lang-1.19.0+cu12': 'warp-lang-1.19.0',
           '2.10.0+cu128': '2.10.0', '1.19.0+cu12': '1.19.0'}


def write(name, value):
    data = (json.dumps(value, sort_keys=True, separators=(',', ':')) + '\n').encode()
    (PACKAGING / name).write_bytes(data)
    return hashlib.sha256(data).hexdigest()


def native_names(value):
    if isinstance(value, dict):
        return {RENAMES.get(key, key): native_names(item) for key, item in value.items()}
    if isinstance(value, list):
        return [native_names(item) for item in value]
    return RENAMES.get(value, value) if isinstance(value, str) else value


def project(wheel, group, previous):
    allowed = {row['path'].split('/')[0] for row in previous}
    metadata = {row['path'].rsplit('/', 1)[-1] for row in previous if '.dist-info/' in row['path']}
    result = []
    with ZipFile(wheel) as archive:
        for entry in archive.infolist():
            name = entry.filename
            parts = name.split('/')
            if entry.is_dir() or name.endswith(('/RECORD', '.pyc')) or '__pycache__' in parts:
                continue
            if parts[0] not in allowed and not parts[0].endswith(('.dist-info', '.libs', '.dylibs')):
                continue
            if parts[0].endswith('.dist-info') and parts[-1] not in metadata and 'license' not in name.lower():
                continue
            result.append(dict(path=name, target=group+'/'+name, bytes=entry.file_size,
                               sha256=hashlib.sha256(archive.read(entry)).hexdigest()))
    if not result:
        raise ValueError(f'No projected files for {wheel.name}')
    return result


def main(directory):
    recipe = json.loads((PACKAGING / 'net-install-recipe.json').read_text())
    profile = copy.deepcopy(recipe['profiles']['win32-x64'])
    wheels = json.loads((ROOT / 'macos/net-wheels-arm64.json').read_text())
    # The upstream 0.1.8 arm64 extension has unresolved Abseil symbols.
    profile['packages']['orb']['dm-tree'] = '0.1.9'
    # The Windows CPU overrides contain Windows-only torch and Warp binaries.
    # Both packages have pinned native arm64 wheels in the Mac inventory.
    for key in ('torch-2.10.0+cpu', 'warp-lang-1.19.0-cpu-py312'):
        profile['archive'].pop(key)
    inventories = []
    for inventory in profile['memberFiles']:
        file = inventory['file']
        group = file.removeprefix('net-install-members-').removesuffix('.json')
        if group == 'common-cpu':
            continue
        members = json.loads((PACKAGING / file).read_text())
        members.pop('warp-lang-1.19.0-cpu-py312', None)
        for key in members.keys() & wheels.keys():
            wheel = wheels[key]
            src = directory / wheel['filename']
            if hashlib.sha256(src.read_bytes()).hexdigest() != wheel['sha256']:
                raise ValueError(f'Wheel checksum mismatch: {src.name}')
            rows = project(src, group, members[key])
            members[key] = rows
            item = profile['archive'][key]
            item.update(url=wheel['url'], bytes=wheel['bytes'], sha256=wheel['sha256'],
                        version=wheel['filename'].split('-')[1])
            for row in rows:
                if row['path'].endswith('.dist-info/METADATA'):
                    item['metadataPath'] = row['target']
                    break
        name = f'net-mac-members-{group}.json'
        inventories.append(dict(file=name, sha256=write(name, native_names(members))))
    profile.update(devices=['cpu'], memberFiles=inventories, torch='2.10.0')
    for key in ('cuda', 'warpCuda', 'legacyViews', 'legacySharedViews', 'deviceOverrides', 'dispersion'):
        profile.pop(key, None)
    write('net-mac-recipe.json', dict(schema=recipe['schema'], python='3.12.16',
                                      profiles={'darwin-arm64':native_names(profile)}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('wheel_directory', type=Path)
    main(parser.parse_args().wheel_directory)

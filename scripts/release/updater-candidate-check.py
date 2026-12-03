"""Verify complete update ZIP membership against a previously signed exploded candidate."""
import hashlib
import json
from pathlib import Path, PurePosixPath
import sys
from zipfile import ZipFile


def file_hash(stream):
    digest = hashlib.sha256()
    for chunk in iter(lambda: stream.read(1024 * 1024), b''):
        digest.update(chunk)
    return digest.hexdigest()


def verify(root, archive_path, prefix):
    manifest_name = 'runtime/provenance/update-manifest.json'
    signature_name = 'runtime/provenance/update-manifest.sig'
    records = {row['path']: (row['bytes'], row['sha256'])
               for row in json.loads((root / manifest_name).read_bytes())['files']}
    for name in (manifest_name, signature_name):
        data = (root / name).read_bytes()
        assert name not in records
        records[name] = (len(data), hashlib.sha256(data).hexdigest())
    expected = {prefix + '/' + name: record for name, record in records.items()}
    with ZipFile(archive_path) as archive:
        members = archive.infolist()
        assert len(members) == len(expected) and {row.filename for row in members} == expected.keys()
        for member in members:
            size, digest = expected[member.filename]
            assert member.file_size == size
            with archive.open(member) as stream:
                assert file_hash(stream) == digest, member.filename
    with archive_path.open('rb') as stream:
        return {'bytes': archive_path.stat().st_size, 'sha256': file_hash(stream),
                'members': len(expected), 'everyFileSha256ReadbackPassed': True}


def inspect_start(archive_path, digest, expected_size):
    names = ('runtime/resources/app/desktop/update-package-trust.json',
             'runtime/provenance/update-manifest.json', 'runtime/provenance/update-manifest.sig')
    with archive_path.open('rb') as stream:
        assert archive_path.stat().st_size == expected_size and file_hash(stream) == digest
        stream.seek(0)
        with ZipFile(stream) as archive:
            roots = {member.filename.split('/', 1)[0] for member in archive.infolist()}
            assert len(roots) == 1, 'Starting archive must have one root'
            root = roots.pop()
            entries = [archive.getinfo(root + '/' + name) for name in names]
            assert all(not entry.is_dir() for entry in entries)
            assert entries[0].file_size < 16_384 and entries[1].file_size <= 32 * 1024 * 1024
            assert entries[2].file_size == 88
            trust, manifest, signature = [archive.read(entry) for entry in entries]
    return {'trust': json.loads(trust), 'manifest': manifest.decode('utf-8'),
            'signature': signature.decode('ascii'), 'bytes': expected_size, 'sha256': digest}


def seed_program(archive_path, digest, size, manifest_digest, output):
    manifest_name = 'runtime/provenance/portable-manifest.json'
    dependencies = 'runtime/provenance/dependencies.json'
    selections = (manifest_name, dependencies, 'licenses/README.md')
    archive_path = archive_path.absolute()
    output = output.absolute()
    assert not output.exists() and output.parent.is_dir()
    assert all(not parent.is_symlink() and not getattr(parent, 'is_junction', lambda: False)()
               for parent in (output.parent, *output.parent.parents))
    members = 0
    total = 0
    with archive_path.open('rb') as stream:
        assert archive_path.stat().st_size == size and file_hash(stream) == digest
        stream.seek(0)
        with ZipFile(stream) as archive:
            names = archive.namelist()
            assert len(names) == len(set(name.casefold() for name in names)), 'Ambiguous seed archive membership'
            source_manifest, = [name for name in names if name.endswith('/' + manifest_name) or name == manifest_name]
            prefix = source_manifest[:-len(manifest_name)]
            content = archive.read(source_manifest)
            assert hashlib.sha256(content).hexdigest() == manifest_digest
            manifest = json.loads(content)
            selected = []
            for row in manifest['files']:
                name = row['path']
                if name in selections or name.startswith('runtime/resources/app/node_modules/') or (
                    name.startswith(('runtime/', 'licenses/')) and not name.startswith(
                        ('runtime/provenance/', 'runtime/state/', 'runtime/components/', 'runtime/resources/net/',
                         'runtime/resources/app/', 'runtime/resources/chemistry/', 'runtime/resources/multiwfn/',
                         'licenses/NET/', 'licenses/NET-'))
                ):
                    selected.append(row)
            assert manifest_name not in {row['path'] for row in selected}
            output.mkdir()
            manifest_path = output.joinpath(*manifest_name.split('/'))
            manifest_path.parent.mkdir(parents=True)
            with manifest_path.open('xb') as target:
                target.write(content)
            for row in selected:
                name = row['path']
                clean = PurePosixPath(name)
                assert not clean.is_absolute() and not {'..', '.'}.intersection(clean.parts) and '\\' not in name and ':' not in name
                info = archive.getinfo(prefix + name)
                assert not info.is_dir() and info.file_size == row['bytes']
                target_path = output.joinpath(*clean.parts)
                target_path.parent.mkdir(parents=True, exist_ok=True)
                copied = hashlib.sha256()
                with archive.open(info) as incoming, target_path.open('xb') as target:
                    for chunk in iter(lambda: incoming.read(1024 * 1024), b''):
                        target.write(chunk)
                        copied.update(chunk)
                assert copied.hexdigest() == row['sha256'], name
                assert target_path.stat().st_nlink == 1
                members += 1
                total += info.file_size
    return {'archive': str(archive_path), 'archiveBytes': size, 'archiveSha256': digest,
            'manifestSha256': manifest_digest, 'sourceCommit': manifest['sourceCommit'], 'seedRoot': str(output),
            'checkedMembers': members + 1, 'expandedBytes': total + len(content)}


if __name__ == '__main__':
    if sys.argv[1] == '--inspect-start':
        print(json.dumps(inspect_start(Path(sys.argv[2]), sys.argv[3], int(sys.argv[4]))))
    elif sys.argv[1] == '--seed-program':
        print(json.dumps(seed_program(Path(sys.argv[2]), sys.argv[3], int(sys.argv[4]),
                                      sys.argv[5], Path(sys.argv[6]))))
    else:
        print(json.dumps(verify(Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3])))

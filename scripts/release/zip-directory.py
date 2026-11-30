"""Create one fresh ZIP from a checked, ordinary portable directory."""
import argparse
import hashlib
import json
from pathlib import Path
import zipfile


def verify_manifest_members(archive, source, root_name, manifest_path):
    manifest_path = manifest_path.absolute()
    assert manifest_path.is_relative_to(source) and manifest_path.is_file()
    manifest_bytes = manifest_path.read_bytes()
    manifest = json.loads(manifest_bytes)
    rows = manifest['files']
    expected = {root_name + '/' + row['path']: (row['bytes'], row['sha256']) for row in rows}
    assert len(expected) == len(rows), 'Duplicate names in staged manifest'
    manifest_name = root_name + '/' + manifest_path.relative_to(source).as_posix()
    assert manifest_name not in expected
    expected[manifest_name] = (len(manifest_bytes), hashlib.sha256(manifest_bytes).hexdigest())
    actual = archive.infolist()
    assert len(actual) == len(expected) and {info.filename for info in actual} == expected.keys()
    for info in actual:
        size, digest = expected[info.filename]
        assert not info.is_dir() and info.file_size == size, f'Member size mismatch: {info.filename}'
        hash_value = hashlib.sha256()
        with archive.open(info, 'r') as member:
            for chunk in iter(lambda: member.read(1024 * 1024), b''):
                hash_value.update(chunk)
        assert hash_value.hexdigest() == digest, f'Member SHA-256 mismatch: {info.filename}'
    return {'members': len(actual), 'crcReadbackPassed': True, 'everyFileSha256ReadbackPassed': True}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--directory',required=True,type=Path)
    parser.add_argument('--output',required=True,type=Path)
    parser.add_argument('--root-name',required=True)
    parser.add_argument('--manifest',type=Path)
    args=parser.parse_args()
    assert args.root_name and '/'not in args.root_name and '\\'not in args.root_name and args.root_name not in('.','..')
    source=args.directory.absolute();output=args.output.absolute()
    assert not output.exists() and output.parent.is_dir() and not output.is_relative_to(source)
    rows=[]
    for path in sorted(source.rglob('*')):
        for parent in(path,*path.parents):
            assert not parent.is_symlink() and not getattr(parent,'is_junction',lambda:False)()
        if path.is_file():
            assert path.stat().st_nlink==1
            rows.append(path)
    with zipfile.ZipFile(output,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=6,allowZip64=True)as archive:
        for path in rows:archive.write(path,args.root_name+'/'+path.relative_to(source).as_posix())
    with zipfile.ZipFile(output)as archive:
        if args.manifest:
            print(json.dumps(verify_manifest_members(archive, source, args.root_name, args.manifest)))
        else:
            assert len(archive.infolist())==len(rows) and archive.testzip()is None

if __name__=='__main__':main()

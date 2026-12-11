"""Project a reviewed Windows candidate into a fresh offline Setup and update layers."""

import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import subprocess
import sys
import zipfile


ROOT = Path(__file__).resolve().parents[2]
SCRIPT = Path(__file__).resolve().parent
LOCALES = {'en-US.pak', 'zh-CN.pak'}
VERSION = re.compile(r'(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-dev([1-9][0-9]*))?')
REVISION = re.compile(r'r(?:[2-9]|[1-9][0-9]{1,7})')
SHA256 = re.compile(r'[0-9a-f]{64}')
SOURCE_MANIFEST = 'source-export-manifest.json'
PORTABLE_MANIFEST = 'runtime/provenance/portable-manifest.json'
APP = 'runtime/resources/app/'
SLOT_HELPERS = {'worker': 'es-worker-job.exe', 'dpapi_addon': 'es-mcp-dpapi.node'}
MCP_ADDON_MEMBER = APP + 'desktop/' + SLOT_HELPERS['dpapi_addon']


def require(condition, message):
    if not condition:
        raise ValueError(message)


def executable_version(version):
    match = VERSION.fullmatch(version)
    require(match, 'Expected a three-part release or devN version')
    parts = [int(part or '0') for part in match.groups()]
    require(all(part <= 65535 for part in parts), 'A PE version component exceeds 16 bits')
    return '.'.join(map(str, parts)), bool(match[4])


def ordinary(path, *, directory=False):
    for member in (path, *path.parents):
        info = member.lstat()
        require(not stat.S_ISLNK(info.st_mode) and
                not getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT,
                f'Path traverses a link or reparse point: {member}')
    require(path.is_dir() if directory else path.is_file(), f'Expected ordinary path: {path}')
    return path


def member_path(name):
    require(isinstance(name, str) and name and not re.search(r'[\\:\x00-\x1f<>"|?*]', name),
            f'Invalid Windows package member: {name!r}')
    require(all(part and part not in {'.', '..'} and not part.endswith((' ', '.'))
                for part in name.split('/')), f'Invalid Windows package member: {name!r}')
    return PurePosixPath(name)


def identity(path):
    with path.open('rb') as source:
        return {'bytes': path.stat().st_size, 'sha256': hashlib.file_digest(source, 'sha256').hexdigest()}


def read_json(path):
    return json.loads(ordinary(path).read_text(encoding='utf-8'))


def write_json(path, contents):
    with path.open('x', encoding='utf-8', newline='\n') as output:
        json.dump(contents, output, ensure_ascii=False, indent=2)
        output.write('\n')


def project_member(name):
    if name == 'Ester-Studio.exe' or name == PORTABLE_MANIFEST:
        return False
    if name in ('runtime/provenance/update-manifest.json', 'runtime/provenance/update-manifest.sig'):
        return False  # Replaced by the separately signed Wave A layer inventory.
    if name.startswith('runtime/locales/'):
        return PurePosixPath(name).name in LOCALES
    if name.startswith('runtime/ocr-components/'):
        return False
    require(not name.startswith(('runtime/state/', 'runtime/components/', 'runtime/resources/net/')),
            f'Mutable data or an embedded NET payload cannot be included: {name}')
    return True


def layer_for(name):
    if name == 'LICENSE.txt' or name == 'runtime/portable-layout.json' or name.startswith('runtime/provenance/'):
        return 'app-core'
    if name == 'runtime/resources/chemistry/engine.exe':
        return 'app-core'
    if name.startswith('runtime/resources/pes/chemistry/') or name in (
        'runtime/resources/pes/bootstrap.py', 'runtime/resources/pes/runtime.json'
    ):
        return 'app-core'
    if name.startswith(APP):
        app_member = name[len(APP):]
        if app_member.startswith(('desktop/packaging/net-install-', 'desktop/net-catalog.json')):
            return 'net-recipes'
        if app_member.startswith('dist/assets/two-d-editor-service-'):
            return 'editor-2d'
        if app_member.startswith(('node_modules/', 'dist/structure-library/', 'dist/appearance-previews/',
                                  'dist/ketcher/')):
            return 'app-static'
        return 'app-core'
    if name.startswith('runtime/resources/xtb/'):
        return 'xtb'
    if name.startswith('runtime/resources/pes/'):
        return 'pes'
    if name.startswith('runtime/resources/chemistry/'):
        return 'chemistry'
    if name.startswith('runtime/'):
        return 'electron'
    return 'distribution'


def copy_member(source, target, expected):
    ordinary(source)
    target.parent.mkdir(parents=True, exist_ok=True)
    with source.open('rb') as original, target.open('xb') as copy:
        shutil.copyfileobj(original, copy, length=1024 * 1024)
    require(identity(target) == expected, f'Candidate member bytes changed: {source}')



# Updatable app-core helper. The published binary and its exact C# input are
# both frozen and shipped with corresponding source.
IDENTITY_HELPER = "desktop/task-system/platform/windows-process-identity.dll"
IDENTITY_HELPER_INPUTS = {
    IDENTITY_HELPER: {"bytes": 25088, "sha256": "e9ff839e70e47f7ba43a717de15d953f6a0043c56fc09fc81bdb8b4a33d147a1"},
    'desktop/task-system/platform/windows-process-identity.cs': {"bytes": 32981, "sha256": "076460155daf0d93bdd5c4ab4952a1bd0d23e5638966e9dd15ad29413131d918"},
}


def stage_identity_helper(source, slot):
    for name, expected in IDENTITY_HELPER_INPUTS.items():
        require(identity(ordinary(source / name)) == expected,
                "Reviewed Windows identity helper input differs: " + name)
    name = APP + IDENTITY_HELPER
    target = slot / name
    pinned = IDENTITY_HELPER_INPUTS[IDENTITY_HELPER]
    if target.exists():
        require(identity(ordinary(target)) == pinned, "Staged Windows identity helper differs.")
    else:
        copy_member(source / IDENTITY_HELPER, target, pinned)
    return {"path": name, **pinned}


def stage_candidate(args, stage):
    candidate = ordinary(args.candidate, directory=True)
    metadata = read_json(candidate / (APP + 'package.json'))
    manifest = read_json(candidate / PORTABLE_MANIFEST)
    require(args.test or args.engineering or executable_version(args.version)[1] or not manifest.get('engineeringOnly'),
            'Engineering projection cannot be compiled as a final Setup')
    require(manifest['version'] == metadata['version'] == args.version, 'Candidate version differs from Setup version')
    require((metadata.get('sciyueBuildRevision') or '') == args.revision and
            (manifest.get('revision') or '') == args.revision, 'Candidate revision differs from Setup slot revision')
    source_commit = manifest.get('sourceCommit') or manifest.get('frontendProductCommit')
    require(re.fullmatch(r'[a-f0-9]{40}', source_commit or ''), 'Candidate lacks a full source commit')

    slot = stage / 'slot'
    slot.mkdir()
    rows, excluded, seen = [], [], set()
    for row in manifest['files']:
        name = row['path']
        path = member_path(name)
        require(name.casefold() not in seen, f'Duplicate Windows package member: {name}')
        seen.add(name.casefold())
        expected = {'bytes': row['bytes'], 'sha256': row['sha256']}
        require(type(row['bytes']) is int and row['bytes'] >= 0 and SHA256.fullmatch(row['sha256']),
                f'Invalid candidate identity: {name}')
        require(args.test or args.engineering or args.channel != 'stable' or name != APP + 'desktop/update-beta-trust.json',
                'The public stable Setup must not carry a local beta trust anchor')
        if not project_member(name):
            excluded.append({'path': name, **expected})
            continue
        copy_member(candidate / path, slot / path, expected)
        rows.append({'path': name, **expected})

    for name in ('LICENSE.txt', 'runtime/portable-layout.json', 'runtime/Ester-Studio-host.exe',
                 APP + 'desktop/main.cjs', APP + 'package.json', APP + 'dist/index.html',
                 'runtime/locales/en-US.pak', 'runtime/locales/zh-CN.pak'):
        require((slot / name).is_file(), f'Candidate missing required Setup file: {name}')

    helper_name = APP + IDENTITY_HELPER
    remembered = next((row for row in rows if row['path'] == helper_name), None)
    if (slot / (APP + IDENTITY_HELPER.removesuffix('.dll') + '.ps1')).is_file() or remembered:
        require(remembered and stage_identity_helper(ROOT, slot) == remembered,
                'Reviewed Windows identity helper missing from, or differs from, the candidate manifest.')

    for arg, leaf in SLOT_HELPERS.items():
        name = APP + 'desktop/' + leaf
        input_path = getattr(args, arg)
        if input_path is None:
            require(args.test or (slot / name).is_file(), f'Final Setup needs its native helper: {leaf}')
            continue
        source = ordinary(input_path)
        require(not (slot / name).exists(), f'Native helper is already provided by the candidate: {leaf}')
        expected = identity(source)
        copy_member(source, slot / name, expected)
        rows.append({'path': name, **expected})

    launcher = ordinary(args.launcher)
    copy_member(launcher, stage / 'Ester-Studio.exe', identity(launcher))
    if args.bridge:
        bridge = ordinary(args.bridge)
        copy_member(bridge, stage / 'es-mcp-bridge.exe', identity(bridge))
        node_license = ordinary(args.bridge_license)
        name = 'licenses/nodejs/nodejs-v24.16.0-LICENSE.txt'
        expected = identity(node_license)
        copy_member(node_license, slot / name, expected)
        rows.append({'path': name, **expected})

    (slot / '.es-slot-lease').touch(exist_ok=False)
    rows.sort(key=lambda row: row['path'])
    groups = {}
    for row in rows:
        groups.setdefault(layer_for(row['path']), []).append(row)
    return {'version': args.version, 'revision': args.revision, 'sourceCommit': source_commit, 'channel': args.channel,
            'bootstrapSha256': identity(stage / 'Ester-Studio.exe')['sha256'],
            **({'bridgeSha256': identity(stage / 'es-mcp-bridge.exe')['sha256']} if args.bridge else {}),
            'licenseSha256': identity(slot / 'LICENSE.txt')['sha256'], 'excluded': excluded, 'layers': groups}


def build_layers(stage, output, inventory, selected, notes, published_at):
    payloads = []
    for name, rows in inventory['layers'].items():
        if name not in selected:
            continue
        tag = inventory['version'] + ('-' + inventory['revision'] if inventory['revision'] else '')
        filename = f'Ester-Studio-v{tag}-{inventory["channel"]}-{name}.zip'
        archive_path = output / filename
        with zipfile.ZipFile(archive_path, 'x', compression=zipfile.ZIP_DEFLATED) as archive:
            for row in rows:
                entry = zipfile.ZipInfo(row['path'], (1980, 1, 1, 0, 0, 0))
                entry.compress_type = zipfile.ZIP_DEFLATED
                entry.external_attr = 0o100644 << 16
                entry.file_size = row['bytes']
                with (stage / 'slot' / row['path']).open('rb') as member, archive.open(entry, 'w') as compressed:
                    shutil.copyfileobj(member, compressed, length=1024 * 1024)
        with zipfile.ZipFile(archive_path) as archive:
            require(archive.namelist() == [row['path'] for row in rows], f'Unexpected ZIP paths: {filename}')
            for row in rows:
                with archive.open(row['path']) as member:
                    require(hashlib.file_digest(member, 'sha256').hexdigest() == row['sha256'],
                            f'Layer member digest differs: {row["path"]}')
        payloads.append({'id': name, 'asset': filename, **identity(archive_path), 'files': rows})
    if len(payloads) == len(inventory['layers']):
        manifest = {key: inventory[key] for key in ('channel', 'version', 'revision', 'bootstrapSha256')}
        if 'bridgeSha256' in inventory:
            manifest['bridgeSha256'] = inventory['bridgeSha256']
        manifest.update(schema='es-layered-update/v2', platform='win32-x64', notes=notes,
                        publishedAt=published_at, layers=payloads)
        write_json(output / 'unsigned-update-manifest.json', manifest)
    return [{key: value for key, value in payload.items() if key != 'files'} for payload in payloads]


def verify_envelope(args, stage, envelope):
    envelope = ordinary(envelope)
    trust_name = 'update-beta-trust.json' if args.channel == 'beta' else 'update-package-trust.json'
    trust = ordinary(stage / 'slot' / (APP + 'desktop/' + trust_name))
    expected_trust_channel = 'beta' if args.channel == 'beta' else 'official'
    require(read_json(trust)['channel'] == expected_trust_channel, 'This Setup trust key belongs to a different channel')
    js = "const fs=require('node:fs'),[module,env,trust,channel]=process.argv.slice(1);" \
         "const value=require(module).verifyLayeredManifest(fs.readFileSync(env),JSON.parse(fs.readFileSync(trust)),channel);" \
         "process.stdout.write(JSON.stringify(value));"
    verification = subprocess.run([getattr(args, 'node', 'node'), '-e', js, str(ROOT / 'desktop/update-layered-package.cjs'),
                                   str(envelope), str(trust), args.channel], check=True, capture_output=True)
    return json.loads(verification.stdout)


def setup_ownership_history(channel):
    history = read_json(SCRIPT / 'trust/setup-ownership-history.json')
    require(history.get('schema') == 'es-setup-ownership-history/v1'
            and isinstance(history.get('installations'), list), 'Invalid Setup ownership history')
    admitted, addons = {}, {}
    fingerprints = set()
    fields = ('envelopeSha256', 'launcherSha256', 'bridgeSha256', 'licenseSha256')
    for row in history['installations']:
        require(row.get('channel') in ('stable', 'beta'), 'Invalid Setup ownership channel')
        executable_version(row['version'])
        require(not row['revision'] or REVISION.fullmatch(row['revision']), 'Invalid Setup ownership revision')
        values = tuple(row[field] for field in fields)
        require(all(isinstance(value, str) and SHA256.fullmatch(value) for value in values),
                'Invalid historical Setup fingerprint')
        require(values[0] not in fingerprints, 'Duplicate historical Setup bootstrap fingerprint')
        fingerprints.add(values[0])
        addon = row.get('mcpAddonSha256')
        require(addon is None or (isinstance(addon, str) and SHA256.fullmatch(addon)),
                'Invalid historical Setup native addon fingerprint')
        if row['channel'] == channel:
            admitted[values[0]] = values
            if addon:
                addons[values[0]] = addon
    return admitted, addons


def prior_setup_ownership(channel):
    return setup_ownership_history(channel)[0]


def signed_mcp_addon(payload):
    rows = [row for layer in payload['layers'] for row in layer['files'] if row['path'] == MCP_ADDON_MEMBER]
    require(len(rows) <= 1 and all(SHA256.fullmatch(row['sha256']) for row in rows), 'Invalid signed native addon fingerprint')
    return rows[0] if rows else None


def setup_addon_definitions(args, stage, envelope):
    _, known = setup_ownership_history(args.channel)
    current_manifest = verify_envelope(args, stage, envelope)
    current = signed_mcp_addon(current_manifest)
    if not current:
        return {}
    bridge = ordinary(stage / 'es-mcp-bridge.exe')
    require(identity(bridge)['sha256'] == current_manifest.get('bridgeSha256'), 'The signed addon belongs to another Setup bridge')
    installed = ordinary(stage / 'slot' / MCP_ADDON_MEMBER)
    require(identity(installed) == {field: current[field] for field in ('bytes', 'sha256')}, 'The Setup native addon differs from its signed member')
    for source in [envelope, *getattr(args, 'previous_bootstrap', [])]:
        addon = current if source == envelope else signed_mcp_addon(verify_envelope(args, stage, source))
        if addon:
            require(known.setdefault(identity(source)['sha256'], addon['sha256']) == addon['sha256'],
                    'Conflicting native addon identity for the Setup bootstrap')
    history = ';'.join(f'{fingerprint}:{addon}' for fingerprint, addon in sorted(known.items()))
    return {'McpAddonHistory': history, 'CurrentMcpAddonDigest': current['sha256']}


def admit_envelope(args, stage, inventory, layers):
    envelope = ordinary(args.signatures)
    manifest = verify_envelope(args, stage, envelope)
    require(all(manifest.get(key) == inventory[key] for key in ('version', 'revision', 'channel', 'bootstrapSha256')) and
            identity(stage / 'Ester-Studio.exe')['sha256'] == inventory['bootstrapSha256'],
            'Signed layers do not match this Setup version/revision/channel/launcher')
    require({layer['id']: layer['files'] for layer in manifest['layers']} == inventory['layers'],
            'Signed layers do not enumerate the actual Setup slot bytes')
    bridge = stage / 'es-mcp-bridge.exe'
    require(manifest.get('bridgeSha256') == (identity(bridge)['sha256'] if bridge.is_file() else None),
            'Signed Setup bootstrap does not bind the stable MCP bridge')
    signed = {layer['id']: layer for layer in manifest['layers']}
    for layer in layers:
        require(all(signed[layer['id']][key] == value for key, value in layer.items()),
                'Update archive identity differs from signed assets')
    copy_member(envelope, stage / 'slot' / '.es-wave-manifest.json', identity(envelope))
    accepted = [(envelope, manifest)]
    for path in getattr(args, 'previous_bootstrap', []):
        accepted.append((path, verify_envelope(args, stage, path)))
    ownership = prior_setup_ownership(args.channel)
    for path, payload in accepted:
        launcher_hash = payload.get('bootstrapSha256', '')
        bridge_hash = payload.get('bridgeSha256')
        require(SHA256.fullmatch(launcher_hash) and (bridge_hash is None or SHA256.fullmatch(bridge_hash)),
                'An accepted prior Setup bootstrap must bind its exact launcher and optional bridge bytes')
        license_hash = next(row['sha256'] for layer in payload['layers'] for row in layer['files']
                            if row['path'] == 'LICENSE.txt')
        fingerprint = identity(path)['sha256']
        row = (fingerprint, launcher_hash, bridge_hash or '-' * 64, license_hash)
        require(ownership.setdefault(fingerprint, row) == row, 'Conflicting Setup bootstrap fingerprint')
    with (stage / 'setup-ownership.txt').open('x', encoding='ascii', newline='\n') as catalog:
        catalog.write('\n'.join('\t'.join(row) for row in ownership.values()) + '\n')
    return manifest['manifestSha256']


def build_source(source, output, name, inventory):
    source = ordinary(source, directory=True)
    source_manifest = read_json(source / SOURCE_MANIFEST)
    require(source_manifest['version'] == inventory['version'] and
            source_manifest['sourceCommit'] == inventory['sourceCommit'], 'Source does not match candidate version/commit')
    require(identity(ordinary(source / 'LICENSE.txt'))['sha256'] == inventory['licenseSha256'],
            'Setup and corresponding source LICENSE texts differ')
    for member in ('desktop/launcher/installed-launcher.c', 'scripts/release/ester-studio-setup.iss',
                   'scripts/release/assemble-setup.py', 'scripts/release/build-installed-launcher.mjs'):
        require(any(row['path'] == member for row in source_manifest['files']), f'Corresponding Setup source missing: {member}')
    result = subprocess.run([sys.executable, str(SCRIPT / 'zip-directory.py'), '--directory', str(source),
                             '--output', str(output), '--root-name', name,
                             '--manifest', str(source / SOURCE_MANIFEST)], check=True, capture_output=True, text=True)
    return {**identity(output), **json.loads(result.stdout)}


def prepare(args):
    _, development = executable_version(args.version)
    require(not development or (args.channel == 'beta' and not args.revision),
            'A devN version uses the Beta signing channel and no additional revision')
    require(not args.revision or REVISION.fullmatch(args.revision), 'Invalid revision: expected r followed by digits')
    require(args.candidate.is_absolute() and args.output.is_absolute() and args.launcher.is_absolute(),
            'Explicit absolute candidate, output and launcher paths required')
    require(not args.output.is_relative_to(args.candidate) and not args.candidate.is_relative_to(args.output),
            'Candidate input and Setup build output cannot overlap')
    require(args.test or args.bridge, 'Setup requires the standalone bridge')
    require(args.test or args.engineering or development or args.source, 'Final Setup requires its exact source snapshot')
    require(args.test or not args.iscc or args.signatures, 'Final Setup requires the signed full-slot envelope')
    require(bool(args.bridge) == bool(args.bridge_license), 'Supply the bridge executable with its Node.js redistributable license')
    require(not args.all_layers or args.published_at, 'An update manifest requires an explicit feed publication timestamp')
    ordinary(args.output.parent, directory=True)
    args.output.mkdir()
    stage = args.output / 'stage'
    stage.mkdir()
    inventory = stage_candidate(args, stage)
    write_json(args.output / 'layer-inventory.json', inventory)
    selected = inventory['layers'].keys() if args.all_layers else ['app-core']
    layers = build_layers(stage, args.output, inventory, selected, args.notes, args.published_at)
    name = f'Ester-Studio-v{args.version}' + ('-Beta' if args.channel == 'beta' and not development else '')
    if development and args.test:
        name += '-QA'
    if args.engineering and not args.test and not development:
        name += '-Engineering'
    source = build_source(args.source, args.output / f'Ester-Studio-v{args.version}-source-code.zip',
                          f'Ester-Studio-v{args.version}-source-code', inventory) if args.source else None
    signature = admit_envelope(args, stage, inventory, layers) if args.signatures else None
    installer = compile_setup(args, stage, name, inventory) if args.iscc else None
    return {'version': args.version, 'revision': args.revision, 'channel': args.channel, 'testBuild': args.test,
            'engineeringOnly': args.engineering or args.test or development,
            'sourceCommit': inventory['sourceCommit'], 'installer': installer, 'sourceArchive': source, 'layers': layers,
            'signedSlotManifestSha256': signature,
            'licenseSha256': inventory['licenseSha256'], 'omittedLocales': sum(row['path'].startswith('runtime/locales/') for row in inventory['excluded']),
            'omittedOcrBytes': sum(row['bytes'] for row in inventory['excluded'] if row['path'].startswith('runtime/ocr-components/'))}


def write_slot_script(stage, slot_id, inventory):
    # Inno Setup merges repeated references to a source path, including exact DLL
    # copies needed at different runtime paths. The slot itself stays complete.
    files = [row for rows in inventory['layers'].values() for row in rows]
    for control in ('.es-slot-lease', '.es-wave-manifest.json'):
        if (stage / 'slot' / control).is_file():
            files.append({'path': control, **identity(stage / 'slot' / control)})

    def install_text(value):
        return str(value).replace('{', '{{')

    files.sort(key=lambda row: (PurePosixPath(row['path']).suffix.lower(),
                                PurePosixPath(row['path']).name.lower(), row['path']))
    installer_flags = 'ignoreversion'
    # Signed slots are removed by the package-verifying uninstaller helper.
    # Inno's filename-only removal would delete changed members in an old slot.
    if (stage / 'slot' / '.es-wave-manifest.json').is_file() and (stage / 'es-mcp-bridge.exe').is_file():
        installer_flags += ' uninsneveruninstall'
    canonical_sources, catalog, script = {}, [], []
    for row in files:
        member = PurePosixPath(row['path'])
        catalog.append(row['sha256'] + '\t' + row['path'].replace('/', '\\') + '\n')
        source = canonical_sources.setdefault((row['bytes'], row['sha256']), stage / 'slot' / member)
        destination = '\\' + slot_id
        if member.parent != PurePosixPath('.'):
            destination += '\\' + str(member.parent).replace('/', '\\')
        script.append(f'Source: "{source}"; DestDir: "{{code:SlotContainer}}{install_text(destination)}"; '
                      f'DestName: "{install_text(member.name)}"; Flags: {installer_flags}; Check: InstallSlotFiles\n')
    for leaf, lines in [('slot-members.sha256', catalog), ('slot-files.iss', script)]:
        path, content = stage / leaf, ''.join(lines).encode('utf-8')
        try:
            with path.open('xb') as output:
                output.write(content)
        except FileExistsError:
            require(ordinary(path).read_bytes() == content, 'Existing checked Setup include has different bytes: ' + leaf)


def compile_setup(args, stage, name, inventory):
    iscc = ordinary(args.iscc)
    slot_id = 'v' + args.version + ('-' + args.revision if args.revision else '')
    write_slot_script(stage, slot_id, inventory)
    pe_version, development = executable_version(args.version)
    license_file = ordinary(stage / 'slot' / 'LICENSE.txt')
    # Inno's wizard excludes [Files] entries that have a Check callback.
    # Reserve the complete slot, bridge, and separately generated root license
    # for a fresh install. The launcher, root envelope and trust file are ordinary
    # destinations and are counted by Inno directly.
    slot_bytes = sum(row['bytes'] for files in inventory['layers'].values() for row in files)
    slot_envelope = stage / 'slot' / '.es-wave-manifest.json'
    slot_lease = stage / 'slot' / '.es-slot-lease'
    bridge_file = stage / 'es-mcp-bridge.exe'
    def size_if_present(path):
        return path.stat().st_size if path.is_file() else 0
    additional = (slot_bytes + license_file.stat().st_size + size_if_present(slot_envelope)
                  + size_if_present(slot_lease) + size_if_present(bridge_file))
    payload_bytes = additional + (stage / 'Ester-Studio.exe').stat().st_size + size_if_present(slot_envelope)
    definitions = {'StageRoot': str(stage), 'Channel': args.channel, 'SlotId': slot_id, 'ProductVersion': args.version,
                   'ExecutableVersion': pe_version, 'AdditionalInstallBytes': str(additional),
                   'InstallPayloadBytes': str(payload_bytes), 'LicenseSha256': identity(license_file)['sha256'],
                   'LauncherSha256': identity(stage / 'Ester-Studio.exe')['sha256'],
                   'DeduplicatedSlotFiles': '1'}
    if development:
        definitions['DevSetup'] = '1'
    if args.test:
        definitions['TestSetup'] = '1'
    qa_registration = getattr(args, 'qa_registration_id', None)
    if qa_registration:
        require(args.test and re.fullmatch(r'EsterStudio\.QA\.[a-zA-Z0-9-]+', qa_registration),
                'QA registration uses an isolated EsterStudio.QA identifier')
        definitions['QaRegistrationId'] = qa_registration
    if getattr(args, 'engineering', False):
        definitions['EngineeringSetup'] = '1'
    if (stage / 'es-mcp-bridge.exe').is_file():
        definitions['HasBridge'] = '1'
        definitions['BridgeSha256'] = identity(stage / 'es-mcp-bridge.exe')['sha256']
    if (stage / 'slot' / '.es-wave-manifest.json').is_file():
        ordinary(stage / 'setup-ownership.txt')
        definitions['BootstrapManifest'] = '1'
        definitions['BootstrapEnvelopeSha256'] = identity(stage / 'slot' / '.es-wave-manifest.json')['sha256']
        if bridge_file.is_file():
            definitions.update(setup_addon_definitions(args, stage, slot_envelope))
        trust_name = 'update-beta-trust.json' if args.channel == 'beta' else 'update-package-trust.json'
        trust = ordinary(stage / 'slot' / (APP + 'desktop/' + trust_name))
        definitions['UninstallTrustSha256'] = identity(trust)['sha256']
        payload_bytes += trust.stat().st_size
        if args.channel == 'beta':
            stable_trust = stage / 'slot' / (APP + 'desktop/update-package-trust.json')
            if development and not args.test:
                ordinary(stable_trust)
            if stable_trust.is_file():
                require(read_json(ordinary(stable_trust))['channel'] == 'official',
                        'Dev Setup requires the official Stable trust ring in the application slot')
                definitions['HasStableTrust'] = '1'
                definitions['StableTrustSha256'] = identity(stable_trust)['sha256']
                payload_bytes += stable_trust.stat().st_size
        definitions['InstallPayloadBytes'] = str(payload_bytes)
    executable = f'{name}-Setup'
    log = args.output / 'iscc.log'
    with log.open('x', encoding='utf-8') as stream:
        subprocess.run([str(iscc), '--no-ide-signtools', *(f'/D{key}={value}' for key, value in definitions.items()),
                        f'/O{args.output}', f'/F{executable}', str(SCRIPT / 'ester-studio-setup.iss')],
                       check=True, stdout=stream, stderr=subprocess.STDOUT, cwd=args.output)
    result = args.output / (executable + '.exe')
    return {'path': str(result), **identity(result), 'installPayloadBytes': payload_bytes,
            'extraDiskSpaceRequired': additional, 'executableVersion': pe_version}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--candidate', type=Path, required=True, help='Reviewed portable-shaped directory with exact manifest')
    parser.add_argument('--launcher', type=Path, required=True, help='Compiled installed-launcher.exe')
    parser.add_argument('--output', type=Path, required=True, help='Fresh owned output directory')
    parser.add_argument('--version', required=True)
    parser.add_argument('--revision', default='')
    parser.add_argument('--channel', choices=['stable', 'beta'], required=True)
    parser.add_argument('--iscc', type=Path, help='Explicit Inno Setup compiler executable, or omit to stage')
    parser.add_argument('--worker', type=Path)
    parser.add_argument('--dpapi-addon', type=Path)
    parser.add_argument('--bridge', type=Path)
    parser.add_argument('--bridge-license', type=Path)
    parser.add_argument('--node', default='node', help='Node.js executable for verifying the signed envelope')
    parser.add_argument('--source', type=Path, help='Existing exact source export directory for source ZIP')
    parser.add_argument('--signatures', type=Path, help='Signed full-slot update envelope to include in Setup')
    parser.add_argument('--previous-bootstrap', action='append', type=Path, default=[],
                        help='Authenticated earlier Setup bootstrap envelope accepted for same-directory upgrade')
    parser.add_argument('--all-layers', action='store_true')
    parser.add_argument('--notes', default='')
    parser.add_argument('--published-at')
    parser.add_argument('--test', action='store_true', help='Require an explicit QA root and omit shortcuts and program launch')
    parser.add_argument('--qa-registration-id', help='Optional isolated QA uninstall ID, e.g. EsterStudio.QA.verified-install')
    parser.add_argument('--engineering', action='store_true', help='Label this build Engineering Preview')
    args = parser.parse_args()
    report = prepare(args)
    write_json(args.output / 'setup-receipt.json', report)
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()

"""Assemble a Dev build from a verified prior installation and frozen source."""

import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import runpy
import subprocess
from types import SimpleNamespace
from zipfile import ZIP_STORED, ZipFile


APP = "runtime/resources/app/"
CHEMISTRY_ROOT = "runtime/resources/chemistry/"
ENGINE = CHEMISTRY_ROOT + "engine.exe"
DEPENDENCIES = "runtime/provenance/dependencies.json"
RELEASE = "runtime/provenance/release.json"
BASE_LAYERS = {"electron", "pes", "chemistry", "xtb"}
RINGS = ("update-package-trust.json", "update-beta-trust.json")
BINDINGS = runpy.run_path(str(Path(__file__).with_name("dev-build-bindings.py")))


def require(value, message):
    if not value:
        raise ValueError(message)


def read_json(file):
    return json.loads(file.read_text(encoding="utf-8-sig"))


def launcher_location(current_root, active_name):
    groups = [location for piece in ("app", "apps")
              if (location := current_root / piece / active_name).is_dir()]
    require(len(groups) == 1, "Previous installation must own a single active slot.")
    return groups[0]


def call_node(script, *args):
    return subprocess.check_output(["node", str(script), *(str(arg) for arg in args)],
                                   text=True, encoding="utf-8")


def read_signed_manifest(entry, envelope, trust):
    script = """const fs=require('node:fs'),[entry,envelope,trust]=process.argv.slice(1);
const m=require(entry).verifyLayeredManifest(fs.readFileSync(envelope),JSON.parse(fs.readFileSync(trust)),'beta');
process.stdout.write(JSON.stringify(m));"""
    return json.loads(subprocess.check_output(
        ["node", "-e", script, str(entry), str(envelope), str(trust)], encoding="utf-8"))


def installed_identity(args, api, root):
    root = api["ordinary"](root, directory=True)
    tag = api["ordinary"](root / "active-slot.txt").read_text(encoding="ascii").strip()
    require(re.fullmatch(r"v\d+\.\d+\.\d+-dev[1-9]\d*", tag), "A verified previous Dev installation is required.")
    slot = launcher_location(root, tag)
    entry = args.source / "desktop/update-layered-package.cjs"
    trust = args.source / "scripts/release/trust/update-beta-trust.json"
    envelope = api["ordinary"](slot / ".es-wave-manifest.json")
    manifest = read_signed_manifest(entry, envelope, trust)
    require(manifest["version"] == tag[1:], "Previous active installation differs from its signature.")
    return root, slot, manifest


def verify_previous(args, api):
    if args.previous_build:
        base = read_json(args.previous_build / "dev-update-build-receipt.json")
        require(args.rehearsal and not base["testRehearsal"] and base["sourceCommit"] == args.commit,
                "A rehearsal must derive from this frozen release's signed build.")
        tag = "v" + base["version"]
        root = api["ordinary"](args.previous_build / "stage", directory=True)
        slot = root / "slot"
        origin_bridge = root / "es-mcp-bridge.exe"
    else:
        root, slot, installed_manifest = installed_identity(args, api, args.previous_root)
        tag = "v" + installed_manifest["version"]
        origin_bridge = root / "mcp/es-mcp-bridge.exe"
    require(re.fullmatch(r"v\d+\.\d+\.\d+-dev[1-9]\d*", tag), "A verified previous Dev installation is required.")
    bootstrap = slot / ".es-wave-manifest.json" if args.previous_build else root / ".es-wave-bootstrap.json"
    entry = args.source / "desktop/update-layered-package.cjs"
    trust = args.source / "scripts/release/trust/update-beta-trust.json"
    envelope = api["ordinary"](slot / ".es-wave-manifest.json")
    manifest = read_signed_manifest(entry, envelope, trust)
    require(manifest["version"] == tag[1:] and (not args.previous_envelope_sha256 or
            api["identity"](bootstrap)["sha256"] == args.previous_envelope_sha256),
            "Previous active installation or bootstrap identity differs.")
    for path, expected in [(root / "Ester-Studio.exe", manifest["bootstrapSha256"]),
                           (origin_bridge, manifest["bridgeSha256"])]:
        require(api["identity"](api["ordinary"](path))["sha256"] == expected,
                "Previous root component differs from its verified signed manifest: " + path.name)
    return root, slot, manifest, origin_bridge


def file_proof(api, file):
    return api["identity"](api["ordinary"](file))


def content_matches(api, file, expected):
    return file_proof(api, file) == {key: expected[key] for key in ("bytes", "sha256")}


def rebuild_engine(args, api, old_slot, old_files):
    if not args.native_candidate:
        return None
    receipt_path = api["ordinary"](args.native_candidate)
    receipt = read_json(receipt_path)
    require(receipt["schema"] == "sciyue-native-candidate-v1" and receipt["passed"]
            and receipt["productVersion"] == args.source_version
            and receipt["buildPurpose"] == "internal-development",
            "Use a reviewed, locally built engine for this frozen product version.")
    build_root = receipt_path.parents[3]
    for member in [*receipt["sourceFiles"], *receipt["builderSources"],
                   *(receipt[name] for name in ("runtimeLock", "toolchainLock", "xtbLock"))]:
        relative = api["member_path"](member["path"])
        require(content_matches(api, args.source / relative, member), "Native builder source drift: " + member["path"])
    profile_relative = api["member_path"](receipt["profile"]["path"])
    build_profile_path = build_root / profile_relative
    require(content_matches(api, build_profile_path, receipt["profile"]), "Native build profile changed after compilation.")
    build_profile = read_json(build_profile_path)
    product_profile = read_json(args.source / profile_relative)
    for profile in (build_profile, product_profile):
        # The rebuilt toolchain's preparation proves this private input view.
        # Scientific and build options must agree with the product profile.
        profile.pop("preparation")
    require(build_profile == product_profile, "The rebuilt engine used another native profile.")
    native_dir = build_root / api["member_path"](receipt["output"])
    check = {item["path"]: item for item in receipt["files"]}
    require(len(check) == len(receipt["files"]) and set(CHEMISTRY_ROOT + name for name in check) ==
            {name for name in old_files if name.startswith(CHEMISTRY_ROOT)},
            "Native dependency membership changed. Revalidate the chemistry base layer explicitly.")
    retained_differences = {}
    for name, member in check.items():
        relative = api["member_path"](name)
        require(content_matches(api, native_dir / relative, member), "Native build member changed: " + name)
        old = old_files[CHEMISTRY_ROOT + name]
        if name != "engine.exe" and any(member[key] != old[key] for key in ("bytes", "sha256")):
            retained_differences[name] = {
                "retained": {key: old[key] for key in ("bytes", "sha256")},
                "builderVersion": {key: member[key] for key in ("bytes", "sha256")},
            }
    engine = native_dir / "engine.exe"
    identity = check["engine.exe"]
    require(identity["sha256"] != old_files[ENGINE]["sha256"], "Rebuilt chemistry engine must differ from the prior product.")
    details = {
        "authority": "current-native-build", "sourceCommit": args.commit,
        "path": ENGINE, "bytes": identity["bytes"], "sha256": identity["sha256"],
        "backend": receipt["backend"], "versions": receipt["versions"], "entry": identity,
        "origin": {"candidateReceiptSha256": file_proof(api, receipt_path)["sha256"],
                   "buildContractSha256": receipt["buildContract"]["sha256"]},
    }
    if retained_differences:
        require(args.chemistry_proof, "Verify the mixed chemistry runtime before retaining installed dependencies.")
        proof = read_json(api["ordinary"](args.chemistry_proof))
        compared = {row["path"]: {key: row[key] for key in ("retained", "builderVersion")}
                    for row in proof["changedBuildArtifactsReusedFromPrior"]}
        require(proof["schema"] == "ester-chemistry-build-reuse/v1"
                and proof["oldEnvelopeSha256"] == file_proof(api, old_slot / ".es-wave-manifest.json")["sha256"]
                and proof["rebuiltEngine"] == file_proof(api, engine)
                and proof["verifiedRetainedMembers"] == len(check) - 1
                and proof["peEngineLinkagePreserved"] and proof["crystalProbe"]["ok"]
                and proof["runtimeDiagnostics"]["kind"] == "sciyue-runtime-info"
                and compared == retained_differences,
                "Chemistry dependency reuse proof does not describe this exact signed base and rebuilt engine.")
        details["origin"]["retainedChemistryProofSha256"] = file_proof(api, args.chemistry_proof)["sha256"]
    return engine, details


def refresh_pes(args, api, stage, slot, rows):
    metadata = args.source / "package.json"
    owner = stage / "pes-refresh-owner.json"
    api["write_json"](owner, {"schema": "ester-pes-staging-owner/v1", "sourceRoot": str(args.source),
        "stagingRoot": str(slot), "sourcePackageSha256": file_proof(api, metadata)["sha256"],
        "packageVersion": args.source_version})
    refresh = json.loads(call_node(args.source / "scripts/portable/refresh-pes-product-runtime.mjs",
                                   "--staging", slot, "--staging-receipt", owner))
    api["write_json"](args.output / "pes-product-refresh.json", refresh)
    for member in refresh["refreshed"]:
        name = "runtime/resources/pes/" + member["path"]
        rows[name] = {"path": name, **file_proof(api, slot / name)}
    name = "runtime/resources/pes/runtime.json"
    rows[name] = {"path": name, **file_proof(api, slot / name)}
    for member in refresh["retired"]["removed"] + refresh["retired"]["alreadyAbsent"]:
        rows.pop("runtime/resources/pes/" + member["path"], None)


def build_harness(args, api, stage):
    root = stage / "frozen-harness"
    root.mkdir()
    js = """const fs = require('node:fs/promises'), path = require('node:path');
const {pathToFileURL} = require('node:url');
const [source, output] = process.argv.slice(1);
import(pathToFileURL(path.join(source, 'scripts/release/portable-harness.mjs')).href).then(async module => {
  const members = await module.portableHarnessMembers(source);
  for (const [name, data] of members) {
    const target = path.join(output, name);
    await fs.mkdir(path.dirname(target), {recursive: true});
    await fs.writeFile(target, data, {flag: 'wx'});
  }
  process.stdout.write(JSON.stringify([...members.keys()]));
}).catch(error => { console.error(error); process.exitCode = 1; });"""
    names = json.loads(subprocess.check_output(["node", "-e", js, str(args.source), str(root)],
                                              encoding="utf-8"))
    return [(name, root / api["member_path"](name)) for name in names]


def stage_members(args, api, root, old_slot, manifest, origin_bridge, stage, version):
    slot = stage / "slot"
    rows = {}
    old_files = {row["path"]: row for layer in manifest["layers"] for row in layer["files"]}
    layout_name = "runtime/portable-layout.json"
    for name in (RELEASE, layout_name):
        require(content_matches(api, old_slot / name, old_files[name]), "Previous metadata differs from its signature: " + name)
    previous_commit = read_json(old_slot / RELEASE)["sourceCommit"]
    node_lock = BINDINGS["check_node_reuse"](args.source, args.repository, previous_commit)
    require(content_matches(api, old_slot / DEPENDENCIES, old_files[DEPENDENCIES]),
            "Previous native dependency metadata differs from its signature.")
    engine = rebuild_engine(args, api, old_slot, old_files)
    if not engine:
        engine_commit = read_json(old_slot / DEPENDENCIES)["native"]["sourceCommit"]
        BINDINGS["check_reused_engine"](args.source, args.repository, engine_commit)
    prior_native = {
        "launcher": root / "Ester-Studio.exe", "bridge": origin_bridge,
        "worker": old_slot / (APP + "desktop/es-worker-job.exe"), "dpapi": old_slot / (APP + "desktop/es-mcp-dpapi.node"),
    }
    provenance = BINDINGS["PROVENANCE"]
    if args.launcher_build and args.wave_build:
        native, native_inputs = BINDINGS["installed_native_inputs"](
            args.source, node_lock, args.launcher_build, args.wave_build, api)
        native_inputs["sourceCommit"] = args.commit
    else:
        require(provenance in old_files and content_matches(api, old_slot / provenance, old_files[provenance]),
                "Previous native source inventory missing. Rebuild and verify the launcher and wave bridge.")
        native_inputs = read_json(old_slot / provenance)
        historical = BINDINGS["check_reused_installed_native"](
            args.source, native_inputs, node_lock, prior_native, api,
            historical_source=args.historical_native_source, repository=args.repository)
        if historical:
            native_inputs = {**native_inputs, "historicalReuse": historical}
        native = {name: {"path": str(path), **native_inputs["artifacts"][name]} for name, path in prior_native.items()}
    licenses = BINDINGS["license_inventory"](args.source, api)
    changes = {"LICENSE.txt", layout_name, RELEASE, provenance, *licenses}
    if engine:
        changes.add(ENGINE)
    compiled = set(read_json(args.source / "scripts/release/application-files.json"))
    native_app = {"desktop/es-worker-job.exe": "worker", "desktop/es-mcp-dpapi.node": "dpapi"}
    projected = {}

    def add(name, source, prior=None):
        require(name not in rows, "Duplicate stage member: " + name)
        proof = prior or {"path": name, **api["identity"](api["ordinary"](source))}
        target = slot / name
        target.parent.mkdir(parents=True, exist_ok=True)
        api["copy_member"](source, target, {field: proof[field] for field in ("bytes", "sha256")})
        rows[name] = proof

    node_members = {APP + name for name in compiled if name.startswith("node_modules/")}
    require({name for name in old_files if name.startswith(APP + "node_modules/")} == node_members,
            "Application Node membership changed. Rebuild the packaged Node dependency projection.")
    for name, row in old_files.items():
        if name not in changes and not name.startswith("harness/") and (
                not name.startswith(APP) or name.startswith(APP + "node_modules/")):
            add(name, old_slot / name, row)
    for name, path in build_harness(args, api, stage):
        add(name, path)
        projected[name] = path
    for name in sorted(compiled - native_app.keys()):
        if name not in ("dist", "package.json") and not name.startswith("node_modules/"):
            add(APP + name, args.source / name)
            projected[APP + name] = args.source / name
    helper = api["stage_identity_helper"](args.source, slot)
    require(rows.get(helper["path"]) == helper, "Signed slot must include the reviewed Windows identity helper.")
    for name, key in native_app.items():
        add(APP + name, Path(native[key]["path"]))
    for name in RINGS:
        add(APP + "desktop/" + name, args.source / "scripts/release/trust" / name)
        projected[APP + "desktop/" + name] = args.source / "scripts/release/trust" / name
    for file in sorted(args.renderer.rglob("*")):
        if file.is_file():
            relative = file.relative_to(args.renderer).as_posix()
            require(not relative.startswith(".") and not relative.endswith(".map"), "Unexpected renderer member: " + relative)
            if relative != "index.html":
                add(APP + "dist/" + relative, file)
                projected[APP + "dist/" + relative] = file
    add("LICENSE.txt", args.source / "LICENSE.txt")
    projected["LICENSE.txt"] = args.source / "LICENSE.txt"
    for name, source in licenses.items():
        add(name, source)
        projected[name] = source
    if engine:
        add(ENGINE, engine[0])
        dependencies = read_json(slot / DEPENDENCIES)
        dependencies["native"] = engine[1]
        pending = stage / "dependencies-fresh.json"
        api["write_json"](pending, dependencies)
        pending.replace(slot / DEPENDENCIES)
    for name, key in [("Ester-Studio.exe", "launcher"), ("es-mcp-bridge.exe", "bridge")]:
        row = native[key]
        api["copy_member"](Path(row["path"]), stage / name, {field: row[field] for field in ("bytes", "sha256")})
    api["write_json"](slot / provenance, native_inputs)
    rows[provenance] = {"path": provenance, **file_proof(api, slot / provenance)}

    metadata = read_json(args.source / "package.json")
    fields = ("name", "version", "displayVersion", "releaseChannel", "private", "type", "main", "productName")
    require(metadata["releaseChannel"] == "beta" and metadata["version"] == metadata["displayVersion"],
            "Frozen source must declare a matching Beta version and displayVersion.")
    require(version == metadata["version"] or args.rehearsal, "Version override is only allowed for a rehearsal.")
    metadata = {key: metadata[key] for key in fields if key in metadata}
    metadata.update(version=version, displayVersion=version)
    descriptor = read_json(old_slot / layout_name)
    descriptor["version"] = version
    for name, value in [(APP + "package.json", metadata), (layout_name, descriptor)]:
        target = slot / name
        api["write_json"](target, value)
        rows[name] = {"path": name, **api["identity"](target)}
    release = read_json(old_slot / RELEASE)
    release.update(version=version, displayVersion=version, sourceCommit=args.commit,
                   companionSourceArchive="Ester-Studio-v" + version + "-source-code.zip")
    api["write_json"](slot / RELEASE, release)
    rows[RELEASE] = {"path": RELEASE, **file_proof(api, slot / RELEASE)}
    if not args.rehearsal:
        refresh_pes(args, api, stage, slot, rows)
    rows[DEPENDENCIES] = {"path": DEPENDENCIES, **file_proof(api, slot / DEPENDENCIES)}
    index = (args.renderer / "index.html").read_text(encoding="utf-8")
    active = re.compile(r'(<script id="es-application-version" type="application/json">)([^<]+)(</script>)')
    current = active.search(index)
    display = json.loads(current[2]) if current else {}
    require(display.get("version") == args.source_version and display.get("releaseChannel") == "beta",
            "Renderer build does not match the frozen Dev source version.")
    if args.rehearsal:
        display.update(version=version, displayVersion=version)
        index, count = active.subn(lambda match: match[1] + json.dumps(display, separators=(",", ":")) + match[3], index)
        require(count == 1, "There must be one renderer version stamp.")
    html = slot / (APP + "dist/index.html")
    with html.open("x", encoding="utf-8", newline="") as stream:
        stream.write(index)
    rows[APP + "dist/index.html"] = {"path": APP + "dist/index.html", **api["identity"](html)}
    if not args.rehearsal:
        projected[APP + "dist/index.html"] = args.renderer / "index.html"
    refresh = read_json(args.output / "pes-product-refresh.json") if not args.rehearsal else None
    pes_lock = read_json(args.source / "desktop/packaging/pes-runtime.lock.json")
    for name in pes_lock["productModules"]:
        projected["runtime/resources/pes/chemistry/" + Path(name).name] = args.source / name
    projected["runtime/resources/pes/" + pes_lock["entrypoints"]["bootstrap"]] = (
        args.source / "desktop/packaging/pes-runtime-bootstrap.py")
    for name, path in projected.items():
        require(content_matches(api, slot / name, file_proof(api, path)),
                "Staged product bytes differ from their frozen projection: " + name)
    names = {path.relative_to(args.source).as_posix() for path in projected.values() if path.is_relative_to(args.source)}
    names.update(row["path"] for row in native_inputs["sources"])
    names.update(BINDINGS["native_engine_sources"](args.source))
    names.update({"package.json", "package-lock.json", "scripts/release/portable-harness.mjs",
                  "src/web/mcp/setup-prompt.ts", "scripts/release/application-files.json",
                  "desktop/packaging/pes-runtime.lock.json"})
    names.update(path.relative_to(args.source).as_posix() for path in (args.source / "skills/ester-studio").rglob("*")
                 if path.is_file())
    frozen = BINDINGS["check_frozen_projection"](args.repository, sorted(names), args.commit, args.source, api)
    proof_rows = []
    for name, path in sorted(projected.items()):
        if path.is_relative_to(args.source):
            identity = path.relative_to(args.source).as_posix()
            origin = {"kind": "frozen-source", "path": identity, "gitObject": frozen[identity]}
        elif path.is_relative_to(args.renderer):
            origin = {"kind": "frozen-renderer-output", "path": path.relative_to(args.renderer).as_posix()}
        else:
            origin = {"kind": "generated-harness", "path": name}
        proof_rows.append({**rows[name], "origin": origin})
    api["write_json"](args.output / "projection-readback.json", {
        "sourceCommit": args.commit, "version": version, "directFilesVerified": len(projected),
        "nodeFilesVerifiedAgainstSignedSeed": len(node_members), "frozenLicenseFilesVerified": len(licenses),
        "nativeSourceBindings": native_inputs, "nodeLockSha256": node_lock, "frozenGitObjects": frozen,
        "pesRefresh": refresh, "members": proof_rows, "nodeMembers": [rows[name] for name in sorted(node_members)],
    })
    (slot / ".es-slot-lease").touch(exist_ok=False)
    groups = {}
    for row in sorted(rows.values(), key=lambda item: item["path"]):
        groups.setdefault(api["layer_for"](row["path"]), []).append(row)
    return {
        "version": version, "revision": "", "channel": "beta", "sourceCommit": args.commit,
        "licenseSha256": rows["LICENSE.txt"]["sha256"],
        "bootstrapSha256": api["identity"](stage / "Ester-Studio.exe")["sha256"],
        "bridgeSha256": api["identity"](stage / "es-mcp-bridge.exe")["sha256"], "layers": groups,
    }


def build_stage(args, api):
    root, old_slot, old, origin_bridge = verify_previous(args, api)
    version = args.version or args.source_version
    require(re.fullmatch(r"2\.2\.2-dev[1-9]\d*", version), "Use a 2.2.2-devN release.")
    old_number, new_number = (int(value.split("-dev")[1]) for value in (old["version"], version))
    require(old_number < new_number and (not args.rehearsal or new_number == old_number + 1), "Advance to a newer Dev version.")
    stage, assets = (args.output / folder for folder in ("stage", "business-assets"))
    for directory in (stage, assets):
        directory.mkdir()
    inventory = stage_members(args, api, root, old_slot, old, origin_bridge, stage, version)
    requires_installer = any(inventory[key] != old[key] for key in ("bootstrapSha256", "bridgeSha256"))
    require(not requires_installer or not args.rehearsal, "The rehearsal must keep the newly installed launcher and MCP bridge.")
    require(not args.rehearsal or inventory["licenseSha256"] ==
            next(row["sha256"] for layer in old["layers"] for row in layer["files"] if row["path"] == "LICENSE.txt"),
            "An update rehearsal must preserve the license text.")
    api["write_json"](args.output / "layer-inventory.json", inventory)
    expected = {layer["id"]:layer for layer in old["layers"]}
    relocated = set()
    for name in BASE_LAYERS:
        before = expected[name]["files"]
        if name == "chemistry" and any(row["path"] == ENGINE for row in before):
            before = [row for row in before if row["path"] != ENGINE]
            relocated.add(name)
        require(before == inventory["layers"][name], "A base layer changed: " + name)
    published = datetime.now(timezone.utc).isoformat(timespec="seconds")
    if requires_installer:
        notes = ("这次内测更换了启动器和 MCP 桥。请运行同批 Ester-Studio-v" + version +
                 "-Setup.exe，选择当前安装目录原位升级并保留数据。")
    elif args.rehearsal:
        notes = "Isolated next Dev update rehearsal; same application source as " + args.source_version + "."
    else:
        notes = "Ester Studio " + version + " 单文件内测更新。"
    business = set(inventory["layers"]) - BASE_LAYERS
    created = api["build_layers"](stage, assets, inventory, business | relocated, notes, published)
    updated = {row["id"]:row for row in created}
    layers = [dict(expected[name]) if name not in updated else {**updated[name], "files":files}
              for name, files in inventory["layers"].items()]
    descriptor = {key:inventory[key] for key in ("version", "revision", "channel", "bootstrapSha256", "bridgeSha256")}
    descriptor.update(schema="es-layered-update/v2", platform="win32-x64",
                      notes=notes, publishedAt=published, layers=layers)
    unsigned = args.output / "unsigned-update-manifest.json"
    api["write_json"](unsigned, descriptor)
    single = args.output / ("Ester-Studio-v" + version + "-update.zip")
    sign = args.source / "scripts/release/sign-single-update.mjs"
    sign_args = ["--manifest", unsigned, "--assets", assets, "--private-key", args.private_key,
                 "--trust", args.source / "scripts/release/trust/update-beta-trust.json"]
    slot_package = single
    if requires_installer:
        slot_package = args.output / "slot-signing" / single.name
        slot_package.parent.mkdir()
    slot_signature = json.loads(call_node(sign, *sign_args, "--output", slot_package))
    signed = (json.loads(call_node(sign, *sign_args, "--output", single, "--installer-notice"))
              if requires_installer else slot_signature)
    feed = args.output / "legacy-feed"
    feed.mkdir()
    envelope = args.output / "slot-setup-signature.json"
    with ZipFile(slot_package) as archive:
        first = archive.infolist()[0]
        require(first.filename == "update.json" and first.compress_type == ZIP_STORED, "Missing signed first ZIP member.")
        with envelope.open("xb") as output:
            output.write(archive.read(first))
    require(signed["sha256"] == api["identity"](single)["sha256"], "Single package bytes differ from signing receipt.")
    setup_port = SimpleNamespace(signatures=envelope, node="node", channel="beta", previous_bootstrap=[])
    active = api["admit_envelope"](setup_port, stage, inventory, created)
    require(active == slot_signature["manifestSha256"], "The installed slot differs from the assembled update inventory.")
    published_envelope = feed / "update.json"
    with ZipFile(single) as archive:
        with published_envelope.open("xb") as output:
            output.write(archive.read("update.json"))
    old_desktop = old_slot / APP / "desktop"
    accepted = read_signed_manifest(old_desktop / "update-layered-package.cjs", published_envelope,
                                    old_desktop / "update-beta-trust.json")
    require(accepted["manifestSha256"] == signed["manifestSha256"] and accepted["version"] == version
            and bool(accepted.get("requiresInstaller")) == requires_installer,
            "The previous deployed program cannot authenticate this transition.")
    old_files = {row["path"]:row for layer in old["layers"] for row in layer["files"]}
    changed = [] if requires_installer else [name for name, files in inventory["layers"].items()
               if any(old_files.get(row["path"]) != row for row in files)]
    require(all(name in business for name in changed), "Legacy transition requires an unavailable base.")
    for name in changed:
        row = updated[name]
        api["copy_member"](assets / row["asset"], feed / row["asset"], {key:row[key] for key in ("bytes","sha256")})
    require((stage / "slot/.es-wave-manifest.json").read_bytes() == envelope.read_bytes(),
            "Legacy transition and single update envelopes differ.")
    compatibility = []
    for installed in args.compatible_root:
        parent, starting_slot, original = installed_identity(args, api, installed)
        require(int(original["version"].split("-dev")[1]) < new_number, "Update starting slot must be older than target.")
        starting_desktop = starting_slot / APP / "desktop"
        accepted = read_signed_manifest(starting_desktop / "update-layered-package.cjs", published_envelope,
                                       starting_desktop / "update-beta-trust.json")
        require(accepted["manifestSha256"] == signed["manifestSha256"]
                and bool(accepted.get("requiresInstaller")) == requires_installer,
                "The starting program declined the signed update contract.")
        roots_match = (file_proof(api, parent / "Ester-Studio.exe")["sha256"] == inventory["bootstrapSha256"]
                       and file_proof(api, parent / "mcp/es-mcp-bridge.exe")["sha256"] == inventory["bridgeSha256"])
        require(roots_match or requires_installer, "A supported starting root requires a separate Setup.")
        counts = {}
        for name in sorted(BASE_LAYERS):
            files = inventory["layers"][name]
            require(all(content_matches(api, starting_slot / row["path"], row) for row in files),
                    "A supported starting version lacks an installed-only dependency: " + name)
            counts[name] = len(files)
        compatibility.append({"version": original["version"], "root": str(parent),
                              "baseMembersVerified": counts, "rootsMatch": roots_match,
                              "installerRequired": requires_installer,
                              "singleEnvelopeSha256": file_proof(api, published_envelope)["sha256"]})
    receipt = {**signed, "sourceCommit":args.commit, "testRehearsal":args.rehearsal,
        "previousVersion":old["version"], "sourceVersion":args.source_version, "legacyFeed":str(feed),
        "legacyFeedEnvelope":api["identity"](published_envelope), "legacyChangedLayers":changed,
        "legacyTransferBytes":sum(updated[name]["bytes"] for name in changed),
        "legacyVerifiedByPreviousHost":True,
        "rootComponentsRetained":not requires_installer, "stableArchiveReferencePaths":[],
        "signedSlotManifestSha256":active, "setupRequired":requires_installer,
        "appStage":str(stage), "compatibleInstalledRoots": compatibility}
    api["write_json"](args.output / "dev-update-build-receipt.json", receipt)
    return receipt


def compile_installer(args, api):
    receipt = read_json(args.output / "dev-update-build-receipt.json")
    require(not receipt["testRehearsal"] and receipt["sourceCommit"] == args.commit,
            "Compile Setup only for the frozen release.")
    inventory = read_json(args.output / "layer-inventory.json")
    directory = args.output / ("qa-installer" if args.test_setup else "installer")
    directory.mkdir()
    options = SimpleNamespace(iscc=args.iscc, output=directory, version=receipt["version"], revision="",
                              channel="beta", test=args.test_setup, engineering=True)
    name = "Ester-Studio-v" + receipt["version"] + ("-QA" if args.test_setup else "")
    result = api["compile_setup"](options, args.output / "stage", name, inventory)
    setup_receipt = {"installer": result, "sourceCommit": args.commit, "version": receipt["version"],
                     "testBuild": args.test_setup, "signedSlotManifestSha256": receipt["signedSlotManifestSha256"]}
    api["write_json"](directory / "setup-receipt.json", setup_receipt)
    return setup_receipt


def add_frozen_native_correspondence(args, api, source, inventory):
    stage = args.output / "stage"
    attestation = stage / "slot" / BINDINGS["PROVENANCE"]
    value = read_json(attestation)
    actual = {row["path"]: row for group in inventory["layers"].values() for row in group}
    require(actual[BINDINGS["PROVENANCE"]]["sha256"] == file_proof(api, attestation)["sha256"],
            "The source supplement must match the native build inputs in the signed installed slot.")
    material = {
        "launcher": stage / "Ester-Studio.exe", "bridge": stage / "es-mcp-bridge.exe",
        "worker": stage / "slot" / APP / "desktop/es-worker-job.exe",
        "dpapi": stage / "slot" / APP / "desktop/es-mcp-dpapi.node",
    }
    for name, file in material.items():
        require(content_matches(api, file, value["artifacts"][name]),
                "The source supplement does not identify the actual native program: " + name)
    index = source / "source-export-manifest.json"
    exported = read_json(index)
    prefix = "native-correspondence/installed-build/"
    copied = []
    historical = value.get("historicalReuse")
    native_source = args.historical_native_source if historical else args.source
    require(native_source is not None, "Supply the verified historical root source for corresponding source export.")
    for row in value["sources"]:
        path = api["member_path"](row["path"])
        require(path.as_posix() == "package.json" or path.parts[0] in ("desktop", "scripts", "src"),
                "Unexpected root build source member.")
        original = native_source / path
        name = prefix + row["path"]
        expected = {key: row[key] for key in ("bytes", "sha256")}
        api["copy_member"](original, source / name, expected)
        copied.append({"path": name, **expected})
    if historical:
        lock = historical["historicalNodeLock"]
        name = prefix + "package-lock.json"
        expected = {key: lock[key] for key in ("bytes", "sha256")}
        api["copy_member"](native_source / "package-lock.json", source / name, expected)
        copied.append({"path": name, **expected})
    name = prefix + "inputs.json"
    proof = file_proof(api, attestation)
    api["copy_member"](attestation, source / name, proof)
    copied.append({"path": name, **proof})
    exported["files"].extend(copied)
    pending = source / "source-export-manifest.pending.json"
    api["write_json"](pending, exported)
    pending.replace(index)
    return len(copied)


def export_source(args, api):
    receipt = read_json(args.output / "dev-update-build-receipt.json")
    require(not receipt["testRehearsal"] and receipt["sourceCommit"] == args.commit,
            "Export the exact corresponding release source.")
    directory = args.output / "source-archive"
    directory.mkdir()
    source = directory / "exact-source"
    options = directory / "export-options.json"
    api["write_json"](options, dict(root=str(args.source), sourceCommit=args.commit, licenseDirectory=str(args.license_dir),
                                    destination=str(source), purpose="engineering"))
    call_node(args.source / "scripts/release/export-source.mjs", options)
    inventory = read_json(args.output / "layer-inventory.json")
    related = add_frozen_native_correspondence(args, api, source, inventory)
    if args.native_candidate:
        frozen_readback = read_json(args.output / "stage/slot" / DEPENDENCIES)
        origin = frozen_readback["native"]["origin"]
        require(file_proof(api, args.native_candidate)["sha256"] == origin["candidateReceiptSha256"],
                "The corresponding source archive must describe the delivered engine")
        build_root = args.native_candidate.parents[3]
        build_receipt = read_json(args.native_candidate)
        contract = build_root / api["member_path"](build_receipt["buildContract"]["path"])
        require(content_matches(api, contract, build_receipt["buildContract"]), "The native source contract differs.")
        index = source / "source-export-manifest.json"
        exported = read_json(index)
        relative = "native-correspondence/chemistry-build-contract.json"
        api["copy_member"](contract, source / relative, file_proof(api, contract))
        exported["files"].append({"path": relative, **file_proof(api, contract)})
        pending = source / "source-export-manifest.pending.json"
        api["write_json"](pending, exported)
        pending.replace(index)
        related += 1
    label = "Ester-Studio-v" + receipt["version"] + "-source-code"
    archive = directory / (label + ".zip")
    api["build_source"](source, archive, label, inventory)
    manifest = read_json(source / "source-export-manifest.json")
    with ZipFile(archive) as zipped:
        require(zipped.testzip() is None, "Source archive CRC failed.")
        for item in manifest["files"]:
            with zipped.open(label + "/" + item["path"]) as member:
                require(hashlib.file_digest(member, "sha256").hexdigest() == item["sha256"], "Source archive member differs.")
    report = {"file":str(archive), **api["identity"](archive),
              "sourceCommit":args.commit, "verifiedSourceMembers":len(manifest["files"]),
              "reusedNativeCorrespondingMembers":related}
    api["write_json"](directory / "source-receipt.json", report)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("stage", "setup", "source"))
    for name in ("source", "renderer", "previous-root", "previous-build", "output", "private-key", "iscc", "license-dir",
                 "native-candidate", "chemistry-proof", "repository", "launcher-build", "wave-build",
                 "historical-native-source"):
        parser.add_argument("--" + name, type=Path, required=name in ("source", "output"))
    parser.add_argument("--compatible-root", type=Path, action="append", default=[])
    parser.add_argument("--commit", required=True)
    parser.add_argument("--version")
    parser.add_argument("--previous-envelope-sha256")
    parser.add_argument("--rehearsal", action="store_true")
    parser.add_argument("--test-setup", action="store_true")
    args = parser.parse_args()
    require(re.fullmatch("[a-f0-9]{40}", args.commit), "Use the frozen complete source commit.")
    for name in ("source", "renderer", "previous_root", "previous_build", "output", "private_key", "iscc", "license_dir",
                 "native_candidate", "chemistry_proof", "repository", "launcher_build", "wave_build",
                 "historical_native_source"):
        value = getattr(args, name)
        require(value is None or value.is_absolute(), "Use absolute build paths.")
    require(all(root.is_absolute() for root in args.compatible_root), "Use absolute compatible root paths.")
    require(args.source != args.output and not args.output.is_relative_to(args.source),
            "Build output must be separate from frozen source.")
    args.source_version = read_json(args.source / "package.json")["version"]
    api = runpy.run_path(str(args.source / "scripts/release/assemble-setup.py"))
    if args.command == "stage":
        require(args.renderer and bool(args.previous_root) != bool(args.previous_build) and args.private_key and args.repository,
                "Stage needs renderer, one previous installation or build, and existing key.")
        require(bool(args.launcher_build) == bool(args.wave_build), "Supply both rebuilt native receipts or neither.")
        require(not args.historical_native_source or not args.launcher_build,
                "Historical source is only used when preserving the previously signed root binaries.")
        args.output.mkdir()
        result = build_stage(args, api)
    elif args.command == "setup":
        require(args.iscc, "Supply the existing Inno compiler.")
        result = compile_installer(args, api)
    else:
        require(args.license_dir, "Supply the approved license materials.")
        result = export_source(args, api)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

"""Bind reusable binaries, dependencies and direct projections to the frozen source."""

import hashlib
import json
from pathlib import Path
import re
import subprocess


PROVENANCE = "runtime/provenance/native-inputs.json"
SLOT_ONLY_NATIVE_INPUTS = {
    "desktop/storage-file-inventory.cjs",
    "desktop/update-layered-package.cjs",
}
SINGLE_PACKAGE_INPUT = "desktop/update-single-package.cjs"
NATIVE_ROOT_ARTIFACTS = {"launcher", "bridge", "worker", "dpapi"}


def require(value, message):
    if not value:
        raise ValueError(message)


def git_bytes(repository, commit, name):
    require(bool(re.fullmatch(r"[a-f0-9]{40}", commit)), "An actual source commit is required.")
    return subprocess.check_output(["git", "-C", str(repository), "show", f"{commit}:{name}"])


def source_identity(root, name):
    data = (root / name).read_bytes()
    return {"path": name, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}


def native_engine_sources(source):
    profile = json.loads((source / "desktop/packaging/native-profile.json").read_bytes())
    return sorted({
        "desktop/packaging/native-profile.json", profile["entry"], profile["spec"],
        profile["runtimeLock"], profile["toolchainLock"], profile["xtbLock"],
        *profile["nativeSources"], *profile.get("nativeDataSources", ()),
        "scripts/native/build.py", "scripts/native/common.py", "scripts/native/prepare.py",
        "scripts/native/runtime_pruning.py", "scripts/native/finite_empirical_extension.py",
        "desktop/chemistry/finite_empirical_accel.c", "desktop/packaging/native-runtime-win11-recipe.json",
    })


def check_reused_engine(source, repository, previous_commit):
    changed = []
    for name in native_engine_sources(source):
        before = git_bytes(repository, previous_commit, name)
        if before != (source / name).read_bytes():
            changed.append(name)
    require(not changed, "Chemistry engine sources changed. Recompile engine.exe: " + ", ".join(changed))


def normalized_node_lock(value):
    # Only the application version stamps change for a dependency-neutral dev bump.
    value.pop("version", None)
    value["packages"][""].pop("version", None)
    return value


def check_node_reuse(source, repository, previous_commit):
    older = normalized_node_lock(json.loads(git_bytes(repository, previous_commit, "package-lock.json")))
    current = normalized_node_lock(json.loads((source / "package-lock.json").read_bytes()))
    require(older == current, "Locked Node dependencies changed. Rebuild the packaged Node dependency projection.")
    return hashlib.sha256(json.dumps(current, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def check_frozen_projection(project, names, commit, source, api):
    require(bool(re.fullmatch(r"[a-f0-9]{40}", commit)), "An actual source commit is required.")
    algorithm = subprocess.check_output(["git", "-C", str(project), "rev-parse", "--show-object-format"],
                                        text=True).strip()
    records = subprocess.check_output(["git", "-C", str(project), "ls-tree", "-r", "-z", commit]).split(b"\0")
    inventory = {}
    for row in records:
        if not row:
            continue
        metadata, name = row.split(b"\t", 1)
        mode, kind, oid = metadata.decode("ascii").split()
        if kind == "blob" and mode in ("100644", "100755"):
            inventory[name.decode("utf-8")] = oid
    proofs = {}
    for name in names:
        data = api["ordinary"](source / name).read_bytes()
        git_object = hashlib.new(algorithm, f"blob {len(data)}\0".encode("ascii") + data).hexdigest()
        require(inventory.get(name) == git_object, "Frozen Git bytes differ: " + name)
        proofs[name] = git_object
    return proofs


def license_inventory(source, api):
    library = source / "licenses"
    files = {}
    for name in sorted(library.rglob("*")):
        require(not name.is_symlink() and not name.is_junction(), "Linked license source: " + name.as_posix())
        if name.is_file():
            path = name.relative_to(source).as_posix()
            files[path] = api["ordinary"](name)
    require({"licenses/COMPONENT_SOURCES.json", "licenses/README.md", "licenses/SAME_BODY_INDEX.json",
             "licenses/SOURCE_INDEX.json", "licenses/NET-RUNTIME-NOTICE.md"}.issubset(files),
            "The frozen source does not contain the complete license index.")
    return files


def installed_native_inputs(source, node_lock, launcher, wave, api):
    launcher = json.loads(api["ordinary"](launcher).read_bytes())
    wave = json.loads(api["ordinary"](wave).read_bytes())
    require(wave["schema"] == "ester-studio-wave-native-build/v1" and wave["migrationProbe"]["exitCode"] == 2,
            "The root bridge needs the reviewed Wave native build receipt.")
    source = source.resolve()
    entries = {}
    for record in launcher["sources"] + wave["sources"]:
        if Path(record["path"]).is_absolute():
            relative = Path(record["path"]).resolve().relative_to(source).as_posix()
        else:
            relative = api["member_path"](record["path"]).as_posix()
        current = source_identity(source, relative)
        require(all(current[key] == record[key] for key in ("bytes", "sha256")),
                "A root build source changed after native compilation: " + relative)
        entries[relative] = current
    require({"scripts/build-wave-native.mjs", "scripts/release/build-installed-launcher.mjs",
             "desktop/mcp/bridge-entry.cjs", "desktop/installed-uninstall.cjs",
             "desktop/launcher/version.rc"}.issubset(entries), "Incomplete launcher or bridge build inputs.")
    actual = {"launcher": {"path": launcher["executable"], "bytes": launcher["bytes"], "sha256": launcher["sha256"]},
              "bridge": wave["bridge"], "worker": wave["worker"], "dpapi": wave["dpapi"]}
    for row in actual.values():
        path = Path(row["path"])
        require(api["identity"](api["ordinary"](path)) == {key: row[key] for key in ("bytes", "sha256")},
                "A produced native file differs from the native builder receipt.")
    portable = {"schema": "ester-dev-build-inputs/v1", "nodeLockSha256": node_lock,
                "sources": [entries[name] for name in sorted(entries)],
                "artifacts": {name: {key: row[key] for key in ("bytes", "sha256")} for name, row in actual.items()}}
    return actual, portable


def check_reused_installed_native(source, prior, node_lock, artifacts, api, *,
                                  historical_source=None, repository=None):
    require(prior["schema"] == "ester-dev-build-inputs/v1" and prior["nodeLockSha256"] == node_lock,
            "Only a native/runtime projection bound to the current dependency lock can be reused.")
    for name, path in artifacts.items():
        require(api["identity"](api["ordinary"](path)) == prior["artifacts"][name],
                "The inherited native bytes do not reproduce prior signed provenance: " + name)
    changes = [row["path"] for row in prior["sources"] if source_identity(source, row["path"]) != row]
    if historical_source is None:
        require(not changes, "Launcher or MCP bridge source changed. Recompile a full Setup: " + ", ".join(changes))
        return None

    require(repository is not None and set(artifacts) == NATIVE_ROOT_ARTIFACTS
            and set(prior["artifacts"]) == NATIVE_ROOT_ARTIFACTS,
            "Historical root reuse needs a repository and the complete four-binary proof.")
    origin = prior.get("sourceCommit", "")
    entries = {api["member_path"](row["path"]).as_posix(): row for row in prior["sources"]}
    require(len(entries) == len(prior["sources"]) and {
        "package.json", "desktop/packaging/native-toolchain.lock.json",
        "scripts/build-wave-native.mjs", "scripts/release/build-installed-launcher.mjs",
        "desktop/mcp/bridge-entry.cjs", "desktop/installed-uninstall.cjs",
        "desktop/launcher/version.rc",
    }.issubset(entries), "Historical launcher or bridge build input inventory is incomplete.")
    blobs = check_frozen_projection(repository, sorted(entries), origin, historical_source, api)
    for path, expected in entries.items():
        require(source_identity(historical_source, path) == expected,
                "Historical root input differs from its signed build proof: " + path)
    build_lock = "package-lock.json"
    lock_blob = check_frozen_projection(repository, [build_lock], origin, historical_source, api)[build_lock]
    require(check_node_reuse(historical_source, repository, origin) == node_lock,
            "The historical root dependency lock does not identify the current Node dependencies.")

    def product_metadata(root):
        value = json.loads((root / "package.json").read_bytes())
        return {key: member for key, member in value.items() if key not in ("version", "displayVersion", "releaseChannel")}

    unexpected = set(changes) - SLOT_ONLY_NATIVE_INPUTS - {"package.json", SINGLE_PACKAGE_INPUT}
    require(not unexpected, "Launcher or MCP bridge source changed. Recompile a full Setup: "
            + ", ".join(sorted(unexpected)))
    if SINGLE_PACKAGE_INPUT in changes:
        original = (historical_source / SINGLE_PACKAGE_INPUT).read_bytes()
        inspected = b"  const manifest = verifyEnvelope(bytes);\n"
        compatible = b"  const manifest = await verifyEnvelope(bytes);\n"
        require(original.count(inspected) == 1
                and (source / SINGLE_PACKAGE_INPUT).read_bytes() == original.replace(inspected, compatible),
                "Historical root reuse permits only awaiting the existing single-package envelope verifier.")
    if "package.json" in changes:
        require(product_metadata(source) == product_metadata(historical_source),
                "Historical root reuse permits only application version and channel stamps in package.json.")
    return {
        "compiledFromCommit": origin,
        "historicalInputGitBlobs": blobs,
        "historicalNodeLock": {**source_identity(historical_source, build_lock), "gitBlob": lock_blob},
        "slotSourceDifferences": [{"path": name, "historical": entries[name],
                                   "current": source_identity(source, name)} for name in sorted(changes)],
    }

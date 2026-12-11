"""Exercise the rebuilt engine on the signed, previously distributed chemistry dependencies."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from zipfile import ZipFile


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def identify(path):
    return {"sha256": digest(path), "bytes": path.stat().st_size}


def zip_contents(file):
    with ZipFile(file) as data:
        return {name: hashlib.sha256(data.read(name)).hexdigest() for name in data.namelist()}


def pe_info(pefile, file):
    table = [pefile.DIRECTORY_ENTRY["IMAGE_DIRECTORY_ENTRY_" + label]
             for label in ("EXPORT", "IMPORT", "DELAY_IMPORT")]
    with pefile.PE(str(file), fast_load=True) as pe:
        pe.parse_data_directories(directories=table)
        imports = {}
        for name in ("DIRECTORY_ENTRY_IMPORT", "DIRECTORY_ENTRY_DELAY_IMPORT"):
            imports[name] = {row.dll.decode("ascii").lower(): sorted(
                item.name.decode("ascii") if item.name else "#" + str(item.ordinal) for item in row.imports
            ) for row in getattr(pe, name, ())}
        exports = {row.name.decode("ascii") if row.name else "#" + str(row.ordinal)
                   for row in getattr(getattr(pe, "DIRECTORY_ENTRY_EXPORT", None), "symbols", ())}
        return {"machine": pe.FILE_HEADER.Machine, "imports": imports, "exports": exports}


def execute(engine, argument, environment, input_bytes=None):
    process = subprocess.run([engine, argument], input=input_bytes, capture_output=True, shell=False,
                             cwd=engine.parent, env=environment, timeout=60)
    assert process.returncode == 0 and not process.stderr, (argument, process.returncode, process.stderr)
    return json.loads(process.stdout)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("old_slot", "native_dir", "toolchain", "sandbox", "output"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    sys.path.insert(0, str(args.toolchain))
    import pefile

    root = Path(__file__).resolve().parents[2]
    envelope = args.old_slot / ".es-wave-manifest.json"
    verify = """const fs=require('node:fs'),[module,envelope,trust]=process.argv.slice(1);
const manifest=require(module).verifyLayeredManifest(fs.readFileSync(envelope),JSON.parse(fs.readFileSync(trust)),'beta');
process.stdout.write(JSON.stringify(manifest));"""
    signed = json.loads(subprocess.check_output(["node", "-e", verify,
        root / "desktop/update-layered-package.cjs", envelope, root / "scripts/release/trust/update-beta-trust.json"]))
    prefix = "runtime/resources/chemistry/"
    bases = {row["path"][len(prefix):]: row for layer in signed["layers"] for row in layer["files"]
             if row["path"].startswith(prefix)}
    old = args.old_slot / prefix
    compose = args.sandbox / prefix
    compose.mkdir(parents=True, exist_ok=False)
    for name, proof in bases.items():
        original = old / name
        assert not original.is_symlink() and identify(original) == {k: proof[k] for k in ("sha256", "bytes")}, name
        target = compose / name
        target.parent.mkdir(parents=True, exist_ok=True)
        if name == "engine.exe":
            shutil.copyfile(args.native_dir / name, target)
        else:
            os.link(original, target)
    actual = {file.relative_to(args.native_dir).as_posix(): file for file in args.native_dir.rglob("*") if file.is_file()}
    assert set(actual) == set(bases), (sorted(actual.keys() - bases.keys()), sorted(bases.keys() - actual.keys()))
    rebuilt = pe_info(pefile, actual["engine.exe"])
    assert pe_info(pefile, old / "engine.exe") == rebuilt, "The rebuilt executable imports or exports a different PE interface."
    differences = []
    for name, file in actual.items():
        comparison = identify(file)
        retained = identify(old / name)
        if name == "engine.exe" or comparison == retained:
            continue
        row = {"path": name, "retained": retained, "builderVersion": comparison}
        if file.suffix == ".zip":
            left, right = zip_contents(old / name), zip_contents(file)
            assert left == right, name
            row["decodedIdenticalMembers"] = len(left)
        else:
            assert file.suffix == ".dll", name
            prior = pe_info(pefile, old / name)
            current = pe_info(pefile, file)
            assert prior["machine"] == current["machine"] == rebuilt["machine"]
            row["retainedNamedExports"] = len(prior["exports"])
            row["builderOnlyExports"] = sorted(current["exports"] - prior["exports"])
            row["builderOnlyImportLibraries"] = sorted(set(current["imports"]["DIRECTORY_ENTRY_IMPORT"]) -
                                                      set(prior["imports"]["DIRECTORY_ENTRY_IMPORT"]))
        differences.append(row)
    temp = args.sandbox / "scratch"
    temp.mkdir()
    env = {key: value for key, value in os.environ.items() if key.casefold() in ("systemroot", "windir", "systemdrive")}
    env.update(PATH="", OMP_NUM_THREADS="1", OPENBLAS_NUM_THREADS="1", MKL_NUM_THREADS="1", TEMP=str(temp), TMP=str(temp),
               PYTHONDONTWRITEBYTECODE="1")
    diagnostics = [execute(root / "engine.exe", "--runtime-info", env) for root in (old, compose)]
    for diagnostic in diagnostics:
        assert diagnostic["kind"] == "sciyue-runtime-info" and diagnostic["backend"] == "OpenBLAS"
    def comparable(diagnostic):
        return {key: value for key, value in diagnostic.items() if key != "diagnosticProcess"}
    assert comparable(diagnostics[0]) == comparable(diagnostics[1]), "Actual NumPy/SciPy backend changed."
    request = {"documentId": "dev6-native-fixture", "expectedRevision": 1, "operation": "p1",
               "structure": {"id": "structure", "atoms": [{"id": "a", "element": "C", "x": 0, "y": 0, "z": 0}],
                             "bonds": [], "cell": {"vectors": [[3, 0, 0], [0, 3, 0], [0, 0, 3]], "pbc": [True, True, True]}}}
    envelope = {"request": request, "protocol": "sciyue-crystal-worker/v1", "id": "crystal-1", "owner": 1,
                "documentId": request["documentId"], "expectedRevision": request["expectedRevision"]}
    data = (json.dumps(envelope) + "\n").encode()
    crystal = [execute(root / "engine.exe", "--crystal-modeling-worker", env, data) for root in (old, compose)]
    assert crystal[0]["ok"] and crystal[0] == crystal[1]
    report = {"schema": "ester-chemistry-build-reuse/v1", "oldEnvelopeSha256": digest(args.old_slot / ".es-wave-manifest.json"),
              "originalEngine": identify(old / "engine.exe"), "rebuiltEngine": identify(compose / "engine.exe"),
              "probeRoot": str(args.sandbox), "changedBuildArtifactsReusedFromPrior": differences,
              "peEngineLinkagePreserved": True, "verifiedRetainedMembers": len(bases) - 1,
              "runtimeDiagnostics": diagnostics[1], "crystalProbe": crystal[1]}
    with args.output.open("x", encoding="utf8", newline="\n") as file:
        json.dump(report, file, indent=2)
        file.write("\n")
    print(json.dumps({key: report[key] for key in ("probeRoot", "rebuiltEngine", "verifiedRetainedMembers")}))


if __name__ == "__main__":
    main()

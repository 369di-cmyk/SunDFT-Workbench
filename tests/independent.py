"""Compare the shipped parsers with ASE and openpyxl. No VASP licence needed."""

from pathlib import Path
from tempfile import TemporaryDirectory
import argparse
import hashlib
import io
import json
import os
import subprocess
from zipfile import ZipFile
import ase
from ase.io import read
import numpy as np
import openpyxl

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("--node", default="node")
parser.add_argument("--exports", type=Path)
args = parser.parse_args()
fixture = Path(ase.__file__).parent / "test/testdata/vasp/OUTCAR_example_1"
if not fixture.is_file():
    raise RuntimeError("Install ase==3.30.0 with its public reference OUTCAR")
script = """
import fs from 'node:fs';
import {initial} from './app/core/catalog.mjs';
import {cart,parsePoscar,measure} from './app/core/inputs.mjs';
import {hostModel,hostTransform} from './tests/host-geometry.mjs';
import {outcar} from './app/core/results.mjs';
import {convergence} from './app/core/convergence.mjs';
import directories from './desktop/vasp-directories.cjs';
import {xlsx} from './app/core/files.mjs';
const f=process.argv[1],dir=process.argv[2],s=parsePoscar(initial.poscar),superstructure=hostTransform(hostModel(initial.poscar),{type:"supercell",repeat:[2,3,1]}).poscar;
fs.writeFileSync(dir+'/POSCAR',initial.poscar);fs.writeFileSync(dir+'/super',superstructure);
fs.writeFileSync(dir+'/export.xlsx',xlsx([{step:1,energy:-42.1},{step:2,energy:-42.58}]));
fs.copyFileSync(f,dir+'/OUTCAR');
const live=convergence(await directories.monitorSample(dir));
const o=outcar(fs.readFileSync(f,'utf8'));console.log(JSON.stringify({monitor:{free:live.free,maxForce:live.maxForce},outcar:o,coords:s.atoms.map(a=>cart(s,a)),dist:measure(s,0,5).distance}));
"""
with TemporaryDirectory() as td:
    p = Path(td)
    result = json.loads(
        subprocess.check_output(
            [args.node, "--input-type=module", "-e", script, str(fixture), td], cwd=ROOT
        )
    )
    frames = read(fixture, format="vasp-out", index=":")
    expected = [a.get_potential_energy(force_consistent=True) for a in frames]
    np.testing.assert_allclose(
        result["outcar"]["energies"], expected, atol=1e-8, rtol=0
    )
    fmax = [
        float(np.linalg.norm(a.get_forces(apply_constraint=False), axis=1).max())
        for a in frames
    ]
    np.testing.assert_allclose(
        [r["maxForce"] for r in result["outcar"]["forces"]], fmax, atol=1e-9, rtol=0
    )
    np.testing.assert_allclose(result["monitor"]["free"], expected[-1], atol=1e-8, rtol=0)
    np.testing.assert_allclose(result["monitor"]["maxForce"], fmax[-1], atol=1e-9, rtol=0)
    geometry = read(p / "POSCAR", format="vasp")
    np.testing.assert_allclose(geometry.positions, result["coords"], atol=1e-9)
    np.testing.assert_allclose(
        geometry.get_distance(0, 5, mic=True), result["dist"], atol=1e-8
    )
    sc = read(p / "super", format="vasp")
    assert len(sc) == 36 and len(geometry) == 6
    np.testing.assert_allclose(sc.get_volume(), geometry.get_volume() * 6, rtol=1e-10)
    workbook = openpyxl.load_workbook(p / "export.xlsx", read_only=True)
    try:
        table = list(workbook.active.values)
    finally:
        workbook.close()
    assert table == [("step", "energy"), (1, -42.1), (2, -42.58)]
    print(
        json.dumps(
            {
                "ase": ase.__version__,
                "openpyxl": openpyxl.__version__,
                "fixture": fixture.name,
                "sha256": hashlib.sha256(fixture.read_bytes()).hexdigest(),
                "frames": len(frames),
                "last_TOTEN_eV": expected[-1],
                "last_max_force_eV_A": fmax[-1],
                "crystal_atoms": len(geometry),
                "supercell_atoms": len(sc),
                "XLSX_rows": len(table),
            },
            ensure_ascii=False,
            indent=2,
        )
    )
if args.exports:
    import csv

    d = args.exports
    edited = read(d / "POSCAR", format="vasp")
    assert len(edited) == 12
    np.testing.assert_allclose(edited.cell[2, 2] - np.ptp(edited.positions[:, 2]), 15, atol=1e-8)
    directions = (d / "POSCAR").read_text().splitlines()[9:21]
    assert sum(row.split()[3:6] == ["F", "F", "T"] for row in directions) == 6
    data = list(csv.DictReader((d / "Electrochem-OSZICAR.csv").read_text().splitlines()))
    workbook = openpyxl.load_workbook(d / "Electrochem-OSZICAR.xlsx", read_only=True)
    try:
        book = list(workbook.active.values)
    finally:
        workbook.close()
    assert len(data) == len(book) - 1 == 5
    np.testing.assert_allclose(
        [float(r["free"]) for r in data], [r[1] for r in book[1:]]
    )
    with ZipFile(d / "Electrochem-workflow.zip") as z:
        assert (
            z.testzip() is None
            and "01_relax/POSCAR" in z.namelist()
            and "02_static/POSCAR" not in z.namelist()
        )
        assert not any(x.endswith("POTCAR") for x in z.namelist())
    with ZipFile(d / "Electrochem-OSZICAR.zip") as z:
        assert z.testzip() is None and set(z.namelist()) == {
            "data.csv",
            "plot.svg",
            "source.json",
        }
        record = json.loads(z.read("source.json"))
        assert record["application"] == "Ester Studio"
        metadata = json.loads((ROOT / "package.json").read_text())
        assert record["version"] == metadata["displayVersion"]
        assert record["module"] == {"name": "电化学计算工作站", "subtitle": "VASP 工作区"}
    print(
        "Desktop GUI CSV/XLSX numerical agreement, UTF-8 scientific archives and source manifest verified."
    )

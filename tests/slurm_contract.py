"""Exercise the scheduler contract with local stubs. Does not execute VASP or submit a job."""

import argparse
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from unittest.mock import patch
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("cluster", ROOT / "scripts/slurm_job.py")
cluster = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cluster)
with tempfile.TemporaryDirectory() as td:
    stage = Path(td)
    for name in ("INCAR", "POSCAR", "KPOINTS", "POTCAR", "submit.sh"):
        (stage / name).write_text("stub input", encoding="utf-8")
    calls = []

    def fake(args, where):
        calls.append(args)
        if args[0] == "sbatch":
            return "123;mock"
        if args[0] == "squeue":
            return ""
        if args[0] == "sacct":
            return "COMPLETED"
        if args[0] == "scancel":
            return ""
        raise AssertionError(args)

    with (
        patch.object(cluster, "query", fake),
        patch.object(cluster.shutil, "which", lambda _: True),
    ):
        first = cluster.operate("submit", stage)
        second = cluster.operate("submit", stage)
        assert (
            first["job"] == "123"
            and second["reused"]
            and sum(a[0] == "sbatch" for a in calls) == 1
        )
        assert cluster.operate("status", stage)["scheduler"] == "COMPLETED"
        assert cluster.operate("cancel", stage)["status"] == "cancel_requested"
        old = cluster.stored(stage)
        old.update(job=None, state="submission_unconfirmed")
        cluster.record(stage, old)
        try:
            cluster.operate("submit", stage)
            raise AssertionError("must not resubmit")
        except ValueError:
            pass
        with patch.object(cluster, "query", lambda args, where: "123|" + old["name"]):
            assert cluster.operate("adopt", stage, "123")["job"] == "123"
        for name in ("OUTCAR", "OSZICAR", "CONTCAR"):
            (stage / name).write_text("synthetic")
        with ZipFile(io.BytesIO(cluster.operate("pull", stage))) as z:
            assert set(z.namelist()) == {"OUTCAR", "OSZICAR", "CONTCAR"}
        (stage / "POTCAR").unlink()
        try:
            cluster.operate("submit", stage)
            raise AssertionError("missing inputs accepted")
        except ValueError:
            pass
    print(
        "PASS Slurm stub contract: submit-once, retry, interrupted reservation, ID recovery, accounting fallback, cancellation, result allowlist, missing input."
    )

"""Submit, inspect, cancel or retrieve one prepared scientific Slurm stage."""

import argparse
import io
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import uuid
from zipfile import ZipFile, ZIP_DEFLATED

RECORD = ".sundft-job.json"
OUTPUTS = ("OSZICAR", "OUTCAR", "CONTCAR", "EIGENVAL", "DOSCAR", "ACF.dat")
JOB = re.compile(r"^[1-9][0-9]*$")
HOST = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9_.@-]{0,230}$")


def record(stage, data, create=False):
    if create:
        # Exclusive creation precedes any submission. An interrupted writer leaves a reservation.
        with (stage / RECORD).open("x", encoding="utf-8") as f:
            json.dump(data, f)
            f.flush()
            os.fsync(f.fileno())
    else:
        with tempfile.NamedTemporaryFile(
            dir=stage, mode="w", encoding="utf-8", delete=False
        ) as f:
            json.dump(data, f)
            f.flush()
            os.fsync(f.fileno())
        os.replace(f.name, stage / RECORD)


def query(args, stage):
    run = subprocess.run(args, cwd=stage, capture_output=True, text=True, timeout=45)
    if run.returncode:
        raise RuntimeError((run.stderr or run.stdout or "Slurm command failed").strip())
    return run.stdout.strip()


def stored(stage):
    try:
        return json.loads((stage / RECORD).read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise ValueError("No Electrochem job record in this directory")
    except (ValueError, OSError):
        raise ValueError(
            "Damaged job record. Inspect the scheduler before taking any submission action."
        )


def operate(action, stage, job=None):
    stage = Path(stage).resolve(strict=True)
    if not stage.is_dir():
        raise ValueError("Stage directory required")
    if action == "submit":
        for name in ("INCAR", "POSCAR", "KPOINTS", "POTCAR", "submit.sh"):
            if not (stage / name).is_file() or not (stage / name).stat().st_size:
                raise ValueError("Missing required stage input: " + name)
        if not shutil.which("sbatch"):
            raise ValueError("sbatch is unavailable in this environment")
        info = {
            "version": 1,
            "name": "electrochem-" + uuid.uuid4().hex[:14],
            "state": "submission_unconfirmed",
            "job": None,
        }
        try:
            record(stage, info, create=True)
        except FileExistsError:
            old = stored(stage)
            if old.get("job"):
                return {**old, "reused": True}
            raise ValueError(
                "Submission may already have been accepted. Inspect squeue/sacct for "
                + str(old.get("name"))
                + " and use adopt; a retry will not submit twice."
            )
        response = query(
            ["sbatch", "--parsable", "--job-name=" + info["name"], "submit.sh"], stage
        )
        scheduler_id = response.split(";")[0]
        if not JOB.fullmatch(scheduler_id):
            raise ValueError(
                "Unconfirmed sbatch reply. Reconcile the reserved job name with sacct."
            )
        info.update(job=scheduler_id, state="submitted")
        record(stage, info)
        return info
    if action == "pull":
        output = io.BytesIO()
        size = 0
        with ZipFile(output, "w", ZIP_DEFLATED) as z:
            for name in OUTPUTS:
                f = stage / name
                if f.is_symlink() or not f.is_file():
                    continue
                size += f.stat().st_size
                if size > 48 * 1024 * 1024:
                    raise ValueError(
                        "Result bundle exceeds 48 MiB; transfer selected large files with your usual client."
                    )
                z.write(f, name)
            if not z.namelist():
                raise ValueError("No supported result files found in this stage")
        return output.getvalue()
    info = stored(stage)
    if action == "adopt":
        if not job or not JOB.fullmatch(job):
            raise ValueError("A numeric scheduler job ID is required")
        if info.get("job") and info["job"] != job:
            raise ValueError("A different confirmed job is already recorded")
        rows = query(
            [
                "sacct",
                "-j",
                job,
                "--format=JobIDRaw,JobName%80",
                "--parsable2",
                "--noheader",
            ],
            stage,
        )
        if [job, info["name"]] not in [row.split("|")[:2] for row in rows.splitlines()]:
            raise ValueError(
                "Job ID and reserved name do not match the accounting record"
            )
        info.update(job=job, state="submitted")
        record(stage, info)
        return info
    if not JOB.fullmatch(str(info.get("job"))):
        raise ValueError("Submission outcome unconfirmed for " + str(info.get("name")))
    job = info["job"]
    if action == "cancel":
        query(["scancel", job], stage)
        return {"job": job, "status": "cancel_requested"}
    current = ""
    if shutil.which("squeue"):
        try:
            current = query(["squeue", "-h", "-j", job, "-o", "%T"], stage)
        except RuntimeError as exc:
            if "invalid job id" not in str(exc).lower():
                raise
    if not current:
        current = query(
            ["sacct", "-n", "-X", "-j", job, "-o", "State", "--parsable2"], stage
        )
    return {"job": job, "scheduler": current.strip() or "UNKNOWN", "name": info["name"]}


def main():
    cmd = argparse.ArgumentParser(description=__doc__)
    cmd.add_argument("action", choices=("submit", "status", "cancel", "adopt", "pull"))
    cmd.add_argument("directory", help="Existing prepared stage on the selected host")
    cmd.add_argument(
        "--ssh", help="OpenSSH host alias; omit when running on the cluster"
    )
    cmd.add_argument("--job", help="Previously accepted Slurm ID, for adopt")
    cmd.add_argument("--out", type=Path, help="New local ZIP file for pulled results")
    cmd.add_argument("--wire", action="store_true", help=argparse.SUPPRESS)
    a = cmd.parse_args()
    if a.action == "pull" and not a.wire and not a.out:
        cmd.error("pull needs --out")
    if a.ssh:
        if not HOST.fullmatch(a.ssh) or any(c in a.directory for c in "\n\r\0"):
            cmd.error("Invalid host alias or directory")
        remote = ["python3", "-", a.action, a.directory, "--wire"]
        if a.job:
            remote += ["--job", a.job]
        res = subprocess.run(
            ["ssh", "-T", "-o", "BatchMode=yes", "--", a.ssh, shlex.join(remote)],
            input=Path(__file__).read_bytes(),
            stdout=subprocess.PIPE,
        )
        if res.returncode:
            raise RuntimeError(
                "SSH command did not complete; reconcile the existing record before retrying."
            )
        data = res.stdout if a.action == "pull" else json.loads(res.stdout)
    else:
        data = operate(a.action, a.directory, a.job)
    if isinstance(data, bytes):
        if a.wire:
            sys.stdout.buffer.write(data)
        else:
            with ZipFile(io.BytesIO(data)) as z:
                if (
                    not z.namelist()
                    or not set(z.namelist()).issubset(OUTPUTS)
                    or z.testzip()
                ):
                    raise ValueError("Invalid result bundle")
            with a.out.open("xb") as f:
                f.write(data)
            print(a.out)
    else:
        print(json.dumps(data, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, RuntimeError, subprocess.TimeoutExpired) as err:
        print(err, file=sys.stderr)
        sys.exit(1)

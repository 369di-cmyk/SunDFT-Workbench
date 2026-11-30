"""Compute a platform-independent digest of all unpacked Windows release files."""

from pathlib import Path
import hashlib
import json
import sys
from zipfile import ZipFile

with ZipFile(sys.argv[1]) as z:
    h = hashlib.sha256()
    for name in sorted(z.namelist()):
        if name.endswith("/"):
            continue
        with z.open(name) as f:
            digest = (
                hashlib.file_digest(f, "sha256").hexdigest()
                if hasattr(hashlib, "file_digest")
                else hashlib.sha256(f.read()).hexdigest()
            )
        h.update(name.encode("utf-8") + b"\0" + digest.encode("ascii") + b"\n")
    print("Windows unpacked tree SHA256", h.hexdigest())
    if len(sys.argv) > 2 and h.hexdigest() != sys.argv[2]:
        raise SystemExit("Packaged contents differ")

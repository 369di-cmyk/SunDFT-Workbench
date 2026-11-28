"""Package the exact same offline desktop UI for Apple Silicon or Windows x64."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import sys
import tempfile
from urllib.request import urlopen
from zipfile import ZipFile, ZIP_DEFLATED
from icon import mac_icon

ROOT = Path(__file__).resolve().parents[1]
META = json.loads((ROOT / "package.json").read_text())
PRODUCT = META["productName"]
VERSION = META["version"]
ELECTRON = META["devDependencies"]["electron"]
HASHES = {
    "darwin-arm64": "e04e411b58a0a14375dd21b0ab4a378fd38930a702e4e20e322fee4849404c0b",
    "win32-x64": "eee30dc8fa1f5ea95490e59f44e46ea68dd24c6e93d22facf70fe5c2d4c2665c",
}


def run(*args):
    subprocess.run([str(a) for a in args], check=True)


def archive(cache, target):
    name = f"electron-v{ELECTRON}-{target}.zip"
    dest = cache / name
    cache.mkdir(parents=True, exist_ok=True)
    if not dest.exists():
        url = (
            f"https://github.com/electron/electron/releases/download/v{ELECTRON}/{name}"
        )
        with tempfile.NamedTemporaryFile(dir=cache, delete=False) as f:
            tmp = Path(f.name)
            try:
                with urlopen(url, timeout=180) as stream:
                    shutil.copyfileobj(stream, f)
            except BaseException:
                tmp.unlink(missing_ok=True)
                raise
        if hashlib.sha256(tmp.read_bytes()).hexdigest() != HASHES[target]:
            tmp.unlink()
            raise ValueError("Unexpected Electron archive digest")
        os.replace(tmp, dest)
    if hashlib.sha256(dest.read_bytes()).hexdigest() != HASHES[target]:
        raise ValueError("Cached Electron archive has a different SHA-256")
    return dest


def install_source(resources):
    (resources / "default_app.asar").unlink(missing_ok=True)
    app = resources / "app"
    app.mkdir()
    for d in ("app", "desktop", "licenses"):
        shutil.copytree(ROOT / d, app / d)
    (app / "scripts").mkdir()
    shutil.copy2(ROOT / "scripts" / "slurm_job.py", app / "scripts" / "slurm_job.py")
    for f in ("LICENSE.txt", "NOTICE.md", "README.md", "CLUSTER.md", "package.json"):
        shutil.copy2(ROOT / f, app / f)


def package(target, cache, dest, app_only=False):
    dest.mkdir(parents=True, exist_ok=True)
    asset = archive(cache, target)
    with tempfile.TemporaryDirectory(dir=dest) as scratch:
        staging = Path(scratch)
        if target == "darwin-arm64":
            if sys.platform != "darwin":
                raise SystemExit("Making a signed macOS app requires macOS.")
            unpacked = staging / "vendor"
            run("ditto", "-x", "-k", asset, unpacked)
            application = staging / "image" / (PRODUCT + ".app")
            application.parent.mkdir()
            (unpacked / "Electron.app").rename(application)
            contents = application / "Contents"
            resources = contents / "Resources"
            install_source(resources)
            for name in ("LICENSE", "LICENSES.chromium.html"):
                shutil.copy2(unpacked / name, resources / name)
            mac_icon(resources / "sundft.icns")
            info_file = contents / "Info.plist"
            info = plistlib.loads(info_file.read_bytes())
            info.pop("ElectronAsarIntegrity", None)
            info.update(
                CFBundleIconFile="sundft.icns",
                CFBundleDisplayName=PRODUCT,
                CFBundleName=PRODUCT,
                CFBundleExecutable=PRODUCT,
                CFBundleIdentifier="io.github.sundi.sundft-workbench",
                CFBundleShortVersionString=VERSION,
                CFBundleVersion=VERSION,
                LSApplicationCategoryType="public.app-category.education",
            )
            info_file.write_bytes(plistlib.dumps(info))
            (contents / "MacOS" / "Electron").rename(contents / "MacOS" / PRODUCT)
            run("codesign", "--force", "--deep", "--sign", "-", application)
            run("codesign", "--verify", "--deep", "--strict", application)
            if app_only:
                result = dest / application.name
                if result.exists():
                    raise SystemExit("Use a new output folder for an unpacked app.")
                application.rename(result)
            else:
                (application.parent / "Applications").symlink_to(
                    "/Applications", target_is_directory=True
                )
                shutil.copy2(ROOT / "LICENSE.txt", application.parent / "LICENSE.txt")
                shutil.copy2(ROOT / "NOTICE.md", application.parent / "NOTICE.md")
                result = dest / f"SunDFT-Workbench-{VERSION}-macOS-arm64.dmg"
                image = staging / "release.dmg"
                run(
                    "hdiutil",
                    "create",
                    "-quiet",
                    "-volname",
                    PRODUCT,
                    "-fs",
                    "HFS+",
                    "-format",
                    "UDZO",
                    "-srcfolder",
                    application.parent,
                    image,
                )
                run("hdiutil", "verify", "-quiet", image)
                os.replace(image, result)
        else:
            folder = staging / PRODUCT
            with ZipFile(asset) as z:
                z.extractall(folder)
            (folder / "electron.exe").rename(folder / (PRODUCT + ".exe"))
            install_source(folder / "resources")
            shutil.copy2(ROOT / "NOTICE.md", folder / "NOTICE.md")
            shutil.copy2(ROOT / "LICENSE.txt", folder / "SunDFT-LICENSE.txt")
            result = dest / f"SunDFT-Workbench-{VERSION}-Windows-x64.zip"
            zipped = staging / "release.zip"
            with ZipFile(zipped, "w", ZIP_DEFLATED, compresslevel=6) as z:
                for f in sorted(folder.rglob("*")):
                    if f.is_file():
                        z.write(f, f.relative_to(staging))
            os.replace(zipped, result)
        print(result)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", choices=HASHES)
    parser.add_argument("--cache", type=Path, default=ROOT / ".cache")
    parser.add_argument("--out", type=Path, default=ROOT / "dist")
    parser.add_argument("--app-only", action="store_true")
    args = parser.parse_args()
    package(args.target, args.cache.resolve(), args.out.resolve(), args.app_only)

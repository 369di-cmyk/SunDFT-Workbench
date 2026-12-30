#!/usr/bin/env python3
"""Assemble the Apple Silicon application from a prepared product source tree."""
import argparse
import json
import os
import plistlib
import shutil
import subprocess
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
def run(*args):
    subprocess.run(args, check=True, cwd=root)
def copy(source, dest, *, exclude_build=False):
    excludes = ['__pycache__', '*.pyc', '.DS_Store']
    if exclude_build:
        excludes.append('build')
    shutil.copytree(source, dest, symlinks=True, ignore=shutil.ignore_patterns(*excludes))
def bundle(output):
    if os.uname().machine != 'arm64' or os.uname().sysname != 'Darwin':
        raise SystemExit('An Apple Silicon Mac is required.')
    if output.exists():
        raise SystemExit(f'Output exists: {output}. Choose a fresh output path.')
    output.parent.mkdir(parents=True, exist_ok=True)
    pkg = json.loads((root/'package.json').read_text())
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        stage = Path(tmp)
        app = stage / (pkg['productName'] + '.app')
        upstream = root/'node_modules/electron/dist'
        run('/usr/bin/ditto',str(upstream/'Electron.app'),str(app))
        contents = app/'Contents'
        res = contents/'Resources'
        (res/'default_app.asar').unlink()
        target = res/'app'; target.mkdir()
        for name in ('desktop','dist','licenses','skills'):
            copy(root/name, target/name)
        for name in ('LICENSE.txt','THIRD_PARTY_NOTICES.md','THIRD-PARTY-SOURCES.md','package.json','MACOS-NOTICES.md','README.md','README-MACOS.md','MACOS-TESTING.md','BUILDING-MACOS.md','NOTICE.md','TESTING.md','CLUSTER.md'):
            shutil.copy2(root/name, target/name)
        (target/'public').mkdir()
        shutil.copy2(root/'public/workbench-macos-icon.png', target/'public/workbench-macos-icon.png')
        copy(root/'src/data', target/'src/data')
        (target/'macos').mkdir()
        for name in ('install-science.command','prepare-science.py','science-osx-arm64.lock','upstream.json'):
            shutil.copy2(root/'macos'/name, target/'macos'/name)
        run('/usr/bin/clang','-mmacosx-version-min=13.0','-O2','-fobjc-arc','-framework','Foundation','macos/owner.m','-o',str(target/'macos/owner'))
        for name in ('LICENSE','LICENSES.chromium.html'):
            shutil.copy2(upstream/name,res/name)
        node_modules = target/'node_modules'; node_modules.mkdir()
        for name in ('ssh2','asn1','bcrypt-pbkdf','safer-buffer','tweetnacl'):
            copy(root/'node_modules'/name, node_modules/name, exclude_build=(name == 'ssh2'))
        pty = node_modules/'node-pty'; pty.mkdir()
        pty_source=root/'node_modules/node-pty'
        for name in ('LICENSE','package.json'): shutil.copy2(pty_source/name,pty/name)
        copy(pty_source/'lib',pty/'lib')
        copy(pty_source/'prebuilds/darwin-arm64',pty/'prebuilds/darwin-arm64')
        (pty/'prebuilds/darwin-arm64/spawn-helper').chmod(0o755)
        (target/'harness/skills').mkdir(parents=True)
        run('node','scripts/release/portable-harness.mjs',str(target/'harness/skills/ester-studio-skill.zip'))
        shutil.copy2(root/'macos/Ester.icns',res/'Ester.icns')
        info = contents/'Info.plist'
        with info.open('rb') as handle: props = plistlib.load(handle)
        props.pop('ElectronAsarIntegrity',None)
        props.update(CFBundleDisplayName=pkg['productName'],CFBundleName=pkg['productName'],
                     CFBundleIdentifier='io.github.369di-cmyk.esterstudio.designpreview',CFBundleExecutable='Ester Studio',
                     CFBundleIconFile='Ester.icns',CFBundleShortVersionString='2.2.7',CFBundleVersion='22704',
                     LSApplicationCategoryType='public.app-category.education',
                     NSHumanReadableCopyright='Copyright © 2026 Zixuan Zhang. Unofficial macOS port by SUNDI (@369di-cmyk).',
                     CFBundleDocumentTypes=[{'CFBundleTypeName':'Ester Studio Project','CFBundleTypeRole':'Editor',
                     'CFBundleTypeExtensions':['es'],'LSHandlerRank':'Alternate'},{'CFBundleTypeName':'Molecular Structure',
                     'CFBundleTypeRole':'Viewer','CFBundleTypeExtensions':['xyz','extxyz','cif','pdb','mol','sdf','vasp','poscar'],'LSHandlerRank':'Alternate'},
                     {'CFBundleTypeName':'Gaussian Input or Checkpoint','CFBundleTypeRole':'Viewer',
                     'CFBundleTypeExtensions':['gjf','fch','fchk'],'LSHandlerRank':'Alternate'}])
        with info.open('wb') as handle: plistlib.dump(props,handle)
        (contents/'MacOS/Electron').rename(contents/'MacOS/Ester Studio')
        for binary in [target/'macos/owner',pty/'prebuilds/darwin-arm64/pty.node',pty/'prebuilds/darwin-arm64/spawn-helper']:
            run('/usr/bin/codesign','--force','--sign','-',str(binary))
        run('/usr/bin/codesign','--force','--deep','--sign','-',str(app))
        run('/usr/bin/codesign','--verify','--deep','--strict',str(app))
        app.rename(output)
if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('output',type=Path)
    bundle(parser.parse_args().output.resolve())

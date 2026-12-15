#!/usr/bin/env python3
"""Create a read-only drag-to-Applications disk image of an existing signed app."""
import argparse
from pathlib import Path
import subprocess
import tempfile

def run(*args):
    subprocess.run(list(map(str,args)),check=True)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('app',type=Path)
    parser.add_argument('output',type=Path)
    args=parser.parse_args()
    app, output=args.app.resolve(), args.output.resolve()
    if not (app/'Contents/Info.plist').is_file() or output.exists() or output.suffix != '.dmg':
        parser.error('An existing .app and a fresh .dmg filename are required.')
    output.parent.mkdir(parents=True,exist_ok=True)
    run('/usr/bin/codesign','--verify','--deep','--strict',app)
    with tempfile.TemporaryDirectory(dir=output.parent) as scratch:
        folder=Path(scratch)
        content=folder/'image'
        content.mkdir()
        run('/usr/bin/ditto',app,content/app.name)
        (content/'Applications').symlink_to('/Applications',target_is_directory=True)
        for name in ('LICENSE.txt','THIRD_PARTY_NOTICES.md','THIRD-PARTY-SOURCES.md','README.md','README-MACOS.md','MACOS-TESTING.md','MACOS-NOTICES.md','NOTICE.md','TESTING.md'):
            src=app/'Contents/Resources/app'/name
            run('/bin/cp',src,content/name)
        staged=folder/'release.dmg'
        run('/usr/bin/hdiutil','create','-quiet','-volname','Ester Studio for macOS','-fs','HFS+','-format','UDZO','-srcfolder',content,staged)
        run('/usr/bin/hdiutil','verify',staged)
        staged.rename(output)
if __name__=='__main__':
    main()

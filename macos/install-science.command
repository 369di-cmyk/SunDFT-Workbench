#!/bin/bash
set -euo pipefail
umask 077
[ "$(uname -sm)" = "Darwin arm64" ] || { echo "Apple Silicon macOS required." >&2; exit 1; }
here="$(cd "$(dirname "$0")" && pwd -P)"
base="${ESTER_MACOS_SUPPORT_DIR:-$HOME/Library/Application Support/Ester Studio macOS}"
[[ "$base" = /* ]] || { echo "An absolute application support directory is required." >&2; exit 1; }
mkdir -p "$base"
digest="$(/usr/bin/shasum -a 256 "$here/science-osx-arm64.lock" | cut -c1-12)"
prefix="$base/science-$digest"
guard="$base/.install-$digest"
mkdir "$guard" || { echo "Another installation is in progress. If an earlier installation was interrupted, close it and remove $guard before retrying." >&2; exit 1; }
trap 'rmdir "$guard"' EXIT
if [ ! -f "$prefix/.ester-ready.json" ]; then
  bootstrap="$base/micromamba-2.10.0"
  if [ ! -f "$bootstrap.tar.bz2" ] || ! echo "acef4eaab19ec2174ad5a449e5aad981ca326270db819502ff096a92fc31caa6  $bootstrap.tar.bz2" | /usr/bin/shasum -a 256 -c - >/dev/null; then
    /usr/bin/curl -fLsS --retry 3 -o "$bootstrap.tar.bz2.part" https://conda.anaconda.org/conda-forge/osx-arm64/micromamba-2.10.0-0.tar.bz2
    echo "acef4eaab19ec2174ad5a449e5aad981ca326270db819502ff096a92fc31caa6  $bootstrap.tar.bz2.part" | /usr/bin/shasum -a 256 -c -
    mv "$bootstrap.tar.bz2.part" "$bootstrap.tar.bz2"
  fi
  /usr/bin/tar -xOf "$bootstrap.tar.bz2" bin/micromamba > "$bootstrap.tmp"
  chmod 700 "$bootstrap.tmp"
  mv "$bootstrap.tmp" "$bootstrap"
  if [ -f "$prefix/conda-meta/history" ]; then action=install; else action=create; fi
  MAMBA_ROOT_PREFIX="$base/package-cache" "$bootstrap" "$action" -y --no-rc --always-copy -p "$prefix" --file "$here/science-osx-arm64.lock"
fi
"$prefix/bin/python3.12" -I -B "$here/prepare-science.py"

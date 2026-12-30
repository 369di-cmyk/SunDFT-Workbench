# 构建和复测 Apple Silicon 版

上游作者 Zixuan Zhang。SUNDI 维护非官方整合版 2.2.7-workbench.2。以下命令从源码根目录运行。需要 Apple Silicon Mac、Xcode Command Line Tools、带 npm 的 Node.js（本次 24.22.3）、Python 3 和网络。

发行的完整源码 ZIP 已包含 `third-party/`。Git 仓库将上游的大型第三方材料保存于完整源码附件中。Git 克隆后可以运行以下命令恢复。它会校验官方压缩包的 SHA-256，再逐个提取对应文件。2.2.7 的轻量源码包依照原作者说明，配合 2.2.3 完整包中的第三方对应源码使用。离线恢复时在下方命令后加 `--archive /path/to/Ester-Studio-v2.2.7-app-source.zip --corresponding-archive /path/to/Ester-Studio-v2.2.3-source-code.zip`。目录已存在时只校验本地文件，发现差异会停止。详见 [原作者说明](THIRD-PARTY-SOURCES.md)。

```sh
python3 macos/restore-third-party.py
```

## 构建应用

```sh
npm ci
npm run prepare:desktop
npm run build
python3 macos/package.py "release/Ester Studio 电化学计算工作站.app"
```

指定一个全新的输出路径。打包器使用官方 Electron darwin-arm64、编译项目写锁辅助程序、嵌入原版协议、第三方声明和应用资源，然后用 macOS codesign 进行本地临时签名和完整性验证。构建 DMG 时请先运行同目录的打包脚本。

```sh
python3 macos/make-dmg.py "release/Ester Studio 电化学计算工作站.app" "release/Ester-Studio-2.2.7-workbench.2-arm64.dmg"
```

## 重做功能验收

界面测试使用临时的用户配置目录和水分子 XYZ，运行打包好的应用并实际写入、读回工程和 PNG。测试结束后清理该临时目录。

```sh
node macos/test-owner-retry.cjs
node macos/test-226.mjs
node macos/test-weight-transfer.cjs "release/Ester Studio 电化学计算工作站.app/Contents/Resources/app"
node macos/test-ui.cjs "release/Ester Studio 电化学计算工作站.app"
node macos/test-227.cjs
node macos/test-ui-227.cjs "release/Ester Studio 电化学计算工作站.app"
node macos/test-mac-shell.cjs "release/Ester Studio 电化学计算工作站.app"
node macos/test-inputs.cjs
```

需要科学功能时，在应用菜单安装科学环境，或运行下面的安装器。可预先设置环境变量 `ESTER_MACOS_SUPPORT_DIR` 指向一个专用的绝对目录。直接从源码运行的写锁测试需要已编译的辅助程序，下面的命令使用应用内已经编译的副本。

```sh
bash macos/install-science.command
APP_RES="release/Ester Studio 电化学计算工作站.app/Contents/Resources/app"
node macos/test-science.cjs "$APP_RES"
SCIENCE_PY=$(node -e 'process.stdout.write(require("./desktop/macos-runtime.cjs").chemistry(process.cwd()).executable)')
SCI_PY="$SCIENCE_PY" node macos/test-226.mjs
"$SCIENCE_PY" -B macos/test-cell-227.py "release/Ester Studio 电化学计算工作站.app"
node -e 'const r=require("./desktop/macos-runtime.cjs");process.stdout.write(JSON.stringify({...r.xtb(),...r.resident()}))' | "$SCIENCE_PY" -B macos/test-pes.py .
```

已经自行安装并获授权使用 ORCA 的用户可以检查本地执行器，同时检验生成器、求解和输出回读。

```sh
node macos/test-orca.cjs /absolute/path/to/orca
node macos/test-227.cjs /absolute/path/to/orca
node macos/test-inputs.cjs /absolute/path/to/orca
```

上游源码的提交、归档地址和 SHA-256 见版本记录。上游原始文件清单为 `source-export-manifest.json`，主要产品及第三方构建说明见 `BUILDING.md`。当前 Mac 工作树和完整源码附件使用根目录的原版协议。每周上游检查只读取发布状态；有新版本时，需要在 Mac 上重新构建、复测后发布。[上游基线](macos/upstream.json) · [功能验收表](MACOS-TESTING.md)

## 电化学计算工作站（VASP 工作区）测试

使用 Python 3.11 或更新版本构建 Windows ZIP。Windows 版复用 SHA-256 固定的官方运行组件。
```sh
npm test
ELECTROCHEM_EXE="$PWD/release/Ester Studio 电化学计算工作站.app/Contents/MacOS/Ester Studio" node tests/desktop.cjs
python3 scripts/package.py win32-x64
```

在 Mac 上配置好科学环境后，可将已安装的 science-* 目录通过 ESTER_TEST_SCIENCE_DIR 交给桌面测试，以运行原版 Miller 切面。ELECTROCHEM_EXPORT_EVIDENCE 指定 GUI 导出目录。使用装有 ASE 3.30.0 和 openpyxl 3.1.5 的 Python 执行 tests/independent.py --exports 并传入该目录，即可独立核对 POSCAR 和表格数值。

Mac 的 NET 安装清单位于 `desktop/packaging/net-mac-recipe.json`。其 PyPI 原生组件的地址与 SHA-256 位于 `macos/net-wheels-arm64.json`。要重新生成清单，把所列 wheel 原样下载到同一个目录，然后从源码根目录运行 `python3 macos/build-net-inventory.py /path/to/wheels`。运行时安装器另行核对压缩包和实际安装文件。

## PET-MAD 变晶与色散复测

先在「全局设置 → 神经网络势」安装 PET-MAD 1.6 S。将下方两个目录替换为同一套 Mac 用户数据中的模型环境和权重目录。默认复测水分子和二维碳层。要另测 XS 和 ORB，需先安装对应权重，在命令末尾依次追加 `pet-mad-1.6-s pet-mad-1.6-xs orb-v3-omat`。

```sh
node macos/test-net-227.cjs "release/Ester Studio 电化学计算工作站.app" "/path/to/net-runtime" "/path/to/net-models"
```

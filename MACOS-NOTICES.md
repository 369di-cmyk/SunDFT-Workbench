# Ester Studio for macOS · 第三方材料

Ester Studio 原作者为 Zixuan Zhang，版权所有 © 2026。SUNDI（GitHub @369di-cmyk）维护非官方 macOS 移植。应用本身和移植更改沿用根目录的 LICENSE.txt。第三方作品的权利人和授权条件见各组件声明。[上游 2.1.4](https://github.com/Ahey1/Ester-Studio/releases/tag/v2.1.4)

发行包保留了上游完整的 licenses/ 目录，包括结构数据、字体、2D/3D 编辑器、可视化和科学方法的来源。源码包保留原有第三方对应源码、补丁及构建材料。请按研究实际用途引用上游软件、本移植版本及使用的方法。文献导出功能保留在主菜单。

应用外壳采用 Electron 44.7.0 的官方 darwin-arm64 发行物。Contents/Resources/LICENSE 和 LICENSES.chromium.html 来自本次使用的 Mac 发行物。Chromium 与 FFmpeg 的源代码修订和构建配置由对应 Electron 标签中的 DEPS 与构建文件确定。Electron Framework 中的动态库可按各自许可替换，替换后可对本地副本重新签名。[Electron 源码与构建文件](https://github.com/electron/electron/tree/v44.7.0) · [对应 Electron 二进制](https://github.com/electron/electron/releases/tag/v44.7.0)

node-pty、ssh2 及其运行时依赖保留各自的包内许可。软件使用的 npm 版本、完整性摘要及获取地址见 package-lock.json。node-pty 的 Mac 原生模块采用相同版本 npm 包内的 arm64 预编译文件。[node-pty 源码](https://github.com/microsoft/node-pty/tree/1.1.0) · [ssh2 源码](https://github.com/mscdex/ssh2/tree/v1.17.0)

用户选择安装科学计算环境后，安装器直接从 conda-forge 获取 macos/science-osx-arm64.lock 中列出的软件包。每个条目均指定来源及 SHA-256。包的许可和构建来源随各自发行物提供。该环境使用 conda-forge 的标准 xTB 6.8.0。Gaussian、ORCA 和 Multiwfn 须由有权使用的人另行取得。[xTB](https://github.com/grimme-lab/xtb) · [conda-forge](https://conda-forge.org/)

本版 Electron 44.7.0 固定 Chromium 152.0.7977.130，该 Chromium 标签固定 FFmpeg 修订 2b68d2babae73714846961fb0ee47e3b3d2e39a9。完整源码附件的 `third-party/corresponding-sources/archives/ffmpeg-2b68d2babae73714846961fb0ee47e3b3d2e39a9/` 包含该修订的源码。Darwin 构建参数与 Electron 补丁可从 Electron 标签的 `build/` 和 `patches/` 获取。[Chromium 固定版本](https://github.com/chromium/chromium/blob/152.0.7977.130/DEPS) · [Electron 对应标签](https://github.com/electron/electron/tree/v44.7.0)

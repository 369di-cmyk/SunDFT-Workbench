# Ester Studio for macOS

**2.1.4-workbench.5 · macOS 公开预览 · Apple Silicon · 非官方修改版**

Ester Studio 是 **Zixuan Zhang（Ahey1）** 开发的计算化学桌面软件。**SUNDI（@369di-cmyk）** 负责本 macOS 移植、Mac 版测试与问题反馈。底层建模软件与科学工作流来自 Ester Studio 2.1.4。[原作者与官方发行](https://github.com/Ahey1/Ester-Studio/releases/tag/v2.1.4) · [Mac 移植基线源码](https://github.com/369di-cmyk/Ester-Studio-macOS/tree/v2.1.4-macos.1)

## 安装

1. 下载本版 Apple Silicon DMG。同页的 `SHA256SUMS.txt` 提供安装包及完整源码包的 SHA-256。[下载 Mac 安装包](https://github.com/369di-cmyk/SunDFT-Workbench/releases/download/v2.1.4-workbench.5/Ester-Studio-Electrochem-2.1.4-workbench.5-macOS-arm64.dmg) · [校验清单](https://github.com/369di-cmyk/SunDFT-Workbench/releases/download/v2.1.4-workbench.5/SHA256SUMS.txt) · [本版发布说明](https://github.com/369di-cmyk/SunDFT-Workbench/releases/tag/v2.1.4-workbench.5)
2. 打开磁盘映像，把 **Ester Studio for macOS.app** 拖入「应用程序」，再从「应用程序」打开。应用采用本地临时签名，尚未取得 Apple Developer ID 签名和公证。若系统提示无法验证开发者，请先核对文件摘要和来源，再到「系统设置 → 隐私与安全性」确认打开。
3. 要使用 RDKit、xTB 或势能面计算，从屏幕顶部 **Ester Studio for macOS → 安装或检查科学计算环境…** 安装一次。首次需要联网，下载的是锁定版本的 conda-forge 包。安装成功后重新打开应用。在本次测试中，环境、包缓存和安装器合计约 1.7 GiB。
4. 在 **Settings → 界面 → 界面配色** 选择皮肤。本版在原有六套配色上新增 **鸢尾紫、琥珀铜、峡湾蓝**，可配合白天和夜间外观使用。

用户设置与科学环境保存在 `~/Library/Application Support/Ester Studio macOS/`。工程位置由用户选择。复制或备份 `.es` 工程时请保留整个工程目录，其中包括工程索引及资源。

## 可以用来做什么

在 Ester Studio 左侧打开 **电化学计算工作站**，页头副标题为 **VASP 工作区**。模块直接读取原建模区的周期结构，模型与 VASP 输入共同保存在 .es 工程。[模块使用说明](README.md) · [功能验收记录](TESTING.md)

已在 Apple M6 上验证 XYZ 导入、三维视口 PNG 导出、工程保存与重开、九套配色入口、zsh 终端、RDKit 格式转换、四种 xTB 优化、GFN2 单点与势能面、Gaussian/ORCA 输入文件生成，以及本机 ORCA 单文件运行及输出解析。每项测试的样例、通过条件、数值、可用范围和缺失功能均列入验收表。[逐项功能与测试记录](MACOS-TESTING.md)

本机 ORCA 入口位于 **File → 运行本机 ORCA 输入文件…**。依次选择已获授权安装的 `orca` 主程序、内含坐标的独立 `.inp` 和输出父目录。程序为每次计算创建新目录，保存 `.out` 和 `stderr.log`。运行时保持应用打开。外部坐标、检查点和多阶段任务所需文件须按各程序要求另行组织。

## 源码、许可与引用

发行附件 `Ester-Studio-Electrochem-2.1.4-workbench.5-source.zip` 含实际版本的产品源码、Mac 修改、依赖锁、打包和测试脚本，以及原作者随官方源码发布的第三方材料。Git 工作树中的大型上游第三方档案可按固定 SHA-256 从同一官方版本恢复。可从源码自行构建。[构建和复测](BUILDING-MACOS.md) · [第三方声明](MACOS-NOTICES.md)

本移植沿用 Zixuan Zhang 的《Ester Studio 免费源码公开许可协议》2.1.4。遵守协议可免费用于非商业目的。商业用途须事先取得原作者的书面许可。第三方组件各自遵循随附许可。公开研究成果请说明实际用途，引用官方版本，注明本修改版的名称、版本和来源，并按实际使用情况引用方法和外部软件。软件论文的引用条件见原协议第四条。[原版协议全文](LICENSE.txt) · [官方版本](https://github.com/Ahey1/Ester-Studio/releases/tag/v2.1.4)

## 反馈与后续更新

Mac 安装、界面、计算和皮肤问题请反馈给 **SUNDI**。建议附 Mac 芯片、macOS 版本、移植版本、复现步骤及可公开分享的最小样例。应用「帮助」菜单也提供反馈入口。[向 Mac 移植维护者反馈](https://github.com/369di-cmyk/SunDFT-Workbench/issues)

本项目跟踪原作者的稳定版。仓库提供每周和手动两种上游版本检查。出现新版本后，维护者复核许可与第三方变更，合并上游源码，重新构建并完成 Mac 回归测试后发布。每个 Mac 标签固定对应的上游版本和修改源码。[上游版本记录](https://github.com/Ahey1/Ester-Studio/releases) · [本版上游记录](macos/upstream.json)

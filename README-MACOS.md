# Ester Studio 电化学计算工作站 · VASP 工作区

**2.2.7-workbench.3 · Apple Silicon · 非官方修改版**

Ester Studio 是 **Zixuan Zhang（Ahey1）** 开发的计算化学桌面软件。**SUNDI（@369di-cmyk）** 负责本 macOS 移植、Mac 版测试与问题反馈。底层建模软件与科学工作流来自 Ester Studio 2.2.7。[原作者与官方发行](https://github.com/Ahey1/Ester-Studio/releases/tag/v2.2.7) · [Mac 移植基线源码](https://github.com/369di-cmyk/Ester-Studio-macOS)

## 2.2.7-workbench.3 更新

- **界面**：建模面板按片段、元素、测量、选择、冻结、编辑、计算分组；工具栏统一为一种样式，标签栏与窗口标题栏合一；浅色配色下抽查的面板、侧栏和工具栏文字对比度不低于 4.5:1。工作站侧栏收窄近一半，并修复 B 主题浅色下的停止按钮和收敛曲线颜色。
- **菜单栏**：完整的「文件 / 编辑 / 显示 / 窗口 / 帮助」菜单、常用快捷键和最近打开的文件，⌘1–7 切换模块；焦点不在画布时也能撤销和重做。
- **外观**：可跟随系统的浅色或深色，已有的选择保留。
- **窗口与访达**：重新打开时恢复窗口大小和位置；「打开方式」支持 cif、pdb、mol、sdf、extxyz、vasp、poscar、gjf、fch、fchk、es、xyz。

八套配色、原有功能入口、图标和计算代码不变。**这次只更新源码**：最新安装包仍是 [2.2.7-workbench.2](https://github.com/369di-cmyk/SunDFT-Workbench/releases/tag/v2.2.7-workbench.2)，要使用新界面请按[构建说明](BUILDING-MACOS.md)自行打包。

## 2.2.7 更新

导入常规 CIF 时可核对周期方向。周期预优化支持固定晶胞和变晶胞，变晶可选自由优化、仅调边长或固定指定轴。新增 PET-OMol-S 与 PET-MAD 1.6 S 权重的按需安装入口，改进色散设置、优化与过渡态搜索、反应路径、验频进度和 ORCA 色散能显示。工作站保留 A/B 主题和 VASP 工作区，沿用同一建模视口。

## 安装

1. 打开 `Ester-Studio-2.2.7-workbench.2-arm64.dmg`。同版本的 `SHA256SUMS.txt` 提供安装包及完整源码包的 SHA-256。[上一公开版的发布说明](https://github.com/369di-cmyk/SunDFT-Workbench/releases/tag/v2.1.4-workbench.5)
2. 打开磁盘映像，把 **Ester Studio 电化学计算工作站.app** 拖入「应用程序」，再从「应用程序」打开。应用采用本地临时签名，尚未取得 Apple Developer ID 签名和公证。若系统提示无法验证开发者，请先核对文件摘要和来源，再到「系统设置 → 隐私与安全性」确认打开。
3. 要使用 RDKit、xTB 或势能面计算，从屏幕顶部 **Ester Studio for macOS → 安装或检查科学计算环境…** 安装一次。首次需要联网，下载的是锁定版本的 conda-forge 包。安装成功后重新打开应用。在本次测试中，环境、包缓存和安装器合计约 1.7 GiB。
4. 用外观选择器切换 A「雾蓝工作台」和 B「琥珀石墨台」。

工作站设置沿用 `~/Library/Application Support/Ester Studio Design Preview/`。科学环境优先复用该目录的既有安装，首次默认与直接移植版共用 `~/Library/Application Support/Ester Studio macOS/`。工程位置由用户选择。复制或备份 `.es` 工程时请保留整个工程目录，其中包括工程索引及资源。

## 可以用来做什么

在 Ester Studio 左侧打开 **电化学计算工作站**，页头副标题为 **VASP 工作区**。模块直接读取原建模区的周期结构，模型与 VASP 输入共同保存在 .es 工程。[模块使用说明](README.md) · [功能验收记录](TESTING.md)

已在 Apple M6 上验证 XYZ 导入、三维视口 PNG 导出、工程保存与重开、配色切换与重开恢复、zsh 终端、RDKit 格式转换、四种 xTB 优化、GFN2 单点与势能面、Gaussian/ORCA 输入文件生成，以及本机 ORCA 单文件运行及输出解析。每项测试的样例、通过条件、数值、可用范围和缺失功能均列入验收表。[逐项功能与测试记录](MACOS-TESTING.md)

本机 ORCA 入口位于 **File → 运行本机 ORCA 输入文件…**。依次选择已获授权安装的 `orca` 主程序、内含坐标的独立 `.inp` 和输出父目录。程序为每次计算创建新目录，保存 `.out` 和 `stderr.log`。运行时保持应用打开。外部坐标、检查点和多阶段任务所需文件须按各程序要求另行组织。

## 源码、许可与引用

发行附件 `Ester-Studio-2.2.7-workbench.2-source.zip` 含实际版本的产品源码、Mac 修改、依赖锁、打包和测试脚本，以及原作者随官方源码发布的第三方材料。Git 工作树中的大型上游第三方档案可按固定 SHA-256 从 2.2.7 本体包和原作者指定的 2.2.3 第三方源码包恢复。可从源码自行构建。[构建和复测](BUILDING-MACOS.md) · [第三方声明](MACOS-NOTICES.md)

本版沿用 Zixuan Zhang 的《Ester Studio（ES）免费源码公开许可协议》1.0，适用于上游 2.2.7。允许依约免费使用、修改与免费再分发。销售软件或修改版须事先取得原作者本人书面同意。对外分发修改版或提供修改版在线软件功能时须提供对应源码，科研引用按协议第八条执行。第三方组件遵循各自许可。 [许可全文](LICENSE.txt) · [上游 2.2.7](https://github.com/Ahey1/Ester-Studio/releases/tag/v2.2.7)

## 反馈与后续更新

Mac 安装、界面、计算和皮肤问题请反馈给 **SUNDI**。建议附 Mac 芯片、macOS 版本、移植版本、复现步骤及可公开分享的最小样例。应用「帮助」菜单也提供反馈入口。[向 Mac 移植维护者反馈](https://github.com/369di-cmyk/SunDFT-Workbench/issues)

本项目跟踪原作者的稳定版。仓库提供每周和手动两种上游版本检查。出现新版本后，维护者复核许可与第三方变更，合并上游源码，重新构建并完成 Mac 回归测试后发布。每个 Mac 标签固定对应的上游版本和修改源码。[上游版本记录](https://github.com/Ahey1/Ester-Studio/releases) · [本版上游记录](macos/upstream.json)

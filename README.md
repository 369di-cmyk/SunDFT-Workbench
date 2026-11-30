# Ester Studio

**电化学计算工作站** · VASP 工作区

**2.1.4-workbench.4 · Apple Silicon · macOS 公开预览 · 非官方修改版**

在 Ester Studio 左侧选择 **电化学计算工作站**，即可进入 **VASP 工作区**。在这里准备计算输入和分析输出，结构编辑使用同一主窗口内的建模和高级建模模块。

Ester Studio 原作者为 **Zixuan Zhang（Ahey1）**。**SUNDI（369di-cmyk）** 负责 macOS 移植、新增的电化学计算工作站模块及反馈。此版基于原作者 2.1.4 和 macOS 移植 2.1.4-macos.1，沿用原作者的《Ester Studio 免费源码公开许可协议》2.1.4。商业使用须事先得到原作者书面许可。[上游版本](https://github.com/Ahey1/Ester-Studio/releases/tag/v2.1.4) · [macOS 移植基线](https://github.com/369di-cmyk/Ester-Studio-macOS/tree/v2.1.4-macos.1) · [协议全文](LICENSE.txt) · [署名与引用](NOTICE.md)

## 在 Mac 上打开

1. 在版本页下载 Apple Silicon 的 DMG。需要自行构建时，请下载同页文件名以 `-source.zip` 结尾的完整源码包，内含配套的上游第三方材料。[版本说明与全部附件](https://github.com/369di-cmyk/SunDFT-Workbench/releases/tag/v2.1.4-workbench.4) · [下载 Mac 安装包](https://github.com/369di-cmyk/SunDFT-Workbench/releases/download/v2.1.4-workbench.4/Ester-Studio-Electrochem-2.1.4-workbench.4-macOS-arm64.dmg) · [下载完整源码](https://github.com/369di-cmyk/SunDFT-Workbench/releases/download/v2.1.4-workbench.4/Ester-Studio-Electrochem-2.1.4-workbench.4-source.zip)
2. 打开 DMG，将 **Ester Studio for macOS.app** 拖入「应用程序」。本版使用本地临时签名，尚未取得 Apple 公证。若系统要求确认，请先用 `shasum -a 256` 核对所下载文件，再按 Mac 安装说明打开。[SHA-256 校验清单](https://github.com/369di-cmyk/SunDFT-Workbench/releases/download/v2.1.4-workbench.4/SHA256SUMS.txt) · [Mac 安装与科学环境](README-MACOS.md)
3. 首次启动请阅读原作者许可并确认计算资源。已有的 `.es` 工程可从「File → 打开项目」继续使用。此前独立工作台保存的 `.sundft.json` 可从电化学计算工作站导入。

![Ester Studio 中的电化学计算工作站，显示 VASP 工作区和当前结构的输入准备情况](https://github.com/369di-cmyk/SunDFT-Workbench/releases/download/v2.1.4-workbench.4/workbench-overview.png)

## 从结构到计算输入

1. 在 **电化学计算工作站 → 导入文件** 读取 POSCAR、INCAR、KPOINTS 或已有计算输出。概览列出材料组成、原子数、体积、k 点网格及四个输入的准备情况。导入本地 POTCAR 时仅保存势元数据。
2. 点击概览的 **在 Ester Studio 中建模**，进入原作者的三维视口。**高级建模 → 周期建模** 提供赋予或编辑晶胞、扩晶胞、按 Miller 指数切面和设置真空。已有薄层可直接设置总真空间距。原建模区可点选或框选冻结整个原子。「VASP 方向约束」可对选区、底层或全部原子设置沿 a、b、c 的可动方向。
3. 切回工作站，选择 **模型与输入 → 用当前模型更新 POSCAR**。派生模型沿用 Ester Studio 的文档关系，更新几何会保留现有计算参数和 k 点设置。已映射的逐原子参数会按新原子顺序重排。如需为另一种材料准备输入，使用 **从当前模型新建计算输入**。有限分子可先在原建模区的 **赋予/编辑晶胞** 中设置周期盒和每侧留白。
4. 在 **输入体检** 编辑或比较 INCAR，在 **工作流** 配置计算阶段、Slurm 目录或 NEB 图像，在 **结果分析** 从已有输出导出数据表和曲线。实际 VASP 求解使用自行配置的授权环境。
5. 从主程序 **File → 保存项目** 保存整份 .es 工程。重开可恢复模型、计算输入、原文和资源参数。结果曲线需重新导入相应输出。工程文件名采用英文、数字和简单标点，项目显示名与父目录支持中文。
6. **导出项目** 生成 .electrochem.json 便携文件。以前版本创建的 .sundft.json 和 .es 工程可继续打开。

主程序的日间和夜间主题同步到工作站。窄窗口可以使用页签选择器。

## 对应源码与复测

本次发行对应的完整源码附件为 **Ester-Studio-Electrochem-2.1.4-workbench.4-source.zip**。源码含完整 Ester Studio 产品树、原有科学模块、电化学计算工作站、依赖锁、两类打包脚本及上游第三方源码材料。Mac 科学环境按锁文件另行安装。Windows 构建脚本从 SHA-256 固定的官方 Windows 发行包组装预览版本。[构建说明](BUILDING-MACOS.md) · [分项验收与边界](TESTING.md) · [原 Mac 功能验收](MACOS-TESTING.md) · [Slurm 助手](CLUSTER.md)

在 Apple M6、macOS 27.2.1 上，43 项科学内核回归全部通过。使用打包后的应用将 6 原子的 RuO₂ 扩成 12 原子、把已有薄层的总真空间距调为 15 Å，并将底层 6 个原子设为仅沿 c 移动。重新打开工程后核对了结构和保留的 540 eV 截断能。真实授权 VASP 求解、生产 Slurm 集群提交和 Intel Mac 仍待验证。[逐项验收、已知限制与测试方法](TESTING.md)

GitHub Actions 也已在独立的 macOS 和 Windows x64 环境完成构建，并用打包后的桌面程序打开工程、检查 VASP 模块、重开工程和复读导出数据。Mac 任务另行挂载 DMG 并验证签名。本次公开下载提供 Apple Silicon 安装包。[查看两平台测试记录](https://github.com/369di-cmyk/SunDFT-Workbench/actions/runs/46367588029)

安装、界面、输入文件与兼容性问题请发给本修改版维护者 SUNDI，附软件版本、操作系统与可分享的复现步骤。项目保留了上游稳定版检查流程。[反馈给 SUNDI](https://github.com/369di-cmyk/SunDFT-Workbench/issues)

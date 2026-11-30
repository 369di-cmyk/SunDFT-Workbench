# Ester Studio

**电化学计算工作站** · VASP 工作区

**2.1.4-workbench.5 · Apple Silicon · macOS 公开预览 · 非官方修改版**

在 Ester Studio 左侧选择 **电化学计算工作站**，即可进入 **VASP 工作区**。在这里准备计算输入和分析输出，结构编辑使用同一主窗口内的建模和高级建模模块。

Ester Studio 原作者为 **Zixuan Zhang（Ahey1）**。**SUNDI（369di-cmyk）** 负责 macOS 移植、新增的电化学计算工作站模块及反馈。此版基于原作者 2.1.4 和 macOS 移植 2.1.4-macos.1，沿用原作者的《Ester Studio 免费源码公开许可协议》2.1.4。商业使用须事先得到原作者书面许可。[上游版本](https://github.com/Ahey1/Ester-Studio/releases/tag/v2.1.4) · [macOS 移植基线](https://github.com/369di-cmyk/Ester-Studio-macOS/tree/v2.1.4-macos.1) · [协议全文](LICENSE.txt) · [署名与引用](NOTICE.md)

## 在 Mac 上打开

下载 Apple Silicon 安装包，打开 DMG，将 **Ester Studio for macOS** 拖入「应用程序」。发布页附完整对应源码、校验清单和三张实机截图。[下载 Mac 安装包](https://github.com/369di-cmyk/SunDFT-Workbench/releases/download/v2.1.4-workbench.5/Ester-Studio-Electrochem-2.1.4-workbench.5-macOS-arm64.dmg) · [完整源码](https://github.com/369di-cmyk/SunDFT-Workbench/releases/download/v2.1.4-workbench.5/Ester-Studio-Electrochem-2.1.4-workbench.5-source.zip) · [SHA-256 清单](https://github.com/369di-cmyk/SunDFT-Workbench/releases/download/v2.1.4-workbench.5/SHA256SUMS.txt) · [本版更新说明](https://github.com/369di-cmyk/SunDFT-Workbench/releases/tag/v2.1.4-workbench.5) · [安装与科学环境](README-MACOS.md)

## 晶体数据库、计算目录与收敛监控

- 从项目概览选择 **晶体数据库**，或打开 **资料与参数手册**。可用 Materials Project、COD、CCDC Access Structures、NOMAD 和 ICSD 的官方入口查找结构，链接在系统浏览器中打开。请在各站核对数据版本、实验或计算来源及引用要求。
- 在 **工作流** 选择所需计算序列，再到 **目录与监控 → 新建计算目录** 选择新的磁盘位置。程序写入相应阶段的 INCAR、现有结构与 k 点、Slurm 提交脚本和交接说明。依赖上游结果的文件按步骤说明补齐。
- **选择已有目录** 可打开单个计算文件夹，也可向下发现嵌套的算例及 NEB 图像。切换算例后可按文件名筛选，按输入、运行记录、结构与轨迹、电子结构与续算等类别查看。**保存分类副本** 将该级普通文件写入新目录。默认跳过超过 32 MiB 的文件，可勾选包含大文件。原算例及原文件名保留，已有目的目录会提示另选。
- **收敛监控** 每 3 秒检查所选目录的 OSZICAR 和 OUTCAR，也支持暂停和立即读取。电子停止标记、离子停止标记和程序结束标记分别显示，可切换离子步自由能、电子步能量变化和带步号的完整力块最大原子力曲线。可读取本机和已挂载的集群目录。大日志按最近片段读取，图中最多显示 80 步，尚未写完的行留到下一次刷新。[VASP 电子停止条件](https://vasp.at/wiki/EDIFF) · [离子停止条件](https://vasp.at/wiki/EDIFFG) · [OSZICAR 字段](https://vasp.at/wiki/OSZICAR)

![Ester Studio 计算目录和收敛监控，曲线使用演示日志](https://github.com/369di-cmyk/SunDFT-Workbench/releases/download/v2.1.4-workbench.5/vasp-convergence.png)

[查看计算目录树](https://github.com/369di-cmyk/SunDFT-Workbench/releases/download/v2.1.4-workbench.5/vasp-folders.png) · [查看晶体数据库界面](https://github.com/369di-cmyk/SunDFT-Workbench/releases/download/v2.1.4-workbench.5/crystal-databases.png)

## 从结构到计算输入

1. 在 **电化学计算工作站 → 导入文件** 读取 POSCAR、INCAR、KPOINTS 或已有计算输出。概览列出材料组成、原子数、体积、k 点网格及四个输入的准备情况。导入本地 POTCAR 时仅保存势元数据。
2. 点击概览的 **在 Ester Studio 中建模**，进入原作者的三维视口。**高级建模 → 周期建模** 提供赋予或编辑晶胞、扩晶胞、按 Miller 指数切面和设置真空。已有薄层可直接设置总真空间距。原建模区可点选或框选冻结整个原子。「VASP 方向约束」可对选区、底层或全部原子设置沿 a、b、c 的可动方向。
3. 切回工作站，选择 **模型与输入 → 用当前模型更新 POSCAR**。派生模型沿用 Ester Studio 的文档关系，更新几何会保留现有计算参数和 k 点设置。已映射的逐原子参数会按新原子顺序重排。如需为另一种材料准备输入，使用 **从当前模型新建计算输入**。有限分子可先在原建模区的 **赋予/编辑晶胞** 中设置周期盒和每侧留白。
4. 在 **输入体检** 编辑或比较 INCAR，在 **工作流** 配置计算阶段、Slurm 目录或 NEB 图像，在 **结果分析** 从已有输出导出数据表和曲线。实际 VASP 求解使用自行配置的授权环境。
5. 从主程序 **File → 保存项目** 保存整份 .es 工程。重开可恢复模型、计算输入、原文和资源参数。结果曲线需重新导入相应输出。工程文件名采用英文、数字和简单标点，项目显示名与父目录支持中文。
6. **导出项目** 生成 .electrochem.json 便携文件。以前版本创建的 .sundft.json 和 .es 工程可继续打开。

主程序的日间和夜间主题同步到工作站。窄窗口可以使用页签选择器。

## 对应源码与复测

本版源码附件含完整 Ester Studio 产品树、原有科学模块、电化学计算工作站、依赖锁、两类打包脚本及上游第三方源码材料。Mac 科学环境按锁文件另行安装。Windows 构建脚本从 SHA-256 固定的官方 Windows 发行包组装预览版本。[下载对应源码](https://github.com/369di-cmyk/SunDFT-Workbench/releases/download/v2.1.4-workbench.5/Ester-Studio-Electrochem-2.1.4-workbench.5-source.zip) · [构建说明](BUILDING-MACOS.md) · [分项验收与边界](TESTING.md) · [原 Mac 功能验收](MACOS-TESTING.md) · [Slurm 助手](CLUSTER.md)

在 Apple M6、macOS 27.2.1 上通过了 52 项自动测试，其中 9 项覆盖新目录与监控功能。桌面程序测试使用真实文件夹追加、截断和重读日志。ASE 公开算例的自由能与最大原子力经过独立核对。原建模区的回归测试将 6 原子的 RuO₂ 扩成 12 原子，把薄层的总真空间距调为 15 Å，并将底层 6 个原子设为仅沿 c 移动。真实授权 VASP 求解、生产 Slurm 集群提交和 Intel Mac 仍待验证。[逐项验收、已知限制与测试方法](TESTING.md)

本版已通过 GitHub 独立 macOS 和 Windows x64 环境的构建、打包、52 项自动测试和桌面工程保存重开测试。macOS 任务另行挂载了 DMG 并验证应用签名。[本版双平台测试](https://github.com/369di-cmyk/SunDFT-Workbench/actions/runs/46429115468)

安装、界面、输入文件与兼容性问题请发给本修改版维护者 SUNDI，附软件版本、操作系统与可分享的复现步骤。项目保留了上游稳定版检查流程。[反馈给 SUNDI](https://github.com/369di-cmyk/SunDFT-Workbench/issues)

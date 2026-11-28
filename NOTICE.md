# 原作、许可与科研引用

**SunDFT Workbench 0.1.0 是非官方修改版。** Ester Studio 原作者为 Zixuan Zhang（Ahey1）。SUNDI（GitHub 账号 369di-cmyk）借助 AI 开发本工作台并维护本项目。问题请提交到本仓库。原始版权和非商业许可全文随发行包提供。[原作者许可证](LICENSE.txt) · [本项目反馈](https://github.com/369di-cmyk/SunDFT-Workbench/issues)

本项目从 Ester Studio for macOS 2.1.4-macos.1 取用周期几何源码，原始版本为 Ester Studio 2.1.4。对应的 TypeScript 源码放在 upstream 目录，参与发布的几何函数与生成脚本均可检查；文件读取、规则、结构及后处理页面、桌面外壳、教学算例和打包脚本由本项目组织开发。[原作 2.1.4](https://github.com/Ahey1/Ester-Studio/releases/tag/v2.1.4) · [macOS 移植底座](https://github.com/369di-cmyk/Ester-Studio-macOS/tree/v2.1.4-macos.1) · [本版本完整源码](https://github.com/369di-cmyk/SunDFT-Workbench/tree/v0.1.0)

科研成果中请说明实际使用的软件、用途与版本，并引用 Ester Studio 官方仓库或对应发布页及本版本来源。商业使用须事先取得原作者书面许可。反馈、发行差异和上游几何修改由 SUNDI 跟踪。

## 运行组件

| 组件 | 版本 | 用途与声明 |
| --- | --- | --- |
| Ester Studio 周期几何 | 2.1.4，取自 macOS 移植版 2.1.4-macos.1 | 晶格变换、晶胞参数、周期最近镜像。原许可见 LICENSE.txt |
| Electron | 44.7.0 | 桌面运行时，MIT。发行包保留 Electron 的 LICENSE 与 LICENSES.chromium.html |
| Chromium、Node.js 及 Electron 内含的第三方组件 | 以 Electron 44.7.0 官方二进制为准 | 各自许可和通知随官方运行时分发 |
| esbuild、Playwright | 见 package-lock.json | 构建与测试工具，运行时无需安装 |
| 原创合成演示 | 0.1.0 | 理想化 RuO₂ 和合成离子步日志仅供教学 |

VASP 软件及其 POTCAR 数据集由各自权利人授权，用户在其有许可的计算环境中准备。工作台导入势时只保存标题和数值元数据。软件内指向 VASP Wiki 的链接用于对照具体标签，中文解释为本项目自行撰写。[VASP Wiki](https://vasp.at/wiki/index.php/Main_Page) · [Slurm sbatch](https://slurm.schedmd.com/sbatch.html)


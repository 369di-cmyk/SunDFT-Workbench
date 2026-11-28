# SunDFT Workbench

中文离线 VASP 工作台。导入现有输入，在三维晶胞里核对约束，检查模板差异，按依赖生成 Slurm 计算目录，再把已有输出转成图和数据。可在 Apple Silicon Mac 和 Windows x64 上使用。

**非官方修改版 0.1.0。** Ester Studio 原作者 Zixuan Zhang（Ahey1）。SUNDI（369di-cmyk）基于此前的 macOS 移植版复用周期几何内核，负责本工作台和反馈。遵循原作者的免费源码公开许可协议，非商业使用须遵守原协议，商业使用须事先取得原作者书面许可。[下载发行版](https://github.com/369di-cmyk/SunDFT-Workbench/releases/tag/v0.1.0) · [署名和科研引用](NOTICE.md) · [功能与验收](TESTING.md) · [报告问题](https://github.com/369di-cmyk/SunDFT-Workbench/issues)

## 安装

- **Mac** 下载 macOS-arm64.dmg，打开并将 SunDFT Workbench 拖入“应用程序”。本版使用本地 ad-hoc 签名，未做 Apple 公证。来自互联网的首次打开可能需要在“系统设置 → 隐私与安全性”中针对该应用允许打开。支持 Apple Silicon，Electron 标注的最低系统为 macOS 13。
- **Windows** 下载 Windows-x64.zip，完整解压到一个目录，运行里面的 SunDFT Workbench.exe。请保留同目录的 DLL 与 resources。便携包未做 Authenticode 签名。
- 本机准备和分析无需 VASP 账号、云端 AI 或在线服务。需要实际计算时，由用户在有许可、有合适势文件的计算环境提交。

## 五分钟操作

1. 初次打开会显示原创的六原子金红石 RuO₂ 教学晶胞。转动晶胞，点击两原子读取最近周期像的距离，在原子表检查 T/F。边界重复显示的是同一原子的镜像。
2. 点击 **导入文件**，一起选择 INCAR、POSCAR、KPOINTS。首次导入实际输入时会清空教学输入。缺失项会在体检中显示。POTCAR 可从本地选择，仅元数据写入项目。
3. 在 **输入与体检** 查看参数解释，修改原文或单个标签。把网上模板粘贴为自定义参考，分别看语义差异与两份原文。含位置相关额外数据的 CONTCAR 可保留原文，纯几何编辑须先另存处理。
4. 在 **工作流与 Slurm** 选步骤，应用节点数、MPI 进程数、时限。导出 ZIP，各目录的“步骤说明”给出上游文件、验收条件及提交位置。变更泛函、结构、势和磁态后均需核实方法，网格与 ENCUT 仍需收敛测试。
5. 导入已有结果，在 **结果分析** 选数据或曲线，导出 CSV、TSV、XLSX、SVG、PNG 或含来源和原始绘图数据的 ZIP。**扫描与续算** 可按节点小时预算生成参数扫描目录、比较两份项目的方法指纹，或检查续算输入。

同一会话中可撤销与重做。项目输入、资源和来源原文在本机自动保存，可导出 .sundft.json 在另一台机器继续。结果文件在内存中解析，重开项目后重新导入。每个结果文件上限 48 MiB，体数据首个网格最多 400 万点。内置演示没有物理收敛或材料性质的含义。

## 从源码运行与构建

Node.js 24、npm、Python 3.10+。在干净目录安装开发依赖，启动任意平台桌面版：

```sh
npm ci
npm test
npm start
```

```sh
npm run build:geometry
python3 scripts/package.py darwin-arm64
python3 scripts/package.py win32-x64
```

打包脚本校验官方 Electron 的固定 SHA-256。macOS 打包需要 macOS 及命令行工具，Windows 便携包可跨平台打包。Linux 上开发启动需安装 Electron 的系统图形依赖。GitHub Actions 提供桌面回归，测试代码和实际验收范围见 TESTING.md。


工作流页面也可导出 Python 集群助手，供已配置的 OpenSSH / Slurm 环境使用。可用命令、作业记录与恢复步骤见 [集群操作](CLUSTER.md)。

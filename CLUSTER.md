# 使用已经授权的 Slurm 集群

在 Ester Studio 左侧打开 **电化学计算工作站**，从 **VASP 工作区 → 工作流** 生成各计算阶段的脚本、输入和交接说明。用户可以在集群登录节点直接运行 sbatch，也可以用源码中的 scripts/slurm_job.py 管理已准备好的目录。该辅助工具按项目目录记录作业编号，使用已有 OpenSSH 配置和 Slurm 命令。当前发行的验证覆盖本地替身和异常分支；实际机房的 OpenSSH、MPI 和计费系统需在该机房验收。

1. 解压工作流 ZIP，在自己的集群加载匹配的 VASP/MPI 模块，补齐许可内的 POTCAR。DOS 或能带还要按目录说明放入已经过验收的结构、CHGCAR 和合适的 KPOINTS。
2. 把准备好的目录通过自己的文件传输方式放到集群。工具支持通过已经配置并验证过的 SSH 别名连接。用同一阶段目录进行提交、查询与取回。

```sh
python3 scripts/slurm_job.py submit /scratch/mycase/01_relax --ssh my-cluster
python3 scripts/slurm_job.py status /scratch/mycase/01_relax --ssh my-cluster
python3 scripts/slurm_job.py pull /scratch/mycase/01_relax --ssh my-cluster --out relax-results.zip
```

在登录节点本机运行时去掉 --ssh。远端需要 Python 3.8+、sbatch、squeue、sacct 和 scancel。使用系统 SSH 既有认证，连接批处理模式不会请求或保存密码。

同一目录再次 submit 会返回已有作业编号。若连接在调度器接收任务后中断，保留 .sundft-job.json，并用记录中的唯一作业名在 squeue 或 sacct 核对。确认编号后用 adopt 恢复记录；工具会核对调度账本登记的作业编号和名称。

```sh
python3 scripts/slurm_job.py adopt /scratch/mycase/01_relax --ssh my-cluster --job 12345
python3 scripts/slurm_job.py cancel /scratch/mycase/01_relax --ssh my-cluster
```

cancel 对该目录已记录的作业调用 scancel。结果 ZIP 包含目录中存在的 OSZICAR、OUTCAR、CONTCAR、EIGENVAL、DOSCAR、ACF.dat，总大小上限 48 MiB。CHGCAR 等大文件需使用原有传输客户端。每个目录只对应一次提交，准备新的独立运行时创建新目录。调度状态 COMPLETED 需要另行核实电子收敛、离子收敛和物理结果。[Slurm sbatch](https://slurm.schedmd.com/sbatch.html) · [Slurm sacct](https://slurm.schedmd.com/sacct.html)

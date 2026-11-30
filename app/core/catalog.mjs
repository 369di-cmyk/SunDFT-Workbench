const rows = [
  [
    "ENCUT",
    "截断能",
    "平面波动能上限，单位 eV。对照本组势的最大 ENMAX，并对目标物理量做截断能收敛测试。",
  ],
  [
    "EDIFF",
    "电子收敛",
    "每个电子步检查总能与能带能量变化，单位 eV。数值越小要求越严格。",
  ],
  [
    "EDIFFG",
    "离子停止条件",
    "负值检查每个原子的力范数，单位 eV/Å；正值检查相邻离子步能量变化，单位 eV；零表示运行至 NSW。",
  ],
  [
    "IBRION",
    "离子算法",
    "−1 固定离子，0 分子动力学，1 准牛顿，2 共轭梯度。算法应与任务相符。",
  ],
  [
    "NSW",
    "离子步上限",
    "结构弛豫或动力学允许的最大步数。达到上限本身不能证明力已收敛。",
  ],
  [
    "ISIF",
    "晶胞自由度",
    "2 常用于固定晶胞弛豫原子；3 同时放开晶胞形状、体积与原子。带真空的表面需核实自由度。",
  ],
  [
    "ISMEAR",
    "占据方法",
    "0 为 Gaussian 展宽；−5 为带 Blöchl 修正的四面体积分，需要合适的 k 点。",
  ],
  [
    "SIGMA",
    "展宽宽度",
    "以 eV 给出电子占据展宽，结合金属或绝缘体、k 网格和目标检查。",
  ],
  [
    "PREC",
    "精度预设",
    "控制 FFT 网格等数值设置，比较不同结构的能量时应保持一致。",
  ],
  [
    "ISPIN",
    "自旋极化",
    "1 为非自旋极化，2 为共线自旋极化。磁性体系需检查初态与最终磁矩。",
  ],
  [
    "MAGMOM",
    "初始磁矩",
    "按 POSCAR 原子顺序给初始磁矩，可写 N*值。非共线模式每个原子需要三个分量。",
  ],
  [
    "LNONCOLLINEAR",
    "非共线自旋",
    "允许矢量磁矩，需对应二进制、三分量 MAGMOM 与兼容设置。",
  ],
  ["LSORBIT", "自旋轨道耦合", "启用 SOC，涉及非共线计算和 vasp_ncl。"],
  [
    "LREAL",
    "实空间投影",
    "影响 PAW 投影精度和耗时。跨体系作能量差时需核实设置一致。",
  ],
  [
    "LASPH",
    "非球形校正",
    "包含 PAW 球内密度梯度的非球形贡献，对过渡金属等体系可能重要。",
  ],
  [
    "NELM",
    "电子步上限",
    "每个离子步最多电子迭代次数。频繁打满 NELM 需要检查 SCF。",
  ],
  ["ALGO", "电子优化器", "指定电子结构求解算法，结合电子收敛行为选择。"],
  [
    "POTIM",
    "离子步长",
    "优化时控制离子更新尺度；动力学中通常为时间步长，单位 fs。",
  ],
  ["ISYM", "对称性", "控制对称操作，表面、缺陷和磁序可能降低实际对称性。"],
  [
    "ICHARG",
    "电荷初始化",
    "11 常用于读取固定 CHGCAR 的非自洽能带计算，需要兼容的上一步电荷密度。",
  ],
  [
    "ISTART",
    "轨道初始化",
    "决定是否从 WAVECAR 重新开始，必须检查文件与新算例兼容性。",
  ],
  ["LCHARG", "写出电荷", "控制 CHGCAR，后续固定电荷能带、密度分析等可能需要。"],
  ["LWAVE", "写出波函数", "控制 WAVECAR 输出，影响续算、存储和后处理。"],
  [
    "LORBIT",
    "轨道投影",
    "控制局域投影和投影输出。要分析 PDOS 时需检查投影定义。",
  ],
  [
    "NEDOS",
    "DOS 能量点数",
    "设定 DOS 能量网格的点数；能量范围和 k 点采样也影响曲线。",
  ],
  ["EMIN", "DOS 下限", "DOS 能量区间下限，单位 eV。"],
  ["EMAX", "DOS 上限", "DOS 能量区间上限，单位 eV。"],
  [
    "GGA",
    "交换关联泛函",
    "选择梯度近似。比较时还要核对所用势的数据集与其他泛函选项。",
  ],
  ["METAGGA", "元 GGA", "选择具体的 meta-GGA，先核实势和版本要求。"],
  [
    "LDAU",
    "DFT+U",
    "启用在位相互作用修正。比较不同模型时核实 U 的定义与映射。",
  ],
  ["LDAUL", "U 轨道", "每个势组对应一个轨道角动量，−1 表示该种类不加 U。"],
  [
    "LDAUU",
    "U 参数",
    "逐势种类给 U，单位 eV；必须与 POSCAR 及 POTCAR 顺序对应。",
  ],
  ["LDAUJ", "J 参数", "逐势种类给 J，单位 eV。"],
  ["LDAUTYPE", "U 形式", "选择 DFT+U 形式，例如 2 为 Dudarev。"],
  [
    "LMAXMIX",
    "电荷混合角动量",
    "决定混合及写入 CHGCAR 的在位角动量上限。读取固定电荷做 DFT+U 能带尤其要核实。",
  ],
  ["IVDW", "色散修正", "选择色散校正，吸附体系的能量比较需一致。"],
  ["LDIPOL", "偶极校正", "修正非对称 slab 的周期镜像影响；检查方向与真空。"],
  [
    "IDIPOL",
    "偶极方向",
    "1、2、3 分别沿对应晶格方向，4 用于孤立体系的三方向修正。",
  ],
  ["DIPOL", "偶极中心", "以直接坐标给出偶极矩中心。"],
  [
    "KSPACING",
    "自动 k 间距",
    "无 KPOINTS 文件时用于生成网格，单位 Å⁻¹。显式 KPOINTS 文件优先。",
  ],
  ["KPAR", "k 点并行", "把 MPI 进程分为 k 点组，需检查总进程数的整除关系。"],
  [
    "NCORE",
    "轨道并行",
    "多个核合作处理一个轨道，应匹配每个 k 点组的进程数和硬件。",
  ],
  [
    "IMAGES",
    "中间构型数",
    "NEB 两端之间的图像数。各构型的原子类型、顺序和晶胞须一致。",
  ],
  [
    "SPRING",
    "弹簧常数",
    "NEB 图像之间的弹簧设置，负值对应 nudged elastic band。",
  ],
  [
    "NELECT",
    "电子数",
    "显式总电子数改变电荷态，比较或缺陷能计算需核实电荷与修正。",
  ],
  ["IBAND", "选定能带", "部分电荷密度分析使用的能带索引。"],
  ["SYSTEM", "算例名称", "描述性标签，用于输出标题和追溯。"],
];
export const catalog = Object.fromEntries(
  rows.map(([key, title, help]) => [
    key,
    { key, title, help, url: "https://vasp.at/wiki/index.php/" + key },
  ]),
);
export const initial = {
  name: "RuO₂ · 金红石教学晶胞",
  poscar:
    "RuO2 / idealized rutile teaching cell, not relaxed\n1.0\n4.50 0 0\n0 4.50 0\n0 0 3.10\nRu O\n2 4\nSelective dynamics\nDirect\n0 0 0 F F F\n0.5 0.5 0.5 T T T\n0.305 0.305 0 T T T\n0.695 0.695 0 T T T\n0.805 0.195 0.5 T T T\n0.195 0.805 0.5 T T T\n",
  incar:
    "SYSTEM = RuO2 teaching cell\nPREC = Accurate\nENCUT = 500  # eV, test convergence\nEDIFF = 1E-6\nEDIFFG = -0.02\nIBRION = 2\nNSW = 80\nISIF = 2\nISMEAR = 0\nSIGMA = 0.05\nLREAL = .FALSE.\nLASPH = .TRUE.\nLCHARG = .TRUE.\n",
  kpoints:
    "Teaching mesh / convergence not established\n0\nGamma\n4 4 6\n0 0 0\n",
};
export const templates = {
  bulk: "ENCUT = 400\nPREC = Normal\nIBRION = 2\nNSW = 60\nISIF = 3\nEDIFF = 1E-5\n",
  surface: "IBRION = 2\nNSW = 100\nISIF = 2\nEDIFFG = -0.02\nEDIFF = 1E-6\n",
  static: "IBRION = -1\nNSW = 0\nLCHARG = .TRUE.\n",
  dos: "IBRION = -1\nNSW = 0\nLORBIT = 11\nNEDOS = 2001\n",
};

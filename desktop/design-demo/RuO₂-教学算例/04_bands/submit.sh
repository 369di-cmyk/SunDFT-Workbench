#!/usr/bin/env bash
#SBATCH --job-name=04_bands
#SBATCH --nodes=1
#SBATCH --ntasks-per-node=8
#SBATCH --ntasks=8
#SBATCH --cpus-per-task=1
#SBATCH --time=02:00:00
#SBATCH --output=slurm-%j.out
set -euo pipefail
cd "${SLURM_SUBMIT_DIR:?Please submit from the stage directory}"
export OMP_NUM_THREADS="${SLURM_CPUS_PER_TASK:-1}"
for f in INCAR POSCAR KPOINTS POTCAR; do
  [[ -s "$f" ]] || { echo "Missing $f" >&2; exit 2; }
done
[[ -s CHGCAR ]] || { echo "Missing upstream CHGCAR" >&2; exit 2; }
command -v vasp_std >/dev/null || { echo "Load the VASP module first" >&2; exit 3; }
exec srun vasp_std

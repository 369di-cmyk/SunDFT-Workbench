import type { Atom, Structure } from "../types";
import { cartesianToFractional, cross3, dot3, norm3 } from "../periodic";

export type MovableAxes = NonNullable<Atom["vaspSelectiveDynamics"]>;

/** Open a periodic slab at its largest empty interval along a reciprocal-lattice normal. */
export function periodicSlabLayers(structure: Structure, axis: 0 | 1 | 2 = 2) {
  const cell = structure.cell;
  if (!cell || !structure.atoms.length)
    throw Error("请先准备含原子的完整晶胞。");
  const other = [0, 1, 2].filter((i) => i !== axis);
  const normal = cross3(cell.vectors[other[0]], cell.vectors[other[1]]);
  const height = Math.abs(dot3(normal, cell.vectors[axis])) / norm3(normal);
  const points = structure.atoms
    .map((atom) => {
      const raw = cartesianToFractional(cell, [atom.x, atom.y, atom.z])[axis];
      return { id: atom.id!, raw, wrapped: raw - Math.floor(raw) };
    })
    .sort((a, b) => a.wrapped - b.wrapped);
  let bottom = points[0].wrapped;
  let largest = -1;
  for (let i = 0; i < points.length; i++) {
    const next = points[(i + 1) % points.length].wrapped;
    const gap = next - points[i].wrapped + (i === points.length - 1 ? 1 : 0);
    if (gap > largest + 1e-12) {
      largest = gap;
      bottom = next;
    }
  }
  const levels = points.map(({ id, raw, wrapped }) => {
    const advance = wrapped < bottom - 1e-12 ? 1 : 0;
    return {
      id,
      image: advance - Math.floor(raw),
      depth: (wrapped + advance - bottom) * height,
    };
  });
  return { height, levels };
}

export function lowerSurfaceAtoms(
  structure: Structure,
  depth: number,
): string[] {
  if (!Number.isFinite(depth) || depth < 0)
    throw Error("底层厚度须为非负有限数值。");
  return periodicSlabLayers(structure)
    .levels.filter((point) => point.depth <= depth + 1e-8)
    .map((point) => point.id);
}

/** A VASP mask can represent only subspaces spanned by axes of the target lattice. */
export function transformMovableAxes(
  flags: MovableAxes,
  basis: number[][],
): MovableAxes {
  const free = flags.flatMap((yes, axis) => (yes ? [basis[axis]] : []));
  const mapped = [0, 1, 2].map((axis) =>
    free.some(
      (row) => Math.abs(row[axis]) > 1e-9 * Math.max(...row.map(Math.abs)),
    ),
  ) as MovableAxes;
  if (mapped.filter(Boolean).length !== free.length) {
    throw Error(
      "旧的 VASP 逐轴约束无法由新晶轴表示。请先在周期建模中解除这些约束，完成变换后按新晶轴重新设置。",
    );
  }
  return mapped;
}

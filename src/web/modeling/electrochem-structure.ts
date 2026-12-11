import { electrochemModule } from "../../../package.json";
import { getFrozenAtomIds } from "../../core/modeling/graph";
import { cartesianToFractional, cellInverse } from "../../core/periodic";
import { parsePeriodicStructures } from "../../core/periodic-parsers";
import type { Structure } from "../../core/types";
import type { ModelDocument } from "../../modeling/contracts";

import type { WorkspaceDocumentEntry } from "../../modeling/workspace-registry";

export interface ModelLink {
  documentId: string;
  hash: string;
  atomIds: string[];
}
export const modelLinkKey = JSON.stringify([
  "workspace",
  "electrochem",
  "model-link-v1",
]);

export function linkedAtomOrder(
  entry: WorkspaceDocumentEntry,
  docs: readonly WorkspaceDocumentEntry[],
  link: ModelLink | undefined,
  ids: string[],
) {
  if (!link) return undefined;
  const entries = new Map(docs.map((doc) => [doc.id, doc]));
  const visited = new Set<string>();
  let current: WorkspaceDocumentEntry | undefined = entry;
  let sources: (string | undefined)[] = ids;
  while (current && current.id !== link.documentId) {
    if (visited.has(current.id) || !current.derivation) return undefined;
    visited.add(current.id);
    const mapping = new Map(
      current.derivation.atomMapping.map((row) => [row.atomId, row]),
    );
    sources = sources.map((id) => {
      const row = id ? mapping.get(id) : undefined;
      return row && (row.sourceAtomIds?.length ?? 1) === 1
        ? row.sourceAtomId
        : undefined;
    });
    current = entries.get(current.derivation.parentDocumentId);
  }
  if (!current) return undefined;
  const index = new Map(link.atomIds.map((id, i) => [id, i]));
  return sources.map((id) => (id === undefined ? -1 : (index.get(id) ?? -1)));
}
export function modelPoscar(model: ModelDocument, label: string) {
  const s = model.draft.structure;
  if (!s.atoms.length)
    throw Error("当前模型没有原子。请先在建模区建模或导入晶体。");
  if (s.periodicSource || (s.cell && !s.cell.pbc.every(Boolean)))
    throw Error("请在建模区准备完整的三维周期晶胞并核对周期轴。");
  const cell = s.cell;
  if (!cell)
    throw Error(
      "请先在高级建模的「赋予/编辑晶胞」中为分子设置周期盒，再更新 POSCAR。",
    );
  cellInverse(cell);
  const frozen = new Set(getFrozenAtomIds(model));
  const groups = new Map<string, { id: string; row: string }[]>();
  for (const atom of s.atoms) {
    const row = cartesianToFractional(cell, [atom.x, atom.y, atom.z]);
    if (!row.every(Number.isFinite)) throw Error("模型含非有限坐标。");
    const flags =
      atom.id && frozen.has(atom.id)
        ? [false, false, false]
        : (atom.vaspSelectiveDynamics ?? (atom.selectiveDynamics?.some(Boolean) ? atom.selectiveDynamics : [true, true, true]));
    if (!groups.has(atom.element)) groups.set(atom.element, []);
    groups.get(atom.element)!.push({
      id: atom.id!,
      row: [
        ...row.map((v) => Number(v.toPrecision(15)).toString()),
        ...flags.map((v) => (v ? "T" : "F")),
      ].join(" "),
    });
  }
  const name = (label || s.name).replace(/[\r\n]/g, " ");
  const ordered = [...groups.values()].flat();
  const poscar =
    [
      name,
      "1.0",
      ...cell.vectors.map((v) => v.join(" ")),
      [...groups.keys()].join(" "),
      [...groups.values()].map((rows) => rows.length).join(" "),
      "Selective dynamics",
      "Direct",
      ...ordered.map((atom) => atom.row),
    ].join("\n") + "\n";
  return { name, poscar, atomIds: ordered.map((atom) => atom.id) };
}

export function structureFromDft(poscar: string, label: string): Structure {
  const structure = parsePeriodicStructures(poscar, "POSCAR")?.[0];
  if (!structure?.cell) throw Error("当前 POSCAR 缺少有效晶胞。");
  // Workbench constraints move with atoms during slab centering. The editor's
  // own Cartesian freezes remain separate and take priority on export.
  for (const atom of structure.atoms) {
    if (atom.selectiveDynamics) {
      atom.vaspSelectiveDynamics = atom.selectiveDynamics;
      delete atom.selectiveDynamics;
    }
  }
  structure.name = label + " · " + electrochemModule.name;
  return structure;
}

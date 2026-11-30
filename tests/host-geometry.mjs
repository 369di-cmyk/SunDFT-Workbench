import { rolldown } from "rolldown";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("../src", import.meta.url));
const entry = "test:original-ester-model";
const exportsFrom = (name, file) =>
  "export {" + name + "} from " + JSON.stringify(resolve(root, file)) + ";";
const bundle = await rolldown({
  input: entry,
  platform: "node",
  plugins: [
    {
      name: "host-geometry-regression",
      resolveId(id) {
        if (id === entry) return id;
      },
      load(id) {
        if (id === entry)
          return [
            exportsFrom(
              "modelPoscar,structureFromDft,linkedAtomOrder",
              "web/modeling/electrochem-structure.ts",
            ),
            exportsFrom(
              "prepareStructureTransform",
              "core/modeling/structure-transform.ts",
            ),
            exportsFrom(
              "transformMovableAxes,lowerSurfaceAtoms",
              "core/modeling/vasp-constraints.ts",
            ),
          ].join("\n");
      },
    },
  ],
});
const { output } = await bundle.generate({ format: "es" });
await bundle.close();
const host = await import(
  "data:text/javascript;base64," +
    Buffer.from(output[0].code).toString("base64")
);
export const { lowerSurfaceAtoms, transformMovableAxes, linkedAtomOrder } =
  host;
export function hostModel(poscar) {
  return {
    id: "regression",
    revision: 0,
    draft: {
      structure: host.structureFromDft(poscar, "回归"),
      assignments: { frozenAtomIds: [], layers: [], basis: [], fragments: [] },
    },
    sharedConstraints: { frozenAtomIds: [] },
  };
}
export function hostTransform(model, edit) {
  const candidate = host.prepareStructureTransform(model, edit);
  const updated = {
    ...model,
    draft: { ...model.draft, structure: candidate.structure },
  };
  return {
    ...host.modelPoscar(updated, "回归"),
    mapping: candidate.atomMapping,
    updated,
  };
}
export const hostPoscar = (model) => host.modelPoscar(model, "回归").poscar;

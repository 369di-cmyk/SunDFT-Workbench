// Bundle the same Ester coordinates used by the model editor for the ESM tests and DFT UI.
import { fileURLToPath } from "node:url";
import { rolldown } from "rolldown";
const names =
  "cartesianToFractional,fractionalToCartesian,cellParameters,cellInverse,minimumImage,norm3,dot3,cross3";
const bundle = await rolldown({
  input: "sundft-geometry",
  plugins: [
    {
      name: "ester-periodic-exports",
      resolveId(id) {
        if (id === "sundft-geometry") return "\0sundft-geometry";
      },
      load(id) {
        if (id === "\0sundft-geometry")
          return `export {${names}} from ${JSON.stringify(fileURLToPath(new URL("../src/core/periodic.ts", import.meta.url)))}`;
      },
    },
  ],
});
try {
  await bundle.write({
    file: "app/core/lattice.mjs",
    format: "es",
    comments: { legal: false },
  });
} finally {
  await bundle.close();
}

import { dirname, resolve } from 'node:path';

export const cubeNoNetMode = 'cube-no-net';
export const cubeNoNetBridgeSource = 'desktop/packaging/no-net-bridge.cjs';
export const cubeNoNetHostBridges = ['desktop/net-model-registry.cjs', 'desktop/net-runtime.cjs'];
export const omitCubeNetApplicationMember = name =>
  name === 'desktop/net-catalog.json' || /^desktop\/chemistry\/pes_net(?:_|\.)/.test(name);

// Catalog consumers share their logic with the full product. Replace only the
// exact catalog module for this package profile, including the generated
// desktop conformer adapter. Keep type checking on the original schema.
export function cubeNoNetCatalog(root) {
  const target = resolve(root, 'desktop/net-catalog.json');
  const emptyCatalog = '\0sciyue-empty-optional-net-catalog';
  return {
    name: 'sciyue-cube-no-net-catalog',
    enforce: 'pre',
    resolveId(id, importer) {
      if (!importer || importer.startsWith('\0')) return;
      if ((id.startsWith('.') || /^[A-Za-z]:[/\\]|^\//.test(id)) && resolve(dirname(importer), id) === target)
        return emptyCatalog;
    },
    load(id) {
      if (id === emptyCatalog) return 'export default { assets: {}, methods: {} };';
    },
  };
}

export const cubeNoNetMode: 'cube-no-net';
export const cubeNoNetBridgeSource: string;
export const cubeNoNetHostBridges: readonly string[];
export function omitCubeNetApplicationMember(name: string): boolean;
export function cubeNoNetCatalog(root: string): {
  name: string;
  enforce: 'pre';
  resolveId(id: string, importer?: string): string | undefined;
  load(id: string): string | undefined;
};

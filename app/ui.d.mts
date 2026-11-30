export interface ElectrochemHost {
  initialProject?: string;
  writeProject: (json: string) => void;
  readModel: (referenceHash: string) => {
    name: string;
    poscar: string;
    documentId: string;
    atomIds: string[];
    sourceOrder?: number[];
  };
  openModel: (poscar: string, label: string, hash: string) => void;
  rememberModel: (documentId: string, atomIds: string[], hash: string) => void;
  openCurrentModel: () => void;
  save: (name: string, data: Uint8Array) => Promise<boolean>;
  openReference: (url: string) => Promise<void>;
  clusterHelper: string;
}
export function mountWorkbench(
  root: ShadowRoot,
  host: ElectrochemHost,
): () => void;

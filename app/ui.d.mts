interface RunIndex {
  runs: { path: string; hasVasp: boolean }[];
  limited: boolean;
}
interface SelectedDirectory extends RunIndex {
  token: string;
  name: string;
}
interface LogSample {
  text: string;
  header: string;
  truncated: boolean;
  size: number;
  mtime: number;
  revision: string;
}
export interface VaspDirectories {
  demo?(): Promise<SelectedDirectory>;
  choose(): Promise<SelectedDirectory | null>;
  create(
    name: string,
    files: Record<string, string>,
  ): Promise<SelectedDirectory | null>;
  scan(token: string): Promise<RunIndex>;
  inspect(
    token: string,
    relative: string,
  ): Promise<{
    files: { name: string; size: number; category: string }[];
    limited: boolean;
  }>;
  logs(
    token: string,
    relative: string,
    previous: string,
  ): Promise<{
    stamp: string;
    sample?: {
      out: LogSample | null;
      osz: LogSample | null;
      incar: LogSample | null;
    };
  }>;
  reveal(token: string, relative: string): Promise<void>;
  archive(
    token: string,
    relative: string,
    includeLarge: boolean,
  ): Promise<{ count: number; skipped: number } | null>;
  release(token: string): Promise<void>;
}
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
  directories?: VaspDirectories;
  isVisible: () => boolean;
  clusterHelper: string;
}
export function mountWorkbench(
  root: ShadowRoot,
  host: ElectrochemHost,
): () => void;

import { attachWorkbenchStyle } from "../../design-cases/design-cases";
import { electrochemModule } from "../../../package.json";
import { useLayoutEffect, useRef } from "react";
import { mountWorkbench, type ElectrochemHost } from "../../../app/ui.mjs";
import shell from "../../../app/shell.html?raw";
import icons from "../../../app/icons.svg?raw";
import styles from "../../../app/style.css?inline";
import clusterHelper from "../../../scripts/slurm_job.py?raw";
import type { ProjectUiStore } from "../../projects/ui-state";
import type { DesktopBridge } from "../../modeling/contracts";

const projectKey = JSON.stringify(["workspace", "sundft", "project-v1"]);

async function saveExport(
  bridge: DesktopBridge | undefined,
  name: string,
  data: Uint8Array,
) {
  if (
    !bridge?.beginBinaryExport ||
    !bridge.appendBinaryExport ||
    !bridge.commitBinaryExport ||
    !bridge.abortBinaryExport
  )
    throw Error("请在 Ester Studio 桌面版中导出文件。");
  const dest = await bridge.beginBinaryExport({
    name,
    extension: name.includes(".") ? name.split(".").at(-1)! : "txt",
  });
  if (!dest) return false;
  try {
    const chunk = 4 * 1024 * 1024;
    for (let offset = 0; offset < data.byteLength; offset += chunk)
      await bridge.appendBinaryExport(
        dest.token,
        data.subarray(offset, offset + chunk),
      );
    const result = await bridge.commitBinaryExport(dest.token);
    return result.written && result.bytes === data.byteLength;
  } catch (error) {
    await bridge.abortBinaryExport(dest.token).catch(() => {});
    throw error;
  }
}

interface Props extends Pick<
  ElectrochemHost,
  "readModel" | "openModel" | "rememberModel" | "openCurrentModel"
> {
  store: ProjectUiStore;
  visible: boolean;
  label: string;
  hasAtoms: boolean;
  hasCell: boolean;
}
export default function ElectrochemWorkspace(props: Props) {
  const container = useRef<HTMLDivElement>(null);
  const live = useRef(props);
  live.current = props;
  const store = props.store,
    generation = store.getGeneration();
  useLayoutEffect(() => {
    const div = container.current!;
    const root = div.shadowRoot ?? div.attachShadow({ mode: "open" });
    root.innerHTML = "<style>" + styles + "</style>" + icons + shell;
    const detachStyle = attachWorkbenchStyle(root);
    const bridge = window.sciyueDesktop;
    const cleanup = mountWorkbench(root, {
      initialProject: store.get<string | undefined>(projectKey, undefined),
      writeProject: (json) => store.set(projectKey, json, generation),
      readModel: (hash) => live.current.readModel(hash),
      openModel: (poscar, name, hash) =>
        live.current.openModel(poscar, name, hash),
      rememberModel: (id, ids, hash) =>
        live.current.rememberModel(id, ids, hash),
      openCurrentModel: () => live.current.openCurrentModel(),
      save: (name, data) => saveExport(bridge, name, data),
      openReference: async (url) => {
        if (!bridge?.openSunDftReference) throw Error("桌面资料入口不可用。");
        await bridge.openSunDftReference(url);
      },
      directories: bridge?.vaspDirectories,
      isVisible: () => live.current.visible && !document.hidden,
      clusterHelper,
    });
    return () => {
      cleanup();
      detachStyle();
      root.replaceChildren();
    };
  }, [store, generation]);
  useLayoutEffect(() => {
    const root = container.current!.shadowRoot!;
    root.getElementById("ester-model")!.textContent = props.hasAtoms
      ? "当前模型 · " + props.label
      : "建模区尚未选择含原子的模型";
    for (const id of ["from-ester", "new-from-ester"]) {
      const button = root.getElementById(id) as HTMLButtonElement;
      button.disabled = !props.hasAtoms || !props.hasCell;
    }
    (root.getElementById("current-ester") as HTMLButtonElement).hidden =
      !props.hasAtoms || props.hasCell;
  }, [props.label, props.hasAtoms, props.hasCell, generation]);
  return (
    <div
      ref={container}
      data-sundft-module=""
      aria-label={electrochemModule.name}
      style={{
        display: props.visible ? "flex" : "none",
        flex: "1 1 auto",
        minWidth: 0,
        minHeight: 0,
        width: "100%",
        height: "100%",
      }}
    />
  );
}

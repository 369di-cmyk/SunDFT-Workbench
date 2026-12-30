import { useEffect, useLayoutEffect, useState } from "react";
import { setInterfaceTheme } from "../web/interface-theme-preferences";
import aShell from "./a-shell.css?inline";
import bShell from "./b-shell.css?inline";
import aWork from "./a-work.css?inline";
import bWork from "./b-work.css?inline";
import macWork from "./mac-work.css?inline";
import "./case-palette.css";
import "./picker.css";

const cases = {
  a: { name: "雾蓝工作台", shell: aShell, work: aWork },
  b: { name: "琥珀石墨台", shell: bShell, work: bWork },
} as const;
type Choice = keyof typeof cases;
const key = "ester.design-preview.choice";
const event = "ester:design-preview-changed";
function choice(): Choice {
  const v = localStorage.getItem(key);
  return v === "a" ? "a" : "b";
}
export function attachWorkbenchStyle(root: ShadowRoot) {
  const style = document.createElement("style");
  const show = () => { style.textContent = cases[choice()].work + "\n" + macWork; };
  root.append(style);
  show();
  window.addEventListener(event, show);
  return () => {
    window.removeEventListener(event, show);
    style.remove();
  };
}
export function DesignPicker() {
  const [selected, setSelected] = useState<Choice>(choice);
  useEffect(() => {
    const sync = () => setSelected(choice());
    window.addEventListener(event, sync);
    return () => window.removeEventListener(event, sync);
  }, []);
  useLayoutEffect(() => {
    const style = document.createElement("style");
    style.id = "design-case-host-style";
    style.textContent = cases[selected].shell;
    document.head.append(style);
    localStorage.setItem(key, selected);
    document.documentElement.dataset.designCase = selected;
    setInterfaceTheme(selected === "b" ? "amber" : "slate");
    window.dispatchEvent(new Event(event));
    return () => { style.remove(); };
  }, [selected]);
  return <div className="design-switch" role="group" aria-label="工作站主题">
    {(Object.keys(cases) as Choice[]).map(id =>
      <button type="button" key={id} data-choice={id} title={cases[id].name}
        aria-label={id.toUpperCase() + " " + cases[id].name}
        aria-pressed={selected === id} onClick={() => setSelected(id)}>{id.toUpperCase()}</button>)}
  </div>;
}

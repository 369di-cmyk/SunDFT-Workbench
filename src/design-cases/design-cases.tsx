import { useLayoutEffect, useState } from "react";
import { setInterfaceTheme } from "../web/interface-theme-preferences";
import { setInterfaceParadigm } from "../web/interface-paradigm-preferences";
import aShell from "./a-shell.css?inline";
import bShell from "./b-shell.css?inline";
import aWork from "./a-work.css?inline";
import bWork from "./b-work.css?inline";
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
  const show = () => { style.textContent = cases[choice()].work; };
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
  useLayoutEffect(() => {
    const style = document.createElement("style");
    style.id = "design-case-host-style";
    style.textContent = cases[selected].shell;
    document.head.append(style);
    localStorage.setItem(key, selected);
    document.documentElement.dataset.designCase = selected;
    setInterfaceTheme(selected === "b" ? "amber" : "mixed");
    setInterfaceParadigm(selected === "b" ? "dark-studio" : "studio");
    window.dispatchEvent(new Event(event));
    return () => { style.remove(); };
  }, [selected]);
  return <header id="design-picker">
    <div className="preview-title"><b>Ester Studio</b><span>外观预览</span></div>
    <div className="case-options" role="group" aria-label="选择界面方案">
      {(Object.keys(cases) as Choice[]).map(id =>
        <button type="button" key={id} data-choice={id}
          aria-pressed={selected === id} onClick={() => setSelected(id)}>
          <i aria-hidden="true"/><span>{id.toUpperCase()} <span className="preview-name">{cases[id].name}</span></span>
        </button>
      )}
    </div>
  </header>;
}

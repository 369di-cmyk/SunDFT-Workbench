import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { writeFile } from "node:fs/promises";
import {
  Atom,
  LayoutDashboard,
  FileSliders,
  Box,
  Workflow,
  ChartNoAxesCombined,
  ScanLine,
  BookOpen,
  FolderOpen,
  ArrowLeftRight,
  Undo2,
  Redo2,
  Info,
  ChevronDown,
  ChevronRight,
  ArrowUpRight,
  Pencil,
  CircleCheck,
  Clock,
  CircleAlert,
  FileText,
  SlidersHorizontal,
  Move3d,
  Maximize2,
  Layers,
  MousePointer2,
} from "lucide-react";

const icons = {
  atom: Atom,
  home: LayoutDashboard,
  inputs: FileSliders,
  structure: Box,
  flow: Workflow,
  results: ChartNoAxesCombined,
  extras: ScanLine,
  library: BookOpen,
  folder: FolderOpen,
  exchange: ArrowLeftRight,
  undo: Undo2,
  redo: Redo2,
  info: Info,
  down: ChevronDown,
  right: ChevronRight,
  open: ArrowUpRight,
  edit: Pencil,
  check: CircleCheck,
  clock: Clock,
  alert: CircleAlert,
  file: FileText,
  settings: SlidersHorizontal,
  axes: Move3d,
  expand: Maximize2,
  layers: Layers,
  mouse: MousePointer2,
};
const symbols = Object.entries(icons).map(([id, Icon]) => {
  const svg = renderToStaticMarkup(createElement(Icon));
  return (
    '<symbol id="sun-' +
    id +
    '" viewBox="0 0 24 24">' +
    svg.slice(svg.indexOf(">") + 1, svg.lastIndexOf("</svg>")) +
    "</symbol>"
  );
});
await writeFile(
  new URL("../app/icons.svg", import.meta.url),
  '<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" width="0" height="0" style="position:absolute;overflow:hidden">' +
    symbols.join("") +
    "</svg>\n",
);

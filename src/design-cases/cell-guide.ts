import { useMemo, useSyncExternalStore } from "react";
import type { DisplaySettings } from "../modeling/contracts";
import { DEFAULT_CELL_STYLE } from "../web/modeling/render/display-settings";

const previewEvent = "ester:design-preview-changed";
const sandCellStyle = { ...DEFAULT_CELL_STYLE, color: "#9d8a73" };

function subscribe(refresh: () => void) {
  window.addEventListener(previewEvent, refresh);
  return () => window.removeEventListener(previewEvent, refresh);
}

/** A theme fallback for the viewport and its color picker. An explicit cell
 * style, even when identical to the original green, remains authoritative. */
export function usePreviewCellDisplay(display: DisplaySettings) {
  const darkPreview = useSyncExternalStore(subscribe, () => document.documentElement.dataset.designCase === "b", () => false);
  return useMemo(() => darkPreview && !display.cellStyle
    ? { ...display, cellStyle: sandCellStyle }
    : display, [darkPreview, display]);
}

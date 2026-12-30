import { useEffect, useRef } from 'react';
import { followSystemAppearance, setInterfaceParadigm } from './interface-paradigm-preferences';

export interface MacWindowPort {
  module: string;
  toolsAvailable: boolean;
  toolsOpen: boolean;
  projectPath: string | null;
  dirty: boolean;
  canClose: boolean;
  newModel(): void;
  closeTab(): void;
  toggleTools(): void;
  openModule(id: string): void;
}

/** Connect the native menu bar and title bar to the workspace's own commands.
 * The workspace stays the only owner of documents, modules and saving. */
export function useMacWindow(port: MacWindowPort): void {
  const latest = useRef(port);
  latest.current = port;
  const { module, toolsAvailable, toolsOpen, projectPath, dirty, canClose } = port;
  useEffect(() => {
    void window.sciyueDesktop?.reportMacWindow?.({ module, toolsAvailable, toolsOpen, projectPath, dirty, canClose }).catch(() => undefined);
  }, [module, toolsAvailable, toolsOpen, projectPath, dirty, canClose]);
  useEffect(() => window.sciyueDesktop?.onMacCommand?.(command => {
    const current = latest.current;
    // A modal sheet keeps the workspace behind it unchanged.
    const modal = [...document.querySelectorAll('[role=dialog][aria-modal=true],dialog[open]')].some(node => node.getClientRects().length > 0);
    if (command.startsWith('appearance:')) {
      const source = command.slice('appearance:'.length);
      if (source === 'system') followSystemAppearance(); else setInterfaceParadigm(source === 'dark' ? 'dark-studio' : 'studio');
    } else if (modal) return;
    else if (command === 'new-model') current.newModel();
    else if (command === 'close-tab') { if (current.canClose) current.closeTab(); }
    else if (command === 'toggle-tools') { if (current.toolsAvailable) current.toggleTools(); }
    else if (command.startsWith('module:')) current.openModule(command.slice('module:'.length));
  }), []);
}

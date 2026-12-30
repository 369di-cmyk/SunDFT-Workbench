import { useCallback, useSyncExternalStore } from 'react';

export const INTERFACE_PARADIGMS = ['studio', 'dark-studio'] as const;
export type InterfaceParadigm = (typeof INTERFACE_PARADIGMS)[number];
export const INTERFACE_PARADIGM_KEY = 'sciyue.interface-paradigm';
export const DEFAULT_INTERFACE_PARADIGM: InterfaceParadigm = 'studio';

/** `system` resolves to one of the two paradigms through macOS; an explicit
 * light or dark choice stays manual until the user asks to follow again. */
export const INTERFACE_APPEARANCE_SOURCE_KEY = 'sciyue.interface-paradigm-source';
export type InterfaceAppearanceSource = 'manual' | 'system';

export const VIEWPORT_BACKDROPS = ['auto', 'white', 'dark'] as const;
export type ViewportBackdrop = (typeof VIEWPORT_BACKDROPS)[number];
export const VIEWPORT_BACKDROP_KEY = 'sciyue.viewport-backdrop';
export const DEFAULT_VIEWPORT_BACKDROP: ViewportBackdrop = 'auto';

const PARADIGM_EVENT = 'sciyue:interface-paradigm';
const BACKDROP_EVENT = 'sciyue:viewport-backdrop';

let currentParadigm: InterfaceParadigm | undefined;
let unsavedParadigm = false;
let currentBackdrop: ViewportBackdrop | undefined;
let unsavedBackdrop = false;

const validParadigm = (value: unknown): InterfaceParadigm =>
  typeof value === 'string' && (INTERFACE_PARADIGMS as readonly string[]).includes(value)
    ? (value as InterfaceParadigm)
    : DEFAULT_INTERFACE_PARADIGM;

const validBackdrop = (value: unknown): ViewportBackdrop =>
  typeof value === 'string' && (VIEWPORT_BACKDROPS as readonly string[]).includes(value)
    ? (value as ViewportBackdrop)
    : DEFAULT_VIEWPORT_BACKDROP;

function currentDocument(): Document | undefined {
  return typeof document === 'undefined' ? undefined : document;
}

const darkQuery = () => typeof window === 'undefined' || typeof window.matchMedia !== 'function'
  ? null : window.matchMedia('(prefers-color-scheme: dark)');
export function readInterfaceAppearanceSource(): InterfaceAppearanceSource {
  try {
    const source = window.localStorage.getItem(INTERFACE_APPEARANCE_SOURCE_KEY);
    if (source === 'manual' || source === 'system') return source;
    // Profiles that already hold a light or dark choice keep it.
    return window.localStorage.getItem(INTERFACE_PARADIGM_KEY) === null && Boolean(window.sciyueDesktop?.setMacAppearance) ? 'system' : 'manual';
  } catch {
    return 'manual';
  }
}

function readStoredParadigm(): InterfaceParadigm {
  try {
    if (readInterfaceAppearanceSource() === 'system') return darkQuery()?.matches ? 'dark-studio' : 'studio';
    return validParadigm(window.localStorage.getItem(INTERFACE_PARADIGM_KEY));
  } catch {
    return currentParadigm ?? DEFAULT_INTERFACE_PARADIGM;
  }
}

function readStoredBackdrop(): ViewportBackdrop {
  try {
    return validBackdrop(window.localStorage.getItem(VIEWPORT_BACKDROP_KEY));
  } catch {
    return currentBackdrop ?? DEFAULT_VIEWPORT_BACKDROP;
  }
}

export function readInterfaceParadigm(): InterfaceParadigm {
  return (currentParadigm ??= typeof window === 'undefined' ? DEFAULT_INTERFACE_PARADIGM : readStoredParadigm());
}

export function readViewportBackdrop(): ViewportBackdrop {
  return (currentBackdrop ??= typeof window === 'undefined' ? DEFAULT_VIEWPORT_BACKDROP : readStoredBackdrop());
}

function syncParadigmDocument(target = currentDocument()) {
  if (!target) return;
  target.documentElement.dataset.interfaceParadigm = readInterfaceParadigm();
  target.documentElement.dataset.viewportBackdrop = readViewportBackdrop();
}

export function setInterfaceParadigm(value: InterfaceParadigm): void {
  currentParadigm = validParadigm(value);
  try {
    window.localStorage.setItem(INTERFACE_APPEARANCE_SOURCE_KEY, 'manual');
    window.localStorage.setItem(INTERFACE_PARADIGM_KEY, currentParadigm);
    unsavedParadigm = false;
  } catch {
    unsavedParadigm = true;
  }
  syncParadigmDocument();
  publishMacAppearance();
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(PARADIGM_EVENT));
}

/** Title bar, menus and system dialogs use the same appearance as the page. */
function publishMacAppearance(): void {
  if (typeof window === 'undefined') return;
  const source = readInterfaceAppearanceSource() === 'system' ? 'system' : readInterfaceParadigm() === 'dark-studio' ? 'dark' : 'light';
  void window.sciyueDesktop?.setMacAppearance?.(source).catch(() => undefined);
}

export function followSystemAppearance(): void {
  try {
    window.localStorage.setItem(INTERFACE_APPEARANCE_SOURCE_KEY, 'system');
  } catch { /* The current session can still follow the system once. */ }
  unsavedParadigm = false;
  // The native theme must stop overriding the media query before it is read.
  const settled = window.sciyueDesktop?.setMacAppearance?.('system') ?? Promise.resolve();
  void settled.catch(() => undefined).then(() => {
    if (readInterfaceAppearanceSource() !== 'system') return;
    currentParadigm = darkQuery()?.matches ? 'dark-studio' : 'studio';
    syncParadigmDocument();
    window.dispatchEvent(new Event(PARADIGM_EVENT));
  });
}

export function setViewportBackdrop(value: ViewportBackdrop): void {
  currentBackdrop = validBackdrop(value);
  try {
    window.localStorage.setItem(VIEWPORT_BACKDROP_KEY, currentBackdrop);
    unsavedBackdrop = false;
  } catch {
    unsavedBackdrop = true;
  }
  syncParadigmDocument();
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(BACKDROP_EVENT));
}

export function subscribeInterfaceParadigm(listener: () => void, target = currentDocument()): () => void {
  if (typeof window === 'undefined') return () => {};
  const changed = () => {
    syncParadigmDocument(target);
    listener();
  };
  const stored = (event: StorageEvent) => {
    if (event.key !== INTERFACE_PARADIGM_KEY && event.key !== INTERFACE_APPEARANCE_SOURCE_KEY && event.key !== null) return;
    if (event.storageArea && event.storageArea !== window.localStorage) return;
    unsavedParadigm = false;
    currentParadigm = readStoredParadigm();
    changed();
  };
  const query = darkQuery();
  const system = () => {
    if (readInterfaceAppearanceSource() !== 'system') return;
    currentParadigm = query?.matches ? 'dark-studio' : 'studio';
    changed();
  };
  query?.addEventListener('change', system);
  window.addEventListener(PARADIGM_EVENT, changed);
  window.addEventListener('storage', stored);
  if (!unsavedParadigm) currentParadigm = readStoredParadigm();
  syncParadigmDocument(target);
  return () => {
    query?.removeEventListener('change', system);
    window.removeEventListener(PARADIGM_EVENT, changed);
    window.removeEventListener('storage', stored);
  };
}

export function subscribeViewportBackdrop(listener: () => void, target = currentDocument()): () => void {
  if (typeof window === 'undefined') return () => {};
  const changed = () => {
    syncParadigmDocument(target);
    listener();
  };
  const stored = (event: StorageEvent) => {
    if (event.key !== VIEWPORT_BACKDROP_KEY && event.key !== null) return;
    if (event.storageArea && event.storageArea !== window.localStorage) return;
    unsavedBackdrop = false;
    currentBackdrop = readStoredBackdrop();
    changed();
  };
  window.addEventListener(BACKDROP_EVENT, changed);
  window.addEventListener('storage', stored);
  if (!unsavedBackdrop) currentBackdrop = readStoredBackdrop();
  syncParadigmDocument(target);
  return () => {
    window.removeEventListener(BACKDROP_EVENT, changed);
    window.removeEventListener('storage', stored);
  };
}

export function bindInterfaceParadigmDocument(target: Document): () => void {
  const unsubParadigm = subscribeInterfaceParadigm(() => {}, target);
  const unsubBackdrop = subscribeViewportBackdrop(() => {}, target);
  if (target === currentDocument()) publishMacAppearance();
  const realm = target.defaultView;
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    unsubParadigm();
    unsubBackdrop();
    realm?.removeEventListener('beforeunload', dispose);
    realm?.removeEventListener('pagehide', dispose);
  };
  realm?.addEventListener('beforeunload', dispose);
  realm?.addEventListener('pagehide', dispose);
  return dispose;
}

export function useInterfaceParadigm(target?: Document): [InterfaceParadigm, (value: InterfaceParadigm) => void] {
  const subscribe = useCallback((listener: () => void) => subscribeInterfaceParadigm(listener, target), [target]);
  return [useSyncExternalStore(subscribe, readInterfaceParadigm, readInterfaceParadigm), setInterfaceParadigm];
}

export function useInterfaceAppearanceSource(): [InterfaceAppearanceSource, () => void] {
  const subscribe = useCallback((listener: () => void) => subscribeInterfaceParadigm(listener), []);
  return [useSyncExternalStore(subscribe, readInterfaceAppearanceSource, () => 'manual' as const), followSystemAppearance];
}

export function useViewportBackdrop(target?: Document): [ViewportBackdrop, (value: ViewportBackdrop) => void] {
  const subscribe = useCallback((listener: () => void) => subscribeViewportBackdrop(listener, target), [target]);
  return [useSyncExternalStore(subscribe, readViewportBackdrop, () => DEFAULT_VIEWPORT_BACKDROP), setViewportBackdrop];
}

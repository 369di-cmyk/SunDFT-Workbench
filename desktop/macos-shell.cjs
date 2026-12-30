'use strict';
/** Native Mac behaviour shared by both ports: menu bar, window restore, title
 * bar state, recent files and appearance. No model or scientific state here. */
const fs = require('node:fs');
const path = require('node:path');

const COMMAND_CHANNEL = 'sciyue:mac-command';
const FULLSCREEN_CHANNEL = 'sciyue:mac-fullscreen';
const INSET_ARGUMENT = '--ester-inset-titlebar';
const APPEARANCES = ['system', 'light', 'dark'];
const RECENT_LIMIT = 10;
const MODULES = Object.freeze([
  ['modeling', '建模'], ['advanced-modeling', '高级建模'], ['input', '输入文件'],
  ['advanced', '高级任务'], ['analysis', '后处理'], ['tasks', '任务中心'],
]);
const finite = value => typeof value === 'number' && Number.isFinite(value);
const plain = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** The workbench edition adds one module before the task center. */
function moduleList(metadata) {
  const extra = metadata?.electrochemModule?.name;
  return extra ? [...MODULES.slice(0, -1), ['sundft', extra], MODULES.at(-1)] : [...MODULES];
}
/** Keep a restored window reachable after a display was removed or resized. */
function fitBounds(bounds, area) {
  const width = Math.min(Math.max(800, Math.round(bounds.width)), area.width);
  const height = Math.min(Math.max(600, Math.round(bounds.height)), area.height);
  return {
    x: Math.max(area.x, Math.min(Math.round(bounds.x), area.x + area.width - width)),
    y: Math.max(area.y, Math.min(Math.round(bounds.y), area.y + area.height - height)),
    width, height,
  };
}
function normalizeState(value) {
  const state = plain(value) ? value : {}, bounds = state.bounds;
  return {
    version: 1,
    bounds: plain(bounds) && ['x', 'y', 'width', 'height'].every(key => finite(bounds[key])) && bounds.width > 0 && bounds.height > 0
      ? { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height } : null,
    maximized: state.maximized === true,
    appearance: APPEARANCES.includes(state.appearance) ? state.appearance : 'system',
    recent: Array.isArray(state.recent)
      ? [...new Set(state.recent.filter(file => typeof file === 'string' && path.isAbsolute(file) && !file.includes('\0')))].slice(0, RECENT_LIMIT) : [],
  };
}
function createStateStore(file) {
  let state;
  try { state = normalizeState(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { state = normalizeState(null); }
  return {
    get: () => state,
    set(patch) {
      const next = normalizeState({ ...state, ...patch });
      if (JSON.stringify(next) === JSON.stringify(state)) return;
      state = next;
      const temporary = file + '.' + process.pid + '.tmp';
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
        fs.writeFileSync(temporary, JSON.stringify(state, null, 2) + '\n', { mode: 0o600 });
        fs.renameSync(temporary, file);
      } catch { try { fs.unlinkSync(temporary); } catch { /* Preferences only; keep running. */ } }
    },
  };
}

function createMacShell({ app, screen, nativeTheme, stateFile, metadata, shareRecent = true, onChange = () => {} }) {
  const store = createStateStore(stateFile), modules = moduleList(metadata), reports = new Map();
  let restored = false;
  nativeTheme.themeSource = store.get().appearance;

  function windowOptions({ detached = false, primary = false } = {}) {
    const backgroundColor = nativeTheme.shouldUseDarkColors ? '#16181d' : '#f5f5f7';
    if (detached) return { options: { backgroundColor }, webPreferences: {}, maximize: false };
    let placement = {}, maximize = false;
    if (primary && !restored) {
      restored = true;
      const { bounds, maximized } = store.get();
      if (bounds) { placement = fitBounds(bounds, screen.getDisplayMatching(bounds).workArea); maximize = maximized; }
      else {
        const area = screen.getPrimaryDisplay().workArea;
        placement = { width: Math.min(1500, area.width), height: Math.min(940, area.height) };
      }
    }
    return {
      options: { backgroundColor, titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 12 }, ...placement },
      webPreferences: { additionalArguments: [INSET_ARGUMENT] }, maximize,
    };
  }
  /** Remember the frame of the main workbench only, never a detached viewport. */
  function track(window, { maximize = false } = {}) {
    let timer = null;
    const save = () => {
      timer = null;
      if (window.isDestroyed() || window.isFullScreen() || window.isMinimized()) return;
      store.set({ bounds: window.getNormalBounds(), maximized: window.isMaximized() });
    };
    const later = () => { clearTimeout(timer); timer = setTimeout(save, 400); };
    for (const event of ['resize', 'move', 'maximize', 'unmaximize']) window.on(event, later);
    window.on('close', () => { clearTimeout(timer); save(); });
    window.on('closed', () => clearTimeout(timer));
    if (maximize) window.once('ready-to-show', () => { if (!window.isDestroyed()) window.maximize(); });
  }
  function attach(window) {
    const id = window.webContents.id;
    const fullscreen = value => { if (!window.isDestroyed()) window.webContents.send(FULLSCREEN_CHANNEL, value); };
    window.on('enter-full-screen', () => fullscreen(true));
    window.on('leave-full-screen', () => fullscreen(false));
    window.on('closed', () => { reports.delete(id); onChange(); });
  }

  function noteRecent(files) {
    const list = (Array.isArray(files) ? files : [files]).filter(file => typeof file === 'string' && path.isAbsolute(file));
    if (!list.length) return;
    store.set({ recent: [...list.reverse(), ...store.get().recent] });
    if (shareRecent) for (const file of list) app.addRecentDocument(file);
    rebuild?.();
  }
  function clearRecent() { store.set({ recent: [] }); if (shareRecent) app.clearRecentDocuments(); rebuild?.(); }

  function setAppearance(source) {
    if (!APPEARANCES.includes(source)) throw new Error('Invalid appearance');
    nativeTheme.themeSource = source; store.set({ appearance: source }); onChange();
    return { source, dark: nativeTheme.shouldUseDarkColors };
  }
  /** The renderer describes only what the title bar and menu must show. */
  function report(window, value) {
    if (!plain(value) || Object.keys(value).some(key => !['module', 'toolsAvailable', 'toolsOpen', 'projectPath', 'dirty', 'canClose'].includes(key))
      || typeof value.module !== 'string' || ![value.toolsAvailable, value.toolsOpen, value.dirty, value.canClose].every(item => typeof item === 'boolean')
      || value.projectPath !== null && !(typeof value.projectPath === 'string' && value.projectPath.length < 4096 && path.isAbsolute(value.projectPath)))
      throw new Error('Invalid Mac window state');
    reports.set(window.webContents.id, value);
    window.setRepresentedFilename(value.projectPath ?? '');
    window.setDocumentEdited(value.dirty);
    onChange();
    return { accepted: true };
  }

  let rebuild = null;
  /** Compose the standard Mac menu order around the existing command callbacks. */
  function menuTemplate({ owned, base, settings, citations, extras, help, about, quit, openRecent, isClosing }) {
    const send = command => (_item, window) => {
      if (isClosing() || !owned(window)) return false;
      window.webContents.send(COMMAND_CHANNEL, command); return true;
    };
    const editing = command => (_item, window) => {
      if (!window) return;
      if (owned(window)) window.webContents.send(COMMAND_CHANNEL, command); else window.webContents[command]();
    };
    const recent = store.get().recent;
    const recentItems = recent.map((file, index) => ({ id: 'ester.mac.recent.' + index, label: path.basename(file), toolTip: file,
      enabled: fs.existsSync(file), click: () => openRecent(file) }));
    return [
      { label: metadata.productName, submenu: [
        { role: 'about', label: about }, { type: 'separator' }, settings, ...extras.app,
        { type: 'separator' }, { role: 'services', label: '服务' }, { type: 'separator' },
        { role: 'hide', label: '隐藏 Ester Studio' }, { role: 'hideOthers', label: '隐藏其他' }, { role: 'unhide', label: '全部显示' },
        { type: 'separator' }, { id: 'sciyue.file.quit', label: '退出 Ester Studio', accelerator: 'Cmd+Q', click: quit },
      ] },
      { id: 'sciyue.file', label: '文件', submenu: [
        { id: 'ester.mac.new', label: '新建模型', accelerator: 'Cmd+N', click: send('new-model') },
        base.open,
        { id: 'ester.mac.recent', label: '打开最近使用', submenu: [...recentItems, ...(recent.length ? [{ type: 'separator' }] : []),
          { id: 'ester.mac.recent.clear', label: '清除菜单', enabled: recent.length > 0, click: clearRecent }] },
        { type: 'separator' },
        { id: 'ester.mac.close-tab', label: '关闭标签页', accelerator: 'Cmd+W', click: (item, window) => {
          if (!window || isClosing()) return;
          if (owned(window) && reports.has(window.webContents.id)) {
            if (reports.get(window.webContents.id).canClose) send('close-tab')(item, window);
          } else window.close();
        } },
        { id: 'ester.mac.close-window', label: '关闭窗口', accelerator: 'Shift+Cmd+W', click: (_item, window) => window?.close() },
        base.save, base.saveAs, { type: 'separator' },
        base.import, base.exportStructure, base.exportImage, citations, { type: 'separator' }, ...extras.file,
      ] },
      { label: '编辑', submenu: [
        { id: 'ester.mac.undo', label: '撤销', accelerator: 'Cmd+Z', click: editing('undo') },
        { id: 'ester.mac.redo', label: '重做', accelerator: 'Shift+Cmd+Z', click: editing('redo') },
        { type: 'separator' }, { role: 'cut', label: '剪切' }, base.copy, base.paste,
        { role: 'delete', label: '删除' }, { type: 'separator' }, { role: 'selectAll', label: '全选' },
      ] },
      { label: '显示', submenu: [
        ...modules.map(([id, label], index) => ({ id: 'ester.mac.module.' + id, label, type: 'radio', accelerator: 'Cmd+' + (index + 1), click: send('module:' + id) })),
        { type: 'separator' },
        { id: 'ester.mac.tools', label: '建模工具', type: 'checkbox', accelerator: 'Alt+Cmd+T', click: send('toggle-tools') },
        { label: '外观', submenu: [['system', '跟随系统'], ['light', '浅色'], ['dark', '深色']].map(([id, label]) =>
          ({ id: 'ester.mac.appearance.' + id, label, type: 'radio', click: send('appearance:' + id) })) },
        { type: 'separator' }, { role: 'togglefullscreen', label: '进入或退出全屏幕' },
      ] },
      { label: '窗口', role: 'window', submenu: [
        { role: 'minimize', label: '最小化' }, { role: 'zoom', label: '缩放' }, { type: 'separator' }, { role: 'front', label: '前置全部窗口' },
      ] },
      { label: '帮助', role: 'help', submenu: help },
    ];
  }
  function refreshMenu(menu, window, available) {
    const state = window && !window.isDestroyed() ? reports.get(window.webContents.id) : undefined, active = Boolean(available && state);
    const item = id => menu.getMenuItemById(id);
    item('ester.mac.new').enabled = active;
    item('ester.mac.close-tab').enabled = active ? state.canClose : Boolean(window);
    item('ester.mac.close-window').enabled = Boolean(window);
    for (const [id] of modules) { const entry = item('ester.mac.module.' + id); entry.enabled = active; if (active && state.module === id) entry.checked = true; }
    item('ester.mac.tools').enabled = active && state.toolsAvailable; item('ester.mac.tools').checked = active && state.toolsAvailable && state.toolsOpen;
    for (const id of APPEARANCES) { const entry = item('ester.mac.appearance.' + id); entry.enabled = active; if (store.get().appearance === id) entry.checked = true; }
  }
  return { windowOptions, track, attach, noteRecent, setAppearance, report, menuTemplate, refreshMenu, onRebuild: callback => { rebuild = callback; } };
}
module.exports = { createMacShell, createStateStore, normalizeState, fitBounds, moduleList, COMMAND_CHANNEL, FULLSCREEN_CHANNEL, INSET_ARGUMENT };

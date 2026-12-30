'use strict';
const { assert, allowedURL } = require('./security.cjs');
const LAYOUT_MENU_ID = 'sciyue.layout';
const LAYOUT_OPEN_ID = 'sciyue.layout.open';
const LAYOUT_OPEN_CHANNEL = 'sciyue:workbench-layout-open';
const SETTINGS_MENU_ID = 'sciyue.settings';
const SETTINGS_OPEN_ID = 'sciyue.settings.open';
const SETTINGS_OPEN_CHANNEL = 'sciyue:global-settings-open';
const FILE_ACTION_CHANNEL = 'sciyue:workbench-file-action';
const CITATIONS_OPEN_ID = 'sciyue.citations.open';
const CITATIONS_OPEN_CHANNEL = 'sciyue:citations-open';
const refreshers = new WeakMap();
/** Exports belong to the focused viewport and seal its received frame. Imports
 * still change the real document through its owner. */
function workbenchFileActionRoute(window, action, member, resolveOwner) {
  assert(['import', 'export-structure', 'export-image'].includes(action), 'Invalid workbench file action');
  const target = action !== 'import' || !member ? window : resolveOwner(Number(member.ownerWindowId));
  return { target, request: { action, ...(member ? { documentId: member.documentId } : {}) } };
}
function ownedLayoutWindow(focusedWindow, { BrowserWindow, windows, development = false }) {
  try {
    if (!(focusedWindow instanceof BrowserWindow)) return false;
    const contents = focusedWindow.webContents, owned = contents && windows.get(contents.id);
    // The external hidden-test adapter may hold a proxy of this same native window.
    return Boolean(owned && owned.id === focusedWindow.id && owned.webContents === contents &&
      !focusedWindow.isDestroyed() && !contents.isDestroyed() && allowedURL(contents.mainFrame?.url, development));
  } catch { return false; }
}
function installWorkbenchMenu({ Menu, MenuItem, BrowserWindow, windows, development = false, requestProjectAction = () => false, requestFileAction = () => false, requestCitations = () => false, canFileAction = () => false, canProjectAction = () => true, requestQuit = () => {}, isClosing = () => false, macShell = null, openRecent = () => {} }) {
  assert(Menu && typeof Menu.buildFromTemplate === 'function' && typeof Menu.getApplicationMenu === 'function' && typeof Menu.setApplicationMenu === 'function' && typeof MenuItem === 'function', 'Native application menu API unavailable');
  assert(typeof BrowserWindow === 'function' && windows && typeof windows.get === 'function', 'Owned native window registry required');
  const existing = Menu.getApplicationMenu();
  const owned = window => ownedLayoutWindow(window, { BrowserWindow, windows, development });
  const targetAction = callback => (_item, window) => { if (!owned(window) || isClosing()) return false; try { return callback(window); } catch { return false; } };
  const project = (id, label, action, accelerator) => ({ id, label, accelerator, enabled: false, click: targetAction(window => canProjectAction(window, action) ? requestProjectAction(window, action) : false) });
  const file = (id, label, action, accelerator) => ({ id, label, accelerator, enabled: false, click: targetAction(window => canFileAction(window, action) ? requestFileAction(window, action) : false) });
  const fileItems = [
    project('sciyue.file.open', '打开项目…', 'open', 'CmdOrCtrl+O'),
    project('sciyue.file.save', '保存项目', 'save', 'CmdOrCtrl+S'),
    project('sciyue.file.save-as', '项目另存为…', 'save-as', 'CmdOrCtrl+Shift+S'),
    { type: 'separator' },
    file('sciyue.file.import', '导入文件…', 'import'),
    file('sciyue.file.export-structure', '导出结构文件…', 'export-structure'),
    file('sciyue.file.export-image', '导出图片…', 'export-image'),
    { type: 'separator' },
    { id: 'sciyue.file.quit', label: '退出', accelerator: 'Alt+F4', click: () => { requestQuit(); return true; } },
  ];
  const settings = new MenuItem({ id: SETTINGS_OPEN_ID, label: 'Settings', enabled: false,
    click(_item, focusedWindow) {
      if (!owned(focusedWindow) || isClosing()) return false;
      try { focusedWindow.webContents.send(SETTINGS_OPEN_CHANNEL); return true; } catch { return false; }
    },
  });
  // Forward model clipboard actions to the focused, owned renderer; retain other editing commands.
  const edit = existing?.items.find(item => String(item.role ?? '').toLowerCase() === 'editmenu' || ['edit', '编辑'].includes(String(item.label ?? '').replace(/&/g, '').trim().toLowerCase()));
  const citations = new MenuItem({id:CITATIONS_OPEN_ID,label:'导出文献',enabled:false,click:targetAction(requestCitations)});
  const editItems = edit?.submenu?.items ?? ['undo','redo','cut','copy','paste','selectAll'].map(role=>({role}));
  const clipboardItems = editItems.map(item => {
    const role = String(item.role ?? '').toLowerCase();
    if (role !== 'copy' && role !== 'paste') return item;
    return { id:'sciyue.edit.'+role, label:item.label || (role==='copy'?'复制':'粘贴'),
      accelerator:role==='copy'?'CmdOrCtrl+C':'CmdOrCtrl+V',
      click:targetAction(window=>window.webContents.send('sciyue:model-edit-action',role)) };
  });
  const template = [{ id: 'sciyue.file', label: 'File', submenu: Menu.buildFromTemplate(fileItems) },
    {label:edit?.label || 'Edit', submenu:Menu.buildFromTemplate(clipboardItems)}, settings,citations];
  if (process.platform === 'darwin' && macShell) {
    const { app, shell, dialog } = require('electron');
    const metadata = require('../package.json');
    const { name, subtitle } = metadata.electrochemModule;
    app.setAboutPanelOptions({
      applicationName: metadata.productName, applicationVersion: metadata.displayVersion,
      copyright: 'Copyright © 2026 Zixuan Zhang',
      credits: `非官方修改版 · ${name}（${subtitle}）\nmacOS 移植与模块维护 ${metadata.macPort.maintainer}\n上游源码 ${metadata.macPort.upstream}\n本版源码 ${metadata.macPort.sourceArchive}`,
    });
    const openLocalGuide = name => {
      const filename = require('node:path').join(app.getAppPath(), name);
      void shell.openPath(filename).then(message => { if (message) shell.showItemInFolder(filename); });
    };
    const help = [
      { label: 'Mac 版安装说明', click: () => openLocalGuide('README-MACOS.md') },
      { label: name + '使用说明', click: () => openLocalGuide('README.md') },
      { label: '查看已测与未移植功能', click: () => openLocalGuide('MACOS-TESTING.md') },
      { label: '本版对应源码说明', click: () => dialog.showMessageBox({type:'info', message:`Ester Studio · ${name}（${subtitle}）对应源码`, detail:'同版本 GitHub Release 附带完整源码包 ' + metadata.macPort.sourceArchive + '。解压后可查看 README.md 和构建脚本。'}) },
      { id: 'ester.mac.releases', label: '查看此 Mac 版更新…', click: () => shell.openExternal(metadata.macPort.source + '/releases/latest') },
      { label: '向修改版维护者 SUNDI 反馈', click: () => shell.openExternal(metadata.macPort.source + '/issues') },
      { label: 'Zixuan Zhang 的上游版本', click: () => shell.openExternal(metadata.macPort.upstream) },
    ];
    // Reuse the owned command callbacks above inside the standard Mac menu order.
    const entry = id => fileItems.find(item => item.id === id);
    const clip = role => clipboardItems.find(item => item.id === 'sciyue.edit.' + role)
      ?? { id: 'sciyue.edit.' + role, click: targetAction(window => window.webContents.send('sciyue:model-edit-action', role)) };
    template.length = 0;
    template.push(...macShell.menuTemplate({
      owned, isClosing, openRecent, help, citations, quit: requestQuit,
      about: '关于 ' + metadata.productName,
      settings: { id: SETTINGS_OPEN_ID, label: '设置…', accelerator: 'Cmd+,', enabled: false, click: targetAction(window => { window.webContents.send(SETTINGS_OPEN_CHANNEL); return true; }) },
      base: {
        open: entry('sciyue.file.open'), save: entry('sciyue.file.save'), saveAs: entry('sciyue.file.save-as'),
        import: { ...entry('sciyue.file.import'), accelerator: 'Shift+Cmd+I' },
        exportStructure: entry('sciyue.file.export-structure'),
        exportImage: { ...entry('sciyue.file.export-image'), accelerator: 'Shift+Cmd+E' },
        copy: { ...clip('copy'), label: '拷贝', accelerator: 'Cmd+C' }, paste: { ...clip('paste'), label: '粘贴', accelerator: 'Cmd+V' },
      },
      extras: {
        app: [{ label: '安装或检查科学计算环境…', click: () => require('./macos-runtime.cjs').install(dialog) }],
        file: [{ label: '运行本机 ORCA 输入文件…', click: (_item, window) => {
          if (!owned(window)) return;
          void require('./macos-orca.cjs').selectAndRun({ dialog, shell, window,
            openResult: file => app.emit('open-file', { preventDefault() {} }, file) });
        } }],
      },
    }));
  }
  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
  refreshers.set(menu, window => {
    const available = owned(window) && !isClosing();
    for (const action of ['open', 'save', 'save-as']) menu.getMenuItemById('sciyue.file.' + action).enabled = available && canProjectAction(window, action);
    for (const action of ['import', 'export-structure', 'export-image']) menu.getMenuItemById('sciyue.file.' + action).enabled = available && canFileAction(window, action);
    menu.getMenuItemById(SETTINGS_OPEN_ID).enabled = available;
    menu.getMenuItemById(CITATIONS_OPEN_ID).enabled = available;
    macShell?.refreshMenu(menu, window, available);
  });
  refreshers.get(menu)(BrowserWindow.getFocusedWindow?.());
  return menu;
}
function refreshWorkbenchMenu(menu, window) { refreshers.get(menu)?.(window); }
module.exports = { installWorkbenchMenu, refreshWorkbenchMenu, workbenchFileActionRoute, ownedLayoutWindow, FILE_ACTION_CHANNEL, CITATIONS_OPEN_ID, CITATIONS_OPEN_CHANNEL, LAYOUT_MENU_ID, LAYOUT_OPEN_ID, LAYOUT_OPEN_CHANNEL, SETTINGS_MENU_ID, SETTINGS_OPEN_ID, SETTINGS_OPEN_CHANNEL };

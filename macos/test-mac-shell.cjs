'use strict';
/** Native Mac behaviour of a packaged app: menu bar, title bar, window restore,
 * recent files and system appearance. Uses a private support directory.
 * node macos/test-mac-shell.cjs "release/Ester Studio for macOS.app" */
const { _electron: electron } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const openFile = require('node:util').promisify(require('node:child_process').execFile);
const { normalizeState, fitBounds, moduleList } = require('../desktop/macos-shell.cjs');
const metadata = require('../package.json');
const bundle = path.resolve(process.argv[2]);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, message, limit = 8000) {
  const end = Date.now() + limit;
  for (;;) { const value = await check().catch(() => false); if (value) return value; if (Date.now() > end) assert.fail(message); await wait(100); }
}
// Pure rules first: damaged state and a removed display must not hide the window.
assert.deepEqual(normalizeState('broken'), { version: 1, bounds: null, maximized: false, appearance: 'system', recent: [] });
assert.deepEqual(normalizeState({ bounds: { x: 0, y: 0, width: -5, height: 4 }, recent: ['relative', '/a', '/a', 7] }).recent, ['/a']);
assert.deepEqual(fitBounds({ x: 5000, y: -900, width: 1500, height: 940 }, { x: 0, y: 25, width: 1440, height: 875 }), { x: 0, y: 25, width: 1440, height: 875 });

(async () => {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'ester-shell-'))), profile = path.join(dir, 'Mac Support');
  const water = path.join(dir, 'water.xyz');
  await fs.writeFile(water, '3\nwater\nO 0 0 0\nH .97 0 0\nH -.23 .95 0\n');
  const errors = [];
  const launch = () => electron.launch({ executablePath: path.join(bundle, 'Contents/MacOS/Ester Studio'), args: [], env: { ...process.env, ESTER_MACOS_SUPPORT_DIR: profile, ZDOTDIR: dir }, timeout: 35000 });
  let app;
  const menu = id => app.evaluate(({ Menu }, id) => { const item = Menu.getApplicationMenu().getMenuItemById(id); return item && { label: item.label, enabled: item.enabled, checked: item.checked, accelerator: item.accelerator }; }, id);
  const click = id => app.evaluate(({ Menu, BrowserWindow }, id) => { const item = Menu.getApplicationMenu().getMenuItemById(id); item.click(item, BrowserWindow.getAllWindows()[0]); }, id);
  const frame = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());
  const native = () => app.evaluate(({ BrowserWindow, nativeTheme }) => { const w = BrowserWindow.getAllWindows()[0]; return { edited: w.isDocumentEdited(), file: w.getRepresentedFilename(), theme: nativeTheme.themeSource }; });
  try {
    app = await launch();
    let page = await app.firstWindow(); page.setDefaultTimeout(15000); page.on('pageerror', e => errors.push(String(e)));
    const html = page.locator('html');
    await until(async () => await html.getAttribute('data-mac-titlebar') === 'inset', 'inset title bar');
    const ack = page.getByRole('button', { name: '已阅读，继续' }); await ack.waitFor(); await ack.click();
    const settings = page.getByRole('dialog', { name: '全局设置' }); await settings.waitFor();
    await settings.getByRole('button', { name: '应用计算资源', exact: true }).click();

    // A new profile follows macOS until the user picks light or dark.
    await settings.getByRole('button', { name: '界面', exact: true }).click();
    const appearance = settings.getByRole('radiogroup', { name: '昼夜外观模式' });
    assert.equal(await appearance.getByRole('radio', { name: /跟随系统/ }).getAttribute('aria-checked'), 'true');
    await page.emulateMedia({ colorScheme: 'dark' }); await until(async () => await html.getAttribute('data-interface-paradigm') === 'dark-studio', 'follows dark');
    await page.emulateMedia({ colorScheme: 'light' }); await until(async () => await html.getAttribute('data-interface-paradigm') === 'studio', 'follows light');
    await appearance.getByRole('radio', { name: /夜间/ }).click();
    await until(async () => (await native()).theme === 'dark', 'native theme follows the manual choice');
    await page.emulateMedia({ colorScheme: 'light' }); await wait(200);
    assert.equal(await html.getAttribute('data-interface-paradigm'), 'dark-studio', 'a manual choice ignores the system');
    await page.emulateMedia({ colorScheme: null });
    await settings.getByRole('button', { name: '关闭', exact: true }).last().click();
    await click('ester.mac.appearance.light'); await until(async () => await html.getAttribute('data-interface-paradigm') === 'studio', 'appearance menu');
    await until(async () => (await menu('ester.mac.appearance.light')).checked, 'appearance check mark');
    console.log('PASS appearance follows macOS, manual choice and menu stay in step');

    const labels = await app.evaluate(({ Menu }) => Menu.getApplicationMenu().items.map(item => item.label));
    assert.deepEqual(labels.slice(1), ['文件', '编辑', '显示', '窗口', '帮助']);
    const shortcuts = { 'sciyue.settings.open': 'Cmd+,', 'ester.mac.new': 'Cmd+N', 'sciyue.file.open': 'CmdOrCtrl+O', 'sciyue.file.save': 'CmdOrCtrl+S', 'sciyue.file.save-as': 'CmdOrCtrl+Shift+S', 'ester.mac.close-tab': 'Cmd+W', 'ester.mac.undo': 'Cmd+Z', 'ester.mac.redo': 'Shift+Cmd+Z', 'sciyue.file.quit': 'Cmd+Q' };
    for (const [id, accelerator] of Object.entries(shortcuts)) assert.equal((await menu(id)).accelerator, accelerator, id);
    const nav = page.getByRole('navigation', { name: '功能模块' });
    for (const [index, [id, label]] of moduleList(metadata).entries()) {
      await click('ester.mac.module.' + id);
      const button = nav.getByRole('button', { name: label, exact: true });
      await until(async () => await button.getAttribute('aria-pressed') === 'true', label + ' opened from the menu');
      await until(async () => (await menu('ester.mac.module.' + id)).checked, label + ' check mark');
      assert.equal((await menu('ester.mac.module.' + id)).accelerator, 'Cmd+' + (index + 1));
    }
    await click('ester.mac.module.modeling');
    const tools = page.locator('.workbench-tool-grid').first(); await tools.waitFor();
    assert.deepEqual(await page.locator('.workbench-tool-section').allTextContents(), ['片段', '元素', '测量', '选择', '冻结', '编辑', '计算']);
    await click('ester.mac.tools'); await tools.waitFor({ state: 'hidden' }); await click('ester.mac.tools'); await tools.waitFor();
    console.log('PASS menu order, shortcuts, modules and the tool panel');

    await openFile('/usr/bin/open', ['-a', bundle, '--env', 'ESTER_MACOS_SUPPORT_DIR=' + profile, water]);
    await page.getByText('N=3', { exact: false }).first().waitFor({ timeout: 20000 });
    await until(async () => (await menu('ester.mac.recent.0'))?.label === 'water.xyz', 'recent file listed');
    const tabs = () => page.locator('.workspace-document-tabs .workspace-tab').count();
    const before = await tabs();
    await click('ester.mac.new'); await until(async () => await tabs() === before + 1, 'new model tab');
    // Closing keeps the workspace's own confirmation.
    await click('ester.mac.close-tab'); await page.getByRole('button', { name: '丢弃', exact: true }).click();
    await until(async () => await tabs() === before, 'close tab');
    await page.locator('.workspace-tab', { hasText: 'water' }).first().click();
    await page.getByText('N=3', { exact: false }).first().waitFor();
    // Edit on the canvas, then move the focus away: the menu command still reaches the model.
    await page.getByTestId('builder-selection-input').fill('1'); await wait(400);
    await page.evaluate(() => document.activeElement.blur());
    const stage = await page.locator('.builder-workspace:visible canvas').first().boundingBox();
    await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height - 80); await wait(300); await page.keyboard.press('Delete');
    const count = async () => Number((await page.locator('.model-metadata-inline:visible').first().innerText()).match(/N=(\d+)/)?.[1]);
    const removed = await until(async () => { const n = await count(); return n < 3 && n; }, 'atom deleted');
    await nav.getByRole('button', { name: '建模', exact: true }).focus();
    await click('ester.mac.undo'); await until(async () => await count() === 3, 'menu undo restores the atom');
    await click('ester.mac.redo'); await until(async () => await count() === removed, 'menu redo');
    await click('ester.mac.undo'); await until(async () => await count() === 3, 'undo again');
    // Text fields keep their own history.
    const field = page.getByTestId('builder-selection-input'); await field.fill(''); await field.pressSequentially('2');
    await click('ester.mac.undo'); assert.equal(await count(), 3, 'text undo leaves the model alone');
    console.log('PASS recent files, tabs, undo and redo from the menu bar');

    // The VASP workspace keeps its own history inside a shadow root, in front of the model.
    if (moduleList(metadata).some(([id]) => id === 'sundft')) {
      await click('ester.mac.module.modeling');
      const atoms = await count();
      await click('ester.mac.module.sundft');
      const workspace = page.locator('[data-sundft-module]'); await workspace.waitFor();
      assert.equal(await page.locator('.workspace-document-tabs:visible').count(), 0, 'no model tabs beside the workspace');
      await until(async () => !(await menu('ester.mac.close-tab')).enabled, 'close tab is off without a visible tab');
      await workspace.locator('nav [data-go="inputs"]').click();
      const raw = workspace.locator('#raw'); await raw.waitFor();
      const original = await raw.inputValue();
      await raw.focus(); await page.keyboard.press('End'); await page.keyboard.type(' # menu undo');
      assert.notEqual(await raw.inputValue(), original);
      for (let i = 0; i < 20 && await raw.inputValue() !== original; i++) { await click('ester.mac.undo'); await wait(60); }
      assert.equal(await raw.inputValue(), original, 'menu undo reverts typing in the workspace');
      await workspace.locator('nav [data-go="inputs"]').focus();
      await click('ester.mac.undo'); await wait(300);
      await click('ester.mac.module.modeling');
      assert.equal(await count(), atoms, 'undo in the workspace leaves the hidden model alone');
      console.log('PASS workspace undo and close tab stay clear of the hidden model');
    }

    await app.evaluate(({ dialog }, parent) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [parent] }); }, dir);
    await click('sciyue.file.save-as');
    const save = page.getByRole('dialog', { name: '保存项目' });
    await save.getByRole('textbox').first().fill('water'); await save.getByRole('button', { name: '选择…' }).click();
    await save.getByRole('button', { name: '保存项目', exact: true }).click();
    const project = path.join(dir, 'water', 'water.es');
    await until(async () => (await native()).file === project, 'title bar file icon', 15000);
    await until(async () => !(await native()).edited, 'saved project is clean', 15000);
    assert.match(await page.locator('.mac-project-title').innerText(), /^water/);
    await page.getByTestId('model-tool-add-h').click().catch(() => {});
    await click('ester.mac.new'); await until(async () => (await native()).edited, 'edited dot');
    await until(async () => (await menu('ester.mac.recent.0'))?.label === 'water.es', 'project in recent list');
    console.log('PASS project name, file icon and edited state in the title bar');

    // Use a frame that fits this display. A larger one is moved on purpose when it is restored; fitBounds is checked above.
    const area = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea);
    const target = { x: area.x + 40, y: area.y + 20, width: Math.min(1180, area.width - 80), height: Math.min(760, area.height - 40) };
    await app.evaluate(({ BrowserWindow }, bounds) => BrowserWindow.getAllWindows()[0].setBounds(bounds), target);
    const placed = await frame(); await wait(700);
    console.log('Display work area', JSON.stringify(area), 'window', JSON.stringify(placed));
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {}); app = null;
    app = await launch(); page = await app.firstWindow(); page.on('pageerror', e => errors.push(String(e)));
    assert.deepEqual(await frame(), placed, 'window returns to its last frame');
    await until(async () => (await menu('ester.mac.recent.0'))?.label === 'water.es', 'recent list survives a restart');
    await until(async () => await page.locator('html').getAttribute('data-interface-paradigm') === 'studio', 'light choice survives a restart');
    await click('ester.mac.recent.clear'); await until(async () => !(await menu('ester.mac.recent.0')), 'recent list cleared');
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {}); app = null;
    await fs.writeFile(path.join(profile, 'mac-window.json'), '{broken');
    app = await launch(); page = await app.firstWindow(); await page.getByRole('navigation', { name: '功能模块' }).waitFor({ timeout: 20000 });
    console.log('PASS window frame restored, damaged state file ignored');
    assert.deepEqual(errors, []);
  } finally {
    if (app) await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

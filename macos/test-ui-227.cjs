'use strict';
const { _electron: electron } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const openFile = require('node:util').promisify(require('node:child_process').execFile);
const bundle = path.resolve(process.argv[2]);
const out = process.argv[3] && path.resolve(process.argv[3]);
// With no symmetry declaration or explicit axis mask, the user must choose the periodic axes.
const silicon = `data_silicon
_cell_length_a 5.55
_cell_length_b 5.55
_cell_length_c 5.55
_cell_angle_alpha 90
_cell_angle_beta 90
_cell_angle_gamma 90
loop_
_atom_site_label
_atom_site_type_symbol
_atom_site_fract_x
_atom_site_fract_y
_atom_site_fract_z
Si1 Si 0 0 0
Si2 Si 0 .5 .5
Si3 Si .5 0 .5
Si4 Si .5 .5 0
Si5 Si .25 .25 .25
Si6 Si .25 .75 .75
Si7 Si .75 .25 .75
Si8 Si .75 .75 .25
`;

(async () => {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'ester-cif-')));
  const profile = path.join(dir, 'Mac Support');
  const file = path.join(dir, 'Silicon.cif');
  const errors = [];
  let app, page;
  const capture = async (name) => {
    if (!out) return;
    await fs.mkdir(out, {recursive: true});
    await page.screenshot({path: path.join(out, name + '.png'), animations: 'disabled', scale: 'css'});
  };
  try {
    await fs.writeFile(file, silicon);
    app = await electron.launch({executablePath: path.join(bundle, 'Contents/MacOS/Ester Studio'),
      args: [], env: {...process.env, ESTER_MACOS_SUPPORT_DIR: profile, ZDOTDIR: dir}, timeout: 35000});
    page = await app.firstWindow();
    page.setDefaultTimeout(10000);
    page.on('pageerror', e => errors.push(String(e)));
    await page.getByRole('button', {name: '已阅读，继续'}).click();
    const settings = page.getByRole('dialog', {name: '全局设置'});
    await settings.getByRole('button', {name: '应用计算资源', exact: true}).click();
    await settings.getByRole('button', {name: '关闭', exact: true}).last().click();
    const nav = page.getByRole('navigation', {name: '功能模块'});
    if (await nav.isVisible()) await nav.getByRole('button', {name: '建模', exact: true}).click();
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900));
    await openFile('/usr/bin/open', ['-a', bundle, '--env', 'ESTER_MACOS_SUPPORT_DIR=' + profile, file]);
    await page.getByText('N=8', {exact: false}).first().waitFor({timeout: 20000});
    const banner = page.getByTestId('periodic-axes-confirm-banner').first();
    await banner.waitFor();
    for (const dim of [0, 1, 2, 3]) assert.ok(await banner.getByTestId('periodic-axes-confirm-' + dim + 'd').isEnabled());
    const custom = banner.getByTestId('periodic-axes-custom-toggle');
    await custom.click();
    await banner.getByTestId('periodic-axes-custom-row').waitFor();
    await custom.click();
    await capture('01-CIF周期方向');
    await banner.getByTestId('periodic-axes-confirm-3d').click();
    await banner.waitFor({state: 'hidden'});
    console.log('PASS Si CIF imported, 8 atoms, 0D–3D options, custom axes, XYZ confirmed');
    const opt = page.getByTestId('opus-sim-tab-opt');
    if (await opt.isVisible()) await opt.click();
    const panel = page.getByRole('region', {name: '晶胞优化', exact: true});
    const select = async (name) => {
      const item = panel.getByRole('radio', {name, exact: true});
      await item.click();
      assert.equal(await item.getAttribute('aria-checked'), 'true', name);
    };
    for (const name of ['变晶优化', '自由优化', '仅优化边长', '冻结指定轴', 'a', 'b', 'c']) await select(name);
    const checkChoices = async () => {
      const choices = panel.getByRole('radiogroup', {name: '晶胞自由度'}).getByRole('radio');
      const lines = await choices.evaluateAll(items => items.map(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return {label: el.textContent, lines: range.getClientRects().length, fits: el.scrollWidth <= el.clientWidth};
      }));
      assert.equal(lines.length, 3);
      assert.ok(lines.every(x => x.lines === 1 && x.fits), JSON.stringify(lines));
    };
    await checkChoices();
    await capture('02-变晶优化冻结轴');
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].setContentSize(1280, 800));
    await panel.getByRole('radio', {name:'c', exact:true}).scrollIntoViewIfNeeded();
    await checkChoices();
    await capture('03-窄窗口冻结轴');
    console.log('PASS 1440 and 1280 cell controls fit on one line');
    await select('固定晶胞');
    assert.equal(await panel.getByRole('radiogroup', {name: '晶胞自由度'}).count(), 0);
    assert.deepEqual(errors, []);
    console.log('PASS fixed / variable cell, free / lengths / frozen axes a b c, no renderer errors');
  } catch (e) {
    if (page) {
      console.error((await page.locator('body').innerText().catch(() => '')).slice(-1100), errors);
      await capture('diagnostic').catch(() => {});
    }
    throw e;
  } finally {
    if (app) await app.evaluate(({app}) => app.exit(0)).catch(() => {});
    await fs.rm(dir, {recursive: true, force: true});
  }
})().catch(e => {console.error(e); process.exitCode = 1;});


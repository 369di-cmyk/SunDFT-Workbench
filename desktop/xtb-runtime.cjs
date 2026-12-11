'use strict';
const path = require('node:path');
const fs = require('node:fs/promises');
const { assert, within } = require('./security.cjs');
const { developmentXtb } = require('./current-runtime.cjs');
const { installedRuntimeProof } = require('./installed-runtime-proof.cjs');
const contract = require('./xtb-runtime-contract.cjs');
const installedExecutables = new WeakMap();

function resolvedRuntime(runtime, proof) {
  if (proof) installedExecutables.set(runtime, { proof, executable: runtime.executable });
  return runtime;
}

function verifySharedXtbExecutable(runtime) {
  const installed = installedExecutables.get(runtime);
  return Boolean(installed && runtime.executable === installed.executable && installed.proof(installed.executable));
}

/** Bundled GFN variants and an explicitly configured external g-xTB CLI. No PATH search or acquisition. */
async function xtbRuntime({ packaged, resourcesPath, appPath, method, operation, periodic, externalGxtb, signal }) {
  if (method === 'gxtb') {
    assert(!periodic, 'XTB_RUNTIME_INVALID: g-xTB has no periodic route');
    assert(externalGxtb && typeof externalGxtb.resolve === 'function', 'GXTB_NOT_CONFIGURED: 请先在全局设置中配置 g-xTB 程序（用户自备）');
    return externalGxtb.resolve({signal});
  }
  const variantId = contract.runtimeSetVariant({ method, operation, periodic });
  if (process.platform === 'darwin') {
    if (variantId === 'fire') throw new Error('此版本尚未移植上游定制的周期 FIRE 优化器。');
    return require('./macos-runtime.cjs').xtb();
  }
  const selected = packaged ? null : developmentXtb(appPath, variantId);
  const root = packaged ? path.join(resourcesPath, 'xtb') : selected.root;
  const proof = packaged ? installedRuntimeProof(resourcesPath) : undefined;
  const observed = contract.fileIdentity(root, 'runtime.json', proof);
  let expectedManifest = selected?.manifestIdentity;
  let packagedVariants;
  if (packaged) {
    const provenance = path.resolve(resourcesPath, '../provenance'); let summaryIdentity;
    try {
      if (proof) proof(path.join(provenance, 'dependencies.json'));
      summaryIdentity = contract.fileIdentity(provenance, 'dependencies.json', proof);
    }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (summaryIdentity) {
      const summary = contract.readJson(provenance, summaryIdentity, undefined, proof), anchor = summary.xtb?.runtimeManifest;
      assert(summary.schema === 'sciyue-portable-dependency-summary/v1' && anchor?.path === 'runtime.json', 'XTB_RUNTIME_INVALID: package xTB manifest anchor required');
      expectedManifest = anchor;
      packagedVariants = summary.xtb.variants;
    }
  }
  const record = selected?.runtimeSet?.record ?? contract.validateDescriptor(contract.readJson(root, expectedManifest ?? observed, undefined, proof));
  if (contract.isRuntimeSet(record)) {
    assert(expectedManifest, 'XTB_RUNTIME_INVALID: package xTB manifest anchor required');
    const { variants } = selected?.runtimeSet ?? contract.verifyRuntimeVariant(root, expectedManifest, variantId, proof);
    if (packaged) {
      assert(contract.canonical(variants[variantId].engineIdentity) === contract.canonical(packagedVariants?.[variantId]),
        'XTB_RUNTIME_INVALID: package xTB variant anchors required');
    }
    const { root: subroot, entry, engineIdentity, version, gxtbRelease, hostVersion, hostCommit } = variants[variantId];
    const variantRoot = path.join(root, subroot);
    const executable = path.join(variantRoot, entry);
    return resolvedRuntime({ root: variantRoot, directory: path.dirname(executable), executable,
      dataDirectory: path.join(variantRoot, 'share/xtb'), version, engineIdentity,
      ...(gxtbRelease ? { gxtbRelease, hostVersion, hostCommit } : {}) }, proof);
  }
  assert(variantId !== 'gxtb' && variantId !== 'fire', 'XTB_RUNTIME_INCOMPLETE: requested runtime variant absent');
  const directory = path.join(root, 'bin'), dataDirectory = path.join(root, 'share/xtb');
  const executable = path.join(directory, 'xtb.exe');
  let members;
  if (record.schema === 'sciyue-xtb-bundled-runtime/v2') {
    // No environment override or self-declared local replacement bypasses the
    // fixed product descriptor anchor. Existing v1 remains its legacy scope.
    assert(expectedManifest, 'XTB_RUNTIME_INVALID: package xTB manifest anchor required');
    const inventory = contract.readJson(root, record.inventory, 8 * 1024 * 1024, proof);
    assert(inventory.schema === 'sciyue-xtb-runtime-inventory/v1', 'XTB_RUNTIME_INVALID: runtime inventory schema');
    members = contract.verifyMemberInventory(root, inventory.files, undefined, proof);
  } else {
    // Keep the previous v1 route at its existing scope, without calling its
    // observed bytes an official v2 rebuild or accepting a replacement alias.
    for (const relative of ['bin/libiomp5md.dll', 'bin/vcruntime140.dll']) contract.ordinary(root, relative, false, proof);
    members = ['bin', 'share/xtb'].flatMap(directory => contract.walk(root, directory, proof)).map(relative => contract.fileIdentity(root, relative, proof)).sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  }
  for (const relative of contract.REQUIRED) {
    const target = path.resolve(root, relative), stat = await fs.lstat(target);
    assert(within(root, target) && stat.isFile() && !stat.isSymbolicLink(), 'XTB_RUNTIME_INCOMPLETE: 缺少随包xTB运行文件');
    assert(members.some(row => row.path === relative), 'XTB_RUNTIME_INCOMPLETE: required parameter/executable absent from inventory');
  }
  return resolvedRuntime({ root, directory, executable, dataDirectory, version: record.version,
    engineIdentity: contract.engineIdentity(record, members, observed.sha256) }, proof);
}
module.exports = { xtbRuntime, verifySharedXtbExecutable };

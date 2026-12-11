// Assemble signed local updater candidates from accepted, byte-verified runtimes.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createPrivateKey, createPublicKey, generateKeyPairSync, verify } from 'node:crypto';
import { mkdir, open, readFile, stat, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createPortableContract } from './contract.mjs';
import { portableHarnessMembers } from './portable-harness.mjs';
import { projectPublicPortable, publicProvenance } from './public-portable.mjs';
import updatePackage from '../../desktop/update-package.cjs';
import { buildLauncher } from '../portable/launcher.mjs';
import { refreshPesProductRuntime } from '../portable/refresh-pes-product-runtime.mjs';
import { absent, ancestors, encoded, identity, inventory, readFileChecked, sha } from '../portable/io.mjs';
import { packageRelativePath } from '../portable-artifact-identity.mjs';

const launcher = 'Ester-Studio.exe';
const layout = 'runtime/portable-layout.json';
const app = 'runtime/resources/app/';
const chemistry = 'runtime/resources/chemistry/';
const tblite = '_internal/libtblite-0.dll';
const SHA = /^[a-f0-9]{64}$/;
const provenance = 'runtime/provenance/';
const manifest = provenance + 'portable-manifest.json';
const dependencies = provenance + 'dependencies.json';
const multiwfn = 'runtime/resources/multiwfn/';
const sourceMembers = ['desktop', 'scripts', 'src', 'public', 'licenses', 'skills',
  'docs/es-mcp.md', 'index.html', 'vite.config.ts', 'tsconfig.json', 'package.json', 'package-lock.json', 'LICENSE.txt'];
const multiwfnFiles = {
  'Multiwfn.exe': ['Multiwfn.exe', 36442112, '5184c53b00306beea1c9b85f45f339a528f1053cc329a043f34de653b34fa12b'],
  'libiomp5md.dll': ['libiomp5md.dll', 2047000, '0ad71f466d115d353dce94ba32b63e288f48198e89f551d46dcce461fedbd195'],
  'LICENSE.txt': ['LICENSE.txt', 1254, '0846f4144fd66d07a5b17e340863147a6797bbec871114d804ae620ffd7e8360'],
  'How-to-cite-Multiwfn.pdf': ['How to cite Multiwfn.pdf', 202872, 'ef2ff0c0c3aab9b4cfc93f3c60ff8023cdc3e65c3a4c16411827533fdc2414e6'],
};

async function put(root, member, bytes) {
  member = packageRelativePath(member);
  const destination = path.join(root, member);
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, bytes, { flag: 'wx' });
  return identity(member, bytes);
}

async function run(executable, args, cwd, logs, label) {
  const stdout = await open(path.join(logs, label + '.stdout.log'), 'wx');
  const stderr = await open(path.join(logs, label + '.stderr.log'), 'wx');
  try {
    await new Promise((resolve, reject) => {
      const child = spawn(executable, args, { cwd, shell: false, windowsHide: true, stdio: ['ignore', stdout.fd, stderr.fd] });
      child.once('error', reject);
      child.once('close', code => code === 0 ? resolve() : reject(Error(label + ' failed with exit ' + code)));
    });
  } finally {
    await Promise.all([stdout.close(), stderr.close()]);
  }
  return readFile(path.join(logs, label + '.stdout.log'), 'utf8');
}

function rows(manifest) {
  const found = new Map();
  const aliases = new Set();
  for (const row of manifest.files) {
    const name = packageRelativePath(row.path);
    assert(!aliases.has(name.toLowerCase()), 'Duplicate package member');
    assert(Number.isSafeInteger(row.bytes) && row.bytes >= 0 && /^[a-f0-9]{64}$/.test(row.sha256), 'Invalid member identity');
    aliases.add(name.toLowerCase());
    found.set(name, row);
  }
  return found;
}

function excluded(name) {
  return !(name.startsWith('runtime/') || name.startsWith('licenses/') || name === 'README.txt') ||
    name.startsWith(app) || name.startsWith(provenance) || name.startsWith(multiwfn) ||
    name.startsWith('runtime/state/') || name.startsWith('runtime/components/') || name.startsWith('runtime/resources/net/') ||
    /^licenses\/NET(?:\/|-)/.test(name) || [launcher, layout, 'LICENSE.txt', 'licenses/README.md'].includes(name);
}

async function addMultiwfn(options, candidate, source) {
  const members = {};
  for (const [name, [input, bytes, sha256]] of Object.entries(multiwfnFiles)) {
    const record = await put(candidate, multiwfn + name, await readFileChecked(path.join(options.multiwfnInput, input), { bytes, sha256 }));
    members[name] = { bytes: record.bytes, sha256: record.sha256 };
  }
  // The six settings follow the existing job-local Multiwfn configuration.
  // End-user external executable paths are kept in their own ES profile.
  const settings = Buffer.from('nthreads= 4\nidelvirorb= 0\ncompthres= 0\nbndordthres= 0\nisilent= 1\niaddprefix= 0\n');
  const settingsRecord = await put(candidate, multiwfn + 'settings.ini', settings);
  members['settings.ini'] = { bytes: settingsRecord.bytes, sha256: settingsRecord.sha256 };
  const metadata = { schema: 'es-bundled-multiwfn/v1', version: '2026.11.13', updateDate: '2026-11-13',
    website: 'https://sobereva.com/multiwfn', authors: ['Tian Lu'],
    source: 'Existing Multiwfn Windows x64 distribution. Version observed in native startup.',
    citations: ['10.1002/jcc.22885', '10.1063/5.0216272'], files: members };
  await put(candidate, multiwfn + 'provenance.json', encoded(metadata));
  const intel = 'licenses/runtime-distribution/intel/openmp-2023/';
  for (const name of ['Intel-Developer-Tools-EULA.rtf', 'fredist.txt', 'license.txt', 'tpp.txt']) {
    const member = intel + name;
    try { await put(candidate, member, await readFileChecked(path.join(source, member))); }
    catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const original = await readFileChecked(path.join(source, member));
      await readFileChecked(path.join(candidate, member), identity(member, original));
    }
  }
  return metadata;
}

async function addNetCoreLicenses(candidate, source, applicationFiles) {
  if (!applicationFiles.includes('desktop/chemistry/pes_net_anysolv_warp.py')) return '';
  for (const name of [
    'licenses/NET-CORE-ADAPTATIONS.md',
    'licenses/NET-CORE-UPSTREAM.json',
    'licenses/NET-CORE/metatrain-2026.4.1-LICENSE.txt',
    'licenses/NET-CORE/anysolv-0.1.0-LICENSE.txt',
    'licenses/NET-CORE/e3nn-0.4.0-LICENSE.txt',
    'licenses/NET-CORE/e3nn-0.4.0-NOTICE.txt',
  ]) {
    await put(candidate, name, await readFileChecked(path.join(source, name)));
  }
  return '\n## 随主程序交付的 NET 改编代码\n\n' +
    '- [改编代码及原许可](NET-CORE-ADAPTATIONS.md)\n' +
    '- [上游版本与来源记录](NET-CORE-UPSTREAM.json)\n';
}

async function sourceSnapshot(options, destination, logs) {
  const commit = await run('git', ['rev-parse', options.commit + '^{commit}'], options.checkout, logs, 'commit');
  assert.equal(commit.trim(), options.commit);
  const archive = path.join(logs, 'tracked-source.tar');
  await run('git', ['archive', '--format=tar', '--output=' + archive, options.commit, '--', ...sourceMembers],
    options.checkout, logs, 'source-export');
  await mkdir(destination);
  await run('tar.exe', ['-xf', archive, '-C', destination], options.checkout, logs, 'source-extract');
  const dependencyLock = await readFileChecked(path.join(destination, 'package-lock.json'));
  assert((await readFileChecked(path.join(options.nodeModules, '..', 'package-lock.json'))).equals(dependencyLock),
    'The prepared node_modules belong to another package lock');
  await symlink(options.nodeModules, path.join(destination, 'node_modules'), 'junction');

  // Reuse the accepted runtime dependency bytes. If the rendering dependency
  // needs patching, the build must prepare a private copy before it proceeds.
  const require = createRequire(path.join(destination, 'package.json'));
  const { transformLocked3Dmol } = require('./scripts/3dmol-bond-primitives.cjs');
  const mol = await readFile(path.join(options.nodeModules, '3dmol/build/3Dmol.js'), 'utf8');
  assert.equal(transformLocked3Dmol(mol), mol, 'Use an already prepared 3Dmol dependency for this assembly');
  await run(process.execPath, ['scripts/prepare-chemistry.mjs'], destination, logs, 'prepare-public-assets');

  const lockName = 'desktop/packaging/native-toolchain.lock.json';
  const lockBytes = await readFileChecked(path.join(destination, lockName));
  const lock = JSON.parse(lockBytes);
  const locked = await readFileChecked(path.join(options.compilerOwner, lock.inventory.path), lock.inventory);
  await put(destination, lock.inventory.path, locked);
  for (const item of JSON.parse(locked).files.filter(row => row.path.startsWith('compiler/'))) {
    const member = lock.root + '/' + item.path;
    await put(destination, member, await readFileChecked(path.join(options.compilerOwner, member), item));
  }
  await mkdir(path.join(destination, '.cache/builds'), { recursive: true });
  return identity(lockName, lockBytes);
}

async function nativeBuild(options, source) {
  if (!options.nativeBuildReceipt) return null;
  const { path: receiptPath, bytes, sha256, sourceRoot, overlay, gitObject, contentSnapshot } = options.nativeBuildReceipt;
  assert(path.isAbsolute(receiptPath) && path.isAbsolute(sourceRoot));
  const receipt = JSON.parse(await readFileChecked(receiptPath, { bytes, sha256 }));
  assert.equal(receipt.schema, 'sciyue-native-candidate-v1');
  assert(receipt.passed && receipt.cliExitCode === 0);
  assert.equal(receipt.entry, 'engine.exe');
  assert.equal(path.resolve(sourceRoot, receipt.output), path.resolve(options.nativeRoot));
  const refs = [...receipt.sourceFiles, ...receipt.builderSources, receipt.profile,
    receipt.runtimeLock, receipt.toolchainLock, receipt.xtbLock];
  for (const ref of refs) {
    const contents = await readFileChecked(path.join(source, packageRelativePath(ref.path)), ref);
    if (ref === receipt.runtimeLock) {
      const lockedTblite = JSON.parse(contents).versions?.tblite;
      assert(typeof lockedTblite === 'string' && lockedTblite === receipt.versions?.tblite,
        'The native tblite declaration differs from its verified runtime lock');
    }
  }
  for (const ref of [receipt.buildContract, receipt.sourceReview, receipt.analysisClosure, receipt.execution]) {
    await readFileChecked(path.join(sourceRoot, packageRelativePath(ref.path)), ref);
  }
  let snapshot;
  if (contentSnapshot) {
    const snapshotPath = path.join(sourceRoot, 'source-snapshot.json');
    const raw = await readFileChecked(snapshotPath);
    const captured = JSON.parse(raw);
    assert.equal(captured.kind, 'private-native-content-snapshot');
    assert.equal(captured.identity, contentSnapshot);
    assert.equal(sha(Buffer.from(JSON.stringify(captured.files))), contentSnapshot);
    const capturedFiles = rows(captured);
    assert(capturedFiles.size > 0);
    for (const ref of refs) assert.deepEqual(capturedFiles.get(ref.path), ref);
    for (const [member, expected] of capturedFiles) {
      await readFileChecked(path.join(sourceRoot, member), expected);
      await readFileChecked(path.join(source, member), expected);
    }
    snapshot = { identity: contentSnapshot, record: identity(snapshotPath, raw), checkedMembers: capturedFiles.size };
  }
  const files = rows(receipt);
  assert.equal(files.size, receipt.fileCount);
  assert(files.has(receipt.entry));
  const inputs = new Map([...files.keys()].map(name => [name, path.join(options.nativeRoot, name)]));
  if (overlay) {
    assert(path.isAbsolute(overlay.path) && path.isAbsolute(overlay.sourceRoot));
    const planned = JSON.parse(await readFileChecked(overlay.path, overlay));
    assert.equal(planned.schema, 'sy-local-native-library-replacement/v1');
    assert.deepEqual(planned.parentReceipt, { path: path.relative(sourceRoot, receiptPath).replaceAll('\\', '/'), bytes, sha256 });
    assert.deepEqual(planned.sourceFiles, receipt.sourceFiles);
    assert.deepEqual(planned.builderSources, receipt.builderSources);
    for (const replacement of planned.replacements) {
      const name = packageRelativePath(replacement.target);
      assert.deepEqual(files.get(name), replacement.before);
      assert(replacement.abi.compatible);
      assert.equal(replacement.after.path, name);
      assert.equal(replacement.after.bytes, replacement.file.bytes);
      assert.equal(replacement.after.sha256, replacement.file.sha256);
      files.set(name, replacement.after);
      inputs.set(name, path.join(overlay.sourceRoot, packageRelativePath(replacement.file.path)));
    }
    assert.deepEqual(files, rows(planned));
  }
  return { files, inputs, backend: receipt.backend, versions: receipt.versions,
    receipt: { path: receiptPath, bytes, sha256, gitObject, contentSnapshot: snapshot,
      buildContract: receipt.buildContract, overlay: overlay && { path: overlay.path, bytes: overlay.bytes, sha256: overlay.sha256 } } };
}

export function updaterNativeProvenance({ native, accepted, seed, seedNative, sourceCommit }) {
  const acceptedEntry = accepted.get(chemistry + 'engine.exe');
  const entry = native ? native.files.get('engine.exe') : acceptedEntry && { ...acceptedEntry, path: 'engine.exe' };
  const library = native ? native.files.get(tblite) : accepted.get(chemistry + tblite);
  assert(entry && library, 'The selected native runtime must contain the engine and tblite library');
  const { backend, versions } = native ?? seedNative ?? {};
  const origin = native ? { candidateReceiptSha256: native.receipt.sha256,
    buildContractSha256: native.receipt.buildContract.sha256 } : seedNative?.origin;
  assert.equal(backend, 'OpenBLAS', 'Explicit native backend declaration required');
  assert(typeof versions?.tblite === 'string' && versions.tblite.trim(), 'Explicit native tblite version required');
  assert(SHA.test(origin?.candidateReceiptSha256 ?? '') && SHA.test(origin?.buildContractSha256 ?? ''),
    'Explicit native build origin required');
  if (!native) {
    assert.deepEqual(entry, seedNative.entry, 'The inherited native declaration belongs to another engine');
    assert.deepEqual(library, seed.get(chemistry + tblite), 'The inherited native declaration belongs to another tblite library');
  }
  const reference = { authority: native ? 'current-native-build' : 'accepted-native-member-inventory',
    sourceCommit, ...entry, path: chemistry + 'engine.exe' };
  return { reference, summary: { ...reference, backend, versions, entry, origin } };
}

export async function recoverAcceptedNativeDeclaration({ proof, accepted, source }) {
  assert(proof?.nativeBuildReceipt, 'A verified native receipt is required to recover the accepted declaration');
  const native = await nativeBuild(proof, source);
  for (const name of ['engine.exe', tblite]) {
    const member = native.files.get(name);
    assert(member, 'Accepted native proof has no ' + name);
    assert.deepEqual(accepted.get(chemistry + name), { ...member, path: chemistry + name },
      'Accepted runtime differs from verified native proof: ' + name);
    await readFileChecked(native.inputs.get(name), member);
  }
  return { backend: native.backend, versions: native.versions, entry: native.files.get('engine.exe'),
    origin: { candidateReceiptSha256: native.receipt.sha256, buildContractSha256: native.receipt.buildContract.sha256 } };
}

async function packageCandidate(options, source, lock, version, trust, privateKeyPath, evidence) {
  const logs = path.join(options.output, 'v' + version);
  await mkdir(logs);
  const sourcePackage = path.join(source, 'package.json');
  const pkg = JSON.parse(await readFileChecked(sourcePackage));
  const official = trust.channel === 'official';
  if (options.startArchive || official) {
    assert.equal(pkg.version, version, 'The selected source must declare the target machine version');
  } else {
    pkg.version = pkg.displayVersion = version;
    await writeFile(sourcePackage, encoded(pkg));
  }
  const revision = options.revision ?? '';
  const candidateId = options.candidateId ?? 'es-updater-v' + version + '-internal';
  const contract = createPortableContract({ root: source });
  const dist = path.join(logs, 'dist');
  await run(process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit'], source, logs, 'typecheck');
  await run(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--configLoader', 'runner',
    '--outDir', dist, '--emptyOutDir=false'], source, logs, 'frontend');
  const launcherBuild = await buildLauncher(contract, { run: 'updater-' + version.replaceAll('.', '-'),
    tools: { lock }, executeApproved: true });

  const rootName = 'Ester-Studio-v' + version;
  const candidate = path.join(logs, official ? 'program-staging' : rootName);
  const frozenOptions = options.waitForNativeBuild
    ? { ...options, ...await options.waitForNativeBuild() }
    : options;
  const native = await nativeBuild(frozenOptions, source);
  await mkdir(candidate);
  await put(candidate, launcher, await readFileChecked(path.join(source, launcherBuild.data.artifact.path), launcherBuild.data.artifact));
  for (const [name, expected] of evidence.accepted) {
    if (excluded(name)) continue;
    if (name.startsWith(chemistry)) {
      if (native) continue;
      await put(candidate, name, await readFileChecked(path.join(options.nativeRoot, name.slice(chemistry.length)), expected));
    } else {
      // Product-owned PES sources are derived below from the verified runtime
      // seed and this candidate's selected checkout.
      const expectedSeed = name.startsWith('runtime/resources/pes/') ? evidence.seed.get(name) : expected;
      assert(expectedSeed, 'Missing portable runtime seed member ' + name);
      await put(candidate, name, await readFileChecked(path.join(options.seedRoot, name), expectedSeed));
    }
  }
  if (native) {
    for (const [name, expected] of native.files) {
      await put(candidate, chemistry + name, await readFileChecked(native.inputs.get(name), expected));
    }
  }
  await put(candidate, layout, encoded(contract.layout.descriptor(version)));
  const license = await readFileChecked(path.join(source, 'LICENSE.txt'));
  for (const dest of ['LICENSE.txt', app + 'LICENSE.txt']) await put(candidate, dest, license);
  for (const name of contract.applicationFiles.filter(name => name !== 'dist')) {
    if (name.startsWith('node_modules/')) {
      const expected = evidence.accepted.get(app + name);
      assert(expected, 'Application dependency requires an accepted runtime member: ' + name);
      await put(candidate, app + name, await readFileChecked(path.join(options.seedRoot, app + name), expected));
    } else {
      await put(candidate, app + name, await readFileChecked(path.join(source, name)));
    }
  }
  for (const row of await inventory(dist)) {
    await put(candidate, app + 'dist/' + row.path, await readFileChecked(path.join(dist, row.path), row));
  }
  await put(candidate, app + 'desktop/update-package-trust.json', encoded(trust));
  await put(candidate, app + 'package.json', encoded(Object.fromEntries(
    [...['name', 'version', 'displayVersion', 'releaseChannel', 'private', 'type', 'main', 'productName'].map(key => [key, pkg[key]]),
      ['sciyueBuildRevision', revision]])));
  const harness = await portableHarnessMembers(source);
  for (const [name, bytes] of harness) await put(candidate, name, bytes);

  const inputDependency = JSON.parse(await readFileChecked(path.join(options.seedRoot, dependencies), evidence.seed.get(dependencies)));
  assert.equal(inputDependency.schema, 'sciyue-portable-dependency-summary/v1');
  const { net, netExpansion, ...retained } = inputDependency;
  assert.equal(pkg.devDependencies.electron, retained.electron);
  const nativeReferenceCommit = native ? options.commit : evidence.baseCommit;
  let acceptedDeclaration = retained.native;
  let acceptedDeclarationProof;
  if (!native && !acceptedDeclaration?.versions?.tblite && options.acceptedNativeProof) {
    acceptedDeclaration = await recoverAcceptedNativeDeclaration({ proof: options.acceptedNativeProof,
      accepted: evidence.accepted, source });
    acceptedDeclarationProof = { candidateReceiptSha256: acceptedDeclaration.origin.candidateReceiptSha256,
      buildContractSha256: acceptedDeclaration.origin.buildContractSha256 };
  }
  const nativeProvenance = updaterNativeProvenance({ native, accepted: evidence.accepted, seed: evidence.seed,
    seedNative: acceptedDeclaration, sourceCommit: nativeReferenceCommit });
  retained.native = nativeProvenance.summary;
  if (native) retained.frozenChemistryRuntime = { sourceCommit: options.commit, entry: nativeProvenance.reference };
  if (retained.netDispersionRuntime?.assets) {
    retained.netDispersionRuntime.assets = retained.netDispersionRuntime.assets.filter(item =>
      !item.path.startsWith('runtime/resources/net/'));
    for (const item of retained.netDispersionRuntime.assets) {
      await readFileChecked(path.join(candidate, packageRelativePath(item.path)), item);
    }
  }
  await put(candidate, dependencies, encoded(retained));
  const owner = await put(logs, 'pes-staging-owner.json', encoded({ schema: 'ester-pes-staging-owner/v1',
    sourceRoot: source, stagingRoot: candidate, sourcePackageSha256: sha(await readFileChecked(sourcePackage)), packageVersion: version }));
  const refresh = await refreshPesProductRuntime({ sourceRoot: source, stagingRoot: candidate, stagingReceipt: path.join(logs, owner.path) });
  await put(logs, 'pes-refresh.json', encoded(refresh));
  const pesManifest = 'runtime/resources/pes/runtime.json';
  await readFileChecked(path.join(candidate, pesManifest),
    options.startArchive || official ? refresh.manifest : evidence.accepted.get(pesManifest));
  for (const row of refresh.refreshed) {
    const name = 'runtime/resources/pes/' + row.path;
    const expected = options.startArchive || official ? row : evidence.accepted.get(name);
    assert(expected, 'Missing accepted PES source identity: ' + name);
    await readFileChecked(path.join(candidate, name), expected);
  }
  let multiwfnMetadata;
  if (!official) {
    multiwfnMetadata = await addMultiwfn(options, candidate, source);
    const netCoreLicenses = await addNetCoreLicenses(candidate, source, contract.applicationFiles);
    const index = await readFileChecked(path.join(options.seedRoot, 'licenses/README.md'), evidence.seed.get('licenses/README.md'));
    const cleanedIndex = index.toString('utf8')
      .replace(/^# Ester Studio [^\r\n]+/, '# Ester Studio ' + version + ' 自动更新内测第三方许可')
      .split(/\r?\n/).filter(line => !line.includes('NET-RUNTIME-NOTICE.md')).join('\n');
    await put(candidate, 'licenses/README.md', Buffer.from(cleanedIndex +
      '\n## Multiwfn\n\nMultiwfn 2026.11.13。随包提供许可、引用说明、字节摘要和来源记录。\n' +
      '\n- [Multiwfn 原许可](../runtime/resources/multiwfn/LICENSE.txt)\n' +
      '- [随包来源记录](../runtime/resources/multiwfn/provenance.json)\n' +
      '- [Intel OpenMP 2023 可分发材料](runtime-distribution/intel/openmp-2023/fredist.txt)\n' + netCoreLicenses));
  }
  const after = JSON.parse(await readFile(path.join(candidate, dependencies), 'utf8'));
  await writeFile(path.join(candidate, dependencies), encoded(publicProvenance(after)));
  await put(candidate, provenance + 'release.json', encoded({ schema: 'ester-local-updater-candidate/v1', version,
    candidateId, revision, sourceCommit: options.commit, nativeReferenceCommit, publicDistributionApproved: false,
    uploadPerformed: false, multiwfn: multiwfnMetadata }));
  // Exercise removal by ownership in the first local update. This signed
  // fixture belongs to the starting candidate only.
  if (!official && version === '2.2.1') {
    await put(candidate, provenance + 'retired-updater-fixture.txt', Buffer.from('Local updater acceptance fixture.\n'));
  }
  const files = await inventory(candidate);
  await put(candidate, manifest, encoded({ schema: 'ester-local-updater-portable-manifest/v1', version,
    peVersion: contract.peVersion, displayVersion: contract.displayVersion, candidateId, revision, sourceCommit: options.commit,
    manifestSelfExcludedFromHashes: true, publicDistributionApproved: false, files }));
  const program = official ? path.join(logs, rootName) : candidate;
  const publicProjection = official ? await projectPublicPortable({
    inputRoot: candidate, outputRoot: program, sourceRoot: options.official.licenseRoot,
    version, sourceCommit: options.commit, sourceArchiveName: rootName + '-source-code.zip',
  }) : undefined;
  if (publicProjection) await put(logs, 'public-projection.json', encoded(publicProjection));
  const signing = JSON.parse(await run(process.execPath, ['scripts/release/sign-update-package.mjs',
    '--directory', program, '--version', version, ...(revision ? ['--revision', revision] : []), '--channel', trust.channel,
    '--private-key-path', privateKeyPath], source, logs, 'sign'));
  const zipName = rootName + '-Windows-x64.zip';
  const zip = path.join(logs, zipName);
  const python = path.join(program, 'runtime/resources/pes/python/python.exe');
  await run(python, ['-I', '-B', 'scripts/release/zip-directory.py', '--directory', program,
    '--output', zip, '--root-name', rootName], source, logs, 'archive');
  assert((await stat(zip)).size < 2 * 1024 ** 3,
    'The actual program ZIP exceeds the single-attachment size limit');
  const verified = JSON.parse(await run(python, ['-I', '-B', 'scripts/release/updater-candidate-check.py',
    program, zip, rootName], source, logs, 'archive-readback'));
  const receipt = { version, candidateId, revision, sourceCommit: options.commit, acceptedPortableManifest: options.acceptedManifestSha256,
    seedPortableManifest: options.seedManifestSha256, nativeReferenceCommit, nativeBuild: native?.receipt,
    acceptedDeclarationProof, candidate: program, zip, zipName, signing,
    multiwfn: multiwfnMetadata, publicProjection, ...verified };
  await put(logs, 'candidate-receipt.json', encoded(receipt));
  return receipt;
}

async function verifyStartingCandidate(options) {
  const { path: zip, bytes, sha256 } = options.startArchive;
  assert(path.isAbsolute(zip) && Number.isSafeInteger(bytes) && bytes > 0 && /^[a-f0-9]{64}$/.test(sha256));
  assert(path.isAbsolute(options.privateKeyPath), 'Provide the existing internal signing key');
  const python = path.join(options.seedRoot, 'runtime/resources/pes/python/python.exe');
  const receipt = await run(python, ['-I', '-B', 'scripts/release/updater-candidate-check.py',
    '--inspect-start', zip, sha256, String(bytes)], options.scriptRoot, options.output, 'verified-start-archive');
  const { trust, manifest, signature } = JSON.parse(receipt);
  assert.equal(trust.channel, 'internal', 'A local upgrade fixture requires an internal signature');
  const keys = updatePackage.updatePublicKeys(trust);
  const signer = createPrivateKey(await readFileChecked(options.privateKeyPath));
  const signerDer = createPublicKey(signer).export({type:'spki', format:'der'});
  assert(keys.has(signerDer.toString('hex')), 'The existing starting package does not trust this internal signing key');
  const previousSigner = [...keys.values()].find(key => verify(null, Buffer.from(manifest), key, Buffer.from(signature,'base64')));
  assert(previousSigner, 'The starting package signature is invalid');
  const publicKeyDer = previousSigner.export({type:'spki',format:'der'});
  const parsed = updatePackage.validateManifest(JSON.parse(manifest));
  assert.equal(parsed.channel, trust.channel);
  assert(updatePackage.compareVersions(options.versions[0], parsed.version) > 0,
    'The newly built program must be newer than the existing signed start');
  return { trust, starting: { version: parsed.version, revision: parsed.revision, zip, bytes, sha256,
    manifestSha256: sha(Buffer.from(manifest)), trustFingerprint: sha(publicKeyDer) } };
}

export async function assembleUpdaterCandidates(options) {
  assert(process.platform === 'win32' && process.arch === 'x64');
  assert(/^[a-f0-9]{40}$/.test(options.commit));
  const versions = options.versions ?? ['2.2.1', '2.2.2'];
  const official = options.official;
  assert(!official || !options.startArchive, 'Official preparation and internal update fixtures use separate trust');
  if (options.startArchive || official) {
    assert(options.versions?.length === 1 && /^\d+\.\d+\.\d+$/.test(versions[0]));
    assert(/^g-[a-z0-9-]+$/.test(options.candidateId));
    assert(options.revision === undefined || /^(?:|r(?:[2-9]|[1-9]\d+))$/.test(options.revision));
  } else {
    assert.deepEqual(versions, ['2.2.1', '2.2.2'], 'Build two local test versions');
  }
  for (const input of ['checkout', 'nodeModules', 'compilerOwner', ...(!official ? ['multiwfnInput'] : []), 'sourceManifest',
    'seedRoot', 'nativeRoot', 'output']) assert(path.isAbsolute(options[input]), 'Provide an absolute ' + input);
  assert(path.parse(options.output).root.toLowerCase() === 'g:\\', 'Local candidate output belongs on G:');
  await ancestors(path.dirname(options.output));
  await absent(options.output);

  const sourceManifest = await readFileChecked(options.sourceManifest);
  const seedManifest = await readFileChecked(path.join(options.seedRoot, manifest));
  assert.equal(sha(sourceManifest), options.acceptedManifestSha256);
  assert.equal(sha(seedManifest), options.seedManifestSha256);
  const accepted = JSON.parse(sourceManifest);
  const evidence = { baseCommit: accepted.sourceCommit, accepted: rows(accepted), seed: rows(JSON.parse(seedManifest)) };
  await mkdir(options.output);
  let trust, starting, privateKeyPath;
  if (official) {
    assert(path.isAbsolute(official.licenseRoot) && path.isAbsolute(official.privateKeyPath),
      'Provide reviewed distribution licenses and the authorized official signer');
    privateKeyPath = official.privateKeyPath;
    const signer = createPrivateKey(await readFileChecked(privateKeyPath));
    assert.equal(signer.asymmetricKeyType, 'ed25519');
    trust = { channel: 'official', publicKeyPem: createPublicKey(signer).export({type:'spki',format:'pem'}) };
  } else if (options.startArchive) {
    const scriptRoot = fileURLToPath(new URL('../..', import.meta.url));
    ({ trust, starting } = await verifyStartingCandidate({ ...options, scriptRoot }));
    privateKeyPath = options.privateKeyPath;
  }
  if (options.startArchive || official) {
    if (!options.nativeBuildReceipt && !options.waitForNativeBuild) {
      const inputs = await readFileChecked(path.join(options.seedRoot, dependencies), evidence.seed.get(dependencies));
      const frozenCommit = JSON.parse(inputs).frozenChemistryRuntime?.sourceCommit;
      assert(/^[a-f0-9]{40}$/.test(frozenCommit ?? ''), 'A frozen native reference commit is required');
      const profile = JSON.parse(await run('git', ['show', frozenCommit + ':desktop/packaging/native-profile.json'],
        options.checkout, options.output, 'native-reference-profile'));
      await run('git', ['diff', '--exit-code', '--no-ext-diff', frozenCommit, options.commit,
        '--', 'desktop/packaging/native-profile.json', 'desktop/packaging/native-runtime.lock.json',
        'scripts/native', profile.spec, ...profile.nativeSources, ...profile.nativeDataSources],
      options.checkout, options.output, 'native-reference');
      evidence.baseCommit = frozenCommit;
    }
  } else {
    const signer = options.output + '-internal-signing';
    await mkdir(signer);
    privateKeyPath = path.join(signer, 'signer.pem');
    const { privateKey } = generateKeyPairSync('ed25519');
    await writeFile(privateKeyPath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { flag: 'wx', mode: 0o600 });
    const publicKeyPem = createPublicKey(privateKey).export({ type: 'spki', format: 'pem' });
    trust = { channel: 'internal', publicKeyPem };
  }
  const source = path.join(options.output, 'source');
  const lock = await sourceSnapshot(options, source, options.output);
  const receipts = [];
  for (const version of versions) receipts.push(await packageCandidate(options, source, lock, version, trust, privateKeyPath, evidence));
  await put(options.output, 'pair-receipt.json', encoded({ channel: trust.channel, releaseApi: updatePackage.RELEASE_API, starting, receipts }));
  return receipts;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [options] = process.argv.slice(2);
  const receipts = await assembleUpdaterCandidates(JSON.parse(await readFile(options, 'utf8')));
  console.log(JSON.stringify(receipts, null, 2));
}

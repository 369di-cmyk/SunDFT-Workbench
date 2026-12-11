'use strict';
const assert = require('node:assert/strict');
const { mock, test } = require('node:test');
const path = require('node:path');
const childProcess = require('node:child_process');

test('retry a transient self probe once, never assume an unknown writer is dead', async () => {
  const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
  const probe = mock.method(childProcess, 'execFile', (_helper, _args, _opts, done) => done(new Error('probe failed')));
  const { control } = require(path.join(root, 'desktop/macos-process.cjs'));
  const state = {hostId: 'test', bootId: 'test', processes: [
    {pid: process.pid, status: 'alive', creationFileTime: '1234'},
  ]};
  probe.mock.mockImplementationOnce((_helper, _args, _opts, done) => done(null, JSON.stringify(state)), 1);
  const self = {action: 'writer-owners', pids: [process.pid]};
  try {
    assert.deepEqual(await control(self, 3500), state);
    assert.equal(probe.mock.callCount(), 2);
    assert.equal((await control(self, 3500)).status, 'unknown');
    assert.equal(probe.mock.callCount(), 4);
    assert.equal((await control({...self, pids: [process.pid + 1]}, 3500)).status, 'unknown');
    assert.equal(probe.mock.callCount(), 5);
    const { createProcessIdentityProvider } = require(path.join(root, 'desktop/task-system/platform/process-identity.cjs'));
    const provider = createProcessIdentityProvider({platform: 'darwin'});
    probe.mock.mockImplementation((_helper, _args, _opts, done) => done(null, JSON.stringify(state)));
    await provider.inspectWriterOwners([process.pid]);
    assert.equal(probe.mock.calls.at(-1).arguments[2].timeout, 15000);
    await provider.inspectWriterOwners([process.pid + 1]);
    assert.equal(probe.mock.calls.at(-1).arguments[2].timeout, 3500);
    await createProcessIdentityProvider({platform: 'darwin', controlTimeoutMs: 400}).inspectWriterOwners([process.pid]);
    assert.equal(probe.mock.calls.at(-1).arguments[2].timeout, 400);
  } finally { probe.mock.restore(); }
});

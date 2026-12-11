'use strict';
const assert = require('node:assert/strict');
const { randomBytes, createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const app = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const {createNetDownloadPool} = require(path.join(app, 'desktop/net-download-pool.cjs'));

async function test() {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'ester-pool-')));
  try {
    const bytes = randomBytes(1024 * 1024 + 25);
    const artifact = {url: 'https://example.org/weight', bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex')};
    const starts = [];
    const fetcher = async (_url, {headers}) => {
      const range = new Headers(headers).get('Range');
      const start = range ? Number(/^bytes=(\d+)-$/.exec(range)[1]) : 0;
      starts.push(start);
      const end = start ? bytes.length : 524288;
      return new Response(bytes.subarray(start, end), {status: 206, headers: {
        'content-range': 'bytes ' + start + '-' + (end - 1) + '/' + bytes.length,
        'content-length': String(end - start), etag: '"weight-v1"'}});
    };
    const pool = createNetDownloadPool({root, fetcher, idleMs: 4000});
    const opts = {signal: new AbortController().signal, policy: 'official'};
    const downloaded = await pool.acquire(artifact, opts);
    assert.deepEqual(await fs.readFile(downloaded.file), bytes);
    assert.deepEqual(starts, [0, 524288]);
    assert.equal((await pool.acquire(artifact, opts)).reused, true);
    assert.equal(starts.length, 2);
    await assert.rejects(pool.acquire({...artifact, sha256: '0'.repeat(64)}, opts),
      error => error.code === 'NET_ARTIFACT_MISMATCH' || /校验|SHA-256/.test(error.message));
    console.log('PASS 206 range continuation, cache reuse and corrupted weight rejection');
  } finally { await fs.rm(root, {recursive: true, force: true}); }
}
test().catch(error => { console.error(error); process.exitCode = 1; });

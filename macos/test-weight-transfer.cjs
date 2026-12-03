'use strict';
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { macWeightResponse } = require('../desktop/macos-weight-transfer.cjs');
const bytes = randomBytes(2 * 1024 ** 2 + 37);
const url = 'https://download.example/model';
const signal = new AbortController().signal;

async function exercise() {
  let interrupted = 0;
  const fetchRange = async (_fetch, _url, _signal, headers) => {
    const [,start,end] = /^bytes=(\d+)-(\d+)$/.exec(headers.Range).map(Number);
    const data = bytes.subarray(start, end + 1);
    const partial = start === 512 * 1024 && interrupted++ === 0;
    return new Response(partial ? data.subarray(0, 16) : data, {status: 206,
      headers: {'content-range': 'bytes ' + start + '-' + end + '/' + bytes.length}});
  };
  const result = await macWeightResponse(fetchRange, null, url, bytes.length, signal, 1000, () => {});
  assert.deepEqual(Buffer.from(await result.arrayBuffer()), bytes);
  assert.equal(interrupted, 2);
  const incorrect = await macWeightResponse(async () => new Response(bytes.subarray(0, 16), {status:206}),
    null, url, bytes.length, signal, 1000, () => {});
  await assert.rejects(incorrect.arrayBuffer(), /分段位置/);
  const full = await macWeightResponse(async () => new Response(bytes), null, url, bytes.length, signal, 1000, () => {});
  assert.deepEqual(Buffer.from(await full.arrayBuffer()), bytes);
  console.log('Range recovery, byte order, invalid ranges and full-response fallback passed.');
}
exercise().catch(error => { console.error(error); process.exitCode = 1; });

'use strict';
const { Readable } = require('node:stream');
const { withIdleAbort } = require('./component-download.cjs');

// S3 supports byte ranges. Retry individual slices on interrupted Mac downloads.
// The caller still checks the exact size and SHA-256 before publishing the weight.
async function macWeightResponse(fetchAsset, fetcher, location, size, signal, idleMs, touch) {
  const block = 512 * 1024;
  const stop = new AbortController();
  const lifetime = AbortSignal.any([signal, stop.signal]);
  const part = async (start, end, owner) => {
    const headers = { Range: 'bytes=' + start + '-' + end };
    return fetchAsset(fetcher, location, owner, headers);
  };
  const end = Math.min(size, block) - 1;
  const first = await part(0, end, lifetime);
  if (first.status !== 206) return first;
  const read = async (response, start, end, progress) => {
    const expected = 'bytes ' + start + '-' + end + '/' + size;
    if (response.status !== 206 || response.headers.get('content-range') !== expected || !response.body) {
      await response.body?.cancel();
      throw new Error('模型下载分段位置与发行清单不符。');
    }
    const chunks = [];
    let bytes = 0;
    for await (const chunk of Readable.fromWeb(response.body)) {
      bytes += chunk.length;
      if (bytes > end - start + 1) throw new Error('模型下载分段过大。');
      chunks.push(chunk);
      progress();
      touch();
    }
    if (bytes !== end - start + 1) throw new Error('模型下载分段未完整接收。');
    return Buffer.concat(chunks, bytes);
  };
  const get = async (start, initial) => {
    const last = Math.min(size, start + block) - 1;
    for (let attempt = 0; ; attempt++) {
      lifetime.throwIfAborted();
      try {
        return await withIdleAbort(lifetime, idleMs, async (owner, progress) => {
          const response = initial && attempt === 0 ? initial : await part(start, last, owner);
          return read(response, start, last, progress);
        });
      } catch (error) {
        lifetime.throwIfAborted();
        if (attempt >= 2) throw error;
      }
    }
  };
  async function* blocks() {
    try {
      for (let start = 0; start < size; start += 6 * block) {
        const batch = [];
        for (let off = start; off < Math.min(size, start + 6 * block); off += block) {
          batch.push(get(off, off === 0 ? first : undefined));
        }
        for (const bytes of await Promise.all(batch)) yield bytes;
      }
    } finally { stop.abort(); }
  }
  return new Response(Readable.toWeb(Readable.from(blocks())), {headers: {'content-length': String(size)}});
}
module.exports = { macWeightResponse };

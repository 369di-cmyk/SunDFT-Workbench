'use strict';
const path = require('node:path');
const { execFile } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
async function control(request, timeout) {
  if (!['host', 'writer-owners', 'inspect'].includes(request.action)) return { status: 'unknown', reason: 'MACOS_TASK_ACTION_UNAVAILABLE' };
  const pids = request.action === 'inspect' ? [request.pid] : (request.pids || []);
  if (pids.length > 256 || !pids.every(pid => Number.isInteger(pid) && pid > 0 && pid <= 0x7fffffff)) return { status: 'unknown' };
  const helper = path.join(__dirname, '..', 'macos', 'owner');
  const probe = budget => new Promise(resolve => {
    execFile(helper, [request.action, ...pids.map(String)], { timeout: budget, maxBuffer: 2*1024*1024 }, (error, text) => {
      if (!error) { try { resolve(JSON.parse(text)); return; } catch {} }
      resolve({ status: 'unknown', reason: 'MACOS_PROCESS_IDENTITY_UNAVAILABLE' });
    });
  });
  // A cold launch of the signed helper can miss the first self probe.
  // Retry once within the deadline. Never infer that an unknown owner is dead.
  const started = performance.now();
  const result = await probe(timeout);
  if (request.action !== 'writer-owners' || !pids.includes(process.pid)) return result;
  const own = result?.processes?.find(row => row.pid === process.pid);
  if (result?.hostId && result?.bootId && own?.status === 'alive' && own.creationFileTime) return result;
  const remaining = Math.floor(timeout - (performance.now() - started) - 75);
  if (!(remaining > 0)) return result;
  await delay(75);
  return probe(remaining);
}
module.exports = { control };

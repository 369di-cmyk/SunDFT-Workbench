'use strict';
const path = require('node:path');
const { execFile } = require('node:child_process');
async function control(request, timeout) {
  if (!['host', 'writer-owners', 'inspect'].includes(request.action)) return { status: 'unknown', reason: 'MACOS_TASK_ACTION_UNAVAILABLE' };
  const pids = request.action === 'inspect' ? [request.pid] : (request.pids || []);
  if (pids.length > 256 || !pids.every(pid => Number.isInteger(pid) && pid > 0 && pid <= 0x7fffffff)) return { status: 'unknown' };
  const helper = path.join(__dirname, '..', 'macos', 'owner');
  return new Promise(resolve => {
    execFile(helper, [request.action, ...pids.map(String)], { timeout, maxBuffer: 2*1024*1024 }, (error, text) => {
      if (!error) { try { resolve(JSON.parse(text)); return; } catch {} }
      resolve({ status: 'unknown', reason: 'MACOS_PROCESS_IDENTITY_UNAVAILABLE' });
    });
  });
}
module.exports = { control };

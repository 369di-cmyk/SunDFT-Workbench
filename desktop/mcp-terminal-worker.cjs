'use strict';

// ConPTY's backing worker may remain referenced after the shell exits. Owning
// each PTY in a dedicated process closes its handles along with the session.
let terminal;
let stopping = false;
let chunks = [];
let flushJob;

function flush() {
  if (flushJob) clearImmediate(flushJob);
  flushJob = undefined;
  if (!chunks.length) return;
  if (process.connected) process.send({ type: 'data', data: chunks.join('') });
  chunks = [];
}

function finish(message, exitCode) {
  flush();
  if (process.connected) process.send(message, () => process.exit(exitCode));
  else process.exit(exitCode);
}

function stop() {
  if (!terminal || stopping) return;
  stopping = true;
  terminal.kill();
}

process.on('message', message => {
  try {
    if (!terminal) {
      if (message.type !== 'start') return;
      terminal = require('node-pty').spawn(message.shell, message.args, message.options);
      terminal.onData(data => {
        if (!process.connected) return;
        chunks.push(data);
        flushJob ??= setImmediate(flush);
      });
      terminal.onExit(({ exitCode, signal }) => finish({ type: 'exit', exitCode, signal }, 0));
      process.send({ type: 'started', pid: terminal.pid });
    } else if (message.type === 'stop') stop();
    else if (!stopping && message.type === 'write') terminal.write(message.data);
    else if (!stopping && message.type === 'resize') terminal.resize(message.cols, message.rows);
  } catch (error) {
    finish({ type: 'failure', error: error.message }, 1);
  }
});

process.on('disconnect', () => {
  if (terminal) stop();
  else process.exit(0);
});

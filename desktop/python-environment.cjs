'use strict';

const path = require('node:path');

function pythonEnvironment(executable) {
  if (process.platform === 'darwin') return { ...process.env, PATH: [path.dirname(executable), '/usr/bin', '/bin'].join(':') };
  const python = path.dirname(executable);
  const windows = process.env.SystemRoot || 'C:\\Windows';
  // Windows compares PATH keys case-insensitively. Use the bundled DLLs first.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'PATH'));
  env.PATH = [path.join(python, 'Library', 'bin'), python, path.join(windows, 'System32'), windows].join(path.delimiter);
  return env;
}

module.exports = { pythonEnvironment };

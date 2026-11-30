'use strict';

const { randomUUID } = require('node:crypto');
const { fork } = require('node:child_process');
const { mkdirSync, statSync, unlinkSync, writeFileSync } = require('node:fs');
const { homedir } = require('node:os');
const { dirname, isAbsolute, join } = require('node:path');

const clients = new Set(['powershell', 'codex', 'claude', 'dsh']);
const agentCommands = { codex: 'es-codex', claude: 'es-claude', dsh: 'es-dsh' };
const sessionIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const powershellQuote = value => `'${value.replaceAll("'", "''")}'`;
const dimension = value => Number.isInteger(value) && value > 0 && value <= 32767;

const launchConsoleApplication = String.raw`
if ($esClient.CommandType -eq 'Application' -and $esClient.Source -like '*.exe') {
  $esProcessInfo = [System.Diagnostics.ProcessStartInfo]::new()
  $esProcessInfo.FileName = $esClient.Source
  $esProcessInfo.UseShellExecute = $false
  if ($PWD.Provider.Name -eq 'FileSystem') { $esProcessInfo.WorkingDirectory = $PWD.ProviderPath }
  $esProcessInfo.Arguments = ($esArguments | ForEach-Object {
    $esEscaped = ([string]$_ -replace '(\\*)"', '$1$1\"') -replace '(\\+)$', '$1$1'
    '"' + $esEscaped + '"'
  }) -join ' '
  $esProcess = [System.Diagnostics.Process]::Start($esProcessInfo)
  try { $esProcess.WaitForExit(); $global:LASTEXITCODE = $esProcess.ExitCode }
  finally { $esProcess.Dispose() }
} else {
  & $esClient @esArguments
}`;

function clientCommand(client, connection, dataDirectory) {
  const server = {
    command: connection.command,
    args: [...connection.args, '--client', client],
    env: connection.env,
  };
  let file;
  let commandArguments;
  if (client === 'codex') {
    const tomlEnv = Object.entries(server.env).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join(', ');
    const config = `mcp_servers.ester_studio={command=${JSON.stringify(server.command)}, args=${JSON.stringify(server.args)}, env={${tomlEnv}}}`;
    // Batch shims receive a TOML form with no embedded native argv quotes.
    const literal = value => value.includes("'''") ? JSON.stringify(value) : `'''${value}'''`;
    const shimEnv = Object.entries(server.env).map(([key, value]) => `${key}=${literal(value)}`).join(', ');
    const shimConfig = `mcp_servers.ester_studio={command=${literal(server.command)}, args=[${server.args.map(literal).join(', ')}], env={${shimEnv}}}`;
    commandArguments = `$esArguments = @('-c', ${powershellQuote(config)}) + $args\nif ($esClient.Source -like '*.cmd') { $esArguments[1] = ${powershellQuote(shimConfig)} }`;
  } else {
    mkdirSync(dataDirectory, { recursive: true });
    const claude = client === 'claude';
    file = join(dataDirectory, `${randomUUID()}${claude ? '.json' : '.yml'}`);
    const contents = claude ? { mcpServers: { ester_studio: { type: 'stdio', ...server } } } : [{
      insert: [{ id: 'mcp-ester-studio', name: '@deepseek-ai/dsh-mcp-client', config: { serverName: 'ester_studio', transport: 'stdio', ...server } }],
    }];
    // JSON is a YAML 1.2 subset, so the DSH patch preserves literal Windows paths.
    writeFileSync(file, JSON.stringify(contents, null, 2), { encoding: 'utf8', flag: 'wx' });
    commandArguments = claude ? `$esArguments = $args + @('--mcp-config', ${powershellQuote(file)})` : `$esArguments = @('--profile', 'tui', '--patch', ${powershellQuote(file)}) + $args`;
  }
  const body = `$esClient = Get-Command ${client}.exe,${client}.cmd,${client} -ErrorAction SilentlyContinue | Select-Object -First 1\nif ($esClient) {\n${commandArguments}\n${launchConsoleApplication}\n} else {\nWrite-Host 'Ester Studio: ${client} was not found on PATH.'\n}`;
  return { file, body };
}

function clientBootstrap(client, connection, dataDirectory) {
  if (!connection) {
    if (client !== 'powershell') throw new Error('当前窗口的 MCP 连接尚未就绪。');
    return { args: ['-NoLogo'], files: [] };
  }
  const files = [];
  const scripts = [];
  let selected;
  try {
    for (const [name, command] of Object.entries(agentCommands)) {
      const { file, body } = clientCommand(name, connection, dataDirectory);
      if (file) files.push(file);
      scripts.push(`if (-not (Get-Command ${command} -ErrorAction SilentlyContinue)) {\nfunction ${command} {\n${body}\n}\n}`);
      if (name === client) selected = `& {\n${body}\n}`;
    }
  } catch (error) {
    removeConfigs(files);
    throw error;
  }
  if (selected) scripts.push(selected);
  return { args: ['-NoLogo', '-NoExit', '-EncodedCommand', Buffer.from(scripts.join('\n'), 'utf16le').toString('base64')], files };
}

function removeConfigs(files) {
  const errors = [];
  for (const file of files) {
    try { unlinkSync(file); } catch (error) { if (error.code !== 'ENOENT') errors.push(error); }
  }
  return errors.length > 0;
}

function projectDirectory(projectIndexPath) {
  if (typeof projectIndexPath === 'string' && isAbsolute(projectIndexPath)) {
    const directory = dirname(projectIndexPath);
    if (statSync(directory, { throwIfNoEntry: false })?.isDirectory()) return directory;
  }
  return homedir();
}

function createTerminalHost({ userDataPath, trackWorker }) {
  const sessions = new Map();
  const current = (owner, id) => {
    const session = sessions.get(owner);
    return session?.id === id ? session : undefined;
  };
  function stop(session) {
    if (session.stopping) return;
    session.stopping = true;
    send(session, { type: 'stop' });
  }
  function send(session, message) {
    if (session.worker.connected) session.worker.send(message, error => {
      if (error && session.worker.connected) session.worker.kill();
    });
  }
  function start(owner, request, { connectionConfig, projectIndexPath, publish }) {
    const mac = process.platform === 'darwin';
    if (mac && request?.client !== 'powershell') throw new Error('此版本支持本机 zsh 终端；外部 MCP 客户端快捷启动尚待移植。');
    if (!mac && process.platform !== 'win32') throw new Error('当前平台没有内置终端。');
    if (!request || !sessionIdPattern.test(request.id) || !dimension(request.cols) || !dimension(request.rows) || !clients.has(request.client)) {
      throw new Error('终端会话参数无效。');
    }
    if (sessions.has(owner)) throw new Error('此窗口已有终端会话。');
    const cwd = projectDirectory(projectIndexPath);
    const { args, files } = mac ? { args: ['-l'], files: [] } : clientBootstrap(request.client, connectionConfig, join(userDataPath, 'mcp-terminal'));
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => {
      const name = key.toUpperCase();
      return name !== 'ELECTRON_RUN_AS_NODE' && !name.startsWith('ES_MCP_');
    }));
    for (const [key, value] of Object.entries(connectionConfig?.env ?? {})) {
      if (key.startsWith('ES_MCP_')) env[key] = value;
    }
    env.TERM = 'xterm-256color';
    let worker;
    try {
      worker = fork(join(__dirname, 'mcp-terminal-worker.cjs'), [], {
        windowsHide: true, execArgv: [], stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
        env: { ...env, ELECTRON_RUN_AS_NODE: '1' },
      });
    } catch (error) {
      removeConfigs(files);
      throw new Error(`终端启动失败。${error.message}`);
    }
    const session = {
      id: request.id, worker, cols: request.cols, rows: request.rows,
      done: new Promise(resolve => worker.once('close', resolve)),
    };
    sessions.set(owner, session);
    return new Promise((resolve, reject) => {
      let started = false;
      let error;
      let exit;
      worker.on('message', message => {
        if (message.type === 'started') {
          started = true;
          resolve({ id: session.id, pid: message.pid });
        } else if (message.type === 'data' && !session.retired) publish({ type: 'data', id: session.id, data: message.data });
        else if (message.type === 'failure') error = message.error;
        else if (message.type === 'exit') exit = message;
      });
      worker.on('error', cause => { error = cause.message; });
      worker.once('close', (code, signal) => {
        sessions.delete(owner);
        const cleanupError = removeConfigs(files);
        if (!started) { reject(new Error(`终端启动失败。${error ?? `终端进程退出 (${code ?? signal})。`}`)); return; }
        const warning = error ?? (cleanupError ? '无法移除本次连接的临时配置。' : undefined)
          ?? (!exit && code ? `终端进程异常退出（${code}）。` : undefined);
        if (!session.retired) publish({ type: 'exit', id: session.id, exitCode: exit?.exitCode, signal: exit?.signal ?? signal, warning });
      });
      try { trackWorker?.(worker); }
      catch (cause) {
        error = cause.message;
        // No start message has been sent, so this exact worker has no shell.
        // A disconnect that arrives before its bootstrap listener can be lost.
        worker.kill();
        return;
      }
      const shell = mac ? '/bin/zsh' : join(env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      send(session, { type: 'start', shell, args, options: { name: 'xterm-256color', cols: request.cols, rows: request.rows, cwd, env, ...(mac ? {} : { useConpty: true, useConptyDll: true }) } });
    });
  }
  function closeOwner(owner) {
    const session = sessions.get(owner);
    if (!session) return;
    session.retired = true;
    stop(session);
    return session.done;
  }
  return {
    start,
    write(owner, id, data) {
      if (typeof data !== 'string') throw new Error('终端输入必须是文本。');
      const session = current(owner, id);
      if (session && !session.stopping) send(session, { type: 'write', data });
    },
    resize(owner, id, cols, rows) {
      if (!dimension(cols) || !dimension(rows)) throw new Error('终端尺寸无效。');
      const session = current(owner, id);
      if (!session?.worker.connected || session.stopping || (session.cols === cols && session.rows === rows)) return;
      send(session, { type: 'resize', cols, rows });
      Object.assign(session, { cols, rows });
    },
    stop(owner, id) {
      const session = current(owner, id);
      if (session) stop(session);
    },
    closeOwner,
    close() { return Promise.all([...sessions.keys()].map(closeOwner)); },
  };
}

module.exports = { createTerminalHost, clientBootstrap };

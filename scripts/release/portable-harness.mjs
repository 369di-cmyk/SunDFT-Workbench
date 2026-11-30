import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';
import { identity, inventory, readFileChecked } from '../portable/io.mjs';

export const skillSourceDirectory = 'skills/ester-studio';
export const bundledSkillPrefix = 'harness/skills/';
const skillName = 'ester-studio';
const archiveName = 'ester-studio-skill.zip';

async function readSkill(sourceRoot) {
  const source = join(sourceRoot, skillSourceDirectory);
  const files = await inventory(source);
  assert(files.some(file => file.path === 'SKILL.md'), 'Ester Studio Skill is missing SKILL.md');
  assert.equal(new Set(files.map(file => file.path.toLowerCase())).size, files.length, 'Case-colliding Skill files');
  return Promise.all(files.map(async file => ({
    name: `${skillName}/${file.path}`,
    bytes: await readFileChecked(join(source, file.path), file),
  })));
}

// Standard ZIP32 with raw DEFLATE, UTF-8 names and fixed build metadata.
function archiveSkill(files) {
  const parts = [], directory = [];
  let offset = 0, directorySize = 0;
  assert(files.length < 0xffff, 'Skill exceeds ZIP32 file count');
  for (const { name, bytes } of files) {
    const filename = Buffer.from(name, 'utf8');
    const body = deflateRawSync(bytes);
    assert(filename.length <= 0xffff && bytes.length < 0xffffffff && body.length < 0xffffffff && offset < 0xffffffff,
      'Skill member exceeds ZIP32 format limits');
    const metadata = Buffer.alloc(26);
    metadata.writeUInt16LE(20, 0); // Required ZIP version.
    metadata.writeUInt16LE(0x0800, 2); // UTF-8.
    metadata.writeUInt16LE(8, 4); // DEFLATE.
    metadata.writeUInt16LE(33, 8); // DOS date 1980-01-01.
    metadata.writeUInt32LE(crc32(bytes), 10);
    metadata.writeUInt32LE(body.length, 14);
    metadata.writeUInt32LE(bytes.length, 18);
    metadata.writeUInt16LE(filename.length, 22);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    metadata.copy(local, 4);
    parts.push(local, filename, body);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(20, 4);
    metadata.copy(central, 6);
    central.writeUInt32LE(offset, 42);
    directory.push(central, filename);
    offset += local.length + filename.length + body.length;
    directorySize += central.length + filename.length;
  }
  assert(offset < 0xffffffff && directorySize < 0xffffffff, 'Skill archive exceeds ZIP32 format limits');
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directorySize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, ...directory, end]);
}

export async function esterStudioSkillArchive(sourceRoot) {
  return archiveSkill(await readSkill(sourceRoot));
}

export async function portableHarnessMembers(sourceRoot) {
  const source = await readFileChecked(join(sourceRoot, 'src/web/mcp/setup-prompt.ts'));
  const prompt = /^export const ES_MCP_SETUP_PROMPT = String\.raw`([^\x60]+)`;$/m.exec(source.toString('utf8'))?.[1];
  assert(prompt && !prompt.includes('${'), 'Could not read the product MCP setup prompt');
  const readme = [
    '# Ester Studio 随包目录',
    '',
    '- [exports/](exports/) 保存导出的图、结构、轨迹、输入及分析文件。',
    '- [work/](work/) 保存你允许助手创建的会话工作文件。',
    '- 导出时优先使用指定的绝对保存位置。预览入口传 `save:true` 可保存到随包目录，显式目标仍优先。',
    '- 从解压后的目录启动 Ester Studio。移动便携包后，重新启动并按新位置验证外部连接。',
    '- 外部 Agent 可另存 [Ester Studio Skill ZIP](skills/ester-studio-skill.zip)，解压后按客户端方法安装整个 `ester-studio/` 目录。亦可直接使用 [随包 Skill](skills/ester-studio/SKILL.md) 所在目录。',
    '',
    '连接后调用 `es_capabilities({"guide":true})` 查看本版本使用说明。用 `tools/list` 或 `es_capabilities` 查当前窗口的工具、参数及示例。',
    '',
    '## 通用配置提示词',
    '',
    '```text',
    prompt.replaceAll('\r\n', '\n'),
    '```',
    '',
  ].join('\n');
  const skill = await readSkill(sourceRoot);
  return new Map([
    ['harness/README.md', Buffer.from(readme, 'utf8')],
    ['harness/exports/.keep', Buffer.alloc(0)],
    ['harness/work/.keep', Buffer.alloc(0)],
    ...skill.map(({ name, bytes }) => [`${bundledSkillPrefix}${name}`, bytes]),
    [`${bundledSkillPrefix}${archiveName}`, archiveSkill(skill)],
  ]);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [destination] = process.argv.slice(2);
  assert(destination && process.argv.length === 3, `用法：node scripts/release/portable-harness.mjs <${archiveName} 的保存路径>`);
  const output = resolve(destination);
  const bytes = await esterStudioSkillArchive(resolve(import.meta.dirname, '../..'));
  await writeFile(output, bytes, { flag: 'wx' });
  await readFileChecked(output, identity(output, bytes));
  console.log(JSON.stringify(identity(output, bytes)));
}

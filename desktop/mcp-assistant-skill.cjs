'use strict';

const { lstat, open, realpath } = require('node:fs/promises');
const { basename, dirname, join, resolve } = require('node:path');

const readSkillName = 'assistant_read_skill';

function assistantSkillRoot({ packaged, appPath, resourcesPath }) {
  if (process.platform === 'darwin') return join(appPath, 'skills', 'ester-studio');
  return packaged
    ? resolve(resourcesPath, '..', '..', 'harness', 'skills', 'ester-studio')
    : join(appPath, 'skills', 'ester-studio');
}

async function readMember(root, member, signal) {
  const path = join(root, member);
  // A packaged guide may select only its own regular members, including after resolving links.
  const memberInfo = await lstat(path);
  if (!memberInfo.isFile() || await realpath(path) !== path) throw new Error('ES 使用指南需要目录内的常规文件。');
  const file = await open(path, 'r');
  try {
    const opened = await file.stat();
    if (!opened.isFile() || memberInfo.dev !== opened.dev || memberInfo.ino !== opened.ino)
      throw new Error('读取期间指南文件发生了替换。');
    return await file.readFile({ encoding: 'utf8', signal });
  } finally {
    await file.close();
  }
}

async function loadAssistantSkill(directory) {
  const root = join(await realpath(dirname(directory)), basename(directory));
  if (!(await lstat(root)).isDirectory()) throw new Error('随包指南目录不可用。');
  const entry = await readMember(root, 'SKILL.md');
  const chapters = new Set(Array.from(entry.matchAll(/\]\((references\/[a-z][a-z0-9-]*\.md)\)/g), match => match[1]));
  if (!chapters.size) throw new Error('ES 使用指南中没有有效的章节链接。');
  return {
    instructions: `以下是 Ester Studio 随产品提供的使用指南入口。需要具体操作路线、建议设置或结果接续时，按目标调用 ${readSkillName}，用章节链接作 chapter。已有回执足够时可直接继续。工具参数和当前能力以实际开放的工具为准。\n\n${entry}`,
    tool: {
      name: readSkillName,
      description: 'Read a chapter of the bundled Ester Studio usage guide when it applies to the current task. Use the chapter link listed in the system instructions.',
      parameters: {
        type: 'object',
        properties: { chapter: { type: 'string', enum: [...chapters] } },
        required: ['chapter'],
        additionalProperties: false,
      },
    },
    async read(args, signal) {
      const { chapter } = args;
      if (Object.keys(args).length !== 1 || !chapters.has(chapter))
        throw Object.assign(new Error('请使用 ES 使用指南入口列出的章节链接。'), { code: 'invalid_arguments' });
      try {
        return { chapter, content: await readMember(root, chapter, signal) };
      } catch (cause) {
        signal.throwIfAborted();
        throw Object.assign(new Error('随产品提供的这一章暂时无法读取。可用 es_capabilities 查询当前工具。', { cause }),
          { code: 'assistant_skill_unavailable' });
      }
    },
  };
}

module.exports = { assistantSkillRoot, loadAssistantSkill, readSkillName };

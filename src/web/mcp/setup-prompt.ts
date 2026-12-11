// The confirmed portable-package setup prompt. See docs/es-agent-dock-plan.md.
export const ES_MCP_SETUP_PROMPT = String.raw`我的 ES 位置 <填写 ES 安装目录、便携解压目录或 Ester-Studio.exe 的完整路径>

请把这套 Ester Studio 接入你当前运行的本机 Agent，MCP 服务名为 ester_studio。请直接完成配置和连接验证。若我还没有提供路径，请向我索取这一项。

1. 确定 ES 目录。如果我给的是 Ester-Studio.exe，以它所在的目录为准。保留路径中的空格和中文。若我给的是压缩包，请告诉我需要提供解压后的路径。
2. 核对 MCP 入口。优先采用 ES 的 MCP 连接面板为本机生成的命令。2.2.2 新安装的 command 是安装根目录下 mcp\es-mcp-bridge.exe 的绝对路径，args 为空，桥自行定位对应安装。对于已有 2.2.1，按常见便携包布局，command 是 ES 目录下 runtime\Ester-Studio-host.exe 的绝对路径，args 第一项是同包 runtime\resources\app\desktop\mcp\stdio.cjs 的绝对路径，环境变量为 ELECTRON_RUN_AS_NODE=1。需要指定 ES_MCP_DISCOVERY_DIR 时，从本机当前 Windows 用户的 LOCALAPPDATA 解析 Ester Studio\MCP\v1。确认启动程序和脚本实际存在后再写配置。若找不到入口，请说明查到的情况。
3. 配置当前客户端。按你当前版本支持的本地 stdio MCP 配置方式，优先登记到用户级，让后续新会话也能使用。只新增或更新 ester_studio 这一项。更新时沿用已有的客户端标识，新登记时使用当前客户端的稳定标识。适配器的 --client 参数可指定该标识。如果你的版本通过启动配置载入 MCP，请按实际支持的方式配置。
4. 验证连接。请先调用 es_connect({}) 连接这套 ES 的现有窗口，若软件尚未运行，由适配器启动同一便携包并等待工作台就绪。若实际回执显示启动失败，请按回执检查入口和路径，必要时启动我指定的 Ester-Studio.exe 后重试。首次连接时请提醒我回到目标 ES 窗口，点击「仅本次」或「记住此客户端」。通过后调用 es_context，告诉我当前项目和模型。若有多个窗口且无法根据我提供的信息确定目标，请列出实际候选让我选。

请按实际结果告诉我进展。如果配置已经写好，而当前会话需要重载或重新启动才能加载，请告诉我这个客户端具体怎么做。以 es_context 的实际回执作为连接成功的依据。`;

export function createMcpSkillSyncPrompt(version: string): string {
  return [
    `我的 ES 位置 <填写 ES 安装目录、便携解压目录或 Ester-Studio.exe 的完整路径>（目标随包 Skill 版本：v${version}）`,
    '',
    '请把你当前客户端已安装的 ester-studio Skill 同步更新到这套 Ester Studio 的最新随包版本：',
    '1. 定位随包 Skill 源目录：若 ES 目录下存在 active-slot.txt，读取其中的活动槽位名 <slot>，取 app\\<slot>\\harness\\skills\\ester-studio（或 apps\\<slot>\\harness\\skills\\ester-studio）；若为便携目录，直接取 harness\\skills\\ester-studio。确认 SKILL.md 与 references/ 完整存在。',
    '2. 仅更新你当前客户端用户级 skills 目录下的 ester-studio 文件夹（整目录替换为最新随包文件，不要改动其他 Skill 或 ES 安装目录）。',
    '3. 完成后核对 SKILL.md 与 references/ 文件列表，并告知我已同步到的路径与结果。',
  ].join('\n');
}

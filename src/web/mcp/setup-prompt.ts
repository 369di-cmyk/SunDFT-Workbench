// The confirmed portable-package setup prompt. See docs/es-agent-dock-plan.md.
export const ES_MCP_SETUP_PROMPT = String.raw`我的 ES 位置 <填写 ES 解压目录或 Ester-Studio.exe 的完整路径>

请把这套 Ester Studio 接入你当前运行的本机 Agent，MCP 服务名为 ester_studio。请直接完成配置和连接验证。若我还没有提供路径，请向我索取这一项。

1. 确定 ES 目录。如果我给的是 Ester-Studio.exe，以它所在的目录为准。保留路径中的空格和中文。若我给的是压缩包，请告诉我需要提供解压后的路径。
2. 核对 MCP 入口。优先使用该发行包自带的连接说明。按常见便携包布局，command 是 ES 目录下 runtime\Ester-Studio-host.exe 的绝对路径，args 第一项是同包 runtime\resources\app\desktop\mcp\stdio.cjs 的绝对路径，环境变量为 ELECTRON_RUN_AS_NODE=1。需要指定 ES_MCP_DISCOVERY_DIR 时，从本机当前 Windows 用户的 LOCALAPPDATA 解析 Ester Studio\MCP\v1。确认启动程序和脚本实际存在后再写配置。若找不到入口，请说明查到的情况。
3. 配置当前客户端。按你当前版本支持的本地 stdio MCP 配置方式，优先登记到用户级，让后续新会话也能使用。只新增或更新 ester_studio 这一项。更新时沿用已有的客户端标识，新登记时使用当前客户端的稳定标识。适配器的 --client 参数可指定该标识。如果你的版本通过启动配置载入 MCP，请按实际支持的方式配置。
4. 验证连接。请先调用 es_connect({}) 连接这套 ES 的现有窗口，若软件尚未运行，由适配器启动同一便携包并等待工作台就绪。若实际回执显示启动失败，请按回执检查入口和路径，必要时启动我指定的 Ester-Studio.exe 后重试。首次连接时请提醒我回到目标 ES 窗口，点击「仅本次」或「记住此客户端」。通过后调用 es_context，告诉我当前项目和模型。若有多个窗口且无法根据我提供的信息确定目标，请列出实际候选让我选。

请按实际结果告诉我进展。如果配置已经写好，而当前会话需要重载或重新启动才能加载，请告诉我这个客户端具体怎么做。以 es_context 的实际回执作为连接成功的依据。`;

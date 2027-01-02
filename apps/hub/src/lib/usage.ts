/** Starting points paraphrased from the pinned release documentation. */
export const usage: Record<string, readonly [string, string]> = {
  'application-icons': [
    'Choose Classic Tunnelde under Settings → Appearance → Application icon, or apply it from the plugin details. It applies to the app window, tray, Dock and in-app branding.',
    '在「设置 → 外观 → 应用图标」中选择 Classic Tunnelde，也可在插件详情中应用。所选图标将用于应用窗口、系统托盘、Dock 和应用内品牌标识。',
  ],
  'file-icons': [
    'Choose the icon pack under Settings → Files → File icon theme. Its mappings include filenames such as package lockfiles and multi-part extensions such as tar.gz.',
    '在「设置 → 文件 → 文件图标主题」中选择此图标包。支持按文件名识别依赖锁文件，以及 tar.gz 等多段扩展名。',
  ],
  'file-previews': [
    'Select a file and press Space, or choose Preview from the file browser or Quick Access. Large media reads use bounded ranges, and closing the preview releases its resources.',
    '选中文件后按空格，或在文件浏览器、快速访问中选择「预览」。大文件按范围读取，关闭预览时会释放相关资源。',
  ],
  prettier: [
    'Open a supported file and choose Format document from the editor toolbar. Successful formatting produces an undoable edit. You can also paste code into the plugin’s tool view.',
    '在编辑器工具栏选择「格式化文档」。格式化操作支持撤销，也可在插件的工具视图中粘贴代码进行处理。',
  ],
  'quick-commands': [
    'Open the command library, choose a live SSH terminal, and save a command for that host or for all hosts. Choose Insert to review the text in your terminal before running it. Run sends the text and Enter to the selected terminal.',
    '在命令库中选择已连接的 SSH 终端。保存命令时，可选择仅用于当前主机或适用于所有主机。「插入」可在执行前核对命令，「运行」则在目标终端中直接执行。',
  ],
  sshfs: [
    'Open Mount setup in the plugin details for platform requirements. Select a saved host and set up a remote directory and an empty local mount point. The desktop host manages the SSH connection.',
    '在插件详情打开「挂载指南」，查看各平台所需组件。选择已保存的主机，配置远程目录及空的本地挂载点。SSH 连接由桌面端管理。',
  ],
  'sshfs-lite': [
    'Open Mount setup in the plugin details. The Lite and Node variants share the same host-managed rules. Mounts default to read-only.',
    '在插件详情中打开「挂载指南」。Lite 版和 Node.js 版共用桌面端管理的挂载规则，挂载默认为只读。',
  ],
  'studio-themes': [
    'Open the plugin details and choose Apply theme beside a palette. Applying it replaces the current appearance, accent and region color overrides.',
    '在插件详情中选择配色方案，点击「应用主题」。此操作将替换当前外观、强调色和各区域的自定义配色。',
  ],
  'syntax-highlighting': [
    'Review editor.read, approve the Node.js runtime, and start the plugin. Highlighting updates as you edit supported files and clears when the plugin stops.',
    '核对 editor.read 权限，允许使用 Node.js 运行时后启动插件。语法高亮随文件内容更新，停止插件后自动清除。',
  ],
  'tunnelde-ai': [
    'Open the plugin sidebar and configure the API service before starting a conversation. Review the scope and any tool requests before approving them.',
    '打开插件侧栏，配置 API 服务后开始对话。批准工具调用前，请确认授权范围和具体请求。',
  ],
  'tunnelde-claude-code': [
    'Open the sidebar, choose an installed Claude Code executable, and review the execution target and approvals. The plugin communicates with Claude Code over stream-json.',
    '打开侧栏，选择已安装的 Claude Code 可执行文件，并查看运行目标和审批设置。插件通过 stream-json 与 Claude Code 通信。',
  ],
  'tunnelde-codex': [
    'Open the sidebar and select the Codex executable and execution target. Review the approval settings before starting a conversation. The plugin uses Codex app-server.',
    '打开侧栏，选择 Codex 可执行文件和运行目标，并在开始对话前查看审批设置。插件通过 Codex app-server 与 Codex 通信。',
  ],
  'tunnelde-mcp': [
    'Configure the client scope and approval mode in the plugin view. Review the requested host permissions before starting the listener, which stays stopped after installation.',
    '在插件视图中配置客户端授权范围与审批模式。监听服务默认关闭，启动前请核对插件所需的宿主权限。',
  ],
  'tunnelde-pi': [
    'Open the plugin sidebar and explicitly select the Pi executable and target. Review which actions require approval before using the assistant.',
    '在插件侧栏选择 Pi 可执行文件和运行目标。启动助手前，请核对需要审批的操作。',
  ],
};

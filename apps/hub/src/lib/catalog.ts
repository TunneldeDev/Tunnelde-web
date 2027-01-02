import type { Lang } from '@tunnelde/ui/links';
import { translation } from '@tunnelde/ui/dictionary';
import { proseText } from '@tunnelde/ui/prose';
import { label, translateLabel } from '@tunnelde/ui/locale';
import data from '../../.data/hub.json';
import pins from '../../scripts/pins.json';
import { hubRepository, quickId } from '../../scripts/pins.mjs';
import { verifySnapshot } from '../../scripts/snapshot.mjs';
import type { SearchEntry } from './search';

export const hubRevision = pins.revision;
export const registryUrl =
  'https://github.com/' + hubRepository + '/blob/' + hubRevision + '/registry.json';

export const snapshot = verifySnapshot(data, pins);
export const themes = snapshot.themes;
export const { permissions, manifestRevisions } = snapshot;

export const categories = {
  workflow: ['Workflow', '效率工具'],
  files: ['Files & SSH', '文件与 SSH'],
  appearance: ['Appearance', '外观'],
  assistants: ['AI & assistants', 'AI 与助手'],
} as const;
export type Category = keyof typeof categories;
export type Runtime = 'frontend' | 'node' | 'theme' | 'declarative';

const curated: Record<
  string,
  [category: Category, chineseName: string, chineseDescription: string, tone: string]
> = {
  'quick-commands': [
    'workflow',
    '快捷命令',
    '保存常用 Shell 命令，在当前终端或指定的 SSH 终端中插入或执行。',
    'amber',
  ],
  prettier: [
    'workflow',
    'Prettier 代码格式化',
    '使用随包提供的离线引擎，格式化 JavaScript、TypeScript、Python、Lua 等多种语言及配置文件。',
    'rose',
  ],
  'syntax-highlighting': [
    'workflow',
    '语法高亮',
    '为本地或 SSH 主机上的源代码、配置文件和标记语言提供离线语法高亮。',
    'mint',
  ],
  sshfs: ['files', 'SSHFS', '管理已保存的 SSHFS 规则，使用专用连接并共享挂载状态。', 'cyan'],
  'sshfs-lite': [
    'files',
    'SSHFS Lite',
    '无需 Node.js，即可管理共享的 SSHFS 挂载规则和专用连接。',
    'sky',
  ],
  'file-previews': [
    'files',
    '常用文件预览',
    '预览本地或 SSH 主机上的图片、音频、视频、PDF、Markdown 和文本。',
    'rose',
  ],
  'studio-themes': [
    'appearance',
    'Studio 主题',
    '提供十二套适用于工作区和终端的深色与浅色配色方案，设计参考 VS Code、One Dark Pro 和 Dracula 等主题。',
    'lilac',
  ],
  'file-icons': [
    'appearance',
    '常用文件图标',
    '为本地和远程文件浏览器、编辑器标签页及预览提供易识别的文件图标和语言标记。',
    'mint',
  ],
  'application-icons': [
    'appearance',
    'Tunnelde 应用图标',
    '提供可替换的 Tunnelde 应用图标，包括银色图标发布前的经典设计。',
    'sky',
  ],
  'tunnelde-ai': [
    'assistants',
    'Tunnelde AI',
    '通过 API 接入对话服务，按授权范围调用工具，支持恢复远程助手会话。',
    'cyan',
  ],
  'tunnelde-claude-code': [
    'assistants',
    'Claude Code',
    '通过 stream-json 连接 Claude Code，支持选择可执行文件并审核 API 操作。',
    'amber',
  ],
  'tunnelde-codex': [
    'assistants',
    'Codex',
    '通过 app-server 连接 Codex，支持按范围审批操作，并可选用可持续运行的 SSH 助手。',
    'lilac',
  ],
  'tunnelde-mcp': [
    'assistants',
    'Tunnelde MCP',
    '通过本地 MCP 访问 SSH 会话、文件和后台任务，支持多主机授权范围、独立客户端端点及四种审批模式。',
    'sky',
  ],
  'tunnelde-pi': [
    'assistants',
    'Pi',
    '通过 RPC 连接 Pi，内置权限扩展，支持选择运行时及审核 API 操作。',
    'mint',
  ],
};

export const runtimeNames: Record<Runtime, readonly [string, string]> = {
  frontend: ['Trusted frontend', '可信前端'],
  node: ['Node.js', 'Node.js'],
  theme: ['Theme package', '外观扩展包'],
  declarative: ['Declarative', '声明式'],
};

const chineseTags: Record<string, string> = {
  appearance: '外观',
  icons: '图标',
  branding: '品牌',
  files: '文件',
  preview: '预览',
  media: '媒体',
  formatting: '格式化',
  'developer-tools': '开发工具',
  commands: '命令',
  remote: '远程',
  'no-node': '无需 Node.js',
  themes: '主题',
  dark: '深色',
  light: '浅色',
  syntax: '语法',
  editor: '编辑器',
  languages: '语言',
  ai: 'AI',
  chat: '聊天',
  automation: '自动化',
  vscode: 'VS Code',
  ssh: 'SSH',
  sshfs: 'SSHFS',
  pdf: 'PDF',
  markdown: 'Markdown',
  claude: 'Claude',
  codex: 'Codex',
  mcp: 'MCP',
  pi: 'Pi',
};

export const translate = (lang: Lang, english: string, chinese: string) =>
  translateLabel(lang, chinese, english);
export const categoryName = (category: Category, lang: Lang) => {
  const [english, chinese] = categories[category];
  return translate(lang, english, chinese);
};
export const runtimeName = (runtime: Runtime, lang: Lang) => translate(lang, ...runtimeNames[runtime]);
export const tagName = (tag: string, lang: Lang) =>
  translate(lang, tag, Object.hasOwn(chineseTags, tag) ? chineseTags[tag] : tag);

type RegistryEntry = (typeof snapshot.entries)[number];
export type Plugin = Omit<RegistryEntry, 'runtime'> & {
  runtime: Runtime;
  category: Category;
  chineseName: string;
  chineseDescription: string;
  tone: string;
};

export const plugins: Plugin[] = snapshot.entries.map((entry) => {
  const [category, chineseName, chineseDescription, tone] = Object.hasOwn(curated, entry.id)
    ? curated[entry.id]
    : ([inferCategory(entry), entry.name, entry.description, 'sky'] as const);
  return {
    ...entry,
    runtime: entry.runtime as Runtime,
    category,
    chineseName,
    chineseDescription,
    tone,
  };
});

function inferCategory(entry: RegistryEntry): Category {
  if (entry.tags.some((tag) => ['appearance', 'icons', 'themes'].includes(tag))) return 'appearance';
  if (entry.tags.some((tag) => ['files', 'preview', 'sshfs'].includes(tag))) return 'files';
  if (entry.tags.some((tag) => ['ai', 'mcp', 'chat'].includes(tag))) return 'assistants';
  return entry.runtime === 'theme' ? 'appearance' : 'workflow';
}

export const pluginById = (id: string) => plugins.find((entry) => entry.id === id);
export const quick = pluginById(quickId);
export const catalogOrder = quick ? [quick, ...plugins.filter((plugin) => plugin !== quick)] : plugins;
// Fill vacant slots from the registry without duplicating a card or the hero.
export function showcasePlugins(ids: string[], exclude?: Plugin) {
  const preferred = ids.map(pluginById).filter((plugin) => plugin !== undefined);
  return [...preferred, ...plugins.filter((plugin) => !preferred.includes(plugin))]
    .filter((plugin) => plugin !== exclude)
    .slice(0, ids.length);
}

export const availableCategories = (Object.keys(categories) as Category[]).filter((key) =>
  plugins.some((plugin) => plugin.category === key),
);

export const pluginName = (plugin: Plugin, lang: Lang) =>
  translate(lang, plugin.name, plugin.chineseName);
export const originalName = (plugin: Plugin, lang: Lang) =>
  pluginName(plugin, lang) !== plugin.name ? plugin.name : undefined;
export function description(plugin: Plugin, lang: Lang) {
  if (lang === 'zh-cn' && plugin.chineseDescription !== plugin.description)
    return plugin.chineseDescription;
  return label(lang, plugin.description) ?? proseText(plugin.description, lang, translation);
}
export const tags = [...new Set(plugins.flatMap((plugin) => plugin.tags as string[]))].sort();

export function searchEntry(plugin: Plugin, lang: Lang): SearchEntry {
  return {
    id: plugin.id,
    names: [...new Set([plugin.name, plugin.chineseName, pluginName(plugin, lang)])],
    descriptions: [
      ...new Set([plugin.description, plugin.chineseDescription, description(plugin, lang)]),
    ],
    author: plugin.author,
    tags: plugin.tags,
    tagNames: plugin.tags.flatMap((tag: string) => [tagName(tag, 'zh-cn'), tagName(tag, lang)]),
    category: plugin.category,
    runtime: plugin.runtime,
  };
}

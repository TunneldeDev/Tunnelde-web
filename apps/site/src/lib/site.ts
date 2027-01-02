import data from '../../../../packages/content/releases.json';
import type { Lang } from '@tunnelde/ui/links';
import { translateLabel } from '@tunnelde/ui/locale';
import { betaDownload } from './installers.mjs';

export type Installer = { name: string; url: string; size: number; digest: string | null };
export type DesktopRelease = {
  tag: string;
  version: string;
  beta: boolean;
  date: string;
  url: string;
  highlights: string[];
  notes: string;
  assets: Partial<Record<'windows' | 'armMac' | 'intelMac' | 'linux' | 'deb', Installer>>;
};
export const stable: DesktopRelease = data.stable;
export const history: DesktopRelease[] = data.history;
export const downloadableBeta: DesktopRelease | null = betaDownload(data);
export const archivedBeta = !data.beta && !!downloadableBeta;
export const source = 'https://github.com/TunneldeDev/Tunnelde';
export const choose = (lang: Lang) => (zh: string, en: string) => translateLabel(lang, zh, en);
export function dateLabel(date: string, lang: Lang) {
  return new Intl.DateTimeFormat(lang, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(date));
}
export const chapters = [
  [0, '统一工作区', 'One workspace'],
  [6, '选择连接方式', 'Connection types'],
  [12, '在标签页中打开远程桌面', 'Remote desktop in a tab'],
  [16, '搜索并连接 SSH 主机', 'Find a host and connect'],
  [21, 'SFTP 拖放传输', 'Drag and drop over SFTP'],
  [25, '后台文件传输', 'Background file transfers'],
  [31, '主机性能监控', 'Inspect performance'],
  [35, '通过跳板机连接内网', 'SSH jump hosts'],
  [40, '本地与远程端口转发', 'Port forwarding'],
  [46, '按功能配置代理', 'Proxy routing'],
  [53, '进入插件市场', 'Explore the Plugin Hub'],
  [61, '运行快捷命令', 'Quick Commands'],
  [66, '文件图标与预览', 'File icons and previews'],
  [71, '语法高亮与格式化', 'Highlight and format code'],
  [77, '分栏布局与主题', 'Splits and themes'],
  [84, '获取 Tunnelde', 'Get Tunnelde'],
] as const;

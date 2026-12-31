import { local, type Lang } from '@tunnelde/ui/links';
import type { Page } from './markdown.ts';
import { route, type Channel } from './routes.ts';
import { translateLabel } from '@tunnelde/ui/locale';

export const translate = (lang: Lang) => (zh: string, en: string) => translateLabel(lang, zh, en);

export function section(page: Page): 'guide' | 'development' | 'sdk' {
  return page.channel === 'sdk' ? 'sdk' : page.slug.startsWith('development') ? 'development' : 'guide';
}

export function navigation(page: Page, all: Page[]) {
  const { lang, channel } = page;
  const t = translate(lang);
  const desktop = channel === 'sdk' ? 'stable' : channel;
  const guide = local(lang, route(desktop, 'guide'));
  const start = local(lang, route(desktop, ''));
  const dev = local(lang, route(desktop, 'development'));
  const sdk = local(lang, 'sdk');
  const active = section(page);
  const docs = all.filter(
    (item) => item.lang === lang && item.channel === channel && section(item) === active,
  );
  const groups: { label: string; items: Page[] }[] = [];
  const pending = new Map(docs.map((doc) => [doc.slug, doc]));
  function add(label: string, slugs: string[]) {
    const items: Page[] = [];
    for (const slug of slugs) {
      const doc = pending.get(slug);
      if (doc) {
        items.push(doc);
        pending.delete(slug);
      }
    }
    if (items.length) groups.push({ label, items });
  }
  function folder(label: string, name: string) {
    add(
      label,
      [...pending.keys()].filter((slug) => slug.startsWith(name + '/')),
    );
  }
  if (active === 'guide') {
    add(t('入门', 'Getting started'), [
      '',
      'guide',
      'guide/connection-methods',
      'guide/settings',
      'guide/shortcuts',
    ]);
    add(t('日常使用', 'Everyday tasks'), [
      'guide/terminal',
      'guide/files',
      'guide/network-storage',
      'guide/monitoring',
      'guide/history',
      'guide/search',
      'guide/plugins',
      'guide/ai-assistants',
    ]);
    add(t('维护与排查', 'Maintenance'), [
      'guide/connection-quality',
      'guide/troubleshooting',
      'guide/updates',
      'guide/storage',
      'guide/logging',
    ]);
  } else if (active === 'sdk') {
    add(t('入门', 'Getting started'), ['', 'overview', 'reference', 'api', 'development', 'migration']);
    add(t('插件示例', 'Plugin examples'), ['examples']);
    const examples = groups.at(-1);
    if (examples)
      for (const [slug, doc] of pending)
        if (slug.startsWith('examples/')) {
          examples.items.push(doc);
          pending.delete(slug);
        }
    add(
      t('运行时与接口', 'Runtime and APIs'),
      [
        'plugin-api',
        'plugin-activation',
        'plugin-events',
        'request-cancellation',
        'runtime-resources',
        'background-tasks',
        'runner-recovery',
        'agent-testing',
        'assistant-deployments',
      ].map((name) => 'development/' + name),
    );
    add(
      t('配置与存储', 'Settings and storage'),
      [...pending.keys()].filter((slug) => /\/(preferences|profiles|storage|configuration)/.test(slug)),
    );
    folder(t('功能扩展', 'Extensions'), 'development');
    add(
      t('历史版本', 'Release archive'),
      [...pending.keys()].filter((slug) => slug.startsWith('releases')),
    );
  } else {
    add(t('参与开发', 'Contributing'), [
      'development',
      'development/contributing',
      'development/security',
      'development/working-agreements',
      'development/plugins',
    ]);
    const chapters = [
      ['automation', '自动化与本地 API', 'Automation and CLI'],
      ['architecture', '架构', 'Architecture'],
      ['plugins/runtime', '插件运行时', 'Plugin runtime'],
      ['plugins/workspace', '工作区', 'Workspace'],
      ['plugins/hosts', '主机', 'Hosts'],
      ['plugins/files', '文件', 'Files'],
      ['plugins/editor', '编辑器', 'Editor'],
      ['plugins/services', '插件服务', 'Plugin services'],
      ['plugins/storage', '配置与存储', 'Settings and storage'],
      ['tooling', '开发工具', 'Tooling'],
      ['acceptance', '验收', 'Acceptance'],
      ['release', '发布', 'Releases'],
    ];
    for (const [dir, zh, en] of chapters) folder(t(zh, en), 'development/' + dir);
  }
  add(t('更多文档', 'More topics'), [...pending.keys()]);
  const order = groups.flatMap((g) => g.items);
  const index = order.findIndex((d) => d.url === page.url);
  return { active, start, guide, dev, sdk, groups, prev: order[index - 1], next: order[index + 1] };
}

export function switchUrl(page: Page, target: Channel, pages: Map<string, Page>) {
  if (page.channel === target) return page.url;
  const slug = page.channel === 'sdk' || target === 'sdk' ? '' : page.slug;
  const url = local(page.lang, route(target, slug));
  if (pages.has(url)) return url;
  return local(page.lang, route(target, section(page)));
}

import { FILE_VIEW_HABIT_PREFIX, habitStorage } from '@/lib/habits/storage';
import { formatted as config } from './document.mjs';
import { api } from '@/lib/api/ipc';
import { useSsh } from '@/store/session/ssh';
import { useHosts } from '@/store/hosts/hosts';
import { useMonitor } from '@/store/monitor/monitor';
import { useMonitorHistory } from '@/store/monitor/monitorHistory';
import { OFFICIAL_SOURCE, useMarketplace } from '@/store/plugins/marketplace';
import { usePlugins } from '@/store/plugins';

const at = Date.UTC(2026, 11, 29, 14, 32, 6);
export const session = {
  id: 'atlas',
  hostId: 'atlas',
  title: 'Atlas',
  address: 'dev@atlas.example:22',
  cols: 90,
  rows: 26,
  connectedAt: at,
  terminal: true,
};
export const entries = __CATALOGUE__;
export const featured = entries.find(({ id }) => id === 'quick-commands') ?? entries[0];
export const palettes = __PALETTES__;
const hosts = ['Atlas', 'Orbit', 'Nova', 'Aurora', 'Lumen', 'Pulse', 'Helix', 'Echo'].map(
  (name, i) => ({
    id: name.toLowerCase(),
    name,
    host: name.toLowerCase() + '.example',
    port: 22,
    username: 'dev',
    protocol: 'ssh',
    authMethod: 'password',
    keyPath: null,
    groupId: null,
    favorite: i < 2,
    color: null,
    tags: [],
    note: null,
    sortOrder: i,
    lastUsedAt: i === 0 ? at : null,
    createdAt: at,
    updatedAt: at,
  }),
);
const samples = Array.from({ length: 116 }, (_, i) => {
  const pulse = (center, duration) => Math.exp(-(((i - center) / duration) ** 2));
  const noise = 0.5 + Math.cos(0.25 * i) * 0.24 + Math.cos(0.66 * i) * 0.14 + Math.sin(2.4 * i) * 0.1;
  return {
    at: at - 2000 * (115 - i),
    cpu: 9 + noise * 33 + 52 * pulse(76, 5) + 41 * pulse(22, 3),
    memory: 22 + 24 * noise + 34 * pulse(45, 18) + 17 * pulse(82, 6),
    rx: 1e6 * (0.95 * noise + 5.3 * pulse(21, 5) + 6.1 * pulse(76, 4)),
    tx: 1e6 * (0.46 * noise + 3.8 * pulse(53, 7) + 2.3 * pulse(97, 3)),
    disk: 31,
    diskRead: 1e6 * (0.75 * noise + 2.7 * pulse(36, 6) + 3 * pulse(76, 5)),
    diskWrite: 1e6 * (0.41 * noise + 1.86 * pulse(24, 4) + 2.5 * pulse(55, 6)),
  };
});
const latest = samples.at(-1);
const stats = {
  sampledAt: at,
  cpuPercent: latest.cpu,
  cpuCount: 8,
  memoryTotal: 16 * 2 ** 30,
  memoryUsed: (latest.memory / 100) * 16 * 2 ** 30,
  swapUsed: 0,
  swapTotal: 4 * 2 ** 30,
  diskUsed: 148 * 2 ** 30,
  diskTotal: 480 * 2 ** 30,
  load: [1.28, 0.93, 0.82],
  uptime: 395669,
  netRxRate: latest.rx,
  netTxRate: latest.tx,
  diskReadRate: latest.diskRead,
  diskWriteRate: latest.diskWrite,
  processes: [],
};

const home = '/Users/dev/Workspace';
const remoteFolder = '/srv/atlas';
export const filePath = (name, remote = true) => [remote ? remoteFolder : home, name].join('/');
export const listing = (remote, uploaded = false) => {
  const path = remote ? remoteFolder : home;
  const names = remote
    ? ['assets/', 'logs/', 'public/', 'app.yml', 'deploy.sh', 'README.md', 'routes.json', 'worker.js']
    : [
        'build/',
        'docs/',
        'src/',
        'atlas.zip',
        'config.json',
        'index.html',
        'package.json',
        'README.md',
      ];
  if (uploaded) names.splice(4, 0, 'atlas.zip');
  return {
    path,
    entries: names.map((item, i) => {
      const name = item.replace('/', '');
      return {
        path: filePath(name, remote),
        name,
        isDir: item.endsWith('/'),
        isHidden: false,
        size: name === 'atlas.zip' ? 2 ** 28 : 1056 * (((i * 7) % 23) + 1),
        modified: at - i * 1549000,
        permissions: item.endsWith('/') ? 493 : 420,
      };
    }),
  };
};
export function seed(descriptions = {}) {
  // Per-pane preferences are local to the demo. Never touch browser storage.
  habitStorage.getItem = (key) => {
    if (!key.startsWith(FILE_VIEW_HABIT_PREFIX)) return null;
    const compact = innerWidth < 880;
    return JSON.stringify({
      view: {
        filesColumns: compact ? ['name', 'size'] : ['name', 'type', 'size'],
        filesColumnWidths: { name: compact ? 169 : 226, type: 90, size: 92 },
      },
    });
  };
  for (const entry of entries) {
    if (typeof descriptions[entry.id] === 'string') entry.description = descriptions[entry.id];
  }
  useHosts.setState({ hosts, groups: [], loading: false, loaded: true });
  useSsh.setState({ sessions: [session], history: [] });
  useMonitorHistory.setState({ samples: { atlas: samples } });
  useMonitor.setState({ sample: async () => {}, entries: { atlas: { stats, error: null } } });
  const installed = entries
    .filter(({ id }) => ['quick-commands', 'file-previews', 'file-icons', 'prettier'].includes(id))
    .map((entry) => ({
      ...entry,
      sourceId: OFFICIAL_SOURCE.id,
      sourceUrl: OFFICIAL_SOURCE.url,
      enabled: true,
      status: 'running',
      path: '/plugins/' + entry.id,
      localization: {},
      permissions: entry.permissions ?? [],
      commands: entry.commands ?? [],
      views: entry.views ?? [],
    }));
  usePlugins.setState({ items: installed, load: async () => {} });
  useMarketplace.setState({
    config: { sources: [OFFICIAL_SOURCE], nodePath: null, nodeSystemAllowed: false },
    ready: true,
    configLoading: false,
    configError: null,
    load: async () => {},
    catalogues: {
      official: { source: OFFICIAL_SOURCE, entries, checkedAt: at, stale: false, error: null },
    },
    query: '',
    scope: 'market',
    page: 0,
    statusFilter: 'all',
  });
  Object.assign(api, {
    localHome: async () => home,
    localList: async () => listing(false),
    sftpList: async () => listing(true),
    sftpReadText: async () => ({ content: config, size: config.length, encoding: 'utf-8', bom: false }),
    filePreviewOpen: async (id) => ({ id, renderer: 'image', size: __PICTURE_SIZE__ }),
    filePreviewClose: async () => {},
    remoteStats: async () => stats,
  });
}

import '@xterm/xterm/css/xterm.css';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import '@/styles/tokens.css';
import '@/styles/base.css';
import '@/styles/app.css';
import '@/components/layout/workbench.css';
import '@/features/plugins/plugins.css';
import '@/features/settings/settings.css';
import '@/styles/colors.css';
import '@/styles/corners.css';
import './preview.css';
import { useFilePreview } from '@/store/files/filePreview';
import { useStatusActivity } from '@/store/workspace/statusActivity';
import { Upload, upload } from './upload.jsx';
import { linkPlots } from './inspection.mjs';
import { useEditors } from '@/store/editors';
import { seedEditor, original, formatted } from './document.mjs';
import { createRoot } from 'react-dom/client';
import { AppShell } from '@/components/layout/AppShell';
import { setLanguage } from '@/i18n/i18n';
import { useSettings, applySettings } from '@/store/preferences/settings';
import { useWorkspace } from '@/store/workspace';
import { useNavigation } from '@/store/workspace/navigation';
import { useMarketplace } from '@/store/plugins/marketplace';
import { BUILTIN_THEMES, themePatch } from '@/lib/prefs/themes';
import { write, sampleCommand } from './terminal.mjs';
import { seed, featured, palettes, session, filePath } from './data.mjs';

const root = document.getElementById('root');
// A desktop tab normally calls scrollIntoView on mount and resize. In a
// sandbox this also scrolls the embedding page and cancels smooth navigation.
// Keep the reveal local to the actual tab strip, even in older browsers.
HTMLElement.prototype.scrollIntoView = function () {
  const strip = this.closest('.pane__tabs');
  if (!strip) return;
  const item = this.getBoundingClientRect();
  const box = strip.getBoundingClientRect();
  strip.scrollLeft += Math.min(0, item.left - box.left) + Math.max(0, item.right - box.right);
};
const lang = document.documentElement.lang;
const workspace = useWorkspace.getState();
const ocean = BUILTIN_THEMES.find(({ id }) => id === 'ocean');
let view;
let palette;
let channel;
let plots;
let watch;
let amount = 1;
const cards = ['quick-commands', 'file-previews', 'prettier'];
const small = matchMedia('(max-width: 879px)');
const compact = () => small.matches;
const workbench = () => !cards.includes(view) && view !== 'commands';

function settings() {
  const selected = palettes.find(({ name }) => name === palette);
  const next = {
    ...useSettings.getState().settings,
    ...themePatch(selected ?? ocean),
    language: lang,
    uiFontSize: 16,
    monoFontSize: view === 'commands' ? 16 : view === 'studio' || view === 'prettier' ? 17 : 19,
    monoFont: 'jetbrains-mono',
    terminalLineHeight: 1.34,
    terminalCursorBlink: false,
    terminalRenderer: 'dom',
    sidebarWidth: view === 'plugins' ? 342 : 248,
    showStatusBar: !(compact() && (view === 'studio' || view === 'monitor' || cards.includes(view))),
    autoCheckUpdates: false,
    lightweightMode: true,
  };
  useSettings.setState({
    settings: next,
    ready: true,
    info: {
      name: 'Tunnelde',
      version: __DESKTOP_VERSION__,
      os: 'linux',
      arch: 'x86_64',
      defaultSettings: next,
      systemLanguages: [lang],
      debug: false,
    },
  });
  applySettings(next);
}

function reportScene() {
  watch?.disconnect();
  const target = {
    terminal: '.xterm-rows',
    commands: '.xterm-rows',
    files: '.sftp-row[data-path="' + filePath('worker.js') + '"]',
    monitor: '.monitor-grid .monitor-chart__plot',
    plugins: '.plugins-sidebar .extension-row__open',
    studio: '.cm-content',
    prettier: '.cm-content',
    'quick-commands': '.qc__command',
    'file-previews': '.file-preview__media img',
  }[view];
  const prepared = () => {
    if (!root.querySelector(target)) return false;
    watch?.disconnect();
    if (view === 'monitor') {
      plots = linkPlots(channel, root);
      plots.inspect(null);
    }
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      root
        .querySelector(target)
        .closest('.page, .monitor-page, .plugin-detail, .terminal-page, .sftp-page')
        ?.animate(
          [
            { opacity: 0.6, translate: '0 7px' },
            { opacity: 1, translate: 'none' },
          ],
          { duration: 360, easing: 'cubic-bezier(.2,.65,.25,1)' },
        );
    action(amount);
    channel.postMessage({ type: 'ready' });
    return true;
  };
  if (!prepared()) {
    watch = new MutationObserver(prepared);
    watch.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-path'],
    });
  }
}

function chapter(scene) {
  plots?.dispose();
  plots = undefined;
  view = scene;
  root.dataset.scene = view;
  settings();
  if (cards.includes(view)) {
    if (view === 'file-previews') {
      workspace.openSidebar('filePreview');
      useNavigation.setState({ sidebarVisible: false });
      useFilePreview.setState({ presentation: 'docked' });
      useFilePreview
        .getState()
        .show(filePath('atlas.webp'), 0, 0, { kind: 'remote', sessionId: session.id });
    }
    if (view === 'prettier') {
      workspace.openEditor(session, filePath('routes.json'));
      useNavigation.setState({ sidebarVisible: false });
    }
    return;
  }
  if (view === 'commands') {
    workspace.openTerminal(session);
    useNavigation.setState({ sidebarVisible: false });
    return;
  }
  if (view === 'studio') {
    workspace.openTerminal(session);
    workspace.openEditor(session, filePath('routes.json'));
    workspace.splitTab('terminal:atlas', 'column', 'after');
  } else {
    const pages = {
      terminal: () => workspace.openTerminal(session),
      files: () => workspace.openSftp(session),
      monitor: () => workspace.openMonitor(session),
      plugins: () => workspace.openPluginDetail('official', featured.id, featured.name),
    };
    const kind = view === 'plugins' ? 'pluginDetail' : view === 'files' ? 'sftp' : view;
    const tab = useWorkspace.getState().tabs.find((item) => item.kind === kind);
    if (tab) workspace.activate(tab.id);
    else pages[view]();
  }
  sidebar();
}
function sidebar() {
  useNavigation.getState().showSidebar(view === 'plugins' ? 'plugins' : 'hosts');
  useNavigation.setState({
    sidebarVisible: view === 'plugins' || (!compact() && ['terminal', 'studio'].includes(view)),
  });
}

small.addEventListener('change', () => {
  if (!view) return;
  settings();
  if (workbench()) sidebar();
});

function update(message) {
  if ('inspect' in message) {
    plots?.inspect(message.inspect);
    return;
  }
  const { scene, name } = message;
  if (scene === 'commands') sampleCommand(message.command, message.run);
  amount = message.amount ?? 1;
  const changed = palette !== name;
  palette = name;
  if (view !== scene) {
    chapter(scene);
    reportScene();
  } else if (changed) settings();
  action(amount);
}

function action(amount) {
  if (view === 'quick-commands') {
    const panel = root.querySelector('.qc');
    if (panel) panel.scrollTop = Math.round((panel.scrollHeight - panel.clientHeight) * amount);
  }
  if (view === 'file-previews') {
    const picture = root.querySelector('.file-preview__media img');
    if (picture) picture.style.scale = String(1 + 0.24 * amount);
  }
  if (view === 'prettier') {
    const id = useWorkspace.getState().activeId;
    const entry = useEditors.getState().entries[id];
    const text = amount < 0.42 ? original : formatted;
    if (entry && !entry.loading && entry.content !== text) useEditors.getState().change(id, text);
  }
  if (view === 'terminal') write(amount);
  upload(view === 'files' ? amount : -1);
  if (view === 'monitor') root.style.setProperty('--reveal', String(Math.min(1, amount * 1.2)));
  if (view === 'plugins') {
    const query = (featured.id === 'quick-commands' ? 'Quick' : featured.name).slice(
      0,
      Math.floor(amount * 8),
    );
    if (useMarketplace.getState().query !== query) useMarketplace.setState({ query });
  }
}

window.addEventListener('message', async (event) => {
  if (event.source !== parent || channel || !event.ports[0] || event.data?.type !== 'preview') return;
  channel = event.ports[0];
  seed(event.data.descriptions);
  if (event.data.scene === 'prettier' || event.data.scene === 'studio') seedEditor();
  useStatusActivity.getState().setReady(true);
  await setLanguage(lang);
  update(event.data);
  channel.onmessage = ({ data }) => update(data);
  const renderer = createRoot(root);
  if (view === 'quick-commands') {
    const { Commands } = await import('./plugin-views.jsx');
    renderer.render(<Commands />);
  } else if (view === 'commands') {
    const { TerminalPage } = await import('@/features/terminal/components/TerminalPage');
    renderer.render(<TerminalPage sessionId={session.id} active />);
  } else {
    renderer.render(
      <>
        <AppShell />
        <Upload />
      </>,
    );
  }
});
window.addEventListener('vite:preloadError', () => channel?.postMessage({ type: 'stale' }), {
  once: true,
});
parent.postMessage('tunnelde-preview-ready', '*');

interface FrameState {
  scene: string;
  name?: string;
  amount: number;
  command?: 0 | 1;
  run?: boolean;
}
type Plot = [number, number, number, number];
type Client = {
  update(state: Partial<FrameState>): void;
  inspect(position: number | null): void;
  plots: Plot[];
};
const clients = new WeakMap<HTMLElement, Client>();

export function showDesktop(target: HTMLElement, state: Partial<FrameState>) {
  clients.get(target)?.update(state);
}

// Forward just a normalized chart position. The iframe never receives page
// events, keystrokes, credentials, scrolling authority or navigation rights.
export function inspectDesktop(target: HTMLElement, x: number, y: number, drag?: Plot) {
  const client = clients.get(target);
  if (!client) return;
  const rect = target.getBoundingClientRect();
  const u = (x - rect.left) / rect.width;
  const v = (y - rect.top) / rect.height;
  const plot =
    drag ??
    client.plots.find(
      ([left, top, width, height]) => u >= left && u <= left + width && v >= top && v <= top + height,
    );
  if (plot) client.inspect(Math.max(0, Math.min(1, (u - plot[0]) / plot[2])));
  return plot;
}

export function resetDesktop(target: HTMLElement) {
  clients.get(target)?.inspect(null);
}

declare const __PREVIEW_ASSET_ORIGIN__: string;
function documentSource(lang: string) {
  const origin = import.meta.env.DEV ? __PREVIEW_ASSET_ORIGIN__ : location.origin;
  const assets = origin + '/desktop/';
  if (!/^[a-z]{2}-[A-Z]{2}$/.test(lang)) throw new Error('Unsupported preview locale');
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'; script-src ${assets}; style-src ${assets} 'unsafe-inline'; font-src ${assets}; img-src ${assets} data:; connect-src 'none'; worker-src 'none'">
    <link rel="stylesheet" crossorigin="anonymous" href="${assets}style.css">
    </head><body><div id="root" inert></div><script type="module" src="${assets}entry.js"></script></body></html>`;
}

export function mountDesktop(target: HTMLElement) {
  if (clients.has(target)) return;
  const view = target.dataset.desktop!;
  const workbench = view === 'workbench';
  const studio = view === 'studio';
  const card = !workbench && !studio;
  let state: FrameState = {
    scene: workbench ? 'terminal' : view,
    name: target.dataset.palette,
    amount: 1,
  };
  let frame: HTMLIFrameElement | undefined;
  let port: MessagePort | undefined;
  let timer: number | undefined;
  let ready = false;
  let retried = false;
  let observed = false;

  function size() {
    if (!frame || !target.clientWidth || !target.clientHeight) return;
    const width = target.clientWidth;
    const small: Record<string, number> = {
      terminal: 510,
      files: 642,
      monitor: 670,
      plugins: 478,
      studio: 580,
    };
    const cards: Record<string, number> = {
      'quick-commands': 420,
      commands: 470,
      'file-previews': 480,
      prettier: 465,
    };
    const min = card ? cards[view] : width < 520 ? small[state.scene] : studio ? 900 : 980;
    const virtual = Math.max(min, width);
    const height = Math.round((target.clientHeight * virtual) / width);
    if (frame.width !== String(virtual)) frame.width = String(virtual);
    if (frame.height !== String(height)) frame.height = String(height);
    frame.style.transform = 'scale(' + width / virtual + ')';
  }
  function handshake(event: MessageEvent) {
    if (
      !frame?.contentWindow ||
      event.source !== frame.contentWindow ||
      event.origin !== 'null' ||
      event.data !== 'tunnelde-preview-ready' ||
      port
    )
      return;
    const channel = new MessageChannel();
    port = channel.port1;
    port.onmessage = ({ data }) => {
      // A deployment can replace a hashed module while a tab is open.
      // Re-open only this isolated preview once, retaining its scene and progress.
      if (data?.type === 'stale' && !retried && port === channel.port1) {
        retried = true;
        close(true);
        if (observed) load();
        return;
      }
      if (data?.type === 'ready') {
        ready = true;
        target.dataset.ready = '';
        // The parent may have received an interaction before the isolated
        // frame installed its MessagePort handler. Replay the latest state
        // after the frame reports its rendered target.
        port?.postMessage(state);
      }
      if (data?.type === 'plots' && Array.isArray(data.boxes)) client.plots = data.boxes;
    };
    // A sandboxed frame has an opaque origin. Only its own window receives
    // this one-use port, which carries public scene coordinates and names.
    const descriptions = JSON.parse(target.dataset.descriptions ?? '{}');
    frame.contentWindow.postMessage({ ...state, descriptions, type: 'preview' }, '*', [channel.port2]);
    window.removeEventListener('message', handshake);
  }
  function close(replace = false) {
    if (observed && !replace) return;
    window.removeEventListener('message', handshake);
    port?.close();
    port = undefined;
    frame?.remove();
    frame = undefined;
    client.plots = [];
    ready = false;
    delete target.dataset.ready;
  }
  function load() {
    clearTimeout(timer);
    if (frame) return;
    const element = document.createElement('iframe');
    frame = element;
    element.title = 'Tunnelde';
    element.tabIndex = -1;
    element.sandbox.add('allow-scripts');
    element.setAttribute('inert', '');
    size();
    window.addEventListener('message', handshake);
    element.srcdoc = documentSource(target.dataset.locale!);
    target.append(element);
  }
  const client: Client = {
    plots: [],
    update(change) {
      if (change.scene && state.scene !== change.scene) client.plots = [];
      if (Object.entries(change).every(([key, value]) => state[key as keyof FrameState] === value))
        return;
      const resize = change.scene && change.scene !== state.scene;
      Object.assign(state, change);
      if (resize) size();
      port?.postMessage(state);
    },
    inspect(position) {
      if (state.scene === 'monitor' && ready) port?.postMessage({ inspect: position });
    },
  };
  clients.set(target, client);
  new ResizeObserver(size).observe(target);
  new IntersectionObserver(
    ([entry]) => {
      observed = entry.isIntersecting;
      if (observed) load();
      else if (frame) timer = window.setTimeout(close, 15000);
    },
    { rootMargin: workbench ? '65% 0px' : '35% 0px' },
  ).observe(target);
}

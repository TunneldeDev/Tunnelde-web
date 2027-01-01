import picture from './atlas.webp';

// The desktop application is rendered in an opaque-origin sandbox. No Tauri
// package or IPC endpoint is bundled, including the dynamic window imports.
export const listen = async () => () => {};
export const emit = async () => {};
export const convertFileSrc = (_id, protocol) =>
  protocol === 'preview' ? new URL(picture, import.meta.url).href : '';
export class Channel {}
export function getCurrentWindow() {
  throw new Error('No native window in a web preview');
}
export const getCurrentWebview = getCurrentWindow;
export async function invoke(command) {
  throw new Error('No native command in a web preview: ' + command);
}
export const mockEnabled = () => false;
// No plugin gets access to private settings in the preview.
export const preferencePaths = {};

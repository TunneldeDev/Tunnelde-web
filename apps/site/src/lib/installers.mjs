export const filenames = Object.freeze({
  windows: 'x64-setup.exe',
  armMac: 'aarch64.dmg',
  intelMac: 'x64.dmg',
  linux: 'amd64.AppImage',
  deb: 'amd64.deb',
});
const platforms = Object.keys(filenames);

/**
 * The release feed lists public builds in descending SemVer order.
 * An archived download must never reactivate the update or documentation channel.
 * @template {{beta: boolean, assets: Record<string, {digest: string | null}>}} T
 * @param {{beta: T | null, history: T[]}} releases
 * @returns {T | null}
 */
export function betaDownload({ beta, history }) {
  return beta ?? history.find((item) => item.beta && hasCompleteInstallers(item.assets)) ?? null;
}

/** @param {Record<string, {digest: string | null}> | undefined} assets */
export function hasCompleteInstallers(assets) {
  return (
    !!assets &&
    Object.keys(assets).length === platforms.length &&
    platforms.every((platform) => {
      const digest = assets[platform]?.digest;
      return (
        Object.hasOwn(assets, platform) && typeof digest === 'string' && /^[a-f0-9]{64}$/.test(digest)
      );
    })
  );
}

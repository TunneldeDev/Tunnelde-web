export const filenames = Object.freeze({
  windows: 'x64-setup.exe',
  armMac: 'aarch64.dmg',
  intelMac: 'x64.dmg',
  linux: 'amd64.AppImage',
  deb: 'amd64.deb',
});
const platforms = Object.keys(filenames);
const optionalAssets = ['cli'];

/** @param {Record<string, {digest: string | null}> | undefined} assets */
export function hasCompleteInstallers(assets) {
  return (
    !!assets &&
    Object.keys(assets).every((asset) => platforms.includes(asset) || optionalAssets.includes(asset)) &&
    platforms.every((platform) => {
      const digest = assets[platform]?.digest;
      return (
        Object.hasOwn(assets, platform) && typeof digest === 'string' && /^[a-f0-9]{64}$/.test(digest)
      );
    })
  );
}

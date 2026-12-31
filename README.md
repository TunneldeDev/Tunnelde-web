# Tunnelde Web

[简体中文](README.zh-cn.md) · [Tunnelde desktop](https://github.com/TunneldeDev/Tunnelde) · [Releases](https://github.com/TunneldeDev/Tunnelde/releases)

Explore the Tunnelde remote workbench on the [website](https://tunnelde.dev/en-us/), read the [documentation](https://docs.tunnelde.dev/en-us/) or browse the [Plugin Hub](https://plugins.tunnelde.dev/en-us/).

| App                        | Local preview                                  | What to try                                                                                         |
| -------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [Website](apps/site)       | [127.0.0.1:4321](http://127.0.0.1:4321/en-us/) | Follow a deployment from SSH to SFTP, inspect a CPU spike, or jump to a chapter of the Encore film. |
| [Documentation](apps/docs) | [127.0.0.1:4322](http://127.0.0.1:4322/en-us/) | Search with `/`, switch between release channels and explore the SDK.                               |
| [Plugin Hub](apps/hub)     | [127.0.0.1:4323](http://127.0.0.1:4323/en-us/) | Find `@plugin:quick`, check permission requests and browse themes.                                  |

## Local preview

Use Node.js 24 and pnpm 10.17.1. The first sync downloads public release data, documentation and plugin metadata from GitHub.

```sh
pnpm install --frozen-lockfile
pnpm sync
pnpm build
pnpm preview
```

All three sites offer the desktop app’s ten languages. Use the language menu to switch between English, Simplified Chinese, Traditional Chinese, Japanese, Korean, German, French, Spanish, Brazilian Portuguese and Russian. A link without a language prefix uses your saved preference, then your browser’s languages. Public sites share your choice. The theme menu offers GitHub Dark (default), GitHub Light and Follow system.

Documentation, plugin guides, release notes and video captions are available in all ten languages. Translated guides link to the source. Installers come from the desktop project’s GitHub Releases.

For development, source refreshes, browser checks and custom domains, see the [operations guide](docs/operations.md).

## Licensing

[GPL-3.0-only](LICENSE) covers the site code. See [asset credits and notices](LICENSES/README.md) for the film, artwork, fonts and upstream content.

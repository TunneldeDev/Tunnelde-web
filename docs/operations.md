# Development and deployment

[简体中文](operations.zh-cn.md)

## Run and verify

Use the installation and sync commands in the [README](../README.md), then `pnpm dev`. All three servers bind to loopback. Run `pnpm check` to test, type check, build and validate the three outputs together. Run `pnpm test:browser` after the build. Playwright uses the installed Edge on Windows and Chrome elsewhere for H.264 playback. Set `PLAYWRIGHT_CHANNEL` to `chrome` or `msedge` to override it.

The browser fixture intercepts requests to the three build origins and reads the corresponding files from disk. It applies the production security headers and serves video ranges. A live site, access token and preview server are unnecessary for this check.

## Update content

- `pnpm sync` reads the public [desktop releases](https://github.com/TunneldeDev/Tunnelde/releases). The stable version and a newer public beta, when available, must have the five expected installers. Only official, versioned asset URLs are accepted. A failed refresh must leave the previous deployment in place.
- The documentation build reads Markdown from the desktop release commits and the pinned [SDK](https://github.com/TunneldeDev/Tunnelde-plugin-sdk). When a translation is missing, the page identifies the English source. In `apps/docs`, run `node scripts/refresh.mjs --dry-run` to inspect an SDK update. Run it without the flag to update the pin.
- The Hub combines the reviewed [registry](https://github.com/TunneldeDev/Tunnelde-hub) with pinned permission manifests and documentation. Follow the [refresh procedure](../apps/hub/scripts/README.md) when the registry changes.
- Review pin changes, sync from the workspace root and rerun both checks. Only the pinned metadata belongs in Git. Cached sources, release JSON, local paths and service credentials stay out of the repository.
- For a GitHub rate limit, pass a read-only `GITHUB_TOKEN` to the sync step. Browser code never needs this token.

## Publish static assets

| Origin variable      | Planned host      | Output           | Worker        |
| -------------------- | ----------------- | ---------------- | ------------- |
| `PUBLIC_SITE_ORIGIN` | tunnelde.dev      | `apps/site/dist` | tunnelde-site |
| `PUBLIC_DOCS_ORIGIN` | docs.tunnelde.dev | `apps/docs/dist` | tunnelde-docs |
| `PUBLIC_HUB_ORIGIN`  | hub.tunnelde.dev  | `apps/hub/dist`  | tunnelde-hub  |

1. Set all three HTTPS origins in the build process using the values in [the example](../.env.example). Use the same variables for checks and browser tests. The default build uses loopback URLs, noindex and a restrictive robots file. Public builds include canonical and language links, a sitemap and robots.txt.
2. Run `pnpm sync`, `pnpm check`, then `pnpm test:browser`. The Website workflow reads the same three repository variables. It saves the three verified outputs for dev together and does not deploy or modify DNS.
3. Once hosting and domains are authorized, publish each complete output to its corresponding static host. For Cloudflare Workers Static Assets, use each app's `wrangler.jsonc` from its own directory. The configurations leave workers.dev disabled and do not register routes. Preserve the generated `_headers`, directory index pages, 404 document, video byte ranges and trailing slashes. Avoid edge HTML rewriting because the two startup scripts use content hashes.
4. Check HTTPS for the three hosts and the www alias. Set up one HTTPS 308 redirect from www to the fixed apex, preserving path and query. Test direct links to downloads, SDK entries and plugin details, then verify media seeks, captions and a missing URL from an external browser.
5. After a desktop release, rerun the workflow on dev. Before publishing, check the generated channels against GitHub Releases. Roll back the three outputs together if any site fails acceptance. Desktop updater endpoints and plugin installation sources remain unchanged.

## Media

Both web editions of Encore and the matching WebVTT files live in `apps/site/public/media`. The landscape and portrait videos are separate H.264/AAC compositions. Leave the masters outside Git. To regenerate the layered hero from a supplied delivery, install Pillow and run `python scripts/brand.py DELIVERY_DIRECTORY`. See [asset notices](../LICENSES/README.md).
